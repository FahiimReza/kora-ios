export type AgentVoiceState =
  | 'idle'
  | 'listening'
  | 'settling'
  | 'thinking'
  | 'speaking'
  | 'cooldown'
  | 'paused'
  | 'ended';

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
  completed?: boolean;
  completedAt?: string;
}

export type GoalStatus = 'active' | 'completed' | 'paused';

export interface GoalItem {
  id: string;
  title: string;
  targetLabel: string;
  status: GoalStatus;
  createdAt: number;
  updatedAt: number;
}

export type ReminderStatus = 'scheduled' | 'fired' | 'cancelled';

export type RepeatRule = 'none' | 'daily' | 'weekdays' | 'weekly';

export interface ReminderItem {
  id: string;
  timeLabel: string;
  message: string;
  status: ReminderStatus;
  notificationId?: string | null;
  repeatRule?: RepeatRule;
  createdAt: number;
  firedAt?: number | null;
}

export interface StudyNote {
  id: string;
  taskId?: string | null;
  title: string;
  content: string;
  createdAt: number;
}

export interface QuizQuestionItem {
  label: string;
  question: string;
  keywords: string[];
  fromNote?: boolean;
}

export interface ActiveQuizState {
  topic: string;
  currentIndex: number;
  totalQuestions: number;
  score: number;
  weakTopics: string[];
  awaitingAnswer: boolean;
  currentQuestion: string;
  currentAnswerKeywords: string[];
  questions?: QuizQuestionItem[];
}

export interface FocusTimerState {
  id: string;
  label: string;
  durationMinutes: number;
  startedAt: number;
  endsAt: number;
  notificationId?: string | null;
  active: boolean;
}

export interface UndoSnapshot {
  id: string;
  label: string;
  timestamp: number;
  memories: MemoryItem[];
  goals: GoalItem[];
  reminders: ReminderItem[];
  notes: StudyNote[];
  spokenTimeline: SpokenLogEntry[];
  tracking: TrackingContext;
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
  ramWarning?: string;
  recommendedGpuLayers?: number;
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
  contextLength: number;
}

export type AgentAction =
  | {
      action: 'log_activity';
      summary: string;
      activity?: string;
    }
  | {
      action: 'create_task';
      title: string;
      category?: 'exam' | 'task' | 'routine';
      countdown?: string;
      durationMinutes?: number;
      priority?: 'high' | 'medium' | 'low';
    }
  | {
      action: 'add_task';
      title: string;
      category?: 'exam' | 'task' | 'routine';
      countdown?: string;
      durationMinutes?: number;
      priority?: 'high' | 'medium' | 'low';
    }
  | {
      action: 'update_task';
      id?: string;
      query?: string;
      title?: string;
      countdown?: string;
      dueLabel?: string;
      durationMinutes?: number;
    }
  | {
      action: 'complete_task';
      id?: string;
      query?: string;
    }
  | {
      action: 'delete_task';
      id?: string;
      query?: string;
    }
  | {
      action: 'set_goal';
      title: string;
      targetLabel?: string;
    }
  | {
      action: 'update_goal';
      id?: string;
      query?: string;
      title?: string;
      targetLabel?: string;
      status?: GoalStatus;
    }
  | {
      action: 'set_reminder';
      time: string;
      message?: string;
      repeatRule?: RepeatRule;
    }
  | {
      action: 'add_note';
      taskQuery?: string;
      title?: string;
      content: string;
    }
  | {
      action: 'cancel_reminder';
      id?: string;
      query?: string;
      time?: string;
    }
  | {
      action: 'query_tasks';
      scope?: 'all' | 'tasks' | 'goals' | 'reminders';
    };

export interface PendingConfirmation {
  id: string;
  kind: 'delete_task' | 'cancel_reminder' | 'ambiguous_task_match';
  targetId: string;
  targetLabel: string;
  prompt: string;
  intendedAction: AgentAction;
  createdAt: number;
}

export interface AgentStore {
  voiceState: AgentVoiceState;
  messages: TranscriptMessage[];
  tracking: TrackingContext;
  memories: MemoryItem[];
  goals: GoalItem[];
  reminders: ReminderItem[];
  notes: StudyNote[];
  spokenTimeline: SpokenLogEntry[];
  dayBlocks: DayBlock[];
  settings: EngineSettings;
  nudgeCursor: number;
  pendingConfirmation: PendingConfirmation | null;
  activeQuiz: ActiveQuizState | null;
  focusTimer: FocusTimerState | null;
  lowPowerMode: boolean;
}

export interface ParsedLlmResponse {
  reply: string;
  action: AgentAction | null;
  actions: AgentAction[];
  hadMalformedJson?: boolean;
}

export interface ProcessReplyResult {
  nextState: AgentStore;
  agentReply: string;
  action: AgentAction | null;
  didMutateMemory: boolean;
  pendingConfirmation?: PendingConfirmation | null;
  scheduledReminder?: ReminderItem | null;
  cancelledReminderId?: string | null;
}

export interface FuzzyMatchResult<T> {
  item: T;
  score: number;
  confidence: 'high' | 'medium' | 'low';
}

export interface BenchmarkResult {
  ok: boolean;
  modelName: string;
  initMs: number | null;
  firstTokenMs: number;
  totalMs: number;
  tokensPredicted: number | null;
  tokensPerSecond: number | null;
  estimatedRamGb: number;
  contextLength: number;
  error?: string;
}
