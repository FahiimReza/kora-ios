import { initLlama, type LlamaContext } from 'llama.rn';
import type { LlmRuntimeStatus } from '../engine/types';

export interface LlmGenerationResult {
  text: string;
  tokensPerSecond: number | null;
}

class LlmService {
  private context: LlamaContext | null = null;
  private loadedFileUri: string | null = null;
  private status: LlmRuntimeStatus = 'unloaded';
  private lastError: string | null = null;

  getStatus(): LlmRuntimeStatus {
    return this.status;
  }

  getLoadedFileUri(): string | null {
    return this.loadedFileUri;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  isLoaded(): boolean {
    return this.context !== null && this.status === 'loaded';
  }

  async loadModel(fileUri: string): Promise<boolean> {
    if (!fileUri) return false;
    if (this.context && this.loadedFileUri === fileUri && this.status === 'loaded') {
      return true;
    }

    await this.unloadModel('unloaded');
    this.status = 'loading';
    this.lastError = null;

    try {
      // Strictly sized for iPhone 11 (4 GB RAM, arm64) without paid entitlements
      const ctx = await initLlama({
        model: fileUri,
        n_ctx: 1024,
        n_threads: 4,
        n_gpu_layers: 99,
        use_mlock: false,
      });

      this.context = ctx;
      this.loadedFileUri = fileUri;
      this.status = 'loaded';
      return true;
    } catch (err) {
      this.context = null;
      this.loadedFileUri = null;
      this.status = 'error';
      this.lastError = err instanceof Error ? err.message : 'Failed to load model into RAM.';
      console.warn('[llama.rn] loadModel error:', err);
      return false;
    }
  }

  async unloadModel(nextStatus: LlmRuntimeStatus = 'unloaded'): Promise<void> {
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

    if (nextStatus === 'unloaded') {
      this.loadedFileUri = null;
    }
  }

  async generateResponse(prompt: string): Promise<LlmGenerationResult> {
    if (!this.context || this.status !== 'loaded') {
      throw new Error('Local GGUF model is not loaded.');
    }

    const startMs = Date.now();
    const result = await this.context.completion({
      prompt,
      n_predict: 140,
      temperature: 0.5,
      top_p: 0.9,
      stop: ['<|im_end|>', '<|endoftext|>', '</s>', '\nUser:', '\n<|im_start|>'],
    });

    const elapsedSec = Math.max(0.001, (Date.now() - startMs) / 1000);
    const predicted = typeof result.tokens_predicted === 'number' ? result.tokens_predicted : null;
    const tokensPerSecond =
      predicted && predicted > 0 ? Number((predicted / elapsedSec).toFixed(1)) : null;

    return {
      text: result.text ?? '',
      tokensPerSecond,
    };
  }
}

export const llmService = new LlmService();
