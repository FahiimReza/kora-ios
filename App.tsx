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
import {
  LOCAL_MODELS,
  VOICE_PROFILES,
  appendConversationTurn,
  applyAgentAction,
  buildLlmPrompt,
  createInitialState,
  focusMemoryItem,
  forgetMemoryItem,
  generateProactiveNudge,
  parseLlmResponse,
  processUserMessage,
  startNewMemoryPrompt,
  updateMemoryItem,
  type AgentAction,
  type AgentStore,
  type EngineSettings,
  type LlmRuntimeStatus,
  type LocalModelOption,
  type NavTab,
  type VoiceProfile,
} from './src/engine/agentEngine';
import { LiveAgentScreen } from './src/screens/LiveAgentScreen';
import { MemoryScreen } from './src/screens/MemoryScreen';
import { EngineScreen } from './src/screens/EngineScreen';
import { initDatabase, loadStoreFromDb, syncStoreToDb } from './src/services/database';
import { llmService } from './src/services/llmService';
import { importGgufFromFiles, listLocalGgufModels } from './src/services/modelStorageService';
import {
  scheduleOneOffReminder,
  syncDailyCheckInNotifications,
} from './src/services/notificationService';
import { voiceService } from './src/services/voiceService';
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
  const [availableVoices, setAvailableVoices] = useState<VoiceProfile[]>(VOICE_PROFILES);
  const [llmStatus, setLlmStatus] = useState<LlmRuntimeStatus>('unloaded');
  const [llmError, setLlmError] = useState<string | null>(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);

  const storeRef = useRef(store);
  const shouldContinueLoopRef = useRef(false);
  const isProcessingTurnRef = useRef(false);
  const activeTabRef = useRef(activeTab);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // 1. Hydrate SQLite, local .gguf files, and iOS offline voices on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      await initDatabase();
      const loaded = await loadStoreFromDb();
      if (!mounted) return;
      setStore(loaded);
      setDbReady(true);

      const [diskModels, iosVoices] = await Promise.all([
        listLocalGgufModels(),
        voiceService.getOfflineIosVoices(),
      ]);
      if (!mounted) return;
      if (diskModels.length > 0) {
        setAvailableModels([...diskModels, ...LOCAL_MODELS]);
      }
      if (iosVoices.length > 0) {
        setAvailableVoices(iosVoices);
      }

      // Auto-load previously imported .gguf if present
      if (loaded.settings.activeModel.fileUri) {
        setLlmStatus('loading');
        const ok = await llmService.loadModel(loaded.settings.activeModel.fileUri);
        if (!mounted) return;
        setLlmStatus(llmService.getStatus());
        setLlmError(ok ? null : llmService.getLastError());
      }
    })();

    return () => {
      mounted = false;
      voiceService.destroy();
      llmService.unloadModel('unloaded');
    };
  }, []);

  // 2. Persist state changes to SQLite
  useEffect(() => {
    if (!dbReady) return;
    syncStoreToDb(store);
  }, [dbReady, store]);

  // 3. Sync daily check-in notifications when settings or top exam change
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

  // 4. Auto-unload llama.rn when backgrounded to protect iPhone 11 (4 GB RAM)
  useEffect(() => {
    const handleAppStateChange = async (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        shouldContinueLoopRef.current = false;
        await voiceService.cancelListening();
        await voiceService.stopSpeaking();
        setLivePartialTranscript('');

        if (llmService.isLoaded()) {
          await llmService.unloadModel('background_unloaded');
          setLlmStatus('background_unloaded');
        }
        setStore((prev) =>
          prev.voiceState === 'ended' ? prev : { ...prev, voiceState: 'paused' }
        );
      } else if (nextState === 'active') {
        const currentModelUri = storeRef.current.settings.activeModel.fileUri;
        if (currentModelUri && llmService.getStatus() === 'background_unloaded') {
          setLlmStatus('loading');
          const ok = await llmService.loadModel(currentModelUri);
          setLlmStatus(llmService.getStatus());
          setLlmError(ok ? null : llmService.getLastError());
        }
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, []);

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
    (replyText: string, settings: EngineSettings) => {
      const voice =
        availableVoices.find((v) => v.id === settings.selectedVoiceId) ??
        availableVoices[0];

      voiceService.speakText(replyText, {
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
            startListeningCycle();
          } else {
            setStore((prev) =>
              prev.voiceState === 'speaking' ? { ...prev, voiceState: 'paused' } : prev
            );
          }
        },
      });
    },
    [availableVoices, startListeningCycle]
  );

  // Core turn handler: runs transcript -> llama.rn (or fallback rules) -> JSON action -> SQLite + notification -> TTS
  const handleUserTurn = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isProcessingTurnRef.current) return;
      isProcessingTurnRef.current = true;
      setLivePartialTranscript('');

      await voiceService.stopListening();
      setStore((prev) => ({ ...prev, voiceState: 'thinking' }));

      let agentReply = '';
      let parsedAction: AgentAction | null = null;
      let nextStateSnapshot: AgentStore;

      try {
        if (llmService.isLoaded()) {
          const prompt = buildLlmPrompt(text, storeRef.current);
          const { text: rawOutput } = await llmService.generateResponse(prompt);
          const parsed = parseLlmResponse(rawOutput);
          agentReply = parsed.reply;
          parsedAction = parsed.action;

          nextStateSnapshot = appendConversationTurn(storeRef.current, text, agentReply);
          if (parsedAction) {
            nextStateSnapshot = applyAgentAction(nextStateSnapshot, parsedAction);
          }
        } else {
          const result = processUserMessage(storeRef.current, text);
          agentReply = result.agentReply;
          parsedAction = result.action ?? null;
          nextStateSnapshot = result.nextState;
        }
      } catch (err) {
        console.warn('[VoiceLoop] LLM failed, using fallback engine:', err);
        const result = processUserMessage(storeRef.current, text);
        agentReply = result.agentReply;
        parsedAction = result.action ?? null;
        nextStateSnapshot = result.nextState;
      }

      if (parsedAction?.action === 'set_reminder') {
        scheduleOneOffReminder(parsedAction.time, parsedAction.message);
      }

      setStore(nextStateSnapshot);
      speakAndMaybeRelisten(agentReply, nextStateSnapshot.settings);
      isProcessingTurnRef.current = false;
    },
    [speakAndMaybeRelisten]
  );

  // Wire up @react-native-voice/voice callbacks
  useEffect(() => {
    voiceService.setCallbacks({
      onPartialTranscript: (text) => setLivePartialTranscript(text),
      onFinalTranscript: (text) => {
        handleUserTurn(text);
      },
      onError: () => {
        setLivePartialTranscript('');
        if (storeRef.current.voiceState === 'listening') {
          setStore((prev) => ({ ...prev, voiceState: 'paused' }));
        }
      },
    });
    return () => {
      voiceService.setCallbacks(null);
    };
  }, [handleUserTurn]);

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
    if (current === 'ended') return;

    if (current === 'listening' || current === 'speaking' || current === 'thinking') {
      shouldContinueLoopRef.current = false;
      await voiceService.cancelListening();
      await voiceService.stopSpeaking();
      setLivePartialTranscript('');
      setStore((prev) => ({ ...prev, voiceState: 'paused' }));
    } else {
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
    }
  }, [startListeningCycle]);

  const handleEndOrResumeSession = useCallback(async () => {
    const current = storeRef.current.voiceState;
    await voiceService.cancelListening();
    await voiceService.stopSpeaking();
    setLivePartialTranscript('');

    if (current === 'ended') {
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
    } else {
      shouldContinueLoopRef.current = false;
      setStore((prev) => ({ ...prev, voiceState: 'ended' }));
    }
  }, [startListeningCycle]);

  const handleOrbTap = useCallback(async () => {
    const current = storeRef.current.voiceState;
    if (current === 'ended' || current === 'paused') {
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
      return;
    }

    if (current === 'listening') {
      // Allow tapping the orb while listening to trigger a proactive check-in
      await voiceService.cancelListening();
      setLivePartialTranscript('');
      const { nextState, agentReply } = generateProactiveNudge(storeRef.current);
      setStore(nextState);
      speakAndMaybeRelisten(agentReply, nextState.settings);
      return;
    }

    // Barge-in / interrupt agent speaking
    if (current === 'speaking') {
      await voiceService.stopSpeaking();
      shouldContinueLoopRef.current = true;
      await startListeningCycle();
    }
  }, [speakAndMaybeRelisten, startListeningCycle]);

  const handleFocusMemoryItem = useCallback(
    (itemId: string) => {
      const { nextState, agentReply } = focusMemoryItem(storeRef.current, itemId);
      setStore(nextState);
      setActiveTab('agent');
      if (agentReply) {
        shouldContinueLoopRef.current = true;
        speakAndMaybeRelisten(agentReply, nextState.settings);
      }
    },
    [speakAndMaybeRelisten]
  );

  const handleUpdateMemoryItem = useCallback(
    (itemId: string, patch: { title: string; countdownLabel: string }) => {
      setStore((prev) => updateMemoryItem(prev, itemId, patch));
    },
    []
  );

  const handleForgetMemoryItem = useCallback((itemId: string) => {
    setStore((prev) => forgetMemoryItem(prev, itemId));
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

  const handleSelectLocalModel = useCallback(async (model: LocalModelOption) => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        activeModel: model,
      },
    }));

    if (model.fileUri) {
      setLlmStatus('loading');
      setLlmError(null);
      const ok = await llmService.loadModel(model.fileUri);
      setLlmStatus(llmService.getStatus());
      setLlmError(ok ? null : llmService.getLastError());
    } else {
      await llmService.unloadModel('unloaded');
      setLlmStatus('unloaded');
      setLlmError(null);
    }
  }, []);

  const handleImportGguf = useCallback(async () => {
    const { model, error } = await importGgufFromFiles();
    if (error) {
      setLlmStatus('error');
      setLlmError(error);
      return;
    }
    if (!model) return;

    await handleRefreshModels();
    await handleSelectLocalModel(model);
  }, [handleRefreshModels, handleSelectLocalModel]);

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
              livePartialTranscript={livePartialTranscript}
              autoOpenComposerKey={composerTriggerKey}
              onToggleSpeaker={handleToggleSpeaker}
              onToggleMicPause={handleToggleMicPause}
              onEndOrResumeSession={handleEndOrResumeSession}
              onSendQuickReply={handleUserTurn}
              onOrbTap={handleOrbTap}
              onOpenMemory={() => setActiveTab('memory')}
            />
          )}

          {activeTab === 'memory' && (
            <MemoryScreen
              store={store}
              onFocusItem={handleFocusMemoryItem}
              onUpdateItem={handleUpdateMemoryItem}
              onForgetItem={handleForgetMemoryItem}
              onTellSomethingNew={handleTellSomethingNew}
              onReturnToAgent={() => setActiveTab('agent')}
            />
          )}

          {activeTab === 'engine' && (
            <EngineScreen
              settings={store.settings}
              availableModels={availableModels}
              availableVoices={availableVoices}
              llmStatus={llmStatus}
              llmError={llmError}
              onUpdateSettings={handleUpdateSettings}
              onSelectLocalModel={handleSelectLocalModel}
              onImportGguf={handleImportGguf}
              onRefreshModels={handleRefreshModels}
              onPreviewVoice={handlePreviewVoice}
              onStopVoicePreview={handleStopVoicePreview}
              previewingVoiceId={previewingVoiceId}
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
