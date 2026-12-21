import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  type AppStateStatus,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AudioWaveform, Brain, Cpu } from 'lucide-react-native';
import * as Notifications from 'expo-notifications';
import {
  KOKORO_VOICE_PRESETS,
  LOCAL_MODELS,
  MAX_UNDO_SNAPSHOTS,
  VOICE_PROFILES,
  appendConversationTurn,
  applyUndoSnapshot,
  buildDailyBriefing,
  buildLlmPrompt,
  cancelFocusTimer,
  cleanupNoiseFromTimeline,
  completeFocusTimer,
  completeTaskInStore,
  createInitialState,
  createUndoSnapshot,
  deleteTimelineEntry,
  detectConfirmationIntent,
  executeAgentAction,
  extendFocusTimer,
  focusMemoryItem,
  forgetMemoryItem,
  generateProactiveNudge,
  isCasualGreetingOrQuestion,
  isDetailedOrCodeRequest,
  parseLlmResponse,
  processUserMessage,
  resolvePendingConfirmation,
  startFocusTimer,
  startNewMemoryPrompt,
  updateMemoryItem,
  type AgentAction,
  type AgentStore,
  type BenchmarkResult,
  type EngineSettings,
  type LlmRuntimeStatus,
  type LocalModelOption,
  type NavTab,
  type UndoSnapshot,
  type VoiceProfile,
} from './src/engine/agentEngine';
import { LiveAgentScreen } from './src/screens/LiveAgentScreen';
import { MemoryScreen } from './src/screens/MemoryScreen';
import { EngineScreen, type ModelTestResult } from './src/screens/EngineScreen';
import {
  deleteActivityLog,
  initDatabase,
  loadStoreFromDb,
  syncStoreToDb,
  updateReminderNotificationId,
} from './src/services/database';
import { llmService } from './src/services/llmService';
import { importGgufFromFiles, listLocalGgufModels } from './src/services/modelStorageService';
import {
  ACTION_MARK_DONE,
  ACTION_SNOOZE_15,
  cancelScheduledNotification,
  registerNotificationCategories,
  scheduleReminderNotification,
  scheduleSnoozeNotification,
  syncDailyCheckInNotifications,
} from './src/services/notificationService';
import {
  exportBackupToFiles,
  importBackupFromFiles,
  mergeBackupIntoStore,
} from './src/services/backupService';
import { getPowerRecommendation } from './src/services/powerGuardService';
import { syncWidgetSnapshot } from './src/services/widgetSyncService';
import { COOLDOWN_AFTER_TTS_MS, voiceService } from './src/services/voiceService';
import { COLORS } from './src/theme/colors';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof AudioWaveform }[] = [
  { id: 'agent', label: 'Agent', icon: AudioWaveform },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'engine', label: 'Engine', icon: Cpu },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('agent');
  const [store, setStore] = useState<AgentStore>(createInitialState);
  const [dbReady, setDbReady] = useState(false);
  const [composerTriggerKey, setComposerTriggerKey] = useState(0);
  const [livePartialTranscript, setLivePartialTranscript] = useState('');
  const [availableModels, setAvailableModels] = useState<LocalModelOption[]>(LOCAL_MODELS);
  const [availableVoices, setAvailableVoices] = useState<VoiceProfile[]>([
    ...KOKORO_VOICE_PRESETS,
    ...VOICE_PROFILES,
  ]);
  const [kokoroReady, setKokoroReady] = useState(false);
  const [kokoroReason, setKokoroReason] = useState(
    'Kokoro weights not imported. Using iOS offline voices.'
  );
  const [llmStatus, setLlmStatus] = useState<LlmRuntimeStatus>('unloaded');
  const [llmError, setLlmError] = useState<string | null>(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [undoLabel, setUndoLabel] = useState<string | null>(null);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number | null>(null);

  const storeRef = useRef(store);
  const undoStackRef = useRef<UndoSnapshot[]>([]);
  const shouldContinueLoopRef = useRef(false);
  const isProcessingTurnRef = useRef(false);
  const reinitInFlightRef = useRef(false);
  const activeTabRef = useRef(activeTab);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // Helper to honestly initialize a real local .gguf file
  const initializeLocalModel = useCallback(
    async (fileUri: string, gpuLayers: number, contextLength = 1024) => {
      if (reinitInFlightRef.current) return;
      reinitInFlightRef.current = true;
      setLlmStatus('initializing');
      setLlmError(null);

      try {
        const result = await llmService.loadModel(fileUri, { gpuLayers, contextLength });
        setLlmStatus(result.status);
        setLlmError(result.error);
      } finally {
        reinitInFlightRef.current = false;
      }
    },
    []
  );

  // 1. Hydrate SQLite, verified .gguf files on disk, and Kokoro/iOS voices on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      await initDatabase();
      await registerNotificationCategories();
      const loaded = await loadStoreFromDb();
      if (!mounted) return;
      setStore(loaded);
      setDbReady(true);

      const [diskModels, voiceInfo] = await Promise.all([
        listLocalGgufModels(),
        voiceService.getAvailableVoices(),
      ]);
      if (!mounted) return;

      setAvailableModels([...diskModels, ...LOCAL_MODELS]);
      setAvailableVoices(voiceInfo.voices);
      setKokoroReady(voiceInfo.kokoroReady);
      setKokoroReason(voiceInfo.kokoroReason);

      // Only attempt auto-load if a real fileUri exists AND passes verification
      const activeUri = loaded.settings.activeModel.fileUri;
      if (activeUri) {
        await initializeLocalModel(activeUri, loaded.settings.gpuLayers);
      } else {
        setLlmStatus('unloaded');
      }
    })();

    return () => {
      mounted = false;
      shouldContinueLoopRef.current = false;
      voiceService.destroy();
      llmService.unloadModel('unloaded');
    };
  }, [initializeLocalModel]);

  // 2. Persist state changes to SQLite & sync widget snapshot
  useEffect(() => {
    if (!dbReady) return;
    syncStoreToDb(store);
    syncWidgetSnapshot(store);
  }, [dbReady, store]);

  // 2b. Handle iOS lock-screen notification actions (Snooze 15m / Mark Done)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const actionId = response.actionIdentifier;
      const data = response.notification.request.content.data as
        | { reminderId?: string }
        | undefined;
      if (actionId === ACTION_SNOOZE_15) {
        const body = response.notification.request.content.body || 'Reminder';
        scheduleSnoozeNotification(body, data?.reminderId, 15).catch(() => {});
      } else if (actionId === ACTION_MARK_DONE && data?.reminderId) {
        setStore((prev) => ({
          ...prev,
          reminders: prev.reminders.map((r) =>
            r.id === data.reminderId ? { ...r, status: 'fired', firedAt: Date.now() } : r
          ),
        }));
      }
    });
    return () => sub.remove();
  }, []);

  // 2c. Live Focus Timer / Pomodoro countdown + auto log_activity on completion
  useEffect(() => {
    const timer = store.focusTimer;
    if (!timer || !timer.active) {
      setTimerRemainingSec(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.round((timer.endsAt - Date.now()) / 1000));
      setTimerRemainingSec(rem);
      if (rem === 0) {
        scheduleReminderNotification('In 1 min', `Focus block complete: ${timer.label}`).catch(
          () => {}
        );
        setStore((prev) => completeFocusTimer(prev));
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [store.focusTimer]);

  // 3. Sync daily check-in notifications
  useEffect(() => {
    if (!dbReady) return;
    const topExam = store.memories.find((m) => m.category === 'exam') ?? store.memories[0];
    syncDailyCheckInNotifications(
      store.settings.proactiveNudges,
      store.settings.checkInSlots,
      topExam?.title
    );
  }, [
    dbReady,
    store.settings.proactiveNudges,
    store.settings.checkInSlots,
    store.memories,
  ]);

  // 4. Auto-unload llama.rn when backgrounded + guarded re-init on foreground
  useEffect(() => {
    const handleAppStateChange = async (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        shouldContinueLoopRef.current = false;
        isProcessingTurnRef.current = false;
        await voiceService.resetAudioState();
        setLivePartialTranscript('');

        if (llmService.isLoaded()) {
          await llmService.unloadModel('background_unloaded');
          setLlmStatus('background_unloaded');
        }
        setStore((prev) =>
          prev.voiceState === 'ended' ? prev : { ...prev, voiceState: 'idle' }
        );
      } else if (nextState === 'active') {
        const currentModelUri = storeRef.current.settings.activeModel.fileUri;
        if (
          currentModelUri &&
          llmService.getStatus() === 'background_unloaded' &&
          !reinitInFlightRef.current
        ) {
          await initializeLocalModel(currentModelUri, storeRef.current.settings.gpuLayers);
        }
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, [initializeLocalModel]);

  const getSelectedVoice = useCallback((): VoiceProfile | undefined => {
    const voiceId = storeRef.current.settings.selectedVoiceId;
    return availableVoices.find((v) => v.id === voiceId) ?? availableVoices[0];
  }, [availableVoices]);

  const startListeningCycle = useCallback(async () => {
    if (storeRef.current.voiceState === 'ended') return;
    setStore((prev) => ({ ...prev, voiceState: 'listening' }));
    setLivePartialTranscript('');
    await voiceService.startListening(getSelectedVoice()?.language ?? 'en-US');
  }, [getSelectedVoice]);

  const speakAndMaybeRelisten = useCallback(
    async (replyText: string, settings: EngineSettings) => {
      if (cooldownTimerRef.current) {
        clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = null;
      }
      const voice =
        availableVoices.find((v) => v.id === settings.selectedVoiceId) ??
        availableVoices[0];

      await voiceService.speakText(replyText, {
        voice,
        rate: settings.speechSpeed,
        muted: settings.speakerMuted,
        onDone: () => {
          if (
            shouldContinueLoopRef.current &&
            settings.continuousHandsFree &&
            activeTabRef.current === 'agent' &&
            storeRef.current.voiceState !== 'ended'
          ) {
            // Explicit cooldown (350ms) so speaker audio never leaks back into STT
            setStore((prev) =>
              prev.voiceState === 'ended' ? prev : { ...prev, voiceState: 'cooldown' }
            );
            cooldownTimerRef.current = setTimeout(() => {
              cooldownTimerRef.current = null;
              if (
                shouldContinueLoopRef.current &&
                activeTabRef.current === 'agent' &&
                storeRef.current.voiceState !== 'ended'
              ) {
                startListeningCycle();
              }
            }, COOLDOWN_AFTER_TTS_MS);
          } else {
            setStore((prev) =>
              prev.voiceState === 'speaking' ? { ...prev, voiceState: 'idle' } : prev
            );
          }
        },
      });
    },
    [availableVoices, startListeningCycle]
  );

  // Core turn handler: strict separation of casual Q&A vs explicit memory/action routing
  const handleUserTurn = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isProcessingTurnRef.current) return;
      isProcessingTurnRef.current = true;
      setLivePartialTranscript('');

      await voiceService.cancelListening();
      setStore((prev) => ({ ...prev, voiceState: 'thinking' }));

      let agentReply = '';
      let parsedAction: AgentAction | null = null;
      let nextStateSnapshot: AgentStore;
      let wasAborted = false;

      const pushUndoSnapshot = (label: string) => {
        const snap = createUndoSnapshot(storeRef.current, label);
        undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_SNAPSHOTS - 1)), snap];
        setUndoLabel(label);
      };

      try {
        // Spoken "undo that" reverses the most recent mutation instantly
        if (/^(undo|undo that|undo last action|revert that)\b/i.test(text)) {
          const snap = undoStackRef.current.pop();
          if (snap) {
            setUndoLabel(
              undoStackRef.current[undoStackRef.current.length - 1]?.label ?? null
            );
            const restored = applyUndoSnapshot(storeRef.current, snap);
            const reply = `Undid: ${snap.label}.`;
            const nextSnap = appendConversationTurn(restored, text, reply);
            setStore(nextSnap);
            await speakAndMaybeRelisten(reply, nextSnap.settings);
            return;
          }
        }

        // Handle pending destructive confirmation replies first (without polluting timeline)
        if (storeRef.current.pendingConfirmation) {
          const decision = detectConfirmationIntent(text);
          if (decision) {
            const resolved = resolvePendingConfirmation(storeRef.current, decision);
            if (resolved.cancelledReminderId) {
              const target = storeRef.current.reminders.find(
                (r) => r.id === resolved.cancelledReminderId
              );
              cancelScheduledNotification(target?.notificationId).catch(() => {});
            }
            nextStateSnapshot = appendConversationTurn(
              resolved.nextState,
              text,
              resolved.agentReply
            );
            setStore(nextStateSnapshot);
            await speakAndMaybeRelisten(resolved.agentReply, nextStateSnapshot.settings);
            return;
          }
        }

        if (llmService.isLoaded()) {
          const prompt = buildLlmPrompt(text, storeRef.current);
          const maxTokens = isDetailedOrCodeRequest(text) ? 160 : 64;
          const result = await llmService.generateResponse(prompt, maxTokens);
          if (result.aborted) {
            wasAborted = true;
            return;
          }

          const parsed = parseLlmResponse(result.text, text);
          agentReply = parsed.reply;
          // Guard: casual greetings/Q&A must NEVER trigger DB mutations
          const actionsToRun = isCasualGreetingOrQuestion(text)
            ? []
            : parsed.actions.length > 0
              ? parsed.actions
              : parsed.action
                ? [parsed.action]
                : [];
          parsedAction = actionsToRun[0] ?? null;

          nextStateSnapshot = appendConversationTurn(storeRef.current, text, agentReply);
          for (const act of actionsToRun) {
            const exec = executeAgentAction(nextStateSnapshot, act);
            nextStateSnapshot = exec.nextState;
            if (exec.scheduledReminder) {
              const reminderRef = exec.scheduledReminder;
              if (reminderRef.notificationId) {
                cancelScheduledNotification(reminderRef.notificationId).catch(() => {});
              }
              scheduleReminderNotification(
                reminderRef.timeLabel,
                reminderRef.message,
                reminderRef.id,
                reminderRef.repeatRule ?? 'none'
              )
                .then((notificationId) => {
                  if (!notificationId) return;
                  updateReminderNotificationId(reminderRef.id, notificationId).catch(() => {});
                  setStore((prev) => ({
                    ...prev,
                    reminders: prev.reminders.map((r) =>
                      r.id === reminderRef.id ? { ...r, notificationId } : r
                    ),
                  }));
                })
                .catch(() => {});
            }
            if (exec.pendingConfirmation) {
              // Always override reply so Kora never claims a pending delete/cancel already happened
              agentReply = exec.reply;
              nextStateSnapshot = {
                ...nextStateSnapshot,
                messages: nextStateSnapshot.messages.map((msg, idx, arr) =>
                  idx === arr.length - 1 && msg.speaker === 'agent'
                    ? { ...msg, text: exec.reply }
                    : msg
                ),
              };
            }
          }
        } else {
          const result = processUserMessage(storeRef.current, text);
          agentReply = result.agentReply;
          parsedAction = result.didMutateMemory ? result.action : null;
          nextStateSnapshot = result.nextState;
          if (result.didMutateMemory) {
            pushUndoSnapshot(
              result.action?.action ? `Last ${result.action.action.replace(/_/g, ' ')}` : 'Last change'
            );
          }
          if (result.scheduledReminder) {
            const reminderRef = result.scheduledReminder;
            if (reminderRef.notificationId) {
              cancelScheduledNotification(reminderRef.notificationId).catch(() => {});
            }
            scheduleReminderNotification(
              reminderRef.timeLabel,
              reminderRef.message,
              reminderRef.id,
              reminderRef.repeatRule ?? 'none'
            )
              .then((notificationId) => {
                if (!notificationId) return;
                updateReminderNotificationId(reminderRef.id, notificationId).catch(() => {});
                setStore((prev) => ({
                  ...prev,
                  reminders: prev.reminders.map((r) =>
                    r.id === reminderRef.id ? { ...r, notificationId } : r
                  ),
                }));
              })
              .catch(() => {});
          }
        }

        setStore(nextStateSnapshot);
        await speakAndMaybeRelisten(agentReply, nextStateSnapshot.settings);
      } catch (err) {
        if (!wasAborted) {
          console.warn('[VoiceLoop] Turn error, falling back:', err);
          const fallback = processUserMessage(storeRef.current, text);
          setStore(fallback.nextState);
          await speakAndMaybeRelisten(fallback.agentReply, fallback.nextState.settings);
        }
      } finally {
        isProcessingTurnRef.current = false;
      }
    },
    [speakAndMaybeRelisten]
  );

  // Wire up @react-native-voice/voice callbacks
  useEffect(() => {
    voiceService.setCallbacks({
      onPartialTranscript: (text) => {
        if (voiceService.getIsSpeaking()) return;
        setLivePartialTranscript(text);
      },
      onSettling: () => {
        if (voiceService.getIsSpeaking()) return;
        setStore((prev) =>
          prev.voiceState === 'listening' ? { ...prev, voiceState: 'settling' } : prev
        );
      },
      onFinalTranscript: (text) => {
        if (voiceService.getIsSpeaking()) return;
        handleUserTurn(text);
      },
      onError: () => {
        setLivePartialTranscript('');
        if (storeRef.current.voiceState === 'listening') {
          setStore((prev) => ({ ...prev, voiceState: 'idle' }));
        }
      },
    });
    return () => {
      voiceService.setCallbacks(null);
    };
  }, [handleUserTurn]);

  const handleResetToIdleOrListen = useCallback(
    async (autoListen: boolean) => {
      shouldContinueLoopRef.current = autoListen;
      isProcessingTurnRef.current = false;
      await llmService.abortActiveGeneration();
      await voiceService.resetAudioState();
      setLivePartialTranscript('');

      if (autoListen) {
        setStore((prev) => ({ ...prev, voiceState: 'listening' }));
        await voiceService.startListening(getSelectedVoice()?.language ?? 'en-US');
      } else {
        setStore((prev) => ({ ...prev, voiceState: 'ended' }));
      }
    },
    [getSelectedVoice]
  );

  const handleToggleSpeaker = useCallback(() => {
    setStore((prev) => {
      const nextMuted = !prev.settings.speakerMuted;
      if (nextMuted) {
        voiceService.stopSpeaking();
      }
      return {
        ...prev,
        settings: {
          ...prev.settings,
          speakerMuted: nextMuted,
        },
      };
    });
  }, []);

  const handleToggleMicPause = useCallback(async () => {
    const current = storeRef.current.voiceState;
    if (current === 'ended') {
      await handleResetToIdleOrListen(true);
      return;
    }

    if (current === 'listening' || current === 'speaking' || current === 'thinking') {
      shouldContinueLoopRef.current = false;
      isProcessingTurnRef.current = false;
      await llmService.abortActiveGeneration();
      await voiceService.resetAudioState();
      setLivePartialTranscript('');
      setStore((prev) => ({ ...prev, voiceState: 'paused' }));
    } else {
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
    }
  }, [handleResetToIdleOrListen, startListeningCycle]);

  // Fixes Standby deadlock: Retry aborts any in-flight LLM call, resets STT/TTS, restarts cleanly
  const handleEndOrResumeSession = useCallback(async () => {
    const current = storeRef.current.voiceState;
    if (current === 'ended') {
      await handleResetToIdleOrListen(true);
    } else {
      await handleResetToIdleOrListen(false);
    }
  }, [handleResetToIdleOrListen]);

  const handleOrbTap = useCallback(async () => {
    const current = storeRef.current.voiceState;
    if (current === 'ended') {
      await handleResetToIdleOrListen(true);
      return;
    }
    if (current === 'paused' || current === 'idle') {
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
      return;
    }
    if (current === 'thinking') {
      // Allow tapping orb during a stalled think to hard reset cleanly
      await handleResetToIdleOrListen(true);
      return;
    }
    if (current === 'listening') {
      await voiceService.cancelListening();
      setLivePartialTranscript('');
      const { nextState, agentReply } = generateProactiveNudge(storeRef.current);
      setStore(nextState);
      await speakAndMaybeRelisten(agentReply, nextState.settings);
      return;
    }
    if (current === 'speaking') {
      await voiceService.stopSpeaking();
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
    }
  }, [handleResetToIdleOrListen, speakAndMaybeRelisten, startListeningCycle]);

  const handleFocusMemoryItem = useCallback(
    (itemId: string) => {
      const { nextState, agentReply } = focusMemoryItem(storeRef.current, itemId);
      const item = storeRef.current.memories.find((m) => m.id === itemId);
      const withTimer = item
        ? startFocusTimer(nextState, item.title, item.durationMinutes).nextState
        : nextState;
      setStore(withTimer);
      setActiveTab('agent');
      if (agentReply) {
        shouldContinueLoopRef.current = true;
        speakAndMaybeRelisten(agentReply, withTimer.settings);
      }
    },
    [speakAndMaybeRelisten]
  );

  const handleUndoLast = useCallback(() => {
    const snap = undoStackRef.current.pop();
    if (!snap) return;
    setUndoLabel(undoStackRef.current[undoStackRef.current.length - 1]?.label ?? null);
    setStore((prev) => applyUndoSnapshot(prev, snap));
  }, []);

  const handlePlayBriefing = useCallback(() => {
    const briefing = buildDailyBriefing(storeRef.current);
    setActiveTab('agent');
    setStore((prev) => appendConversationTurn(prev, 'Morning briefing', briefing));
    shouldContinueLoopRef.current = true;
    speakAndMaybeRelisten(briefing, storeRef.current.settings);
  }, [speakAndMaybeRelisten]);

  const handleToggleLowPower = useCallback((enabled: boolean) => {
    const rec = getPowerRecommendation(enabled);
    setStore((prev) => ({
      ...prev,
      lowPowerMode: enabled,
      settings: {
        ...prev.settings,
        gpuLayers: rec.recommendedGpuLayers,
      },
    }));
  }, []);

  const handleExportBackup = useCallback(async (format: 'json' | 'md') => {
    await exportBackupToFiles(storeRef.current, format);
  }, []);

  const handleImportBackup = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const res = await importBackupFromFiles();
    if (res.cancelled) return { ok: true, message: '' };
    if (!res.ok || !res.data) {
      return { ok: false, message: res.error ?? 'Failed to restore backup.' };
    }
    setStore((prev) => mergeBackupIntoStore(prev, res.data!));
    return {
      ok: true,
      message: `Restored ${res.data.tasks.length} tasks, ${res.data.goals.length} goals, ${res.data.notes.length} notes.`,
    };
  }, []);

  const handleAddNote = useCallback((title: string, content: string) => {
    setStore((prev) => ({
      ...prev,
      notes: [
        { id: `note-${Date.now()}`, title, content, createdAt: Date.now() },
        ...prev.notes,
      ],
    }));
  }, []);

  const handleDeleteNote = useCallback((noteId: string) => {
    setStore((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== noteId),
    }));
  }, []);

  const handleSnoozeReminder = useCallback((reminderId: string) => {
    const target = storeRef.current.reminders.find((r) => r.id === reminderId);
    if (!target) return;
    if (target.notificationId) {
      cancelScheduledNotification(target.notificationId).catch(() => {});
    }
    scheduleSnoozeNotification(target.message, reminderId, 15)
      .then((notificationId) => {
        setStore((prev) => ({
          ...prev,
          reminders: prev.reminders.map((r) =>
            r.id === reminderId
              ? { ...r, timeLabel: 'In 15 min', notificationId: notificationId ?? r.notificationId }
              : r
          ),
        }));
      })
      .catch(() => {});
  }, []);

  const handleExtendTimer = useCallback(() => {
    setStore((prev) => extendFocusTimer(prev, 5));
  }, []);

  const handleCompleteTimerEarly = useCallback(() => {
    setStore((prev) => completeFocusTimer(prev));
  }, []);

  const handleCancelTimer = useCallback(() => {
    setStore((prev) => cancelFocusTimer(prev));
  }, []);

  const handleUpdateMemoryItem = useCallback(
    (itemId: string, patch: { title: string; countdownLabel: string }) => {
      setStore((prev) => updateMemoryItem(prev, itemId, patch));
    },
    []
  );

  const handleForgetMemoryItem = useCallback((itemId: string) => {
    setStore((prev) => forgetMemoryItem(prev, itemId));
  }, []);

  const handleDeleteTimelineEntry = useCallback((entryId: string) => {
    deleteActivityLog(entryId).catch(() => {});
    setStore((prev) => deleteTimelineEntry(prev, entryId));
  }, []);

  const handleClearNoiseTimeline = useCallback(() => {
    setStore((prev) => cleanupNoiseFromTimeline(prev));
  }, []);

  const handleTellSomethingNew = useCallback(() => {
    const { nextState, agentReply } = startNewMemoryPrompt(storeRef.current);
    setStore(nextState);
    setComposerTriggerKey((k) => k + 1);
    setActiveTab('agent');
    shouldContinueLoopRef.current = true;
    speakAndMaybeRelisten(agentReply, nextState.settings);
  }, [speakAndMaybeRelisten]);

  const handleUpdateSettings = useCallback((patch: Partial<EngineSettings>) => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  const handleRefreshModels = useCallback(async () => {
    const diskModels = await listLocalGgufModels();
    setAvailableModels([...diskModels, ...LOCAL_MODELS]);
  }, []);

  const handleSelectLocalModel = useCallback(
    async (model: LocalModelOption) => {
      setStore((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          activeModel: model,
        },
      }));

      if (model.fileUri) {
        await initializeLocalModel(
          model.fileUri,
          storeRef.current.settings.gpuLayers,
          storeRef.current.settings.contextLength ?? model.contextLength ?? 1024
        );
      } else {
        await llmService.unloadModel('unloaded');
        setLlmStatus('unloaded');
        setLlmError(null);
      }
    },
    [initializeLocalModel]
  );

  const handleImportGguf = useCallback(async () => {
    setLlmStatus('importing');
    setLlmError(null);

    const { model, error } = await importGgufFromFiles();
    if (error) {
      setLlmStatus('error');
      setLlmError(error);
      return;
    }
    if (!model) {
      setLlmStatus(llmService.isLoaded() ? 'loaded' : 'unloaded');
      return;
    }

    await handleRefreshModels();
    await handleSelectLocalModel(model);
  }, [handleRefreshModels, handleSelectLocalModel]);

  const handleRetryInitModel = useCallback(async () => {
    const uri = storeRef.current.settings.activeModel.fileUri;
    if (!uri) {
      setLlmStatus('error');
      setLlmError('No .gguf file imported yet. Tap Models → Import .GGUF from Files app.');
      return;
    }
    await initializeLocalModel(
      uri,
      storeRef.current.settings.gpuLayers,
      storeRef.current.settings.contextLength ?? 1024
    );
  }, [initializeLocalModel]);

  const handleUnloadModel = useCallback(async () => {
    await llmService.unloadModel('unloaded');
    setLlmStatus('unloaded');
    setLlmError(null);
  }, []);

  const handleTestModel = useCallback(async (): Promise<ModelTestResult> => {
    return llmService.testModel();
  }, []);

  const handleBenchmarkModel = useCallback(async (): Promise<BenchmarkResult> => {
    const active = storeRef.current.settings.activeModel;
    return llmService.benchmarkModel(active.name, active.ramUsedGb);
  }, []);

  const handleCompleteMemoryItem = useCallback((itemId: string) => {
    setStore((prev) => completeTaskInStore(prev, itemId));
  }, []);

  const handleToggleGoal = useCallback((goalId: string) => {
    setStore((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              status: g.status === 'completed' ? 'active' : 'completed',
              updatedAt: Date.now(),
            }
          : g
      ),
    }));
  }, []);

  const handleCancelReminder = useCallback((reminderId: string) => {
    const target = storeRef.current.reminders.find((r) => r.id === reminderId);
    cancelScheduledNotification(target?.notificationId).catch(() => {});
    setStore((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === reminderId ? { ...r, status: 'cancelled' } : r
      ),
    }));
  }, []);

  const handleConfirmPending = useCallback(
    (decision: 'confirm' | 'cancel') => {
      const resolved = resolvePendingConfirmation(storeRef.current, decision);
      if (resolved.cancelledReminderId) {
        const target = storeRef.current.reminders.find(
          (r) => r.id === resolved.cancelledReminderId
        );
        cancelScheduledNotification(target?.notificationId).catch(() => {});
      }
      setStore(resolved.nextState);
    },
    []
  );

  const handleStopVoicePreview = useCallback(() => {
    setPreviewingVoiceId(null);
    voiceService.stopSpeaking();
  }, []);

  const handlePreviewVoice = useCallback(
    (voice: VoiceProfile) => {
      if (previewingVoiceId === voice.id) {
        handleStopVoicePreview();
        return;
      }
      setPreviewingVoiceId(voice.id);
      voiceService.speakText(voice.sampleLine, {
        voice,
        rate: storeRef.current.settings.speechSpeed,
        muted: false,
        onDone: () => {
          setPreviewingVoiceId((cur) => (cur === voice.id ? null : cur));
        },
      });
    },
    [handleStopVoicePreview, previewingVoiceId]
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style="light" backgroundColor={COLORS.bg} />

        <View style={styles.content}>
          {activeTab === 'agent' && (
            <LiveAgentScreen
              store={store}
              llmStatus={llmStatus}
              kokoroReady={kokoroReady}
              livePartialTranscript={livePartialTranscript}
              autoOpenComposerKey={composerTriggerKey}
              onToggleSpeaker={handleToggleSpeaker}
              onToggleMicPause={handleToggleMicPause}
              onEndOrResumeSession={handleEndOrResumeSession}
              onSendQuickReply={handleUserTurn}
              onConfirmPending={handleConfirmPending}
              undoLabel={undoLabel}
              onUndoLast={handleUndoLast}
              timerRemainingSec={timerRemainingSec}
              onExtendTimer={handleExtendTimer}
              onCompleteTimer={handleCompleteTimerEarly}
              onCancelTimer={handleCancelTimer}
              onOrbTap={handleOrbTap}
              onOpenMemory={() => setActiveTab('memory')}
              onOpenEngine={() => setActiveTab('engine')}
            />
          )}

          {activeTab === 'memory' && (
            <MemoryScreen
              store={store}
              onFocusItem={handleFocusMemoryItem}
              onUpdateItem={handleUpdateMemoryItem}
              onForgetItem={handleForgetMemoryItem}
              onCompleteItem={handleCompleteMemoryItem}
              onToggleGoal={handleToggleGoal}
              onCancelReminder={handleCancelReminder}
              onSnoozeReminder={handleSnoozeReminder}
              onAddNote={handleAddNote}
              onDeleteNote={handleDeleteNote}
              onConfirmPending={handleConfirmPending}
              onDeleteTimelineEntry={handleDeleteTimelineEntry}
              onClearNoiseTimeline={handleClearNoiseTimeline}
              onTellSomethingNew={handleTellSomethingNew}
              onReturnToAgent={() => setActiveTab('agent')}
              onPlayBriefing={handlePlayBriefing}
            />
          )}

          {activeTab === 'engine' && (
            <EngineScreen
              settings={store.settings}
              availableModels={availableModels}
              availableVoices={availableVoices}
              llmStatus={llmStatus}
              llmError={llmError}
              kokoroReady={kokoroReady}
              kokoroReason={kokoroReason}
              onUpdateSettings={handleUpdateSettings}
              onSelectLocalModel={handleSelectLocalModel}
              onImportGguf={handleImportGguf}
              onRetryInitModel={handleRetryInitModel}
              onUnloadModel={handleUnloadModel}
              onTestModel={handleTestModel}
              onBenchmarkModel={handleBenchmarkModel}
              onRefreshModels={handleRefreshModels}
              onPreviewVoice={handlePreviewVoice}
              onStopVoicePreview={handleStopVoicePreview}
              previewingVoiceId={previewingVoiceId}
              lowPowerMode={store.lowPowerMode}
              onToggleLowPower={handleToggleLowPower}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </View>

        {/* Bottom Navigation Bar */}
        <View style={styles.navBar}>
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            const color = isActive ? COLORS.emerald : COLORS.textSubtle;
            return (
              <Pressable
                key={id}
                onPress={() => setActiveTab(id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={label}
                style={styles.navItem}
              >
                <Icon size={20} color={color} strokeWidth={isActive ? 2.1 : 1.7} />
                <Text style={[styles.navLabel, { color }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.bg,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 4,
  },
  navItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 12,
  },
  navLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
});
