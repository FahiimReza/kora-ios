import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowUp,
  ChevronRight,
  Keyboard,
  Mic,
  MicOff,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import {
  QUICK_REPLIES,
  getRelativeNudgeHint,
  getStatusLabel,
  validateQuickReply,
  type AgentStore,
  type LlmRuntimeStatus,
  type TranscriptMessage,
} from '../engine/agentEngine';
import { AgentOrb } from '../components/AgentOrb';
import { KoraStarBadge } from '../components/KoraStarBadge';
import { COLORS } from '../theme/colors';

interface LiveAgentScreenProps {
  store: AgentStore;
  llmStatus: LlmRuntimeStatus;
  kokoroReady: boolean;
  livePartialTranscript: string;
  lastFinalTranscript?: string;
  autoOpenComposerKey?: number;
  onToggleSpeaker: () => void;
  onToggleMicPause: () => void;
  onEndOrResumeSession: () => void;
  onSendQuickReply: (text: string) => void;
  onConfirmPending?: (decision: 'confirm' | 'cancel') => void;
  undoLabel?: string | null;
  onUndoLast?: () => void;
  timerRemainingSec?: number | null;
  onExtendTimer?: () => void;
  onCompleteTimer?: () => void;
  onCancelTimer?: () => void;
  onOrbTap: () => void;
  onOpenMemory: () => void;
  onOpenEngine: () => void;
}

const TranscriptRow = React.memo(function TranscriptRow({
  msg,
  isLatest,
}: {
  msg: TranscriptMessage;
  isLatest: boolean;
}) {
  const isAgent = msg.speaker === 'agent';
  return (
    <View style={[styles.messageWrap, isAgent ? styles.alignStart : styles.alignEnd]}>
      <Text style={styles.speakerLabel}>{isAgent ? 'Agent' : 'You'}</Text>
      <Text
        style={
          isAgent
            ? isLatest
              ? styles.agentLatestText
              : styles.agentOlderText
            : styles.userText
        }
      >
        {msg.text}
      </Text>
    </View>
  );
});

