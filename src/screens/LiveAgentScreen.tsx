import React, { useEffect, useRef, useState } from 'react';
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
} from '../engine/agentEngine';
import { AgentOrb } from '../components/AgentOrb';
import { COLORS } from '../theme/colors';

interface LiveAgentScreenProps {
  store: AgentStore;
  livePartialTranscript: string;
  autoOpenComposerKey?: number;
  onToggleSpeaker: () => void;
  onToggleMicPause: () => void;
  onEndOrResumeSession: () => void;
  onSendQuickReply: (text: string) => void;
  onOrbTap: () => void;
  onOpenMemory: () => void;
}

export function LiveAgentScreen({
  store,
  livePartialTranscript,
  autoOpenComposerKey = 0,
  onToggleSpeaker,
  onToggleMicPause,
  onEndOrResumeSession,
  onSendQuickReply,
  onOrbTap,
  onOpenMemory,
}: LiveAgentScreenProps) {
  const [composerOpen, setComposerOpen] = useState(autoOpenComposerKey > 0);
  const [draft, setDraft] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const inputRef = useRef<TextInput | null>(null);

  const isEnded = store.voiceState === 'ended';
  const isPaused = store.voiceState === 'paused';
  const isSpeaking = store.voiceState === 'speaking';
  const isThinking = store.voiceState === 'thinking';
  const isLive = store.voiceState === 'listening' || isSpeaking || isThinking;

  useEffect(() => {
    if (autoOpenComposerKey > 0) {
      setComposerOpen(true);
    }
  }, [autoOpenComposerKey]);

  useEffect(() => {
    if (composerOpen) {
      setTimeout(() => inputRef.current?.focus(), 80);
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

  const visibleMessages = store.messages.slice(-3);
  const relativeHint = getRelativeNudgeHint(store.tracking.nextNudge);

  const dotColor = isSpeaking
    ? COLORS.emerald
    : isThinking
      ? COLORS.emeraldLight
      : isLive
        ? COLORS.textPrimary
        : COLORS.textSubtle;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={12}
    >
      {/* 1. Top Bar */}
      <View style={styles.header}>
        <View style={styles.statusPill}>
          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
          <Text style={styles.statusText}>{getStatusLabel(store.voiceState)}</Text>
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
          size={composerOpen ? 164 : 216}
        />
      </View>

      {/* 3. Ephemeral Live Conversational Captions */}
      <ScrollView
        ref={scrollRef}
        style={styles.transcriptScroll}
        contentContainerStyle={styles.transcriptContent}
        showsVerticalScrollIndicator={false}
      >
        {visibleMessages.map((msg, idx) => {
          const isLatest = idx === visibleMessages.length - 1 && !livePartialTranscript;
          const isAgent = msg.speaker === 'agent';
          return (
            <View
              key={msg.id}
              style={[styles.messageWrap, isAgent ? styles.alignStart : styles.alignEnd]}
            >
              <Text style={styles.speakerLabel}>{isAgent ? 'Agent' : 'You'}</Text>
              <Text
                style={[
                  isAgent
                    ? isLatest
                      ? styles.agentLatestText
                      : styles.agentOlderText
                    : styles.userText,
                ]}
              >
                {msg.text}
              </Text>
            </View>
          );
        })}

        {livePartialTranscript.length > 0 && (
          <View style={[styles.messageWrap, styles.alignEnd]}>
            <Text style={[styles.speakerLabel, { color: COLORS.emerald }]}>Listening…</Text>
            <Text style={styles.partialText}>{livePartialTranscript}</Text>
          </View>
        )}
      </ScrollView>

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
              placeholder="Reply to agent…"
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

      {/* 5. Bottom Controls: Mic Pause/Talk, Keyboard, End/Resume */}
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
          accessibilityLabel={isEnded ? 'Start conversation' : 'End conversation'}
          style={({ pressed }) => [
            styles.circleBtn,
            isEnded && styles.circleBtnResume,
            pressed && styles.pressed,
          ]}
        >
          {isEnded ? (
            <RotateCcw size={21} color={COLORS.bg} strokeWidth={2} />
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
  statusPill: {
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
    marginTop: 12,
    marginBottom: 4,
  },
  orbSectionCompact: {
    marginTop: 2,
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
    paddingTop: 12,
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
    color: COLORS.amber,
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
