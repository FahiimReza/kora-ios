export type AgentVoiceState = 'idle' | 'listening' | 'speaking' | 'thinking' | 'paused' | 'ended';

export type NavTab = 'agent' | 'memory' | 'engine';

export type LlmRuntimeStatus =
  | 'unloaded'
  | 'importing'
  | 'initializing'
  | 'loaded'
  | 'background_unloaded'
  | 'error';

export type TtsEngineKind = 'kokoro' | 'ios_speech';

export interface TranscriptMessage {
  id: string;
  speaker: 'agent' | 'user';
  text: string;
  timestamp: string;
}

export interface MemoryItem {
  id: string;
  title: string;
  category: 'exam' | 'task' | 'routine';
  dueLabel: string;
  countdownLabel: string;
  heardAtLabel: string;
  contextNote: string;
  durationMinutes: number;
  priority: 'high' | 'medium' | 'low';
}

export interface SpokenLogEntry {
  id: string;
  timeLabel: string;
  summary: string;
}

export interface DayBlock {
  id: string;
  timeLabel: string;
  title: string;
  detail: string;
  status: 'active' | 'next' | 'later';
}

export interface TrackingContext {
  activity: string;
  nextNudge: string;
  activeItemId: string | null;
}

export interface LocalModelOption {
  id: string;
  name: string;
  quantization: string;
  sizeMb: number;
  contextLength: number;
  ramUsedGb: number;
  ramTotalGb: number;
  statusLabel: string;
  fileUri?: string;
  isCatalogPreset?: boolean;
}

export type RamPressureLevel = 'optimal' | 'elevated' | 'tight';

export interface VoiceProfile {
  id: string;
  name: string;
  label: string;
  sampleLine: string;
  pitch: number;
  engine: TtsEngineKind;
  identifier?: string;
  language?: string;
  kokoroVoiceId?: string;
}

export interface CheckInSlot {
  id: string;
  timeLabel: string;
  enabled: boolean;
  isCustom?: boolean;
}

export interface EngineSettings {
  activeModel: LocalModelOption;
  selectedVoiceId: string;
  continuousHandsFree: boolean;
  fullDuplexBargeIn: boolean;
  speechSpeed: number;
  proactiveNudges: boolean;
  checkInSlots: CheckInSlot[];
  speakerMuted: boolean;
  gpuLayers: number;
}

export interface AgentStore {
  voiceState: AgentVoiceState;
  messages: TranscriptMessage[];
  tracking: TrackingContext;
  memories: MemoryItem[];
  spokenTimeline: SpokenLogEntry[];
  dayBlocks: DayBlock[];
  settings: EngineSettings;
  nudgeCursor: number;
}

export type AgentAction =
  | {
      action: 'log_activity';
      summary: string;
      activity?: string;
    }
  | {
      action: 'add_task';
      title: string;
      category?: 'exam' | 'task' | 'routine';
      countdown?: string;
      durationMinutes?: number;
    }
  | {
      action: 'set_reminder';
      time: string;
      message?: string;
    };

export interface ParsedLlmResponse {
  reply: string;
  action: AgentAction | null;
  hadMalformedJson?: boolean;
}

export interface ProcessReplyResult {
  nextState: AgentStore;
  agentReply: string;
  action: AgentAction | null;
  didMutateMemory: boolean;
}
