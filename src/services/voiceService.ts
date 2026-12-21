import Voice, {
  type SpeechErrorEvent,
  type SpeechResultsEvent,
} from '@react-native-voice/voice';
import * as Speech from 'expo-speech';
import {
  KOKORO_VOICE_PRESETS,
  VOICE_PROFILES,
  type TtsEngineKind,
  type VoiceProfile,
} from '../engine/agentEngine';
import { checkKokoroAssets } from './modelStorageService';

export interface VoiceListenerCallbacks {
  onPartialTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onError: (message: string) => void;
  onSpeechStart?: () => void;
  onSettling?: (text: string) => void;
}

export interface KokoroTtsAdapter {
  speak: (
    text: string,
    options: { voiceId: string; rate: number; onDone: () => void; onError: () => void }
  ) => Promise<void>;
  stop: () => Promise<void>;
}

export const SETTLE_DEBOUNCE_MS = 700;
export const COOLDOWN_AFTER_TTS_MS = 350;
const SILENCE_FALLBACK_MS = 1350;

class VoiceService {
  private callbacks: VoiceListenerCallbacks | null = null;
  private isListening = false;
  private isSpeaking = false;
  private candidateTranscriptRef: { current: string } = { current: '' };
  private lastPartialTranscript = '';
  private lastFinalTranscript = '';
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private sttTurnId = 0;
  private activeTurnId: number | null = null;
  private finalizedTurnId: number | null = null;
  private kokoroReady = false;
  private kokoroStatusReason = 'Kokoro weights not imported. Using iOS offline voices.';
  private kokoroAdapter: KokoroTtsAdapter | null = null;
  private speakTurnId = 0;

  constructor() {
    Voice.onSpeechStart = () => {
      if (this.isSpeaking || this.activeTurnId === null) return;
      this.callbacks?.onSpeechStart?.();
    };

    Voice.onSpeechPartialResults = (e: SpeechResultsEvent) => {
      // Strict turn serialization: ignore mic feedback while TTS is playing or turn is stale
      const turnId = this.activeTurnId;
      if (!this.isCurrentTurn(turnId)) return;

      const value = e.value?.[0]?.trim();
      if (!value) return;

      const prev = this.candidateTranscriptRef.current;
      const merged = this.pickCandidate(prev, value);
      const isFuller = merged.length > prev.length;
      this.candidateTranscriptRef.current = merged;
      this.lastPartialTranscript = merged;

      // Partial results are strictly for live UI preview; never commit directly here
      this.callbacks?.onPartialTranscript(merged);

      if (this.settleTimer) {
        if (isFuller) {
          // Fuller transcript arrived for the same turnId — extend the 700ms settle window
          this.scheduleSettleCommit(turnId);
        }
      } else {
        this.resetSilenceDebounce(turnId);
      }
    };

    Voice.onSpeechResults = (e: SpeechResultsEvent) => {
      const turnId = this.activeTurnId;
      if (!this.isCurrentTurn(turnId)) return;

      const value = e.value?.[0]?.trim() || '';
      const prev = this.candidateTranscriptRef.current;
      const merged = this.pickCandidate(prev, value);
      if (!merged) return;

      this.candidateTranscriptRef.current = merged;
      this.lastPartialTranscript = merged;
      this.callbacks?.onPartialTranscript(merged);

      // Wait 700ms for any fuller trailing iOS result before dispatching to the agent
      this.scheduleSettleCommit(turnId);
    };

    Voice.onSpeechEnd = () => {
      if (this.isSpeaking) {
        this.isListening = false;
        return;
      }
      const turnId = this.activeTurnId;
      if (!this.isCurrentTurn(turnId)) {
        this.isListening = false;
        return;
      }
      if (this.candidateTranscriptRef.current) {
        this.scheduleSettleCommit(turnId);
      } else {
        this.isListening = false;
      }
    };

    Voice.onSpeechError = (e: SpeechErrorEvent) => {
      const turnId = this.activeTurnId;
      this.clearTimers();
      this.isListening = false;
      if (this.isSpeaking || turnId === null || turnId !== this.activeTurnId) return;
      const msg = e.error?.message ?? 'Speech recognition error.';
      if (/no match|no speech|cancelled|canceled|1110/i.test(msg)) {
        return;
      }
      this.callbacks?.onError(msg);
    };
  }

  private isCurrentTurn(turnId: number | null): turnId is number {
    return (
      turnId !== null &&
      turnId === this.activeTurnId &&
      turnId !== this.finalizedTurnId &&
      !this.isSpeaking
    );
  }

  private pickCandidate(existing: string, incoming: string): string {
    const prev = existing.trim();
    const next = incoming.trim();
    if (!next) return prev;
    if (!prev) return next;
    if (next.length >= prev.length) return next;
    // Ignore stale shorter prefix regressions from iOS incremental callbacks
    if (prev.toLowerCase().startsWith(next.toLowerCase())) {
      return prev;
    }
    return next;
  }

