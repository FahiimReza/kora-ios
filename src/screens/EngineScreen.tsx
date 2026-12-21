import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import {
  Check,
  ChevronDown,
  FolderOpen,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  X,
  Zap,
} from 'lucide-react-native';
import {
  addCheckInSlot,
  getRamPressure,
  removeCheckInSlot,
  toggleCheckInSlot,
  type BenchmarkResult,
  type EngineSettings,
  type LlmRuntimeStatus,
  type LocalModelOption,
  type RamPressureLevel,
  type VoiceProfile,
} from '../engine/agentEngine';
import { KoraStarBadge } from '../components/KoraStarBadge';
import { COLORS } from '../theme/colors';

export interface ModelTestResult {
  ok: boolean;
  reply: string;
  latencyMs: number;
  tokensPerSecond: number | null;
  error?: string;
}

interface EngineScreenProps {
  settings: EngineSettings;
  availableModels: LocalModelOption[];
  availableVoices: VoiceProfile[];
  llmStatus: LlmRuntimeStatus;
  llmError: string | null;
  kokoroReady: boolean;
  kokoroReason: string;
  onUpdateSettings: (patch: Partial<EngineSettings>) => void;
  onSelectLocalModel: (model: LocalModelOption) => void;
  onImportGguf: () => Promise<void>;
  onRetryInitModel: () => Promise<void>;
  onUnloadModel: () => Promise<void>;
  onTestModel: () => Promise<ModelTestResult>;
  onBenchmarkModel?: () => Promise<BenchmarkResult>;
  onRefreshModels: () => Promise<void>;
  onPreviewVoice: (voice: VoiceProfile) => void;
  onStopVoicePreview: () => void;
  previewingVoiceId: string | null;
  lowPowerMode?: boolean;
  onToggleLowPower?: (enabled: boolean) => void;
  onExportBackup?: (format: 'json' | 'md') => Promise<void>;
  onImportBackup?: () => Promise<{ ok: boolean; message: string }>;
}

const RAM_COLORS: Record<RamPressureLevel, string> = {
  optimal: COLORS.emerald,
  elevated: COLORS.coolWarn,
  tight: COLORS.danger,
};

const GPU_LAYER_PRESETS = [
  { label: '0 (CPU)', value: 0 },
  { label: '16 (Safe)', value: 16 },
  { label: '24 (A13)', value: 24 },
  { label: '99 (All)', value: 99 },
];

const CONTEXT_LENGTH_PRESETS = [
  { label: '1024 (Safe)', value: 1024 },
  { label: '1536 (Max)', value: 1536 },
];

