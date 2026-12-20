import Voice, {
  type SpeechErrorEvent,
  type SpeechResultsEvent,
} from '@react-native-voice/voice';
import * as Speech from 'expo-speech';
import { VOICE_PROFILES, type VoiceProfile } from '../engine/agentEngine';

export interface VoiceListenerCallbacks {
  onPartialTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onError: (message: string) => void;
  onSpeechStart?: () => void;
}

class VoiceService {
  private callbacks: VoiceListenerCallbacks | null = null;
  private isListening = false;
  private latestPartial = '';
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private finalizedForCurrentUtterance = false;

  constructor() {
    Voice.onSpeechStart = () => {
      this.callbacks?.onSpeechStart?.();
    };

    Voice.onSpeechPartialResults = (e: SpeechResultsEvent) => {
      const value = e.value?.[0]?.trim();
      if (!value) return;
      this.latestPartial = value;
      this.callbacks?.onPartialTranscript(value);
      this.resetSilenceDebounce();
    };

    Voice.onSpeechResults = (e: SpeechResultsEvent) => {
      const value = e.value?.[0]?.trim() || this.latestPartial;
      if (!value || this.finalizedForCurrentUtterance) return;
      this.finalizedForCurrentUtterance = true;
      this.clearSilenceTimer();
      this.latestPartial = '';
      this.isListening = false;
      this.callbacks?.onFinalTranscript(value);
    };

    Voice.onSpeechEnd = () => {
      if (this.latestPartial && !this.finalizedForCurrentUtterance) {
        const text = this.latestPartial;
        this.finalizedForCurrentUtterance = true;
        this.clearSilenceTimer();
        this.latestPartial = '';
        this.isListening = false;
        this.callbacks?.onFinalTranscript(text);
      } else {
        this.isListening = false;
      }
    };

    Voice.onSpeechError = (e: SpeechErrorEvent) => {
      this.clearSilenceTimer();
      this.isListening = false;
      const msg = e.error?.message ?? 'Speech recognition error.';
      // Ignore benign no-speech / cancel errors on iOS
      if (/no match|no speech|cancelled|canceled|1110/i.test(msg)) {
        return;
      }
      this.callbacks?.onError(msg);
    };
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
      if (this.latestPartial && !this.finalizedForCurrentUtterance) {
        const text = this.latestPartial;
        this.finalizedForCurrentUtterance = true;
        this.latestPartial = '';
        this.stopListening().catch(() => {});
        this.callbacks?.onFinalTranscript(text);
      }
    }, 1450);
  }

  setCallbacks(callbacks: VoiceListenerCallbacks | null) {
    this.callbacks = callbacks;
  }

  async startListening(locale = 'en-US'): Promise<void> {
    await this.stopSpeaking();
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
      // Safe no-op if recognizer was already stopped
    }
  }

  async cancelListening(): Promise<void> {
    this.clearSilenceTimer();
    this.latestPartial = '';
    this.isListening = false;
    try {
      await Voice.cancel();
    } catch {
      // Safe no-op
    }
  }

  async destroy(): Promise<void> {
    this.clearSilenceTimer();
    this.isListening = false;
    await this.stopSpeaking();
    try {
      await Voice.destroy();
      Voice.removeAllListeners();
    } catch {
      // Safe no-op
    }
  }

  async getOfflineIosVoices(): Promise<VoiceProfile[]> {
    try {
      const deviceVoices = await Speech.getAvailableVoicesAsync();
      const english = deviceVoices.filter((v) => v.language?.toLowerCase().startsWith('en'));

      if (english.length === 0) {
        return VOICE_PROFILES;
      }

      // Prefer Apple's built-in enhanced/compact voices matching our profile names first
      const preferredOrder = ['samantha', 'nicky', 'daniel', 'karen', 'alex', 'moira', 'tessa'];
      const picked: VoiceProfile[] = [];
      const usedIdentifiers = new Set<string>();

      for (const target of preferredOrder) {
        const match = english.find(
          (v) =>
            v.name?.toLowerCase().includes(target) &&
            !usedIdentifiers.has(v.identifier)
        );
        if (match) {
          usedIdentifiers.add(match.identifier);
          const fallback = VOICE_PROFILES.find((p) => p.id === target);
          picked.push({
            id: match.identifier,
            name: match.name || target,
            label: `${match.name || target} — iOS On-Device`,
            sampleLine:
              fallback?.sampleLine ??
              `Hi, I'm ${match.name || target}. Everything stays completely offline.`,
            pitch: fallback?.pitch ?? 1.0,
            identifier: match.identifier,
            language: match.language,
          });
        }
        if (picked.length >= 6) break;
      }

      return picked.length > 0 ? picked : VOICE_PROFILES;
    } catch {
      return VOICE_PROFILES;
    }
  }

  speakText(
    text: string,
    options: {
      voice?: VoiceProfile;
      rate?: number;
      muted?: boolean;
      onDone?: () => void;
      onError?: () => void;
    }
  ): void {
    if (options.muted || !text.trim()) {
      options.onDone?.();
      return;
    }

    Speech.stop();
    Speech.speak(text, {
      voice: options.voice?.identifier,
      language: options.voice?.language ?? 'en-US',
      rate: options.rate ?? 1.0,
      pitch: options.voice?.pitch ?? 1.0,
      onDone: () => options.onDone?.(),
      onStopped: () => options.onDone?.(),
      onError: () => {
        options.onError?.();
        options.onDone?.();
      },
    });
  }

  async stopSpeaking(): Promise<void> {
    try {
      await Speech.stop();
    } catch {
      // Safe no-op
    }
  }
}

export const voiceService = new VoiceService();
