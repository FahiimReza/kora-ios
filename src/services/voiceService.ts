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
}

class VoiceService {
  private callbacks: VoiceListenerCallbacks | null = null;
  private isListening = false;
  private isSpeaking = false;
  private latestPartial = '';
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private finalizedForCurrentUtterance = false;
  private kokoroReady = false;
  private kokoroStatusReason = 'Kokoro weights not imported. Using iOS offline voices.';
  private speakTurnId = 0;

  constructor() {
    Voice.onSpeechStart = () => {
      if (this.isSpeaking) return;
      this.callbacks?.onSpeechStart?.();
    };

    Voice.onSpeechPartialResults = (e: SpeechResultsEvent) => {
      // Strict turn serialization: ignore mic feedback while TTS is playing
      if (this.isSpeaking || this.finalizedForCurrentUtterance) return;
      const value = e.value?.[0]?.trim();
      if (!value) return;
      this.latestPartial = value;
      this.callbacks?.onPartialTranscript(value);
      this.resetSilenceDebounce();
    };

    Voice.onSpeechResults = (e: SpeechResultsEvent) => {
      if (this.isSpeaking || this.finalizedForCurrentUtterance) return;
      const value = e.value?.[0]?.trim() || this.latestPartial;
      if (!value) return;
      this.commitUtterance(value);
    };

    Voice.onSpeechEnd = () => {
      if (this.isSpeaking) {
        this.isListening = false;
        return;
      }
      if (this.latestPartial && !this.finalizedForCurrentUtterance) {
        this.commitUtterance(this.latestPartial);
      } else {
        this.isListening = false;
      }
    };

    Voice.onSpeechError = (e: SpeechErrorEvent) => {
      this.clearSilenceTimer();
      this.isListening = false;
      if (this.isSpeaking) return;
      const msg = e.error?.message ?? 'Speech recognition error.';
      if (/no match|no speech|cancelled|canceled|1110/i.test(msg)) {
        return;
      }
      this.callbacks?.onError(msg);
    };
  }

  private commitUtterance(text: string) {
    this.finalizedForCurrentUtterance = true;
    this.clearSilenceTimer();
    this.latestPartial = '';
    this.isListening = false;
    this.callbacks?.onFinalTranscript(text.trim());
  }

  private clearSilenceTimer() {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private resetSilenceDebounce() {
    this.clearSilenceTimer();
    this.silenceTimer = setTimeout(() => {
      if (!this.isSpeaking && this.latestPartial && !this.finalizedForCurrentUtterance) {
        const text = this.latestPartial;
        this.stopListening().catch(() => {});
        this.commitUtterance(text);
      }
    }, 1350);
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

  getKokoroStatus(): { ready: boolean; reason: string; activeEngine: TtsEngineKind } {
    return {
      ready: this.kokoroReady,
      reason: this.kokoroStatusReason,
      activeEngine: this.kokoroReady ? 'kokoro' : 'ios_speech',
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
    this.clearSilenceTimer();
    this.latestPartial = '';
    this.finalizedForCurrentUtterance = false;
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
    // Strictly stop TTS before opening microphone
    await this.stopSpeaking();
    this.isSpeaking = false;
    this.clearSilenceTimer();
    this.latestPartial = '';
    this.finalizedForCurrentUtterance = false;

    try {
      if (this.isListening) {
        await Voice.cancel();
      }
      this.isListening = true;
      await Voice.start(locale, {
        EXTRA_LANGUAGE_MODEL: 'free_form',
        EXTRA_PARTIAL_RESULTS: true,
        REQUIRES_ON_DEVICE_RECOGNITION: true,
      });
    } catch (err) {
      this.isListening = false;
      const message = err instanceof Error ? err.message : 'Unable to start microphone.';
      this.callbacks?.onError(message);
    }
  }

  async stopListening(): Promise<void> {
    this.clearSilenceTimer();
    this.isListening = false;
    try {
      await Voice.stop();
    } catch {
      // Safe no-op
    }
  }

  async cancelListening(): Promise<void> {
    this.clearSilenceTimer();
    this.latestPartial = '';
    this.finalizedForCurrentUtterance = false;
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

    // Architecture seam for local Kokoro neural TTS runtime.
    // Once a native ONNX/CoreML Kokoro module + weights in documentDirectory/kokoro/
    // are installed, synthesis runs here and streams PCM to iOS audio output.
    const useKokoro = this.kokoroReady && options.voice?.engine === 'kokoro';

    // Cleanly fall back to offline iOS speech when Kokoro native runtime isn't bundled yet
    const finish = () => {
      if (turnId !== this.speakTurnId) return;
      this.isSpeaking = false;
      options.onDone?.();
    };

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
