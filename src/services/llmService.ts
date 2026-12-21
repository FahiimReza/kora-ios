import { initLlama, type LlamaContext } from 'llama.rn';
import type { BenchmarkResult, LlmRuntimeStatus } from '../engine/types';
import { verifyModelFile } from './modelStorageService';

export interface LlmGenerationResult {
  text: string;
  latencyMs: number;
  firstTokenMs: number | null;
  tokensPredicted: number | null;
  tokensPerSecond: number | null;
  aborted: boolean;
}

class LlmService {
  private context: LlamaContext | null = null;
  private loadedFileUri: string | null = null;
  private loadedContextLength = 1024;
  private lastInitMs: number | null = null;
  private status: LlmRuntimeStatus = 'unloaded';
  private lastError: string | null = null;
  private activeRunId = 0;
  private isGenerating = false;

  getStatus(): LlmRuntimeStatus {
    return this.status;
  }

  getLoadedFileUri(): string | null {
    return this.loadedFileUri;
  }

  getLoadedContextLength(): number {
    return this.loadedContextLength;
  }

  getLastInitMs(): number | null {
    return this.lastInitMs;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  setStatus(nextStatus: LlmRuntimeStatus, errorMessage: string | null = null): void {
    this.status = nextStatus;
    this.lastError = errorMessage;
  }

  /**
   * Honest readiness check: only true when a real LlamaContext handle is alive
   * and initialization succeeded.
   */
  isLoaded(): boolean {
    return this.context !== null && this.status === 'loaded' && this.loadedFileUri !== null;
  }

  async loadModel(
    fileUri: string,
    options?: { gpuLayers?: number; contextLength?: number }
  ): Promise<{ ok: boolean; status: LlmRuntimeStatus; error: string | null }> {
    if (!fileUri) {
      this.status = 'error';
      this.lastError = 'No .gguf file URI provided.';
      return { ok: false, status: this.status, error: this.lastError };
    }

    const safeContextLength = Math.max(
      1024,
      Math.min(1536, Math.round(options?.contextLength ?? 1024))
    );

    if (
      this.context &&
      this.loadedFileUri === fileUri &&
      this.loadedContextLength === safeContextLength &&
      this.status === 'loaded'
    ) {
      return { ok: true, status: 'loaded', error: null };
    }

    // Strict single-context guarantee: always release previous LlamaContext before initLlama
    await this.unloadModel('initializing');
    this.lastError = null;
    this.lastInitMs = null;

    // 1. Verify file exists and is non-zero in app storage before calling initLlama
    const verification = await verifyModelFile(fileUri);
    if (!verification.exists) {
      this.context = null;
      this.loadedFileUri = null;
      this.status = 'error';
      this.lastError = verification.error ?? 'Model file missing or empty.';
      return { ok: false, status: this.status, error: this.lastError };
    }

    // 2. Initialize llama.rn with safe iPhone 11 (A13, 4 GB RAM) settings
    // Try requested GPU layers first, then safe fallback steps (e.g. 16 -> 0 CPU-only)
    const requestedGpu = Math.max(0, Math.min(99, Math.round(options?.gpuLayers ?? 16)));
    const gpuAttempts: number[] = [requestedGpu];
    if (requestedGpu > 16) gpuAttempts.push(16);
    if (!gpuAttempts.includes(0)) gpuAttempts.push(0);

    const normalizedPath = fileUri.replace(/^file:\/\//, '');
    let lastInitError: unknown = null;

    for (const attemptGpu of gpuAttempts) {
      const initStart = Date.now();
      try {
        const ctx = await initLlama({
          model: normalizedPath,
          n_ctx: safeContextLength,
          n_threads: 4,
          n_gpu_layers: attemptGpu,
          use_mlock: false,
        });

        if (!ctx) {
          throw new Error('initLlama returned an empty context handle.');
        }

        this.lastInitMs = Math.max(1, Date.now() - initStart);
        this.context = ctx;
        this.loadedFileUri = fileUri;
        this.loadedContextLength = safeContextLength;
        this.status = 'loaded';
        this.lastError =
          attemptGpu !== requestedGpu
            ? `Loaded with GPU layer fallback (${requestedGpu} → ${attemptGpu}).`
            : null;
        return { ok: true, status: 'loaded', error: this.lastError };
      } catch (err) {
        lastInitError = err;
        console.warn(`[llama.rn] initLlama failed at n_gpu_layers=${attemptGpu}:`, err);
      }
    }

    this.context = null;
    this.loadedFileUri = null;
    this.lastInitMs = null;
    this.status = 'error';
    this.lastError =
      lastInitError instanceof Error
        ? lastInitError.message
        : 'Failed to initialize llama.rn context in RAM.';
    return { ok: false, status: this.status, error: this.lastError };
  }

  /**
   * Aborts any in-flight completion so Retry/Standby never deadlocks.
   */
  async abortActiveGeneration(): Promise<void> {
    this.activeRunId += 1;
    if (this.context && this.isGenerating) {
      try {
        await this.context.stopCompletion();
      } catch {
        // Safe guard if completion already stopped
      }
    }
    this.isGenerating = false;
  }

  async unloadModel(nextStatus: LlmRuntimeStatus = 'unloaded'): Promise<void> {
    await this.abortActiveGeneration();
    const current = this.context;
    this.context = null;
    this.status = nextStatus;

    if (current) {
      try {
        await current.release();
      } catch (err) {
        console.warn('[llama.rn] release error:', err);
      }
    }

    if (nextStatus === 'unloaded' || nextStatus === 'error') {
      this.loadedFileUri = null;
    }
  }

  async generateResponse(prompt: string, maxTokens = 64): Promise<LlmGenerationResult> {
    if (!this.context || this.status !== 'loaded') {
      throw new Error('Local GGUF model is not loaded.');
    }

    const runId = ++this.activeRunId;
    this.isGenerating = true;
    const startMs = Date.now();
    let firstTokenMs: number | null = null;

    try {
      const result = await this.context.completion(
        {
          prompt,
          n_predict: maxTokens,
          temperature: 0.4,
          top_p: 0.9,
          stop: ['<|im_end|>', '<|endoftext|>', '</s>', '\nUser:', '\n<|im_start|>'],
        },
        () => {
          if (firstTokenMs === null) {
            firstTokenMs = Math.max(1, Date.now() - startMs);
          }
        }
      );

      const latencyMs = Math.max(1, Date.now() - startMs);
      if (runId !== this.activeRunId) {
        return {
          text: '',
          latencyMs,
          firstTokenMs,
          tokensPredicted: null,
          tokensPerSecond: null,
          aborted: true,
        };
      }

      const tokensPredicted =
        typeof result.tokens_predicted === 'number' ? result.tokens_predicted : null;
      const elapsedSec = latencyMs / 1000;
      const tokensPerSecond =
        tokensPredicted && tokensPredicted > 0
          ? Number((tokensPredicted / elapsedSec).toFixed(1))
          : null;

      return {
        text: result.text ?? '',
        latencyMs,
        firstTokenMs: firstTokenMs ?? latencyMs,
        tokensPredicted,
        tokensPerSecond,
        aborted: false,
      };
    } finally {
      if (runId === this.activeRunId) {
        this.isGenerating = false;
      }
    }
  }

  /**
   * Benchmarks the currently loaded GGUF model (init time, TTFT, output tok/s,
   * and estimated context/RAM footprint) for comparing 0.5B vs 1.5B on iPhone 11.
   */
  async benchmarkModel(
    modelName = 'Loaded GGUF',
    estimatedRamGb = 1.4
  ): Promise<BenchmarkResult> {
    if (!this.isLoaded()) {
      return {
        ok: false,
        modelName,
        initMs: this.lastInitMs,
        firstTokenMs: 0,
        totalMs: 0,
        tokensPredicted: null,
        tokensPerSecond: null,
        estimatedRamGb,
        contextLength: this.loadedContextLength,
        error: 'Model is not loaded. Import and load a .gguf file first.',
      };
    }

    try {
      const benchPrompt =
        '<|im_start|>system\nAnswer concisely in one short sentence.<|im_end|>\n<|im_start|>user\nList two study tips for a security exam.<|im_end|>\n<|im_start|>assistant\n';
      const result = await this.generateResponse(benchPrompt, 48);
      if (result.aborted) {
        return {
          ok: false,
          modelName,
          initMs: this.lastInitMs,
          firstTokenMs: result.firstTokenMs ?? 0,
          totalMs: result.latencyMs,
          tokensPredicted: null,
          tokensPerSecond: null,
          estimatedRamGb,
          contextLength: this.loadedContextLength,
          error: 'Benchmark aborted.',
        };
      }
      return {
        ok: true,
        modelName,
        initMs: this.lastInitMs,
        firstTokenMs: result.firstTokenMs ?? result.latencyMs,
        totalMs: result.latencyMs,
        tokensPredicted: result.tokensPredicted,
        tokensPerSecond: result.tokensPerSecond,
        estimatedRamGb,
        contextLength: this.loadedContextLength,
      };
    } catch (err) {
      return {
        ok: false,
        modelName,
        initMs: this.lastInitMs,
        firstTokenMs: 0,
        totalMs: 0,
        tokensPredicted: null,
        tokensPerSecond: null,
        estimatedRamGb,
        contextLength: this.loadedContextLength,
        error: err instanceof Error ? err.message : 'Benchmark failed.',
      };
    }
  }

  /**
   * 1-shot diagnostic prompt used by the Engine screen "Test Model" action.
   */
  async testModel(): Promise<{
    ok: boolean;
    reply: string;
    latencyMs: number;
    tokensPerSecond: number | null;
    error?: string;
  }> {
    if (!this.isLoaded()) {
      return {
        ok: false,
        reply: '',
        latencyMs: 0,
        tokensPerSecond: null,
        error: 'Model is not loaded. Import and load a .gguf file first.',
      };
    }

    try {
      const probePrompt =
        '<|im_start|>system\nReply in 5 words or fewer.<|im_end|>\n<|im_start|>user\nPing. Are you ready?<|im_end|>\n<|im_start|>assistant\n';
      const result = await this.generateResponse(probePrompt, 24);
      if (result.aborted) {
        return {
          ok: false,
          reply: '',
          latencyMs: result.latencyMs,
          tokensPerSecond: null,
          error: 'Test aborted.',
        };
      }
      return {
        ok: true,
        reply: result.text.trim() || '(empty response)',
        latencyMs: result.latencyMs,
        tokensPerSecond: result.tokensPerSecond,
      };
    } catch (err) {
      return {
        ok: false,
        reply: '',
        latencyMs: 0,
        tokensPerSecond: null,
        error: err instanceof Error ? err.message : 'Model test failed.',
      };
    }
  }
}

export const llmService = new LlmService();