export function EngineScreen({
  settings,
  availableModels,
  availableVoices,
  llmStatus,
  llmError,
  kokoroReady,
  kokoroReason,
  onUpdateSettings,
  onSelectLocalModel,
  onImportGguf,
  onRetryInitModel,
  onUnloadModel,
  onTestModel,
  onBenchmarkModel,
  onRefreshModels,
  onPreviewVoice,
  onStopVoicePreview,
  previewingVoiceId,
  lowPowerMode = false,
  onToggleLowPower,
  onExportBackup,
  onImportBackup,
}: EngineScreenProps) {
  const [filesPickerOpen, setFilesPickerOpen] = useState(false);
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const [addingTime, setAddingTime] = useState(false);
  const [newTimeValue, setNewTimeValue] = useState('18:30');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [testingModel, setTestingModel] = useState(false);
  const [testResult, setTestResult] = useState<ModelTestResult | null>(null);
  const [benchmarking, setBenchmarking] = useState(false);
  const [benchmarkResult, setBenchmarkResult] = useState<BenchmarkResult | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const { activeModel } = settings;
  const ramPressure = getRamPressure(activeModel.ramUsedGb, activeModel.ramTotalGb);
  const ramColor = RAM_COLORS[ramPressure.level];
  const selectedVoice =
    availableVoices.find((v) => v.id === settings.selectedVoiceId) ?? availableVoices[0];

  useEffect(() => {
    if (filesPickerOpen) {
      onRefreshModels().catch(() => {});
    }
  }, [filesPickerOpen, onRefreshModels]);

  const statusText = (() => {
    if (llmStatus === 'importing') return 'Copying .gguf to app storage…';
    if (llmStatus === 'initializing') return `Initializing llama.rn · n_ctx 1024 · GPU ${settings.gpuLayers}…`;
    if (llmStatus === 'loaded') return `Loaded · Offline · n_ctx 1024 · GPU ${settings.gpuLayers}`;
    if (llmStatus === 'background_unloaded') return 'Unloaded in background (RAM protected)';
    if (llmStatus === 'error') return 'Initialization failed';
    return activeModel.fileUri ? 'On disk · Unloaded' : 'No models imported yet — Import .gguf';
  })();

  const statusDotColor =
    llmStatus === 'loaded'
      ? COLORS.liveDot
      : llmStatus === 'initializing' || llmStatus === 'importing'
        ? COLORS.accentLight
        : llmStatus === 'error'
          ? COLORS.danger
          : COLORS.textSubtle;

  const isBusy = llmStatus === 'importing' || llmStatus === 'initializing';

  const handleImportPress = async () => {
    setTestResult(null);
    await onImportGguf();
    setFilesPickerOpen(false);
  };

  const handleTestPress = async () => {
    setTestingModel(true);
    setTestResult(null);
    try {
      const res = await onTestModel();
      setTestResult(res);
    } finally {
      setTestingModel(false);
    }
  };

  const handleBenchmarkPress = async () => {
    if (!onBenchmarkModel) return;
    setBenchmarking(true);
    setBenchmarkResult(null);
    try {
      const res = await onBenchmarkModel();
      setBenchmarkResult(res);
    } finally {
      setBenchmarking(false);
    }
  };

  const handleToggleSlot = (slotId: string) => {
    onUpdateSettings({
      checkInSlots: toggleCheckInSlot(settings.checkInSlots, slotId),
    });
  };

  const handleRemoveSlot = (slotId: string) => {
    onUpdateSettings({
      checkInSlots: removeCheckInSlot(settings.checkInSlots, slotId),
    });
  };

  const handleAddTimeSubmit = () => {
    const result = addCheckInSlot(settings.checkInSlots, newTimeValue);
    if (result.error) {
      setTimeError(result.error);
      return;
    }
    onUpdateSettings({ checkInSlots: result.slots });
    setTimeError(null);
    setAddingTime(false);
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={[styles.header, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <KoraStarBadge size="md" variant="star" />
          <Text style={styles.title}>Agent Brain</Text>
        </View>

        {/* 1. Honest Local Model Card */}
        <View style={styles.card}>
          <View style={styles.modelTopRow}>
            <View style={styles.modelMeta}>
              <Text style={styles.fieldLabel}>Selected Model</Text>
              <Text style={styles.modelName} numberOfLines={1}>
                {activeModel.fileUri ? activeModel.name : 'No model imported'}
              </Text>
            </View>
            <Text style={styles.modelSize}>~{activeModel.sizeMb} MB</Text>
          </View>

          <View style={styles.statusRow}>
            {isBusy ? (
              <ActivityIndicator size="small" color={COLORS.emerald} />
            ) : (
              <View style={[styles.statusDot, { backgroundColor: statusDotColor }]} />
            )}
            <Text style={[styles.statusLabel, { color: statusDotColor }]} numberOfLines={2}>
              {statusText}
            </Text>
          </View>

          {llmStatus === 'error' && llmError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorBoxText}>{llmError}</Text>
            </View>
          )}

          {/* Reactive RAM meter */}
          <View style={styles.ramWrap}>
            <View style={styles.ramLabelRow}>
              <Text style={styles.ramValue}>
                Est. {activeModel.ramUsedGb.toFixed(1)} GB / {activeModel.ramTotalGb.toFixed(1)} GB iPhone 11 RAM
              </Text>
              <Text style={[styles.ramPressure, { color: ramColor }]}>
                {ramPressure.percent}% · {ramPressure.label}
              </Text>
            </View>
            <View style={styles.ramTrack}>
              <View
                style={[
                  styles.ramFill,
                  { width: `${ramPressure.percent}%`, backgroundColor: ramColor },
                ]}
              />
            </View>
            {activeModel.ramWarning && (
              <Text style={styles.ramWarningText}>{activeModel.ramWarning}</Text>
            )}
          </View>

          {/* Context Length (n_ctx) Presets */}
          <View style={styles.gpuRow}>
            <Text style={styles.gpuLabel}>Context (n_ctx)</Text>
            <View style={styles.gpuPills}>
              {CONTEXT_LENGTH_PRESETS.map((preset) => {
                const selected = (settings.contextLength ?? 1024) === preset.value;
                return (
                  <Pressable
                    key={preset.value}
                    onPress={() => onUpdateSettings({ contextLength: preset.value })}
                    style={[
                      styles.gpuPill,
                      selected && styles.gpuPillActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.gpuPillText,
                        selected && styles.gpuPillTextActive,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* A13 Safe GPU Layer Tuning */}
          <View style={styles.gpuRow}>
            <Text style={styles.gpuLabel}>Metal GPU layers</Text>
            <View style={styles.gpuPills}>
              {GPU_LAYER_PRESETS.map((preset) => {
                const selected = settings.gpuLayers === preset.value;
                return (
                  <Pressable
                    key={preset.value}
                    onPress={() => onUpdateSettings({ gpuLayers: preset.value })}
                    style={[
                      styles.gpuPill,
                      selected && styles.gpuPillActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.gpuPillText,
                        selected && styles.gpuPillTextActive,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Primary Controls: Import / Test / Retry / Unload */}
          <View style={styles.modelActionsRow}>
            <Pressable
              disabled={isBusy}
              onPress={() => setFilesPickerOpen((open) => !open)}
              style={({ pressed }) => [
                styles.importBtn,
                styles.flex1,
                isBusy && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <FolderOpen size={14} color={COLORS.textPrimary} strokeWidth={1.85} />
              <Text style={styles.importBtnText}>Models</Text>
            </Pressable>

            {llmStatus === 'loaded' ? (
              <>
                <Pressable
                  disabled={testingModel}
                  onPress={handleTestPress}
                  style={({ pressed }) => [
                    styles.testBtn,
                    styles.flex1,
                    pressed && styles.pressed,
                  ]}
                >
                  {testingModel ? (
                    <ActivityIndicator size="small" color={COLORS.bg} />
                  ) : (
                    <>
                      <Zap size={13} color={COLORS.bg} strokeWidth={2.25} />
                      <Text style={styles.testBtnText}>Test</Text>
                    </>
                  )}
                </Pressable>
                {onBenchmarkModel && (
                  <Pressable
                    disabled={benchmarking}
                    onPress={handleBenchmarkPress}
                    style={({ pressed }) => [styles.unloadBtn, pressed && styles.pressed]}
                  >
                    {benchmarking ? (
                      <ActivityIndicator size="small" color={COLORS.emerald} />
                    ) : (
                      <Text style={[styles.unloadBtnText, { color: COLORS.emerald }]}>Bench</Text>
                    )}
                  </Pressable>
                )}
                <Pressable
                  onPress={() => {
                    setTestResult(null);
                    setBenchmarkResult(null);
                    onUnloadModel();
                  }}
                  style={({ pressed }) => [styles.unloadBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.unloadBtnText}>Unload</Text>
                </Pressable>
              </>
            ) : activeModel.fileUri ? (
              <Pressable
                disabled={isBusy}
                onPress={onRetryInitModel}
                style={({ pressed }) => [
                  styles.retryBtn,
                  styles.flex1,
                  isBusy && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <RotateCcw size={13} color={COLORS.emerald} strokeWidth={2.1} />
                <Text style={styles.retryBtnText}>
                  {llmStatus === 'error' ? 'Retry Init' : 'Load Model'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {testResult && (
            <View
              style={[
                styles.testResultBox,
                testResult.ok ? styles.testOk : styles.testErr,
              ]}
            >
              {testResult.ok ? (
                <>
                  <Text style={styles.testMetric}>
                    {testResult.latencyMs} ms
                    {testResult.tokensPerSecond ? ` · ${testResult.tokensPerSecond} tok/s` : ''}
                  </Text>
                  <Text style={styles.testReply} numberOfLines={2}>
                    &ldquo;{testResult.reply}&rdquo;
                  </Text>
                </>
              ) : (
                <Text style={styles.errorBoxText}>{testResult.error}</Text>
              )}
            </View>
          )}

          {benchmarkResult && (
            <View
              style={[
                styles.testResultBox,
                benchmarkResult.ok ? styles.testOk : styles.testErr,
              ]}
            >
              {benchmarkResult.ok ? (
                <Text style={styles.testMetric}>
                  Init {benchmarkResult.initMs ?? '—'} ms · TTFT {benchmarkResult.firstTokenMs} ms ·{' '}
                  {benchmarkResult.tokensPerSecond ?? '—'} tok/s · ~{benchmarkResult.estimatedRamGb.toFixed(1)} GB · n_ctx {benchmarkResult.contextLength}
                </Text>
              ) : (
                <Text style={styles.errorBoxText}>{benchmarkResult.error}</Text>
              )}
            </View>
          )}

          {filesPickerOpen && (
            <View style={styles.pickerPanel}>
              <Text style={styles.pickerHeader}>On My iPhone · Imported Models</Text>
              {availableModels.length === 0 ? (
                <Text style={styles.emptyModelsText}>
                  No models imported yet — Import .gguf
                </Text>
              ) : (
                availableModels.map((model) => {
                  const selected =
                    (model.fileUri && model.fileUri === activeModel.fileUri) ||
                    (!model.fileUri && model.id === activeModel.id && !activeModel.fileUri);
                  const itemPressure = getRamPressure(model.ramUsedGb, model.ramTotalGb);
                  const itemColor = RAM_COLORS[itemPressure.level];
                  const isOnDisk = Boolean(model.fileUri);
                  return (
                    <Pressable
                      key={model.fileUri ?? model.id}
                      onPress={() => {
                        setTestResult(null);
                        onSelectLocalModel(model);
                        setFilesPickerOpen(false);
                      }}
                      style={styles.modelOptionRow}
                    >
                      <View style={styles.modelOptionInfo}>
                        <Text style={styles.modelOptionName} numberOfLines={1}>
                          {model.name}
                        </Text>
                        <Text style={styles.modelOptionMeta}>
                          {isOnDisk ? 'On disk' : 'Not imported'} · ~{model.sizeMb} MB ·{' '}
                          <Text style={{ color: itemColor }}>{itemPressure.label}</Text>
                        </Text>
                      </View>
                      {selected && (
                        <Check size={14} color={COLORS.emerald} strokeWidth={2.5} />
                      )}
                    </Pressable>
                  );
                })
              )}

              <Pressable
                onPress={handleImportPress}
                disabled={isBusy}
                style={({ pressed }) => [styles.browseBtn, pressed && styles.pressed]}
              >
                <Text style={styles.browseBtnText}>Import .GGUF from Files app…</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* 2. Interactive Voice Loop Card */}
        <View style={styles.groupedCard}>
          <View style={styles.voiceSection}>
            <View style={styles.voiceLabelRow}>
              <Text style={styles.voiceLabel}>Offline Voice</Text>
              <Text style={[styles.voiceSubLabel, kokoroReady && { color: COLORS.emerald }]}>
                {kokoroReady ? 'Kokoro Ready' : 'iOS Fallback Active'}
              </Text>
            </View>
            <Pressable
              onPress={() => setVoiceSheetOpen(true)}
              style={({ pressed }) => [styles.dropdownBtn, pressed && styles.pressed]}
            >
              <Text style={styles.dropdownText} numberOfLines={1}>
                {selectedVoice?.label ?? 'CoCo Heart — Kokoro Neural'}
              </Text>
              <ChevronDown size={16} color={COLORS.textSubtle} strokeWidth={1.85} />
            </Pressable>
            {!kokoroReady && (
              <Text style={styles.kokoroHint}>{kokoroReason}</Text>
            )}
          </View>

          <View style={styles.divider} />

          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Continuous hands-free conversation</Text>
            <Switch
              value={settings.continuousHandsFree}
              onValueChange={(val) => onUpdateSettings({ continuousHandsFree: val })}
              trackColor={{ false: COLORS.border, true: COLORS.emerald }}
              thumbColor={COLORS.textPrimary}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Auto-interrupt when I speak</Text>
            <Switch
              value={settings.fullDuplexBargeIn}
              onValueChange={(val) => onUpdateSettings({ fullDuplexBargeIn: val })}
              trackColor={{ false: COLORS.border, true: COLORS.emerald }}
              thumbColor={COLORS.textPrimary}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.sliderSection}>
            <View style={styles.sliderHeader}>
              <Text style={styles.toggleLabel}>Speech Speed</Text>
              <Text style={styles.sliderValue}>
                {settings.speechSpeed.toFixed(2).replace(/\.00$/, '.0')}×
              </Text>
            </View>
            <Slider
              minimumValue={0.75}
              maximumValue={1.5}
              step={0.05}
              value={settings.speechSpeed}
              onValueChange={(val) =>
                onUpdateSettings({ speechSpeed: Number(val.toFixed(2)) })
              }
              minimumTrackTintColor={COLORS.emerald}
              maximumTrackTintColor={COLORS.border}
              thumbTintColor={COLORS.textPrimary}
              style={styles.slider}
            />
            <View style={styles.sliderTicks}>
              <Text style={styles.tickText}>0.75×</Text>
              <Text style={styles.tickText}>1.0×</Text>
              <Text style={styles.tickText}>1.5×</Text>
            </View>
          </View>
        </View>

        {/* 3. Proactive Check-In Schedule */}
        <View style={styles.groupedCard}>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Ask me about upcoming exams daily</Text>
            <Switch
              value={settings.proactiveNudges}
              onValueChange={(val) => onUpdateSettings({ proactiveNudges: val })}
              trackColor={{ false: COLORS.border, true: COLORS.emerald }}
              thumbColor={COLORS.textPrimary}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.scheduleSection}>
            <Text style={styles.scheduleHint}>Voice nudge times</Text>
            <View
              style={[
                styles.slotsWrap,
                !settings.proactiveNudges && styles.slotsDisabled,
              ]}
            >
              {settings.checkInSlots.map((slot) => (
                <View
                  key={slot.id}
                  style={[
                    styles.slotPill,
                    slot.enabled ? styles.slotEnabled : styles.slotDisabled,
                  ]}
                >
                  <Pressable
                    disabled={!settings.proactiveNudges}
                    onPress={() => handleToggleSlot(slot.id)}
                    style={styles.slotLabelBtn}
                  >
                    <Text
                      style={[
                        styles.slotText,
                        slot.enabled ? styles.slotTextEnabled : styles.slotTextDisabled,
                      ]}
                    >
                      {slot.timeLabel}
                    </Text>
                  </Pressable>
                  {slot.isCustom && (
                    <Pressable
                      disabled={!settings.proactiveNudges}
                      onPress={() => handleRemoveSlot(slot.id)}
                      accessibilityLabel={`Remove ${slot.timeLabel} voice nudge`}
                      style={styles.slotRemoveBtn}
                    >
                      <X
                        size={12}
                        color={slot.enabled ? COLORS.emerald : COLORS.textSubtle}
                        strokeWidth={2.25}
                      />
                    </Pressable>
                  )}
                </View>
              ))}

              <Pressable
                disabled={!settings.proactiveNudges}
                onPress={() => {
                  setAddingTime((open) => !open);
                  setTimeError(null);
                }}
                style={styles.addSlotBtn}
              >
                <Plus size={12} color={COLORS.textSecondary} strokeWidth={2.25} />
                <Text style={styles.addSlotText}>Add</Text>
              </Pressable>
            </View>

            {addingTime && settings.proactiveNudges && (
              <View style={styles.addTimeRow}>
                <TextInput
                  value={newTimeValue}
                  onChangeText={(text) => {
                    setNewTimeValue(text);
                    if (timeError) setTimeError(null);
                  }}
                  placeholder="HH:MM (24h)"
                  placeholderTextColor={COLORS.textSubtle}
                  keyboardType="numbers-and-punctuation"
                  style={styles.timeInput}
                />
                <Pressable onPress={handleAddTimeSubmit} style={styles.saveTimeBtn}>
                  <Text style={styles.saveTimeText}>Save</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setAddingTime(false);
                    setTimeError(null);
                  }}
                  style={styles.cancelTimeBtn}
                >
                  <X size={16} color={COLORS.textMuted} strokeWidth={2} />
                </Pressable>
              </View>
            )}

            {timeError && <Text style={styles.errorText}>{timeError}</Text>}
          </View>
        </View>

        {/* 4. Low-Power / Thermal Guard & Data Ownership Backup */}
        <View style={styles.groupedCard}>
          {onToggleLowPower && (
            <>
              <View style={styles.toggleRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.toggleLabel}>Low-Power / Thermal Guard</Text>
                  <Text style={styles.kokoroHint}>
                    {lowPowerMode
                      ? 'Active: GPU 0 recommended, reduced orb rate.'
                      : 'Balanced A13 profile: GPU 16, 60fps orb.'}
                  </Text>
                </View>
                <Switch
                  value={lowPowerMode}
                  onValueChange={onToggleLowPower}
                  trackColor={{ false: COLORS.border, true: COLORS.emerald }}
                  thumbColor={COLORS.textPrimary}
                />
              </View>
              <View style={styles.divider} />
            </>
          )}

          {(onExportBackup || onImportBackup) && (
            <View style={styles.scheduleSection}>
              <Text style={styles.scheduleHint}>Backup &amp; Restore (Files app)</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                {onExportBackup && (
                  <>
                    <Pressable
                      onPress={() => onExportBackup('json')}
                      style={({ pressed }) => [styles.importBtn, styles.flex1, pressed && styles.pressed]}
                    >
                      <Text style={styles.importBtnText}>Export JSON</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => onExportBackup('md')}
                      style={({ pressed }) => [styles.importBtn, styles.flex1, pressed && styles.pressed]}
                    >
                      <Text style={styles.importBtnText}>Export MD</Text>
                    </Pressable>
                  </>
                )}
                {onImportBackup && (
                  <Pressable
                    onPress={async () => {
                      const res = await onImportBackup();
                      if (res.message) setRestoreMessage({ ok: res.ok, text: res.message });
                    }}
                    style={({ pressed }) => [styles.importBtn, styles.flex1, pressed && styles.pressed]}
                  >
                    <Text style={[styles.importBtnText, { color: COLORS.emeraldLight }]}>
                      Restore
                    </Text>
                  </Pressable>
                )}
              </View>
              {restoreMessage && (
                <Text
                  style={[
                    styles.kokoroHint,
                    { color: restoreMessage.ok ? COLORS.liveDot : COLORS.danger, marginTop: 6 },
                  ]}
                >
                  {restoreMessage.text}
                </Text>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Offline Voice Bottom Sheet Modal */}
      <Modal
        visible={voiceSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          onStopVoicePreview();
          setVoiceSheetOpen(false);
        }}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            onStopVoicePreview();
            setVoiceSheetOpen(false);
          }}
        >
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetGrabber} />
            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.sheetTitle}>Offline Voice</Text>
                <Text style={styles.sheetSubtitle}>
                  {kokoroReady
                    ? 'Kokoro neural voices ready · tap play to sample'
                    : 'Kokoro presets (iOS offline fallback active)'}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  onStopVoicePreview();
                  setVoiceSheetOpen(false);
                }}
                style={styles.sheetCloseBtn}
              >
                <X size={16} color={COLORS.textMuted} strokeWidth={2} />
              </Pressable>
            </View>

            <ScrollView style={styles.voiceScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.voiceList}>
                {availableVoices.map((voice) => {
                  const isSelected = voice.id === settings.selectedVoiceId;
                  const isPreviewing = previewingVoiceId === voice.id;
                  return (
                    <View
                      key={voice.id}
                      style={[
                        styles.voiceOption,
                        isSelected && styles.voiceOptionSelected,
                      ]}
                    >
                      <Pressable
                        onPress={() => onUpdateSettings({ selectedVoiceId: voice.id })}
                        style={styles.voiceOptionMain}
                      >
                        <View style={styles.voiceOptionInfo}>
                          <Text style={styles.voiceOptionName}>{voice.name}</Text>
                          <Text style={styles.voiceOptionMeta}>
                            {isPreviewing
                              ? 'Playing sample…'
                              : voice.engine === 'kokoro'
                                ? kokoroReady
                                  ? 'Kokoro Neural'
                                  : 'Kokoro Preset · iOS Fallback'
                                : 'iOS On-Device'}
                          </Text>
                        </View>
                        {isSelected && (
                          <Check size={16} color={COLORS.emerald} strokeWidth={2.4} />
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => onPreviewVoice(voice)}
                        style={[
                          styles.previewBtn,
                          isPreviewing && styles.previewBtnActive,
                        ]}
                      >
                        {isPreviewing ? (
                          <Volume2 size={16} color={COLORS.emerald} strokeWidth={2} />
                        ) : (
                          <Play size={14} color={COLORS.textSecondary} strokeWidth={2} />
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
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
    paddingBottom: 24,
    gap: 10,
  },
  header: {
    marginBottom: 2,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  modelTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  modelMeta: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSubtle,
  },
  modelName: {
    marginTop: 2,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  modelSize: {
    fontSize: 11,
    color: COLORS.textMuted,
    paddingTop: 2,
  },
  statusRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusLabel: {
    fontSize: 11,
    flex: 1,
  },
  errorBox: {
    marginTop: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
    backgroundColor: 'rgba(239,68,68,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  errorBoxText: {
    fontSize: 11,
    color: COLORS.danger,
  },
  ramWrap: {
    marginTop: 10,
  },
  ramLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 6,
  },
  ramValue: {
    fontSize: 10.5,
    color: COLORS.textSecondary,
  },
  ramPressure: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  ramTrack: {
    height: 6,
    width: '100%',
    borderRadius: 999,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
  },
  ramFill: {
    height: '100%',
    borderRadius: 999,
  },
  ramWarningText: {
    marginTop: 5,
    fontSize: 10,
    color: COLORS.coolWarn,
  },
  emptyModelsText: {
    fontSize: 11.5,
    color: COLORS.textSubtle,
    paddingVertical: 10,
    textAlign: 'center',
  },
  gpuRow: {
    marginTop: 10,
    gap: 6,
  },
  gpuLabel: {
    fontSize: 10.5,
    color: COLORS.textSubtle,
  },
  gpuPills: {
    flexDirection: 'row',
    gap: 6,
  },
  gpuPill: {
    flex: 1,
    minHeight: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpuPillActive: {
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  gpuPillText: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  gpuPillTextActive: {
    color: COLORS.emerald,
    fontWeight: '600',
  },
  modelActionsRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  importBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 10,
  },
  importBtnText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  retryBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.12)',
    paddingHorizontal: 10,
  },
  retryBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.emerald,
  },
  testBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 12,
    backgroundColor: COLORS.emerald,
    paddingHorizontal: 10,
  },
  testBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.bg,
  },
  unloadBtn: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unloadBtnText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  disabled: {
    opacity: 0.45,
  },
  testResultBox: {
    marginTop: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  testOk: {
    borderColor: 'rgba(16,185,129,0.35)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  testErr: {
    borderColor: 'rgba(239,68,68,0.35)',
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  testMetric: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.emerald,
  },
  testReply: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
  },
  pickerPanel: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 8,
  },
  pickerHeader: {
    fontSize: 11,
    color: COLORS.textSubtle,
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  modelOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modelOptionInfo: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  modelOptionName: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  modelOptionMeta: {
    marginTop: 2,
    fontSize: 10.5,
    color: COLORS.textSubtle,
  },
  browseBtn: {
    marginTop: 6,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browseBtnText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  groupedCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  voiceSection: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  voiceLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  voiceLabel: {
    fontSize: 11.5,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  voiceSubLabel: {
    fontSize: 10.5,
    color: COLORS.textSubtle,
  },
  kokoroHint: {
    marginTop: 6,
    fontSize: 10.5,
    color: COLORS.textSubtle,
  },
  dropdownBtn: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dropdownText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  toggleRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toggleLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  sliderSection: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sliderValue: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.emerald,
  },
  slider: {
    width: '100%',
    height: 32,
  },
  sliderTicks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tickText: {
    fontSize: 10,
    color: COLORS.textSubtle,
  },
  scheduleSection: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  scheduleHint: {
    fontSize: 11,
    color: COLORS.textSubtle,
    marginBottom: 8,
  },
  slotsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  slotsDisabled: {
    opacity: 0.45,
  },
  slotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
  },
  slotEnabled: {
    borderColor: 'rgba(16,185,129,0.45)',
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  slotDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  slotLabelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  slotRemoveBtn: {
    paddingRight: 8,
    paddingLeft: 2,
    paddingVertical: 5,
  },
  slotText: {
    fontSize: 11,
    fontWeight: '500',
  },
  slotTextEnabled: {
    color: COLORS.emerald,
  },
  slotTextDisabled: {
    color: COLORS.textSubtle,
  },
  addSlotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  addSlotText: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  addTimeRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeInput: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  saveTimeBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: COLORS.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveTimeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.bg,
  },
  cancelTimeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    marginTop: 6,
    fontSize: 11,
    color: COLORS.coolWarn,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '72%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sheetGrabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#2A2A2A',
    marginBottom: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sheetSubtitle: {
    marginTop: 2,
    fontSize: 11.5,
    color: COLORS.textSubtle,
  },
  sheetCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceScroll: {
    maxHeight: 340,
  },
  voiceList: {
    gap: 8,
  },
  voiceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  voiceOptionSelected: {
    borderColor: 'rgba(16,185,129,0.45)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  voiceOptionMain: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  voiceOptionInfo: {
    flex: 1,
    minWidth: 0,
  },
  voiceOptionName: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  voiceOptionMeta: {
    fontSize: 11,
    color: COLORS.textSubtle,
  },
  previewBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBtnActive: {
    borderColor: 'rgba(16,185,129,0.6)',
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