  private commitUtterance(turnId: number, text: string) {
    if (!this.isCurrentTurn(turnId)) return;
    const finalText = text.trim();
    if (!finalText) return;

    this.finalizedTurnId = turnId;
    this.activeTurnId = null;
    this.clearTimers();
    this.candidateTranscriptRef.current = '';
    this.lastFinalTranscript = finalText;
    this.isListening = false;
    this.callbacks?.onFinalTranscript(finalText);
  }

  private clearSilenceTimer() {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private clearSettleTimer() {
    if (this.settleTimer) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
  }

  private clearTimers() {
    this.clearSilenceTimer();
    this.clearSettleTimer();
  }

  private scheduleSettleCommit(turnId: number) {
    this.clearTimers();
    if (this.candidateTranscriptRef.current) {
      this.callbacks?.onSettling?.(this.candidateTranscriptRef.current);
    }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      if (this.isCurrentTurn(turnId) && this.candidateTranscriptRef.current) {
        const text = this.candidateTranscriptRef.current;
        this.commitUtterance(turnId, text);
      }
    }, SETTLE_DEBOUNCE_MS);
  }

  private resetSilenceDebounce(turnId: number) {
    this.clearSilenceTimer();
    this.silenceTimer = setTimeout(() => {
      this.silenceTimer = null;
      if (this.isCurrentTurn(turnId) && this.candidateTranscriptRef.current) {
        const text = this.candidateTranscriptRef.current;
        this.stopListening().catch(() => {});
        this.commitUtterance(turnId, text);
      }
    }, SILENCE_FALLBACK_MS);
  }

  setCallbacks(callbacks: VoiceListenerCallbacks | null) {
    this.callbacks = callbacks;
  }

  getIsSpeaking(): boolean {
    return this.isSpeaking;
  }

  getIsListening(): boolean {
    return this.isListening;
  }

  getDebugTranscriptState(): { partial: string; final: string; turnId: number } {
    return {
      partial: this.lastPartialTranscript,
      final: this.lastFinalTranscript,
      turnId: this.sttTurnId,
    };
  }

  registerKokoroAdapter(adapter: KokoroTtsAdapter | null): void {
    this.kokoroAdapter = adapter;
  }

  getKokoroStatus(): { ready: boolean; reason: string; activeEngine: TtsEngineKind } {
    const active = this.kokoroReady && this.kokoroAdapter !== null;
    return {
      ready: active,
      reason: this.kokoroStatusReason,
      activeEngine: active ? 'kokoro' : 'ios_speech',
    };
  }

  async refreshKokoroStatus(): Promise<{ ready: boolean; reason: string }> {
    const status = await checkKokoroAssets();
    this.kokoroReady = status.ready;
    this.kokoroStatusReason = status.reason;
    return status;
  }

  /**
   * Hard reset of both STT and TTS state machines (used by Standby retry & backgrounding).
   */
  async resetAudioState(): Promise<void> {
    this.speakTurnId += 1;
    this.sttTurnId += 1;
    this.activeTurnId = null;
    this.finalizedTurnId = null;
    this.clearTimers();
    this.candidateTranscriptRef.current = '';
    this.lastPartialTranscript = '';
    this.isSpeaking = false;
    this.isListening = false;
    await this.stopSpeaking();
    try {
      await Voice.cancel();
    } catch {
      // Safe no-op
    }
  }

  async startListening(locale = 'en-US'): Promise<void> {
    const turnId = ++this.sttTurnId;
    // Strictly stop TTS before opening microphone
    await this.stopSpeaking();
    if (this.sttTurnId !== turnId) return;

    this.isSpeaking = false;
    this.clearTimers();
    this.candidateTranscriptRef.current = '';
    this.lastPartialTranscript = '';
    this.activeTurnId = turnId;
    this.finalizedTurnId = null;

    try {
      if (this.isListening) {
        await Voice.cancel();
        if (this.sttTurnId !== turnId) return;
      }
      this.isListening = true;
      await Voice.start(locale, {
        EXTRA_LANGUAGE_MODEL: 'free_form',
        EXTRA_PARTIAL_RESULTS: true,
        REQUIRES_ON_DEVICE_RECOGNITION: true,
      });
    } catch (err) {
      if (this.sttTurnId !== turnId) return;
      this.activeTurnId = null;
      this.isListening = false;
      const message = err instanceof Error ? err.message : 'Unable to start microphone.';
      this.callbacks?.onError(message);
    }
  }

  async stopListening(): Promise<void> {
    this.clearTimers();
    this.isListening = false;
    try {
      await Voice.stop();
    } catch {
      // Safe no-op
    }
  }

  async cancelListening(): Promise<void> {
    this.sttTurnId += 1;
    this.activeTurnId = null;
    this.finalizedTurnId = null;
    this.clearTimers();
    this.candidateTranscriptRef.current = '';
    this.lastPartialTranscript = '';
    this.isListening = false;
    try {
      await Voice.cancel();
    } catch {
      // Safe no-op
    }
  }

  async destroy(): Promise<void> {
    await this.resetAudioState();
    try {
      await Voice.destroy();
      Voice.removeAllListeners();
    } catch {
      // Safe no-op
    }
  }

  async getAvailableVoices(): Promise<{
    voices: VoiceProfile[];
    kokoroReady: boolean;
    kokoroReason: string;
  }> {
    const kokoroStatus = await this.refreshKokoroStatus();
    let iosVoices: VoiceProfile[] = VOICE_PROFILES;

    try {
      const deviceVoices = await Speech.getAvailableVoicesAsync();
      const english = deviceVoices.filter((v) => v.language?.toLowerCase().startsWith('en'));

      if (english.length > 0) {
        const preferredOrder = ['samantha', 'nicky', 'daniel', 'karen', 'alex', 'moira', 'tessa'];
        const picked: VoiceProfile[] = [];
        const usedIds = new Set<string>();

        for (const target of preferredOrder) {
          const match = english.find(
            (v) => v.name?.toLowerCase().includes(target) && !usedIds.has(v.identifier)
          );
          if (match) {
            usedIds.add(match.identifier);
            const fallback = VOICE_PROFILES.find((p) => p.id === target);
            picked.push({
              id: match.identifier,
              name: match.name || target,
              label: `${match.name || target} — iOS Offline Fallback`,
              sampleLine:
                fallback?.sampleLine ??
                `Hi, I'm ${match.name || target}. Everything stays completely offline.`,
              pitch: fallback?.pitch ?? 1.0,
              engine: 'ios_speech',
              identifier: match.identifier,
              language: match.language,
            });
          }
          if (picked.length >= 6) break;
        }
        if (picked.length > 0) {
          iosVoices = picked;
        }
      }
    } catch {
      // Keep default fallback list
    }

    // Present Kokoro ("CoCo") presets first, followed by iOS offline fallback voices
    return {
      voices: [...KOKORO_VOICE_PRESETS, ...iosVoices],
      kokoroReady: kokoroStatus.ready,
      kokoroReason: kokoroStatus.reason,
    };
  }

  /**
   * Serializes TTS strictly: cancels STT first, guards onPartialResults/onResults
   * with `isSpeaking = true`, and invokes `onDone` only after playback completes.
   */
  async speakText(
    text: string,
    options: {
      voice?: VoiceProfile;
      rate?: number;
      muted?: boolean;
      onDone?: () => void;
      onError?: () => void;
    }
  ): Promise<TtsEngineKind> {
    const turnId = ++this.speakTurnId;
    await this.cancelListening();

    if (options.muted || !text.trim()) {
      this.isSpeaking = false;
      options.onDone?.();
      return this.kokoroReady ? 'kokoro' : 'ios_speech';
    }

    this.isSpeaking = true;

    // Use registered native Kokoro ONNX/CoreML adapter when weights are present;
    // otherwise cleanly fall back to offline iOS speech.
    const useKokoro =
      this.kokoroReady &&
      this.kokoroAdapter !== null &&
      options.voice?.engine === 'kokoro';

    const finish = () => {
      if (turnId !== this.speakTurnId) return;
      this.isSpeaking = false;
      options.onDone?.();
    };

    if (useKokoro && this.kokoroAdapter) {
      try {
        await this.kokoroAdapter.speak(text, {
          voiceId: options.voice?.kokoroVoiceId ?? 'af_heart',
          rate: options.rate ?? 1.0,
          onDone: finish,
          onError: () => {
            if (turnId !== this.speakTurnId) return;
            this.isSpeaking = false;
            options.onError?.();
            options.onDone?.();
          },
        });
        return 'kokoro';
      } catch (err) {
        console.warn('[Kokoro] Falling back to iOS speech:', err);
      }
    }

    try {
      await Speech.stop();
    } catch {
      // Safe no-op
    }

    if (turnId !== this.speakTurnId) {
      return useKokoro ? 'kokoro' : 'ios_speech';
    }

    Speech.speak(text, {
      voice: options.voice?.engine === 'ios_speech' ? options.voice.identifier : undefined,
      language: options.voice?.language ?? 'en-US',
      rate: options.rate ?? 1.0,
      pitch: options.voice?.pitch ?? 1.0,
      onDone: finish,
      onStopped: finish,
      onError: () => {
        if (turnId !== this.speakTurnId) return;
        this.isSpeaking = false;
        options.onError?.();
        options.onDone?.();
      },
    });

    return 'ios_speech';
  }

  async stopSpeaking(): Promise<void> {
    this.isSpeaking = false;
    try {
      await Speech.stop();
    } catch {
      // Safe no-op
    }
  }
}

export const voiceService = new VoiceService();
