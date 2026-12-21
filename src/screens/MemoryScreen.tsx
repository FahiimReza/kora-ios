import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  Mic,
  MoreHorizontal,
  Pencil,
  Play,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  getProactivePriorityCopy,
  isTimelineNoise,
  validateMemoryEdit,
  type AgentStore,
  type MemoryItem,
} from '../engine/agentEngine';
import { COLORS } from '../theme/colors';

interface MemoryScreenProps {
  store: AgentStore;
  onFocusItem: (itemId: string) => void;
  onUpdateItem: (itemId: string, patch: { title: string; countdownLabel: string }) => void;
  onForgetItem: (itemId: string) => void;
  onCompleteItem?: (itemId: string) => void;
  onToggleGoal?: (goalId: string) => void;
  onCancelReminder?: (reminderId: string) => void;
  onConfirmPending?: (decision: 'confirm' | 'cancel') => void;
  onDeleteTimelineEntry: (entryId: string) => void;
  onClearNoiseTimeline: () => void;
  onTellSomethingNew: () => void;
  onReturnToAgent: () => void;
}

function isUrgentCountdown(countdownLabel: string): boolean {
  return /\b([12]d|today|tonight|tomorrow)\b/i.test(countdownLabel);
}

export function MemoryScreen({
  store,
  onFocusItem,
  onUpdateItem,
  onForgetItem,
  onCompleteItem,
  onToggleGoal,
  onCancelReminder,
  onConfirmPending,
  onDeleteTimelineEntry,
  onClearNoiseTimeline,
  onTellSomethingNew,
  onReturnToAgent,
}: MemoryScreenProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCountdown, setEditCountdown] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const priority = useMemo(() => getProactivePriorityCopy(store), [store]);
  const noiseCount = useMemo(
    () => store.spokenTimeline.filter((entry) => isTimelineNoise(entry.summary)).length,
    [store.spokenTimeline]
  );

  const startEditing = (item: MemoryItem) => {
    setOpenMenuId(null);
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditCountdown(item.countdownLabel);
    setEditError(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditError(null);
  };

  const saveEditing = (itemId: string) => {
    const check = validateMemoryEdit(editTitle, editCountdown);
    if (!check.valid) {
      setEditError(check.error ?? 'Invalid entry.');
      return;
    }
    onUpdateItem(itemId, {
      title: check.title,
      countdownLabel: check.countdownLabel,
    });
    setEditingId(null);
    setEditError(null);
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>What I Remember</Text>
          <Text style={styles.subtitle}>Saved locally in SQLite · casual chat is ignored.</Text>
        </View>

        {/* Pending Destructive Action Confirmation Banner */}
        {store.pendingConfirmation && onConfirmPending && (
          <View style={styles.confirmBanner}>
            <Text style={styles.confirmEyebrow}>Confirm Action</Text>
            <Text style={styles.confirmText}>{store.pendingConfirmation.prompt}</Text>
            <View style={styles.confirmActions}>
              <Pressable
                onPress={() => onConfirmPending('confirm')}
                style={({ pressed }) => [styles.confirmDeleteBtn, pressed && styles.pressed]}
              >
                <Text style={styles.confirmDeleteText}>Confirm</Text>
              </Pressable>
              <Pressable
                onPress={() => onConfirmPending('cancel')}
                style={({ pressed }) => [styles.confirmKeepBtn, pressed && styles.pressed]}
              >
                <Text style={styles.confirmKeepText}>Keep</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* 1. Proactive Focus Card */}
        <View style={styles.priorityCard}>
          <Text style={styles.priorityEyebrow}>#1 Priority · Proactive Focus</Text>
          <Text style={styles.priorityBody}>
            <Text style={styles.priorityHeadline}>{priority.headline}</Text>
            {' — '}
            {priority.body}
          </Text>

          <Pressable
            onPress={() => (priority.itemId ? onFocusItem(priority.itemId) : onReturnToAgent())}
            style={({ pressed }) => [styles.priorityCta, pressed && styles.pressed]}
          >
            <Play size={12} color={COLORS.emerald} fill={COLORS.emerald} strokeWidth={2} />
            <Text style={styles.priorityCtaText}>
              {priority.itemId
                ? `Start ${priority.durationMinutes}m review`
                : 'Check in with agent'}
            </Text>
          </Pressable>
        </View>

        {/* 2. Today's Spoken Timeline */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Today&apos;s Spoken Timeline</Text>
            {noiseCount > 0 && (
              <Pressable onPress={onClearNoiseTimeline} style={styles.cleanupBtn}>
                <Sparkles size={11} color={COLORS.emerald} strokeWidth={2} />
                <Text style={styles.cleanupBtnText}>Clear noise ({noiseCount})</Text>
              </Pressable>
            )}
          </View>

          {store.spokenTimeline.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No activities logged yet.</Text>
              <Text style={styles.emptySubtitle}>
                Say &ldquo;Log finished chapter 3&rdquo; to add an entry.
              </Text>
            </View>
          ) : (
            <View style={styles.timelineCard}>
              {store.spokenTimeline.map((entry, idx) => {
                const isLast = idx === store.spokenTimeline.length - 1;
                return (
                  <View key={entry.id} style={styles.timelineRow}>
                    <View style={styles.timelineRail}>
                      <View
                        style={[
                          styles.timelineDot,
                          { backgroundColor: isLast ? COLORS.emerald : COLORS.timelineDot },
                        ]}
                      />
                      {!isLast && <View style={styles.timelineLine} />}
                    </View>
                    <Text style={styles.timelineTime}>{entry.timeLabel}</Text>
                    <Text style={styles.timelineSummary}>
                      <Text style={styles.timelineDash}>— </Text>
                      {entry.summary}
                    </Text>
                    <Pressable
                      onPress={() => onDeleteTimelineEntry(entry.id)}
                      accessibilityLabel={`Delete timeline entry ${entry.summary}`}
                      hitSlop={8}
                      style={styles.timelineDeleteBtn}
                    >
                      <Trash2 size={13} color={COLORS.textSubtle} strokeWidth={1.75} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* 3. Captured Deadlines & Exams */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Captured Deadlines &amp; Exams</Text>
            <Text style={styles.savedCount}>{store.memories.length} saved</Text>
          </View>

          {store.memories.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No captured deadlines yet.</Text>
              <Text style={styles.emptySubtitle}>
                Tap &ldquo;Tell me something new&rdquo; to log an exam or task by voice.
              </Text>
            </View>
          ) : (
            <View style={styles.memoryList}>
              {store.memories.map((item) => {
                const isEditing = editingId === item.id;
                const isMenuOpen = openMenuId === item.id;
                const urgent = isUrgentCountdown(item.countdownLabel);

                if (isEditing) {
                  return (
                    <View key={item.id} style={styles.editCard}>
                      <TextInput
                        value={editTitle}
                        onChangeText={(text) => {
                          setEditTitle(text);
                          if (editError) setEditError(null);
                        }}
                        placeholder="Exam or task title"
                        placeholderTextColor={COLORS.textSubtle}
                        style={styles.editInput}
                      />
                      <View style={styles.editRow}>
                        <TextInput
                          value={editCountdown}
                          onChangeText={(text) => {
                            setEditCountdown(text);
                            if (editError) setEditError(null);
                          }}
                          placeholder="e.g. 3d left"
                          placeholderTextColor={COLORS.textSubtle}
                          style={[styles.editInput, styles.editInputFlex]}
                        />
                        <Pressable
                          onPress={() => saveEditing(item.id)}
                          accessibilityLabel={`Save changes to ${item.title}`}
                          style={({ pressed }) => [styles.saveBtn, pressed && styles.pressed]}
                        >
                          <Check size={16} color={COLORS.bg} strokeWidth={2.25} />
                        </Pressable>
                        <Pressable
                          onPress={cancelEditing}
                          accessibilityLabel="Cancel editing"
                          style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                        >
                          <X size={16} color={COLORS.textSecondary} strokeWidth={2} />
                        </Pressable>
                      </View>
                      {editError && <Text style={styles.errorText}>{editError}</Text>}
                    </View>
                  );
                }

                return (
                  <View key={item.id} style={styles.memoryCard}>
                    <View style={styles.memoryTopRow}>
                      <Pressable
                        onPress={() => onFocusItem(item.id)}
                        style={styles.memoryMainPress}
                      >
                        <Text style={styles.memoryTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <View style={styles.memoryMetaRow}>
                          <View
                            style={[
                              styles.countdownBadge,
                              urgent ? styles.badgeUrgent : styles.badgeNormal,
                            ]}
                          >
                            <Text
                              style={[
                                styles.countdownText,
                                urgent ? styles.countdownUrgent : styles.countdownNormal,
                              ]}
                            >
                              {item.countdownLabel}
                            </Text>
                          </View>
                          <Text style={styles.heardAt} numberOfLines={1}>
                            {item.heardAtLabel}
                          </Text>
                        </View>
                      </Pressable>

                      <Pressable
                        onPress={() => setOpenMenuId(isMenuOpen ? null : item.id)}
                        accessibilityLabel={`More actions for ${item.title}`}
                        style={[styles.moreBtn, isMenuOpen && styles.moreBtnActive]}
                      >
                        <MoreHorizontal
                          size={18}
                          color={isMenuOpen ? COLORS.textPrimary : COLORS.textSubtle}
                          strokeWidth={1.85}
                        />
                      </Pressable>
                    </View>

                    {isMenuOpen && (
                      <View style={styles.actionRow}>
                        <Pressable
                          onPress={() => {
                            setOpenMenuId(null);
                            onFocusItem(item.id);
                          }}
                          style={styles.actionBtn}
                        >
                          <Play size={12} color={COLORS.emerald} fill={COLORS.emerald} />
                          <Text style={[styles.actionText, { color: COLORS.emerald }]}>Focus</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => startEditing(item)}
                          style={styles.actionBtn}
                        >
                          <Pencil size={12} color={COLORS.textSecondary} strokeWidth={1.85} />
                          <Text style={styles.actionText}>Edit</Text>
                        </Pressable>

                        {onCompleteItem && !item.completed && (
                          <Pressable
                            onPress={() => {
                              setOpenMenuId(null);
                              onCompleteItem(item.id);
                            }}
                            style={styles.actionBtn}
                          >
                            <Check size={12} color={COLORS.emerald} strokeWidth={2.2} />
                            <Text style={[styles.actionText, { color: COLORS.emerald }]}>Done</Text>
                          </Pressable>
                        )}

                        <Pressable
                          onPress={() => {
                            setOpenMenuId(null);
                            onForgetItem(item.id);
                          }}
                          style={styles.actionBtn}
                        >
                          <Trash2 size={12} color={COLORS.danger} strokeWidth={1.85} />
                          <Text style={[styles.actionText, { color: COLORS.danger }]}>
                            Delete
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* 4. Goals */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Goals</Text>
            <Text style={styles.savedCount}>{store.goals.length} saved</Text>
          </View>
          {store.goals.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptySubtitle}>
                Say &ldquo;Set a goal to study 2 hours daily&rdquo; to track one.
              </Text>
            </View>
          ) : (
            <View style={styles.memoryList}>
              {store.goals.map((goal) => (
                <Pressable
                  key={goal.id}
                  onPress={() => onToggleGoal?.(goal.id)}
                  style={styles.compactRowCard}
                >
                  <View style={styles.memoryMainPress}>
                    <Text
                      style={[
                        styles.memoryTitle,
                        goal.status === 'completed' && styles.completedText,
                      ]}
                      numberOfLines={1}
                    >
                      {goal.title}
                    </Text>
                    <Text style={styles.heardAt}>
                      {goal.targetLabel} · {goal.status}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPillSmall,
                      goal.status === 'completed'
                        ? styles.badgeUrgent
                        : styles.badgeNormal,
                    ]}
                  >
                    <Text
                      style={[
                        styles.countdownText,
                        goal.status === 'completed'
                          ? styles.countdownUrgent
                          : styles.countdownNormal,
                      ]}
                    >
                      {goal.status}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* 5. Reminders */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Reminders</Text>
            <Text style={styles.savedCount}>
              {store.reminders.filter((r) => r.status === 'scheduled').length} active
            </Text>
          </View>
          {store.reminders.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptySubtitle}>
                Say &ldquo;Remind me to review at 8:30 PM&rdquo; to schedule a local notification.
              </Text>
            </View>
          ) : (
            <View style={styles.memoryList}>
              {store.reminders.slice(0, 8).map((rem) => (
                <View key={rem.id} style={styles.compactRowCard}>
                  <View style={styles.memoryMainPress}>
                    <Text style={styles.memoryTitle} numberOfLines={1}>
                      {rem.timeLabel} — {rem.message}
                    </Text>
                    <Text style={styles.heardAt}>{rem.status}</Text>
                  </View>
                  {rem.status === 'scheduled' && onCancelReminder && (
                    <Pressable
                      onPress={() => onCancelReminder(rem.id)}
                      accessibilityLabel={`Cancel reminder ${rem.timeLabel}`}
                      style={styles.timelineDeleteBtn}
                    >
                      <X size={15} color={COLORS.danger} strokeWidth={2} />
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* 4. Floating Mic Button */}
      <Pressable
        onPress={onTellSomethingNew}
        accessibilityRole="button"
        accessibilityLabel="Tell me something new"
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <Mic size={15} color={COLORS.bg} strokeWidth={2.25} />
        <Text style={styles.fabText}>Tell me something new</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 88,
  },
  header: {
    marginBottom: 12,
  },
  title: {
    fontSize: 21,
    fontWeight: '600',
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    color: COLORS.textSubtle,
  },
  priorityCard: {
    marginBottom: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.28)',
    backgroundColor: '#06120D',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  priorityEyebrow: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.emerald,
  },
  priorityBody: {
    marginTop: 6,
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  priorityHeadline: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  priorityCta: {
    marginTop: 12,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    backgroundColor: 'rgba(16,185,129,0.14)',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  priorityCtaText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.emerald,
  },
  section: {
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cleanupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    backgroundColor: 'rgba(16,185,129,0.1)',
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  cleanupBtnText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.emerald,
  },
  savedCount: {
    fontSize: 11,
    color: COLORS.textSubtle,
  },
  timelineCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  timelineRail: {
    width: 10,
    alignItems: 'center',
    paddingTop: 5,
  },
  timelineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  timelineLine: {
    width: 1,
    height: 22,
    marginTop: 3,
    backgroundColor: COLORS.border,
  },
  timelineTime: {
    width: 62,
    fontSize: 11,
    color: COLORS.textSubtle,
    paddingTop: 1,
  },
  timelineSummary: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    color: COLORS.textSecondary,
  },
  timelineDash: {
    color: '#52525B',
  },
  timelineDeleteBtn: {
    padding: 4,
    marginTop: -2,
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 16,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: COLORS.textSubtle,
    textAlign: 'center',
  },
  memoryList: {
    gap: 8,
  },
  memoryCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  memoryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  memoryMainPress: {
    flex: 1,
    minWidth: 0,
  },
  memoryTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  memoryMetaRow: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countdownBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeUrgent: {
    borderColor: 'rgba(16,185,129,0.35)',
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  badgeNormal: {
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.surfaceElevated,
  },
  countdownText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  countdownUrgent: {
    color: COLORS.emerald,
  },
  countdownNormal: {
    color: COLORS.textSecondary,
  },
  heardAt: {
    fontSize: 11,
    color: COLORS.textSubtle,
    flexShrink: 1,
  },
  moreBtn: {
    width: 44,
    height: 44,
    marginRight: -6,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtnActive: {
    backgroundColor: '#18181B',
  },
  actionRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  actionText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  editCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.6)',
    backgroundColor: COLORS.surface,
    padding: 12,
    gap: 8,
  },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  editInputFlex: {
    flex: 1,
  },
  saveBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 11,
    color: COLORS.coolWarn,
  },
  confirmBanner: {
    marginBottom: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    backgroundColor: 'rgba(239,68,68,0.08)',
    padding: 14,
    gap: 8,
  },
  confirmEyebrow: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.danger,
  },
  confirmText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  confirmDeleteBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDeleteText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmKeepBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmKeepText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  compactRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  completedText: {
    textDecorationLine: 'line-through',
    color: COLORS.textMuted,
  },
  statusPillSmall: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: COLORS.emerald,
    paddingHorizontal: 16,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.75,
    shadowRadius: 12,
    elevation: 6,
  },
  fabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.bg,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