export function LiveAgentScreen({
  store,
  llmStatus,
  kokoroReady,
  livePartialTranscript,
  lastFinalTranscript,
  autoOpenComposerKey = 0,
  onToggleSpeaker,
  onToggleMicPause,
  onEndOrResumeSession,
  onSendQuickReply,
  onConfirmPending,
  undoLabel,
  onUndoLast,
  timerRemainingSec,
  onExtendTimer,
  onCompleteTimer,
  onCancelTimer,
  onOrbTap,
  onOpenMemory,
  onOpenEngine,
}: LiveAgentScreenProps) {
  const [composerOpen, setComposerOpen] = useState(autoOpenComposerKey > 0);
  const [showSttDebug, setShowSttDebug] = useState(false);
  const [draft, setDraft] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const inputRef = useRef<TextInput | null>(null);
  const latestFinalCandidateRef = useRef('');

  useEffect(() => {
    if (livePartialTranscript) {
      latestFinalCandidateRef.current = livePartialTranscript;
    }
  }, [livePartialTranscript]);

  const isEnded = store.voiceState === 'ended';
  const isPaused = store.voiceState === 'paused' || store.voiceState === 'idle';
  const isSpeaking = store.voiceState === 'speaking';
  const isThinking = store.voiceState === 'thinking' || store.voiceState === 'settling';
  const isLive =
    store.voiceState === 'listening' ||
    store.voiceState === 'settling' ||
    store.voiceState === 'cooldown' ||
    isSpeaking ||
    isThinking;

  useEffect(() => {
    if (autoOpenComposerKey > 0) {
      setComposerOpen(true);
    }
  }, [autoOpenComposerKey]);

  useEffect(() => {
    if (composerOpen) {
      const id = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(id);
    }
  }, [composerOpen]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [store.messages.length, livePartialTranscript]);

  const handleSubmit = () => {
    const check = validateQuickReply(draft);
    if (!check.valid) {
      setValidationError(check.error ?? 'Enter a reply first.');
      return;
    }
    setValidationError(null);
    onSendQuickReply(check.value);
    setDraft('');
    setComposerOpen(false);
  };

  const handleChipClick = (reply: string) => {
    setValidationError(null);
    onSendQuickReply(reply);
    setComposerOpen(false);
  };

  const visibleMessages = useMemo(() => store.messages.slice(-4), [store.messages]);
  const resolvedFinalTranscript = useMemo(() => {
    if (lastFinalTranscript) return lastFinalTranscript;
    for (let i = store.messages.length - 1; i >= 0; i -= 1) {
      if (store.messages[i].speaker === 'user') return store.messages[i].text;
    }
    return '';
  }, [lastFinalTranscript, store.messages]);
  const relativeHint = getRelativeNudgeHint(store.tracking.nextNudge);

  const dotColor = isSpeaking
    ? COLORS.emerald
    : isThinking
      ? COLORS.emeraldLight
      : isLive
        ? COLORS.textPrimary
        : COLORS.textSubtle;

  const modelBadge = llmStatus === 'loaded' ? 'GGUF Live' : 'Rules';
  const voiceBadge = kokoroReady ? 'CoCo' : 'iOS Voice';

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={12}
    >
      {/* 1. Top Bar */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.identityRow}>
            <KoraStarBadge size="md" variant="star" />
            <View style={styles.statusPill}>
              <View style={[styles.statusDot, { backgroundColor: isLive ? COLORS.liveDot : dotColor }]} />
              <Text style={styles.statusText}>{getStatusLabel(store.voiceState)}</Text>
            </View>
          </View>

          <View style={styles.badgeRow}>
            <Pressable onPress={onOpenEngine} style={styles.engineMiniBadge}>
              <Text
                style={[
                  styles.engineMiniText,
                  llmStatus === 'loaded' && { color: COLORS.emerald },
                ]}
              >
                {modelBadge} · {voiceBadge}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowSttDebug((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Toggle STT diagnostic readout"
              style={[styles.sttDebugToggle, showSttDebug && styles.sttDebugToggleActive]}
            >
              <Text
                style={[
                  styles.sttDebugToggleText,
                  showSttDebug && { color: COLORS.emerald },
                ]}
              >
                STT
              </Text>
            </Pressable>
          </View>

          {showSttDebug && (
            <View style={styles.sttDebugBox}>
              <Text style={styles.sttDebugLine} numberOfLines={1}>
                <Text style={styles.sttDebugKey}>partial: </Text>
                {livePartialTranscript || '(empty)'}
              </Text>
              <Text style={styles.sttDebugLine} numberOfLines={1}>
                <Text style={styles.sttDebugKey}>final: </Text>
                {resolvedFinalTranscript || '(none)'}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={onToggleSpeaker}
          accessibilityRole="button"
          accessibilityLabel={store.settings.speakerMuted ? 'Unmute agent voice' : 'Mute agent voice'}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          {store.settings.speakerMuted ? (
            <VolumeX size={18} color={COLORS.textSubtle} strokeWidth={1.75} />
          ) : (
            <Volume2 size={18} color={COLORS.textPrimary} strokeWidth={1.75} />
          )}
        </Pressable>
      </View>

      {/* 2. Center Hero — Live Agent Orb */}
      <View style={[styles.orbSection, composerOpen && styles.orbSectionCompact]}>
        <AgentOrb
          voiceState={store.voiceState}
          onActivate={onOrbTap}
          size={composerOpen ? 160 : 216}
        />
        {typeof timerRemainingSec === 'number' && timerRemainingSec >= 0 && (
          <View style={styles.timerPill}>
            <Text style={styles.timerPillText}>
              {store.focusTimer?.label ?? 'Focus'} ·{' '}
              {Math.floor(timerRemainingSec / 60)}:
              {String(timerRemainingSec % 60).padStart(2, '0')}
            </Text>
            {onExtendTimer && (
              <Pressable onPress={onExtendTimer} style={styles.timerActionBtn}>
                <Text style={styles.timerActionText}>+5m</Text>
              </Pressable>
            )}
            {onCompleteTimer && (
              <Pressable onPress={onCompleteTimer} style={styles.timerActionBtn}>
                <Text style={[styles.timerActionText, { color: COLORS.liveDot }]}>Done</Text>
              </Pressable>
            )}
            {onCancelTimer && (
              <Pressable onPress={onCancelTimer} style={styles.timerActionBtn}>
                <X size={12} color={COLORS.textSubtle} strokeWidth={2.2} />
              </Pressable>
            )}
          </View>
        )}
      </View>

      {/* 3. Ephemeral Live Conversational Captions */}
      <ScrollView
        ref={scrollRef}
        style={styles.transcriptScroll}
        contentContainerStyle={styles.transcriptContent}
        showsVerticalScrollIndicator={false}
      >
        {visibleMessages.map((msg, idx) => (
          <TranscriptRow
            key={msg.id}
            msg={msg}
            isLatest={idx === visibleMessages.length - 1 && !livePartialTranscript}
          />
        ))}

        {livePartialTranscript.length > 0 && (
          <View style={[styles.messageWrap, styles.alignEnd]}>
            <Text style={[styles.speakerLabel, { color: COLORS.emerald }]}>Listening…</Text>
            <Text style={styles.partialText}>{livePartialTranscript}</Text>
          </View>
        )}
      </ScrollView>

      {/* Optional 1-Tap Undo Last Action Toast */}
      {undoLabel && onUndoLast && (
        <View style={styles.undoToast}>
          <Text style={styles.undoToastText} numberOfLines={1}>
            {undoLabel}
          </Text>
          <Pressable onPress={onUndoLast} style={styles.undoToastBtn}>
            <Text style={styles.undoToastBtnText}>Undo</Text>
          </Pressable>
        </View>
      )}

      {/* Optional Quick Confirmation Bar for Destructive/Ambiguous Voice Actions */}
      {store.pendingConfirmation && onConfirmPending && (
        <View style={styles.confirmStrip}>
          <Text style={styles.confirmStripText} numberOfLines={2}>
            {store.pendingConfirmation.prompt}
          </Text>
          <View style={styles.confirmStripBtns}>
            <Pressable
              onPress={() => onConfirmPending('confirm')}
              style={({ pressed }) => [styles.confirmYesBtn, pressed && styles.pressed]}
            >
              <Text style={styles.confirmYesText}>Yes</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirmPending('cancel')}
              style={({ pressed }) => [styles.confirmNoBtn, pressed && styles.pressed]}
            >
              <Text style={styles.confirmNoText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Optional Quick Typed Reply Drawer */}
      {composerOpen && (
        <View style={styles.composerCard}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {QUICK_REPLIES.map((chip) => (
              <Pressable
                key={chip}
                onPress={() => handleChipClick(chip)}
                style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
              >
                <Text style={styles.chipText}>{chip}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                if (validationError) setValidationError(null);
              }}
              onSubmitEditing={handleSubmit}
              returnKeyType="send"
              placeholder="Reply or ask anything…"
              placeholderTextColor={COLORS.textSubtle}
              style={styles.textInput}
            />
            <Pressable
              onPress={handleSubmit}
              accessibilityRole="button"
              accessibilityLabel="Send reply"
              style={({ pressed }) => [styles.sendBtn, pressed && styles.pressed]}
            >
              <ArrowUp size={18} color={COLORS.bg} strokeWidth={2.25} />
            </Pressable>
          </View>

          {validationError && <Text style={styles.errorText}>{validationError}</Text>}
        </View>
      )}

      {/* 4. Actionable Live Context Pill */}
      <View style={styles.pillRow}>
        <Pressable
          onPress={onOpenMemory}
          style={({ pressed }) => [styles.contextPill, pressed && styles.pressed]}
        >
          <Text style={styles.contextPillText} numberOfLines={1}>
            Tracking:{' '}
            <Text style={styles.contextBold}>{store.tracking.activity}</Text>
            <Text style={styles.contextSep}> · </Text>
            Next nudge:{' '}
            <Text style={styles.contextNudge}>{store.tracking.nextNudge}</Text>
            {relativeHint ? (
              <Text style={styles.contextHint}> ({relativeHint})</Text>
            ) : null}
          </Text>
          <ChevronRight size={14} color={COLORS.textSubtle} strokeWidth={2} />
        </Pressable>
      </View>

      {/* 5. Bottom Controls: Mic Talk/Pause, Keyboard, End/Reset */}
      <View style={styles.controlsRow}>
        <Pressable
          onPress={onToggleMicPause}
          disabled={isEnded}
          accessibilityRole="button"
          accessibilityLabel={isPaused ? 'Talk / Resume microphone' : 'Pause microphone'}
          style={({ pressed }) => [
            styles.circleBtn,
            isPaused && styles.circleBtnActive,
            isEnded && styles.disabledBtn,
            pressed && styles.pressed,
          ]}
        >
          {isPaused ? (
            <MicOff size={22} color={COLORS.emerald} strokeWidth={1.75} />
          ) : (
            <Mic size={22} color={COLORS.textPrimary} strokeWidth={1.75} />
          )}
        </Pressable>

        <Pressable
          onPress={() => setComposerOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={composerOpen ? 'Close keyboard reply' : 'Open keyboard reply'}
          style={({ pressed }) => [
            styles.circleBtn,
            composerOpen && styles.circleBtnKeyboardActive,
            pressed && styles.pressed,
          ]}
        >
          <Keyboard
            size={22}
            color={composerOpen ? COLORS.emerald : COLORS.textPrimary}
            strokeWidth={1.75}
          />
        </Pressable>

        <Pressable
          onPress={onEndOrResumeSession}
          accessibilityRole="button"
          accessibilityLabel={isEnded ? 'Reset and restart voice loop' : 'Stop and reset session'}
          style={({ pressed }) => [
            styles.circleBtn,
            isEnded && styles.circleBtnResume,
            pressed && styles.pressed,
          ]}
        >
          {isEnded ? (
            <RotateCcw size={21} color={COLORS.bg} strokeWidth={2.1} />
          ) : (
            <X size={22} color={COLORS.textSecondary} strokeWidth={1.85} />
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    gap: 6,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  engineMiniBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  engineMiniText: {
    fontSize: 10.5,
    fontWeight: '500',
    color: COLORS.textSubtle,
  },
  sttDebugToggle: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  sttDebugToggleActive: {
    borderColor: 'rgba(16,185,129,0.6)',
  },
  sttDebugToggleText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: COLORS.textSubtle,
  },
  sttDebugBox: {
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: 2,
  },
  sttDebugLine: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  sttDebugKey: {
    fontWeight: '600',
    color: COLORS.emerald,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  orbSectionCompact: {
    marginTop: 0,
    marginBottom: 0,
  },
  transcriptScroll: {
    flex: 1,
    minHeight: 0,
  },
  transcriptContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: 14,
    paddingHorizontal: 4,
    paddingTop: 10,
    paddingBottom: 6,
  },
  messageWrap: {
    gap: 2,
  },
  alignStart: {
    alignItems: 'flex-start',
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  speakerLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSubtle,
  },
  agentLatestText: {
    maxWidth: '94%',
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  agentOlderText: {
    maxWidth: '94%',
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textMuted,
  },
  userText: {
    maxWidth: '94%',
    textAlign: 'right',
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textMuted,
  },
  partialText: {
    maxWidth: '94%',
    textAlign: 'right',
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
    color: COLORS.textSecondary,
  },
  timerPill: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderActive,
    backgroundColor: 'rgba(217,70,239,0.14)',
  },
  timerPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.accentPearl,
  },
  timerActionBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  timerActionText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  undoToast: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  undoToastText: {
    flex: 1,
    fontSize: 11.5,
    color: COLORS.textSecondary,
  },
  undoToastBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(217,70,239,0.22)',
  },
  undoToastBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accentPearl,
  },
  confirmStrip: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.4)',
    backgroundColor: 'rgba(239,68,68,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  confirmStripText: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textPrimary,
  },
  confirmStripBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  confirmYesBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmYesText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmNoBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmNoText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  composerCard: {
    marginTop: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 12,
  },
  chipsRow: {
    gap: 6,
    paddingBottom: 10,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipPressed: {
    borderColor: 'rgba(16,185,129,0.6)',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 14,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    marginTop: 6,
    fontSize: 11,
    color: COLORS.coolWarn,
  },
  pillRow: {
    marginTop: 12,
    alignItems: 'center',
  },
  contextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    maxWidth: '100%',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 8,
  },
  contextPillText: {
    fontSize: 12,
    color: COLORS.textMuted,
    flexShrink: 1,
  },
  contextBold: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  contextSep: {
    color: '#52525B',
  },
  contextNudge: {
    fontWeight: '600',
    color: COLORS.emerald,
  },
  contextHint: {
    fontSize: 11,
    color: COLORS.textSubtle,
  },
  controlsRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  circleBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnActive: {
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  circleBtnKeyboardActive: {
    borderColor: COLORS.emerald,
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  circleBtnResume: {
    borderColor: COLORS.emerald,
    backgroundColor: COLORS.emerald,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
