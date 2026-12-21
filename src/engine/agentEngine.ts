import type {
  ActiveQuizState,
  AgentAction,
  AgentStore,
  AgentVoiceState,
  CheckInSlot,
  DayBlock,
  FocusTimerState,
  FuzzyMatchResult,
  GoalItem,
  GoalStatus,
  LocalModelOption,
  MemoryItem,
  ParsedLlmResponse,
  PendingConfirmation,
  ProcessReplyResult,
  QuizQuestionItem,
  RamPressureLevel,
  ReminderItem,
  RepeatRule,
  SpokenLogEntry,
  StudyNote,
  TrackingContext,
  TranscriptMessage,
  UndoSnapshot,
  VoiceProfile,
} from './types';

export * from './types';

/**
 * No hardcoded downloadable/selectable model presets.
 * Only real .gguf files imported into app storage are listed at runtime.
 */
export const LOCAL_MODELS: LocalModelOption[] = [];

export function createEmptyModelPlaceholder(): LocalModelOption {
  return {
    id: 'none',
    name: 'No model imported',
    quantization: '—',
    sizeMb: 0,
    contextLength: 1024,
    ramUsedGb: 0,
    ramTotalGb: 4.0,
    statusLabel: 'No models imported yet — Import .gguf',
    fileUri: undefined,
    isCatalogPreset: false,
  };
}

export const KOKORO_VOICE_PRESETS: VoiceProfile[] = [
  {
    id: 'af_heart',
    name: 'CoCo Heart',
    label: 'CoCo Heart — Kokoro Neural',
    sampleLine: "Hey, I'm Kora running offline with Kokoro voice.",
    pitch: 1.0,
    engine: 'kokoro',
    language: 'en-US',
    kokoroVoiceId: 'af_heart',
  },
  {
    id: 'af_bella',
    name: 'CoCo Bella',
    label: 'CoCo Bella — Kokoro Neural',
    sampleLine: 'Ready whenever you are. Everything stays on your iPhone.',
    pitch: 1.02,
    engine: 'kokoro',
    language: 'en-US',
    kokoroVoiceId: 'af_bella',
  },
  {
    id: 'am_adam',
    name: 'CoCo Adam',
    label: 'CoCo Adam — Kokoro Neural',
    sampleLine: 'Your midterm is in two days. Want to do a quick recall block?',
    pitch: 0.96,
    engine: 'kokoro',
    language: 'en-US',
    kokoroVoiceId: 'am_adam',
  },
  {
    id: 'bf_emma',
    name: 'CoCo Emma',
    label: 'CoCo Emma — Kokoro Neural',
    sampleLine: 'Saved locally to SQLite. No cloud required.',
    pitch: 1.0,
    engine: 'kokoro',
    language: 'en-GB',
    kokoroVoiceId: 'bf_emma',
  },
];

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'samantha',
    name: 'Samantha',
    label: 'Samantha — iOS Offline Fallback',
    sampleLine: "Got it. I'll nudge you at 8:30 PM for your midterm review.",
    pitch: 1.0,
    engine: 'ios_speech',
    language: 'en-US',
  },
  {
    id: 'nicky',
    name: 'Nicky',
    label: 'Nicky — iOS Offline Fallback',
    sampleLine: 'Quick check-in—ready to switch from coding to active recall?',
    pitch: 1.04,
    engine: 'ios_speech',
    language: 'en-US',
  },
  {
    id: 'daniel',
    name: 'Daniel',
    label: 'Daniel — iOS Offline Fallback',
    sampleLine: 'Your Computer Security midterm is in two days. Want a 45-minute block?',
    pitch: 0.94,
    engine: 'ios_speech',
    language: 'en-GB',
  },
  {
    id: 'karen',
    name: 'Karen',
    label: 'Karen — iOS Offline Fallback',
    sampleLine: 'Saved to local memory. Everything stays completely offline.',
    pitch: 1.02,
    engine: 'ios_speech',
    language: 'en-AU',
  },
];

export const DEFAULT_CHECK_IN_SLOTS: CheckInSlot[] = [
  { id: 'slot-0900', timeLabel: '09:00 AM', enabled: true, isCustom: false },
  { id: 'slot-1400', timeLabel: '02:00 PM', enabled: true, isCustom: false },
  { id: 'slot-2030', timeLabel: '08:30 PM', enabled: true, isCustom: false },
];

export const QUICK_REPLIES: string[] = [
  'Done coding, ready to review',
  'Push nudge to 9:15 PM',
  'Add OS quiz next week',
  'What should I do next?',
];

export const STORAGE_KEY = 'kora_offline_agent_state_v5';

export const NOISE_FILLER_PATTERNS: RegExp[] = [
  /^(hi|hey|hello|yo|sup|ok|okay|yeah|yep|yup|yes|no|nope|nah|um+|uh+|hmm+|hm+|ah+|oh+|not|im|i'm|the|and|but|so|well|test|testing|mic|kora|cancel|confirm|inform|good|fine)[.!?,\s]*$/i,
  /^(how are you|what's up|whats up|good morning|good afternoon|good evening|good night|thank you|thanks|bye|goodbye|never mind|nevermind|yes,?\s+delete\s+it|keep\s+it|i'?m\s+fine.*|doing\s+well.*)[.!?,\s]*$/i,
];

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'my',
  'your',
  'for',
  'to',
  'of',
  'in',
  'on',
  'at',
  'is',
  'are',
  'it',
  'that',
  'this',
  'already',
  'just',
  'please',
  'delete',
  'remove',
  'cancel',
  'complete',
  'finished',
  'finish',
  'done',
  'task',
  'reminder',
  'goal',
  'with',
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeForMatch(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

export function levenshteinDistance(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

export function findMatchingItems<T>(
  query: string,
  items: T[],
  getText: (item: T) => string
): FuzzyMatchResult<T>[] {
  const normQuery = normalizeText(query);
  const queryTokens = tokenizeForMatch(query);
  if (!normQuery || items.length === 0) return [];

  const results: FuzzyMatchResult<T>[] = [];

  for (const item of items) {
    const rawTarget = getText(item);
    const normTarget = normalizeText(rawTarget);
    if (!normTarget) continue;

    let score = 0;

    if (normTarget === normQuery) {
      score = 1.0;
    } else if (normTarget.includes(normQuery)) {
      score = Math.min(0.95, 0.72 + (normQuery.length / Math.max(normTarget.length, 1)) * 0.2);
    } else {
      const targetTokens = tokenizeForMatch(rawTarget);
      if (queryTokens.length > 0 && targetTokens.length > 0) {
        let tokenHits = 0;
        for (const qt of queryTokens) {
          let bestTokenScore = 0;
          for (const tt of targetTokens) {
            if (tt === qt) {
              bestTokenScore = 1;
              break;
            }
            if (tt.includes(qt) || qt.includes(tt)) {
              bestTokenScore = Math.max(bestTokenScore, 0.8);
              continue;
            }
            const dist = levenshteinDistance(qt, tt);
            const maxLen = Math.max(qt.length, tt.length);
            const sim = maxLen > 0 ? 1 - dist / maxLen : 0;
            if (sim >= 0.7) {
              bestTokenScore = Math.max(bestTokenScore, sim * 0.85);
            }
          }
          tokenHits += bestTokenScore;
        }
        score = tokenHits / queryTokens.length;
      }

      // Whole-string Levenshtein fallback for short typos
      const maxFull = Math.max(normQuery.length, normTarget.length);
      if (maxFull > 0) {
        const fullSim = 1 - levenshteinDistance(normQuery, normTarget) / maxFull;
        score = Math.max(score, fullSim * 0.85);
      }
    }

    if (score >= 0.35) {
      const confidence: FuzzyMatchResult<T>['confidence'] =
        score >= 0.75 ? 'high' : score >= 0.5 ? 'medium' : 'low';
      results.push({ item, score: Number(score.toFixed(3)), confidence });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

export function findMatchingTasksInStore(
  store: AgentStore,
  query: string,
  includeCompleted = false
): FuzzyMatchResult<MemoryItem>[] {
  const pool = includeCompleted ? store.memories : store.memories.filter((m) => !m.completed);
  return findMatchingItems(query, pool, (m) => `${m.title} ${m.contextNote}`);
}

export function findMatchingRemindersInStore(
  store: AgentStore,
  query: string
): FuzzyMatchResult<ReminderItem>[] {
  const pool = store.reminders.filter((r) => r.status === 'scheduled');
  return findMatchingItems(query, pool, (r) => `${r.timeLabel} ${r.message}`);
}

export function detectConfirmationIntent(rawText: string): 'confirm' | 'cancel' | null {
  const lower = rawText.trim().toLowerCase().replace(/[.!?]+$/g, '');
  if (!lower) return null;
  if (
    /^(yes|yeah|yep|yup|sure|confirm|do it|go ahead|delete it|remove it|cancel it|yes,?\s*(?:please|delete it|remove it|cancel it|go ahead|do it))$/.test(
      lower
    )
  ) {
    return 'confirm';
  }
  if (
    /^(no|nope|nah|cancel|stop|never mind|nevermind|keep it|don't|dont|no,?\s*(?:keep it|cancel|thanks))$/.test(
      lower
    )
  ) {
    return 'cancel';
  }
  return null;
}

/**
 * Returns true if the text is a short filler, greeting, or STT fragment
 * that should NOT clutter Today's Spoken Timeline.
 */
export function isTimelineNoise(rawText: string): boolean {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return true;
  if (cleaned.length < 4) return true;

  for (const pattern of NOISE_FILLER_PATTERNS) {
    if (pattern.test(cleaned)) return true;
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 3) {
    return true;
  }

  return false;
}

export function filterNoiseTimelineEntries(entries: SpokenLogEntry[]): SpokenLogEntry[] {
  const seen = new Set<string>();
  const clean: SpokenLogEntry[] = [];
  for (const entry of entries) {
    if (isTimelineNoise(entry.summary)) continue;
    const key = entry.summary.replace(/\s+/g, ' ').trim().toLowerCase();
    // Dedupe identical reminder/activity entries accumulated on the timeline
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(entry);
  }
  return clean;
}

export function isActivityReportWithoutReminderCue(rawText: string): boolean {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return false;
  const hasReminderCue =
    /\b(remind me|reminder|alert me|notify me|ping me|nudge me|push nudge|move nudge|alarm|wake me)\b/.test(
      lower
    );
  if (hasReminderCue) return false;
  const hasFutureClock = /\b(1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(am|pm)\b/.test(lower);
  if (hasFutureClock) return false;

  return (
    /\b(i just started|started studying|started working|started reading|i'm studying|im studying|i am studying|i'm working on|im working on|i finished|i already finished|just finished)\b/.test(
      lower
    ) ||
    (/\b(studying|working|reading|coding|practicing|reviewing)\b/.test(lower) &&
      /\bfor\s+\d+\s*(?:min|mins|minutes|hr|hrs|hour|hours)\b/.test(lower))
  );
}

export function isCasualGreetingOrQuestion(rawText: string): boolean {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return true;

  const hasExplicitActionIntent =
    /\b(add|create|remember|save|log|record|track|remind|push|move|delay|nudge|schedule|set|delete|remove|cancel|complete|finish|finished|done|goal|tasks|reminders|goals|update|rename)\b/.test(
      lower
    );

  if (hasExplicitActionIntent) return false;

  if (isTimelineNoise(rawText)) {
    return true;
  }

  if (
    /^(hi|hey|hello|yo|sup|good\s+(?:morning|afternoon|evening)|how are you|who are you|what are you|thanks|thank you|cool|nice|great|awesome|ok|okay)\b/.test(
      lower
    )
  ) {
    return true;
  }

  if (
    /\b(can you|could you|teach me|explain|what is|what's|why does|how do|how does|help me understand|tell me about)\b/.test(
      lower
    )
  ) {
    return true;
  }

  return false;
}

export function createInitialState(): AgentStore {
  return {
    voiceState: 'idle',
    messages: [
      {
        id: 'm-1',
        speaker: 'agent',
        text: 'Ready when you are. Ask me anything, or say a deadline to save it locally.',
        timestamp: '7:42 PM',
      },
    ],
    tracking: {
      activity: 'Coding',
      nextNudge: '8:30 PM',
      activeItemId: 'mem-midterm',
    },
    memories: [
      {
        id: 'mem-midterm',
        title: 'Computer Security Midterm',
        category: 'exam',
        dueLabel: 'in 2 days',
        countdownLabel: '2d left',
        heardAtLabel: 'Heard at 7:42 PM',
        contextNote: 'You planned to study tonight at 8:30 PM.',
        durationMinutes: 45,
        priority: 'high',
      },
      {
        id: 'mem-algo',
        title: 'Algorithms Problem Set 4',
        category: 'task',
        dueLabel: 'in 3 days',
        countdownLabel: '3d left',
        heardAtLabel: 'From morning check-in',
        contextNote: 'Dynamic programming proofs remaining.',
        durationMinutes: 60,
        priority: 'medium',
      },
      {
        id: 'mem-linalg',
        title: 'Linear Algebra Quiz',
        category: 'exam',
        dueLabel: 'next week',
        countdownLabel: 'Next week',
        heardAtLabel: 'Heard yesterday',
        contextNote: 'Eigenvalues & orthogonality chapters.',
        durationMinutes: 35,
        priority: 'low',
      },
    ],
    goals: [],
    reminders: [],
    notes: [],
    spokenTimeline: [
      {
        id: 'log-1',
        timeLabel: '10:00 AM',
        summary: 'Started coding project',
      },
      {
        id: 'log-2',
        timeLabel: '12:30 PM',
        summary: 'Took a lunch break',
      },
      {
        id: 'log-3',
        timeLabel: '02:00 PM',
        summary: 'Planned evening study block',
      },
    ],
    dayBlocks: [
      {
        id: 'blk-1',
        timeLabel: 'Now',
        title: 'Coding',
        detail: 'Wrapping up parser edge cases before dinner',
        status: 'active',
      },
      {
        id: 'blk-2',
        timeLabel: '8:30 PM',
        title: 'Computer Security Midterm Review',
        detail: '45 min active recall on crypto & access control',
        status: 'next',
      },
      {
        id: 'blk-3',
        timeLabel: '9:30 PM',
        title: 'Decompress & Sleep Prep',
        detail: 'No new problem sets past 9:30 PM',
        status: 'later',
      },
    ],
    settings: {
      activeModel: createEmptyModelPlaceholder(),
      selectedVoiceId: KOKORO_VOICE_PRESETS[0].id,
      continuousHandsFree: true,
      fullDuplexBargeIn: false,
      speechSpeed: 1.0,
      proactiveNudges: true,
      checkInSlots: DEFAULT_CHECK_IN_SLOTS.map((slot) => ({ ...slot })),
      speakerMuted: false,
      gpuLayers: 16,
      contextLength: 1024,
    },
    nudgeCursor: 0,
    pendingConfirmation: null,
    activeQuiz: null,
    focusTimer: null,
    lowPowerMode: false,
  };
}

export const MAX_UNDO_SNAPSHOTS = 5;

export function createUndoSnapshot(state: AgentStore, label: string): UndoSnapshot {
  return {
    id: `undo-${Date.now()}`,
    label,
    timestamp: Date.now(),
    memories: state.memories.map((m) => ({ ...m })),
    goals: state.goals.map((g) => ({ ...g })),
    reminders: state.reminders.map((r) => ({ ...r })),
    notes: state.notes.map((n) => ({ ...n })),
    spokenTimeline: state.spokenTimeline.map((e) => ({ ...e })),
    tracking: { ...state.tracking },
  };
}

export function applyUndoSnapshot(state: AgentStore, snapshot: UndoSnapshot): AgentStore {
  return {
    ...state,
    memories: snapshot.memories.map((m) => ({ ...m })),
    goals: snapshot.goals.map((g) => ({ ...g })),
    reminders: snapshot.reminders.map((r) => ({ ...r })),
    notes: snapshot.notes.map((n) => ({ ...n })),
    spokenTimeline: snapshot.spokenTimeline.map((e) => ({ ...e })),
    tracking: { ...snapshot.tracking },
    pendingConfirmation: null,
  };
}

export function detectRepeatRule(text: string): RepeatRule {
  const lower = text.toLowerCase();
  if (/\b(every\s*day|daily)\b/.test(lower)) return 'daily';
  if (/\b(weekdays?|monday\s+to\s+friday|mon-fri)\b/.test(lower)) return 'weekdays';
  if (/\b(every\s*week|weekly)\b/.test(lower)) return 'weekly';
  return 'none';
}

export function retrieveRelevantNotes(
  query: string,
  notes: StudyNote[],
  maxCount = 2
): StudyNote[] {
  if (!notes || notes.length === 0) return [];
  const matches = findMatchingItems(query, notes, (n) => `${n.title} ${n.content}`);
  return matches.slice(0, maxCount).map((m) => m.item);
}

export function buildDailyBriefing(state: AgentStore): string {
  const openHigh = state.memories
    .filter((m) => !m.completed)
    .sort((a, b) => (a.priority === 'high' ? -1 : b.priority === 'high' ? 1 : 0))
    .slice(0, 2);
  const activeGoals = state.goals.filter((g) => g.status === 'active').slice(0, 2);
  const scheduled = state.reminders.filter((r) => r.status === 'scheduled').slice(0, 2);

  const parts: string[] = [];
  if (openHigh.length > 0) {
    parts.push(
      `Top focus: ${openHigh.map((t) => `${t.title} (${t.countdownLabel})`).join(', ')}.`
    );
  } else {
    parts.push('No open urgent tasks right now.');
  }
  if (activeGoals.length > 0) {
    parts.push(`Active goals: ${activeGoals.map((g) => g.title).join(', ')}.`);
  }
  if (scheduled.length > 0) {
    parts.push(
      `Reminders: ${scheduled.map((r) => `${r.timeLabel} ${r.message}`).join(', ')}.`
    );
  }
  return parts.join(' ');
}

const QUIZ_BANK: Array<{ topicMatch: RegExp; q: string; keywords: string[]; label: string }> = [
  {
    topicMatch: /security|crypto|kerberos|access/i,
    label: 'Kerberos tickets',
    q: 'In Kerberos, what is the role of the Ticket Granting Ticket (TGT)?',
    keywords: ['authenticate', 'kdc', 'tgs', 'service ticket', 'token'],
  },
  {
    topicMatch: /security|crypto|kerberos|access/i,
    label: 'Asymmetric crypto',
    q: 'In public-key encryption, which key is used to verify a digital signature?',
    keywords: ['public', 'public key', 'sender'],
  },
  {
    topicMatch: /algo|algorithm|dp|dynamic/i,
    label: 'Dynamic programming',
    q: 'What two properties must a problem have for dynamic programming to apply?',
    keywords: ['optimal substructure', 'overlapping', 'subproblem'],
  },
  {
    topicMatch: /linear|algebra|eigen/i,
    label: 'Eigenvalues',
    q: 'For an eigenvector v and eigenvalue lambda of matrix A, what equation holds?',
    keywords: ['av', 'lambda', 'scalar', 'equal'],
  },
];

export function buildQuestionsFromNotes(
  notes: StudyNote[],
  topic: string
): QuizQuestionItem[] {
  if (!notes || notes.length === 0) return [];
  const matching = retrieveRelevantNotes(topic, notes, 3);
  const source = matching.length > 0 ? matching : notes.slice(0, 2);

  return source
    .filter((note) => note.content.trim().length >= 6)
    .map((note) => {
      const keywords = tokenizeForMatch(note.content).slice(0, 5);
      return {
        label: note.title,
        question: `From your note "${note.title}", what key points should you remember?`,
        keywords: keywords.length > 0 ? keywords : [note.title.toLowerCase()],
        fromNote: true,
      };
    });
}

export function startQuizSession(state: AgentStore, topic: string): {
  nextState: AgentStore;
  reply: string;
} {
  const noteQuestions = buildQuestionsFromNotes(state.notes ?? [], topic);
  const staticPool: QuizQuestionItem[] = QUIZ_BANK.filter((item) =>
    item.topicMatch.test(topic)
  ).map((item) => ({
    label: item.label,
    question: item.q,
    keywords: item.keywords,
  }));

  const selected: QuizQuestionItem[] = [...noteQuestions];
  for (const q of staticPool.length > 0 ? staticPool : QUIZ_BANK.slice(0, 2).map((i) => ({ label: i.label, question: i.q, keywords: i.keywords }))) {
    if (selected.length >= 2) break;
    selected.push(q);
  }
  if (selected.length === 0) {
    selected.push({
      label: QUIZ_BANK[0].label,
      question: QUIZ_BANK[0].q,
      keywords: QUIZ_BANK[0].keywords,
    });
  }

  const first = selected[0];
  const quiz: ActiveQuizState = {
    topic: topic.trim() || 'Study Review',
    currentIndex: 0,
    totalQuestions: selected.length,
    score: 0,
    weakTopics: [],
    awaitingAnswer: true,
    currentQuestion: first.question,
    currentAnswerKeywords: first.keywords,
    questions: selected,
  };
  return {
    nextState: { ...state, activeQuiz: quiz },
    reply: `Quiz started on ${quiz.topic}. Question 1: ${first.question}`,
  };
}

export function evaluateQuizAnswer(
  state: AgentStore,
  userAnswer: string,
  nowLabel: string = formatCurrentTime()
): { nextState: AgentStore; reply: string; scheduledReminder: ReminderItem | null } {
  const quiz = state.activeQuiz;
  if (!quiz) {
    return {
      nextState: state,
      reply: 'No active quiz right now.',
      scheduledReminder: null,
    };
  }
  const lower = userAnswer.toLowerCase();
  const matched = quiz.currentAnswerKeywords.some((kw) => lower.includes(kw));
  const nextScore = matched ? quiz.score + 1 : quiz.score;

  const selected: QuizQuestionItem[] =
    quiz.questions && quiz.questions.length > 0
      ? quiz.questions
      : QUIZ_BANK.slice(0, 2).map((item) => ({
          label: item.label,
          question: item.q,
          keywords: item.keywords,
        }));
  const currentMeta = selected[quiz.currentIndex] ?? selected[0];
  const weakTopics = matched
    ? quiz.weakTopics
    : [...quiz.weakTopics, currentMeta.label];

  const nextIdx = quiz.currentIndex + 1;
  if (nextIdx >= selected.length) {
    let scheduledReminder: ReminderItem | null = null;
    let nextReminders = state.reminders;
    if (weakTopics.length > 0) {
      scheduledReminder = {
        id: `rem-quiz-${Date.now()}`,
        timeLabel: 'In 30 min',
        message: `Review weak quiz topic: ${weakTopics[0]}`,
        status: 'scheduled',
        repeatRule: 'none',
        createdAt: Date.now(),
      };
      nextReminders = [scheduledReminder, ...state.reminders];
    }
    const logEntry: SpokenLogEntry = {
      id: `log-quiz-${Date.now()}`,
      timeLabel: nowLabel,
      summary: `Completed ${quiz.topic} quiz (${nextScore}/${selected.length})`,
    };
    return {
      nextState: {
        ...state,
        activeQuiz: null,
        reminders: nextReminders,
        spokenTimeline: [...state.spokenTimeline, logEntry],
      },
      reply:
        weakTopics.length > 0
          ? `${matched ? 'Correct!' : 'Close.'} Final score ${nextScore}/${selected.length}. Scheduled a review reminder for ${weakTopics[0]} in 30 minutes.`
          : `${matched ? 'Correct!' : 'Close.'} Final score ${nextScore}/${selected.length}. Solid recall!`,
      scheduledReminder,
    };
  }

  const nextQ = selected[nextIdx];
  return {
    nextState: {
      ...state,
      activeQuiz: {
        ...quiz,
        currentIndex: nextIdx,
        score: nextScore,
        weakTopics,
        currentQuestion: nextQ.question,
        currentAnswerKeywords: nextQ.keywords,
        questions: selected,
      },
    },
    reply: `${matched ? 'Nice, correct!' : 'Not quite—worth reviewing.'} Question ${nextIdx + 1}: ${nextQ.question}`,
    scheduledReminder: null,
  };
}

export function startFocusTimer(
  state: AgentStore,
  label: string,
  durationMinutes = 45
): { nextState: AgentStore; timer: FocusTimerState; reply: string } {
  const safeMin = Math.max(1, Math.min(180, Math.round(durationMinutes)));
  const now = Date.now();
  const timer: FocusTimerState = {
    id: `timer-${now}`,
    label: label.trim() || 'Focus Block',
    durationMinutes: safeMin,
    startedAt: now,
    endsAt: now + safeMin * 60 * 1000,
    active: true,
  };
  return {
    timer,
    nextState: {
      ...state,
      focusTimer: timer,
      tracking: { ...state.tracking, activity: timer.label },
    },
    reply: `Started a ${safeMin}-minute focus timer for ${timer.label}.`,
  };
}

export function extendFocusTimer(state: AgentStore, extraMinutes = 5): AgentStore {
  const timer = state.focusTimer;
  if (!timer || !timer.active) return state;
  const addMs = Math.max(1, Math.round(extraMinutes)) * 60 * 1000;
  return {
    ...state,
    focusTimer: {
      ...timer,
      durationMinutes: timer.durationMinutes + Math.max(1, Math.round(extraMinutes)),
      endsAt: Math.max(Date.now(), timer.endsAt) + addMs,
    },
  };
}

export function cancelFocusTimer(state: AgentStore): AgentStore {
  if (!state.focusTimer) return state;
  return {
    ...state,
    focusTimer: null,
  };
}

export function completeFocusTimer(
  state: AgentStore,
  nowLabel: string = formatCurrentTime()
): AgentStore {
  const timer = state.focusTimer;
  if (!timer) return state;
  const entry: SpokenLogEntry = {
    id: `log-timer-${Date.now()}`,
    timeLabel: nowLabel,
    summary: `Finished ${timer.durationMinutes}m focus block: ${timer.label}`,
  };
  return {
    ...state,
    focusTimer: null,
    spokenTimeline: [...state.spokenTimeline, entry],
  };
}

export function validateQuickReply(raw: string): { valid: boolean; value: string; error?: string } {
  const value = raw.trim();
  if (!value) {
    return { valid: false, value: '', error: 'Say or type a reply first.' };
  }
  if (value.length > 240) {
    return { valid: false, value, error: 'Keep replies under 240 characters.' };
  }
  return { valid: true, value };
}

export function validateMemoryEdit(
  title: string,
  countdownLabel: string
): { valid: boolean; title: string; countdownLabel: string; error?: string } {
  const cleanTitle = title.trim();
  const cleanCountdown = countdownLabel.trim();
  if (!cleanTitle) {
    return { valid: false, title: '', countdownLabel: cleanCountdown, error: 'Title cannot be empty.' };
  }
  if (cleanTitle.length > 80) {
    return { valid: false, title: cleanTitle, countdownLabel: cleanCountdown, error: 'Keep titles under 80 characters.' };
  }
  if (!cleanCountdown) {
    return { valid: false, title: cleanTitle, countdownLabel: '', error: 'Countdown cannot be empty.' };
  }
  return { valid: true, title: cleanTitle, countdownLabel: cleanCountdown };
}

export function extractTimeFromText(text: string): string | null {
  // Exact 12-hour clock with optional dots (e.g. "11 AM", "11 a.m.", "8:30 p.m.")
  const exactMatch = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)(?=\b|[.,!?\s]|$)/i);
  if (exactMatch) {
    const hour = exactMatch[1];
    const minute = exactMatch[2] ?? '00';
    const meridiem = exactMatch[3].toLowerCase().startsWith('a') ? 'AM' : 'PM';
    return `${hour}:${minute} ${meridiem}`;
  }

  // Bare "at HH:MM" without am/pm (e.g. "put dentist tomorrow at 10:30")
  const bareAtMatch = text.match(/\bat\s+([01]?\d|2[0-3]):([0-5]\d)\b/i);
  if (bareAtMatch) {
    const rawHour = Number(bareAtMatch[1]);
    const minute = bareAtMatch[2];
    const meridiem = rawHour >= 12 ? 'PM' : 'AM';
    const hour12 = rawHour % 12 || 12;
    return `${hour12}:${minute} ${meridiem}`;
  }

  const relativeMinutes = text.match(/\bin\s+(\d{1,3})\s*(?:min|mins|minutes)\b/i);
  if (relativeMinutes) {
    return `In ${relativeMinutes[1]} min`;
  }

  if (/\bafter lunch\b/i.test(text)) {
    return '1:30 PM';
  }
  if (/\bafter dinner\b/i.test(text)) {
    return '8:30 PM';
  }
  if (/\btomorrow morning\b/i.test(text)) {
    return '9:00 AM';
  }
  return null;
}

export function formatCurrentTime(date: Date = new Date()): string {
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${minutes} ${suffix}`;
}

/**
 * Compact ChatML prompt tuned for small quantized GGUF models (e.g. Qwen2.5-0.5B-Instruct)
 * within n_ctx: 1024 on iPhone 11. Keeps answers grounded, concise, and avoids spurious JSON actions.
 */
export function isDetailedOrCodeRequest(rawText: string): boolean {
  const lower = rawText.trim().toLowerCase();
  return /\b(code|example|snippet|explain in detail|step by step|walk me through|detailed|elaborate|full explanation|write a function|write a program)\b/.test(
    lower
  );
}

export function buildLlmPrompt(transcript: string, state: AgentStore): string {
  const topDeadlines = state.memories
    .filter((m) => !m.completed)
    .slice(0, 3)
    .map((m) => `- ${m.title} (${m.countdownLabel})`)
    .join('\n');

  const isCasual = isCasualGreetingOrQuestion(transcript);
  const wantsDetail = isDetailedOrCodeRequest(transcript);

  // Local RAG: retrieve top 1-2 matching notes for grounded offline Q&A
  const ragNotes = retrieveRelevantNotes(transcript, state.notes ?? [], 2);
  const ragBlock =
    ragNotes.length > 0
      ? `Notes:\n${ragNotes.map((n) => `- ${n.title}: ${n.content.slice(0, 90)}`).join('\n')}`
      : '';

  const systemPrompt = isCasual
    ? [
        'You are Kora, a concise offline voice assistant.',
        wantsDetail
          ? 'Give a clear, compact explanation with only what was asked. Plain text only. NO JSON.'
          : 'Reply in 1-2 short spoken sentences (max 30 words). Plain text only. NO JSON.',
        `Focus: ${state.tracking.activity} | Nudge: ${state.tracking.nextNudge}`,
        topDeadlines ? `Deadlines:\n${topDeadlines}` : 'Deadlines: none',
        ragBlock,
      ]
        .filter(Boolean)
        .join('\n')
    : [
        'Kora: concise offline voice assistant. Reply in 1 short sentence, then ONE JSON object/array.',
        'Activity report w/o "remind me" -> log_activity, NEVER set_reminder.',
        '{"action":"log_activity","summary":"Read ch3","activity":"Reading"}',
        '{"action":"create_task","title":"OS Quiz","category":"exam","countdown":"Next week","durationMinutes":45}',
        '{"action":"update_task","query":"OS Quiz","countdown":"2d left"}',
        '{"action":"complete_task","query":"security"}',
        '{"action":"delete_task","query":"OS Quiz"}',
        '{"action":"set_goal","title":"Study 2h","targetLabel":"Daily"}',
        '{"action":"update_goal","query":"Study 2h","status":"completed"}',
        '{"action":"set_reminder","time":"7:00 AM","message":"stretch"}',
        '{"action":"cancel_reminder","query":"11 AM"}',
        '{"action":"add_note","taskQuery":"Security","content":"Kerberos"}',
        '{"action":"query_tasks","scope":"all"}',
        'Else plain text, NO JSON.',
        `Focus: ${state.tracking.activity} | Nudge: ${state.tracking.nextNudge}`,
        topDeadlines ? `Deadlines:\n${topDeadlines}` : 'Deadlines: none',
        ragBlock,
      ]
        .filter(Boolean)
        .join('\n');

  // Conversation memory window: include last 2 turns (trimmed) within n_ctx 1024 budget
  const recentHistory = state.messages
    .slice(-4)
    .filter((m) => m.text && m.text.length > 0 && m.id !== 'm-1')
    .map((m) => {
      const role = m.speaker === 'user' ? 'user' : 'assistant';
      const clipped = m.text.length > 100 ? `${m.text.slice(0, 97)}...` : m.text;
      return `<|im_start|>${role}\n${clipped}<|im_end|>`;
    });

  if (isCasual) {
    return [
      `<|im_start|>system\n${systemPrompt}<|im_end|>`,
      ...recentHistory,
      `<|im_start|>user\n${transcript.trim()}<|im_end|>`,
      `<|im_start|>assistant\n`,
    ].join('\n');
  }

  return [
    `<|im_start|>system\n${systemPrompt}<|im_end|>`,
    `<|im_start|>user\nI finished reading chapter 3 notes<|im_end|>`,
    `<|im_start|>assistant\nNice work logging that.\n{"action":"log_activity","summary":"Finished reading chapter 3 notes","activity":"Reading"}<|im_end|>`,
    ...recentHistory.slice(-2),
    `<|im_start|>user\n${transcript.trim()}<|im_end|>`,
    `<|im_start|>assistant\n`,
  ].join('\n');
}

function normalizeAction(candidate: unknown): AgentAction | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const obj = candidate as Record<string, unknown>;
  const action = obj.action;

  if (action === 'log_activity' && typeof obj.summary === 'string') {
    const summary = obj.summary.trim();
    if (!summary || isTimelineNoise(summary)) return null;
    return {
      action: 'log_activity',
      summary,
      activity:
        typeof obj.activity === 'string' && obj.activity.trim()
          ? obj.activity.trim()
          : undefined,
    };
  }

  if (
    (action === 'add_task' || action === 'create_task') &&
    typeof obj.title === 'string' &&
    obj.title.trim().length >= 3
  ) {
    const rawCat = obj.category;
    const category =
      rawCat === 'exam' || rawCat === 'task' || rawCat === 'routine' ? rawCat : 'task';
    const rawPriority = obj.priority;
    const priority =
      rawPriority === 'high' || rawPriority === 'medium' || rawPriority === 'low'
        ? rawPriority
        : category === 'exam'
          ? 'high'
          : 'medium';
    const durationMinutes =
      typeof obj.durationMinutes === 'number' && Number.isFinite(obj.durationMinutes)
        ? Math.max(10, Math.min(240, Math.round(obj.durationMinutes)))
        : category === 'exam'
          ? 45
          : 30;
    const result: Extract<AgentAction, { action: 'add_task' | 'create_task' }> = {
      action: action === 'add_task' ? 'add_task' : 'create_task',
      title: obj.title.trim(),
      category,
      countdown:
        typeof obj.countdown === 'string' && obj.countdown.trim()
          ? obj.countdown.trim()
          : '4d left',
      durationMinutes,
    };
    if (rawPriority === 'high' || rawPriority === 'medium' || rawPriority === 'low') {
      result.priority = rawPriority;
    }
    return result;
  }

  if (action === 'update_task' && (typeof obj.id === 'string' || typeof obj.query === 'string')) {
    return {
      action: 'update_task',
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      query: typeof obj.query === 'string' && obj.query.trim() ? obj.query.trim() : undefined,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : undefined,
      countdown:
        typeof obj.countdown === 'string' && obj.countdown.trim()
          ? obj.countdown.trim()
          : undefined,
      dueLabel:
        typeof obj.dueLabel === 'string' && obj.dueLabel.trim()
          ? obj.dueLabel.trim()
          : undefined,
      durationMinutes:
        typeof obj.durationMinutes === 'number' && Number.isFinite(obj.durationMinutes)
          ? Math.max(10, Math.min(240, Math.round(obj.durationMinutes)))
          : undefined,
    };
  }

  if (action === 'complete_task' && (typeof obj.id === 'string' || typeof obj.query === 'string')) {
    return {
      action: 'complete_task',
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      query: typeof obj.query === 'string' && obj.query.trim() ? obj.query.trim() : undefined,
    };
  }

  if (action === 'delete_task' && (typeof obj.id === 'string' || typeof obj.query === 'string')) {
    return {
      action: 'delete_task',
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      query: typeof obj.query === 'string' && obj.query.trim() ? obj.query.trim() : undefined,
    };
  }

  if (action === 'set_goal' && typeof obj.title === 'string' && obj.title.trim().length >= 3) {
    return {
      action: 'set_goal',
      title: obj.title.trim(),
      targetLabel:
        typeof obj.targetLabel === 'string' && obj.targetLabel.trim()
          ? obj.targetLabel.trim()
          : 'Ongoing',
    };
  }

  if (action === 'update_goal' && (typeof obj.id === 'string' || typeof obj.query === 'string')) {
    const status: GoalStatus | undefined =
      obj.status === 'active' || obj.status === 'completed' || obj.status === 'paused'
        ? obj.status
        : undefined;
    return {
      action: 'update_goal',
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      query: typeof obj.query === 'string' && obj.query.trim() ? obj.query.trim() : undefined,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : undefined,
      targetLabel:
        typeof obj.targetLabel === 'string' && obj.targetLabel.trim()
          ? obj.targetLabel.trim()
          : undefined,
      status,
    };
  }

  if (
    (action === 'set_reminder' ||
      action === 'add_schedule' ||
      action === 'create_schedule' ||
      action === 'set_schedule') &&
    typeof obj.time === 'string' &&
    obj.time.trim()
  ) {
    return {
      action: 'set_reminder',
      time: obj.time.trim(),
      message:
        typeof obj.message === 'string' && obj.message.trim()
          ? obj.message.trim()
          : undefined,
    };
  }

  if (
    action === 'cancel_reminder' &&
    (typeof obj.id === 'string' || typeof obj.query === 'string' || typeof obj.time === 'string')
  ) {
    return {
      action: 'cancel_reminder',
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      query: typeof obj.query === 'string' && obj.query.trim() ? obj.query.trim() : undefined,
      time: typeof obj.time === 'string' && obj.time.trim() ? obj.time.trim() : undefined,
    };
  }

  if (action === 'add_note' && typeof obj.content === 'string' && obj.content.trim()) {
    return {
      action: 'add_note',
      taskQuery:
        typeof obj.taskQuery === 'string' && obj.taskQuery.trim()
          ? obj.taskQuery.trim()
          : undefined,
      title:
        typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : undefined,
      content: obj.content.trim(),
    };
  }

  if (action === 'query_tasks') {
    const scope =
      obj.scope === 'tasks' || obj.scope === 'goals' || obj.scope === 'reminders'
        ? obj.scope
        : 'all';
    return { action: 'query_tasks', scope };
  }

  return null;
}

function buildFallbackReplyForAction(action: AgentAction): string {
  switch (action.action) {
    case 'log_activity':
      return `Logged: ${action.summary}.`;
    case 'add_task':
    case 'create_task':
      return `Saved ${action.title} to memory.`;
    case 'update_task':
      return `Updated ${action.title ?? action.query ?? 'task'}.`;
    case 'complete_task':
      return `Marked ${action.query ?? 'task'} as complete.`;
    case 'delete_task':
      return `Please confirm if you want me to delete ${action.query ?? 'that task'}.`;
    case 'set_goal':
      return `Goal saved: ${action.title}.`;
    case 'update_goal':
      return `Updated goal ${action.title ?? action.query ?? ''}.`.trim();
    case 'set_reminder':
      return `Reminder set for ${action.time}.`;
    case 'cancel_reminder':
      return `Please confirm if you want me to cancel that reminder.`;
    case 'query_tasks':
      return 'Here is your current list.';
    case 'add_note':
      return `Saved note to ${action.taskQuery ?? action.title ?? 'memory'}.`;
  }
}

/**
 * Separates a raw LLM response into a clean short spoken reply and one or more
 * validated JSON tool actions. Malformed or incomplete JSON fragments are stripped cleanly.
 */
export function parseLlmResponse(
  rawText: string,
  sourceTranscript?: string
): ParsedLlmResponse {
  const cleaned = rawText
    .replace(/<\|im_end\|>/g, '')
    .replace(/<\|endoftext\|>/g, '')
    .replace(/<\/s>/g, '')
    .trim();

  if (!cleaned) {
    return { reply: "I'm listening—what's on your mind?", action: null, actions: [] };
  }

  let jsonSnippet: string | null = null;
  let fullMatchText: string | null = null;
  let hadMalformedJson = false;

  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    jsonSnippet = fencedMatch[1].trim();
    fullMatchText = fencedMatch[0];
  } else {
    const arrayMatch = cleaned.match(/(\[[\s\S]*"action"[\s\S]*\])\s*$/);
    if (arrayMatch) {
      jsonSnippet = arrayMatch[1];
      fullMatchText = arrayMatch[0];
    } else {
      const inlineMatch = cleaned.match(/(\{[^{}]*"action"[^{}]*\})\s*$/);
      if (inlineMatch) {
        jsonSnippet = inlineMatch[1];
        fullMatchText = inlineMatch[0];
      } else {
        // Catch truncated/malformed JSON trailing after text (e.g. `{"action":"add_ta`)
        const brokenMatch = cleaned.match(/([\[{][\s\S]*"action"[\s\S]*)$/);
        if (brokenMatch) {
          hadMalformedJson = true;
          fullMatchText = brokenMatch[0];
        }
      }
    }
  }

  const parsedActions: AgentAction[] = [];
  let reply = cleaned;

  if (jsonSnippet && fullMatchText) {
    try {
      const parsed = JSON.parse(jsonSnippet);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const normalized = normalizeAction(item);
          if (normalized) {
            parsedActions.push(normalized);
          } else {
            hadMalformedJson = true;
          }
        }
        if (parsedActions.length === 0) hadMalformedJson = true;
      } else {
        const normalized = normalizeAction(parsed);
        if (normalized) {
          parsedActions.push(normalized);
        } else {
          hadMalformedJson = true;
        }
      }
    } catch {
      hadMalformedJson = true;
    }
    reply = cleaned.replace(fullMatchText, '').trim();
  } else if (hadMalformedJson && fullMatchText) {
    reply = cleaned.replace(fullMatchText, '').trim();
  }

  // Guard: coerce hallucinated set_reminder on past/in-progress activity reports to log_activity
  // AND deterministically synthesize log_activity if the model replied with plain text on a completion report
  if (sourceTranscript && isActivityReportWithoutReminderCue(sourceTranscript)) {
    const cleanSource = sourceTranscript.trim().replace(/^i\s+(just\s+)?/i, '');
    const normalizedSummary =
      cleanSource.charAt(0).toUpperCase() + cleanSource.slice(1).replace(/[.!?]+$/, '');
    const activityTopic = sourceTranscript.match(
      /\b(?:studying|working on|reading|reviewing|coding)\s+([A-Za-z][A-Za-z0-9\s-]{1,28}?)(?:\s+for\b|[.!?]|$)/i
    )?.[1]?.trim();

    for (let i = 0; i < parsedActions.length; i++) {
      if (parsedActions[i].action === 'set_reminder') {
        parsedActions[i] = {
          action: 'log_activity',
          summary: normalizedSummary,
          activity: activityTopic || 'Studying',
        };
      }
    }

    if (
      parsedActions.length === 0 &&
      /\b(already finished|just finished|i finished|finished the|completed the)\b/i.test(
        sourceTranscript
      )
    ) {
      parsedActions.push({
        action: 'log_activity',
        summary: normalizedSummary,
        activity: activityTopic || 'Review',
      });
    }
  }

  const primaryAction = parsedActions[0] ?? null;
  reply = reply.replace(/```/g, '').replace(/\s+/g, ' ').trim();
  if (!reply && primaryAction) {
    reply = buildFallbackReplyForAction(primaryAction);
  } else if (
    sourceTranscript &&
    isActivityReportWithoutReminderCue(sourceTranscript) &&
    primaryAction?.action === 'log_activity' &&
    /\breminder\b/i.test(reply)
  ) {
    reply = `Logged: ${primaryAction.summary}.`;
  }

  return {
    reply: reply || 'Got it.',
    action: primaryAction,
    actions: parsedActions,
    hadMalformedJson: hadMalformedJson || undefined,
  };
}

export function buildTaskQuerySummary(
  state: AgentStore,
  scope: 'all' | 'tasks' | 'goals' | 'reminders' = 'all'
): string {
  const parts: string[] = [];

  if (scope === 'all' || scope === 'tasks') {
    const openTasks = state.memories.filter((m) => !m.completed);
    if (openTasks.length === 0) {
      parts.push('No open tasks.');
    } else {
      const top = openTasks
        .slice(0, 3)
        .map((m) => `${m.title} (${m.countdownLabel})`)
        .join(', ');
      parts.push(`${openTasks.length} open task${openTasks.length === 1 ? '' : 's'}: ${top}.`);
    }
  }

  if (scope === 'all' || scope === 'goals') {
    const activeGoals = state.goals.filter((g) => g.status === 'active');
    if (activeGoals.length > 0) {
      parts.push(`Goals: ${activeGoals.slice(0, 2).map((g) => g.title).join(', ')}.`);
    } else if (scope === 'goals') {
      parts.push('No active goals yet.');
    }
  }

  if (scope === 'all' || scope === 'reminders') {
    const activeReminders = state.reminders.filter((r) => r.status === 'scheduled');
    if (activeReminders.length > 0) {
      parts.push(
        `Reminders: ${activeReminders
          .slice(0, 2)
          .map((r) => `${r.timeLabel}${r.message ? ` (${r.message})` : ''}`)
          .join(', ')}.`
      );
    } else if (scope === 'reminders') {
      parts.push('No reminders scheduled.');
    }
  }

  return parts.join(' ').trim() || 'Your slate is clear right now.';
}

export function resolvePendingConfirmation(
  state: AgentStore,
  decision: 'confirm' | 'cancel',
  nowLabel: string = formatCurrentTime()
): ProcessReplyResult {
  const pending = state.pendingConfirmation;
  if (!pending) {
    return {
      nextState: state,
      agentReply: 'There is nothing waiting for confirmation.',
      action: null,
      didMutateMemory: false,
      pendingConfirmation: null,
    };
  }

  if (decision === 'cancel') {
    return {
      agentReply: `Okay, kept ${pending.targetLabel}.`,
      action: null,
      didMutateMemory: false,
      pendingConfirmation: null,
      nextState: {
        ...state,
        pendingConfirmation: null,
      },
    };
  }

  // Confirmed destructive/ambiguous action — execute directly without timeline noise
  if (pending.kind === 'delete_task') {
    const nextState = forgetMemoryItem(
      { ...state, pendingConfirmation: null },
      pending.targetId
    );
    return {
      agentReply: `Deleted ${pending.targetLabel}.`,
      action: pending.intendedAction,
      didMutateMemory: true,
      pendingConfirmation: null,
      nextState,
    };
  }

  if (pending.kind === 'cancel_reminder') {
    const nextState: AgentStore = {
      ...state,
      pendingConfirmation: null,
      reminders: state.reminders.map((r) =>
        r.id === pending.targetId ? { ...r, status: 'cancelled' } : r
      ),
    };
    return {
      agentReply: `Cancelled reminder ${pending.targetLabel}.`,
      action: pending.intendedAction,
      didMutateMemory: true,
      pendingConfirmation: null,
      cancelledReminderId: pending.targetId,
      nextState,
    };
  }

  // ambiguous_task_match (e.g. completing a low-confidence match)
  const completedState = completeTaskInStore(
    { ...state, pendingConfirmation: null },
    pending.targetId,
    nowLabel
  );
  return {
    agentReply: `Marked ${pending.targetLabel} as completed.`,
    action: pending.intendedAction,
    didMutateMemory: true,
    pendingConfirmation: null,
    nextState: completedState,
  };
}

export function completeTaskInStore(
  state: AgentStore,
  itemId: string,
  nowLabel: string = formatCurrentTime()
): AgentStore {
  const target = state.memories.find((m) => m.id === itemId);
  if (!target) return state;

  const newLog: SpokenLogEntry = {
    id: `log-done-${Date.now()}`,
    timeLabel: nowLabel,
    summary: `Completed ${target.title}`,
  };

  return {
    ...state,
    memories: state.memories.map((m) =>
      m.id === itemId ? { ...m, completed: true, completedAt: nowLabel } : m
    ),
    spokenTimeline: [...state.spokenTimeline, newLog],
  };
}

/**
 * Executes a single typed AgentAction with confirmation guards on destructive
 * or low-confidence fuzzy mutations.
 */
export function executeAgentAction(
  state: AgentStore,
  action: AgentAction,
  nowLabel: string = formatCurrentTime()
): {
  nextState: AgentStore;
  reply: string;
  didMutateMemory: boolean;
  pendingConfirmation: PendingConfirmation | null;
  scheduledReminder: ReminderItem | null;
} {
  if (action.action === 'log_activity') {
    if (isTimelineNoise(action.summary)) {
      return {
        nextState: state,
        reply: '',
        didMutateMemory: false,
        pendingConfirmation: state.pendingConfirmation,
        scheduledReminder: null,
      };
    }
    const newLog: SpokenLogEntry = {
      id: `log-${Date.now()}`,
      timeLabel: nowLabel,
      summary: action.summary,
    };
    return {
      nextState: {
        ...state,
        tracking: action.activity
          ? { ...state.tracking, activity: action.activity }
          : state.tracking,
        spokenTimeline: [...state.spokenTimeline, newLog],
      },
      reply: `Logged: ${action.summary}.`,
      didMutateMemory: true,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'add_task' || action.action === 'create_task') {
    const category = action.category ?? 'task';
    const countdown = action.countdown ?? '4d left';
    const newItem: MemoryItem = {
      id: `mem-${Date.now()}`,
      title: action.title,
      category,
      dueLabel: countdown.toLowerCase(),
      countdownLabel: countdown,
      heardAtLabel: `Heard at ${nowLabel}`,
      contextNote: 'Captured from offline voice chat.',
      durationMinutes: action.durationMinutes ?? (category === 'exam' ? 45 : 30),
      priority: action.priority ?? (category === 'exam' ? 'high' : 'medium'),
      completed: false,
    };
    const newLog: SpokenLogEntry = {
      id: `log-${Date.now()}`,
      timeLabel: nowLabel,
      summary: `Captured ${action.title} (${countdown})`,
    };
    return {
      nextState: {
        ...state,
        memories: [newItem, ...state.memories],
        spokenTimeline: [...state.spokenTimeline, newLog],
      },
      reply: `Saved ${action.title} (${countdown}) to memory.`,
      didMutateMemory: true,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'update_task') {
    const target = action.id
      ? state.memories.find((m) => m.id === action.id)
      : findMatchingTasksInStore(state, action.query ?? '', true)[0]?.item;
    if (!target) {
      return {
        nextState: state,
        reply: `I couldn't find a task matching "${action.query ?? action.id ?? ''}".`,
        didMutateMemory: false,
        pendingConfirmation: state.pendingConfirmation,
        scheduledReminder: null,
      };
    }
    const nextTitle = action.title?.trim() || target.title;
    const nextCountdown = action.countdown?.trim() || target.countdownLabel;
    const nextDue = action.dueLabel?.trim() || nextCountdown.toLowerCase();
    return {
      nextState: {
        ...state,
        memories: state.memories.map((m) =>
          m.id === target.id
            ? {
                ...m,
                title: nextTitle,
                countdownLabel: nextCountdown,
                dueLabel: nextDue,
                durationMinutes: action.durationMinutes ?? m.durationMinutes,
              }
            : m
        ),
      },
      reply: `Updated ${nextTitle} (${nextCountdown}).`,
      didMutateMemory: true,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'complete_task') {
    if (action.id) {
      const target = state.memories.find((m) => m.id === action.id);
      if (!target) {
        return {
          nextState: state,
          reply: "I couldn't find that task.",
          didMutateMemory: false,
          pendingConfirmation: state.pendingConfirmation,
          scheduledReminder: null,
        };
      }
      return {
        nextState: completeTaskInStore(state, target.id, nowLabel),
        reply: `Nice work—marked ${target.title} as complete.`,
        didMutateMemory: true,
        pendingConfirmation: null,
        scheduledReminder: null,
      };
    }

    const matches = findMatchingTasksInStore(state, action.query ?? '');
    if (matches.length === 0) {
      return {
        nextState: state,
        reply: `I couldn't find an open task matching "${action.query ?? ''}".`,
        didMutateMemory: false,
        pendingConfirmation: state.pendingConfirmation,
        scheduledReminder: null,
      };
    }

    const top = matches[0];
    if (top.confidence === 'low') {
      const confirmation: PendingConfirmation = {
        id: `conf-${Date.now()}`,
        kind: 'ambiguous_task_match',
        targetId: top.item.id,
        targetLabel: top.item.title,
        prompt: `Did you mean mark "${top.item.title}" as complete?`,
        intendedAction: action,
        createdAt: Date.now(),
      };
      return {
        nextState: { ...state, pendingConfirmation: confirmation },
        reply: confirmation.prompt,
        didMutateMemory: false,
        pendingConfirmation: confirmation,
        scheduledReminder: null,
      };
    }

    return {
      nextState: completeTaskInStore(state, top.item.id, nowLabel),
      reply: `Nice work—marked ${top.item.title} as complete.`,
      didMutateMemory: true,
      pendingConfirmation: null,
      scheduledReminder: null,
    };
  }

  if (action.action === 'delete_task') {
    const target = action.id
      ? state.memories.find((m) => m.id === action.id)
      : findMatchingTasksInStore(state, action.query ?? '', true)[0]?.item;
    if (!target) {
      return {
        nextState: state,
        reply: `I couldn't find a task matching "${action.query ?? action.id ?? ''}".`,
        didMutateMemory: false,
        pendingConfirmation: state.pendingConfirmation,
        scheduledReminder: null,
      };
    }
    const confirmation: PendingConfirmation = {
      id: `conf-del-${Date.now()}`,
      kind: 'delete_task',
      targetId: target.id,
      targetLabel: target.title,
      prompt: `Delete "${target.title}"? Say yes to confirm or cancel to keep it.`,
      intendedAction: { ...action, id: target.id },
      createdAt: Date.now(),
    };
    return {
      nextState: { ...state, pendingConfirmation: confirmation },
      reply: confirmation.prompt,
      didMutateMemory: false,
      pendingConfirmation: confirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'set_goal') {
    const now = Date.now();
    const goal: GoalItem = {
      id: `goal-${now}`,
      title: action.title,
      targetLabel: action.targetLabel ?? 'Ongoing',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    const newLog: SpokenLogEntry = {
      id: `log-goal-${now}`,
      timeLabel: nowLabel,
      summary: `Set goal: ${goal.title}`,
    };
    return {
      nextState: {
        ...state,
        goals: [goal, ...state.goals],
        spokenTimeline: [...state.spokenTimeline, newLog],
      },
      reply: `Added goal "${goal.title}" (${goal.targetLabel}).`,
      didMutateMemory: true,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'update_goal') {
    const target = action.id
      ? state.goals.find((g) => g.id === action.id)
      : findMatchingItems(action.query ?? '', state.goals, (g) => g.title)[0]?.item;
    if (!target) {
      return {
        nextState: state,
        reply: `I couldn't find a goal matching "${action.query ?? action.id ?? ''}".`,
        didMutateMemory: false,
        pendingConfirmation: state.pendingConfirmation,
        scheduledReminder: null,
      };
    }
    const nextStatus: GoalStatus = action.status ?? target.status;
    return {
      nextState: {
        ...state,
        goals: state.goals.map((g) =>
          g.id === target.id
            ? {
                ...g,
                title: action.title?.trim() || g.title,
                targetLabel: action.targetLabel?.trim() || g.targetLabel,
                status: nextStatus,
                updatedAt: Date.now(),
              }
            : g
        ),
      },
      reply: `Updated goal "${action.title ?? target.title}" to ${nextStatus}.`,
      didMutateMemory: true,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'cancel_reminder') {
    const query = action.query ?? action.time ?? '';
    const scheduled = state.reminders.filter((r) => r.status === 'scheduled');
    const isGenericRef = /\b(that|this|last|latest|it)\b/i.test(query) && !extractTimeFromText(query);
    const target = action.id
      ? scheduled.find((r) => r.id === action.id)
      : isGenericRef
        ? scheduled[0]
        : findMatchingRemindersInStore(state, query)[0]?.item ??
          (scheduled.length === 1 ? scheduled[0] : undefined);
    if (!target) {
      return {
        nextState: state,
        reply: `I couldn't find a scheduled reminder matching "${query || action.id || ''}".`,
        didMutateMemory: false,
        pendingConfirmation: state.pendingConfirmation,
        scheduledReminder: null,
      };
    }
    const label = `${target.timeLabel}${target.message ? ` (${target.message})` : ''}`;
    const confirmation: PendingConfirmation = {
      id: `conf-rem-${Date.now()}`,
      kind: 'cancel_reminder',
      targetId: target.id,
      targetLabel: label,
      prompt: `Cancel reminder ${label}? Say yes to confirm or keep it.`,
      intendedAction: { ...action, id: target.id },
      createdAt: Date.now(),
    };
    return {
      nextState: { ...state, pendingConfirmation: confirmation },
      reply: confirmation.prompt,
      didMutateMemory: false,
      pendingConfirmation: confirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'add_note') {
    const matchedTask = action.taskQuery
      ? findMatchingTasksInStore(state, action.taskQuery, true)[0]?.item
      : undefined;
    const note: StudyNote = {
      id: `note-${Date.now()}`,
      taskId: matchedTask?.id ?? null,
      title: action.title ?? matchedTask?.title ?? 'Study Note',
      content: action.content.trim(),
      createdAt: Date.now(),
    };
    const nextMemories = matchedTask
      ? state.memories.map((m) =>
          m.id === matchedTask.id
            ? { ...m, contextNote: `${m.contextNote ? `${m.contextNote} · ` : ''}${note.content}` }
            : m
        )
      : state.memories;
    return {
      nextState: {
        ...state,
        memories: nextMemories,
        notes: [note, ...state.notes],
      },
      reply: `Added note to ${note.title}.`,
      didMutateMemory: true,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  if (action.action === 'query_tasks') {
    return {
      nextState: state,
      reply: buildTaskQuerySummary(state, action.scope ?? 'all'),
      didMutateMemory: false,
      pendingConfirmation: state.pendingConfirmation,
      scheduledReminder: null,
    };
  }

  // set_reminder (dedupe exact duplicate time+message scheduled reminders)
  const now = Date.now();
  const resolvedMessage = action.message ?? `Check back in on ${state.tracking.activity}`;
  const normMsg = normalizeText(resolvedMessage);
  const existingDuplicate = state.reminders.find(
    (r) =>
      r.status === 'scheduled' &&
      r.timeLabel.toLowerCase() === action.time.toLowerCase() &&
      normalizeText(r.message) === normMsg
  );
  const reminder: ReminderItem = existingDuplicate ?? {
    id: `rem-${now}`,
    timeLabel: action.time,
    message: resolvedMessage,
    status: 'scheduled',
    notificationId: null,
    repeatRule: action.repeatRule ?? 'none',
    createdAt: now,
    firedAt: null,
  };
  const nextReminders = existingDuplicate
    ? state.reminders
    : [reminder, ...state.reminders];
  const newLog: SpokenLogEntry = {
    id: `log-${now}`,
    timeLabel: nowLabel,
    summary: action.message
      ? `Reminder at ${action.time}: ${action.message}`
      : `Moved study nudge to ${action.time}`,
  };
  return {
    nextState: {
      ...state,
      tracking: {
        ...state.tracking,
        nextNudge: action.time,
      },
      reminders: nextReminders,
      dayBlocks: state.dayBlocks.map((block) =>
        block.status === 'next' ? { ...block, timeLabel: action.time } : block
      ),
      spokenTimeline: existingDuplicate
        ? state.spokenTimeline
        : [...state.spokenTimeline, newLog],
    },
    reply: existingDuplicate
      ? `You already have that reminder at ${action.time}.`
      : `Reminder set for ${action.time}.`,
    didMutateMemory: !existingDuplicate,
    pendingConfirmation: state.pendingConfirmation,
    scheduledReminder: existingDuplicate ? null : reminder,
  };
}

/**
 * Deterministically applies a validated LLM action to AgentStore.
 * Refuses noisy summaries in log_activity.
 */
export function applyAgentAction(
  state: AgentStore,
  action: AgentAction,
  nowLabel: string = formatCurrentTime()
): AgentStore {
  return executeAgentAction(state, action, nowLabel).nextState;
}

export function appendConversationTurn(
  state: AgentStore,
  userText: string,
  agentReply: string,
  nowLabel: string = formatCurrentTime()
): AgentStore {
  const userMsg: TranscriptMessage = {
    id: `m-u-${Date.now()}-${state.messages.length}`,
    speaker: 'user',
    text: userText.trim(),
    timestamp: nowLabel,
  };
  const agentMsg: TranscriptMessage = {
    id: `m-a-${Date.now()}-${state.messages.length + 1}`,
    speaker: 'agent',
    text: agentReply.trim(),
    timestamp: nowLabel,
  };
  return {
    ...state,
    voiceState: 'speaking',
    messages: [...state.messages, userMsg, agentMsg],
  };
}

function buildCasualReply(lower: string, state: AgentStore): string {
  if (/^(hi|hey|hello|yo|sup|good\s+(?:morning|afternoon|evening))\b/.test(lower)) {
    return "Hey! I'm Kora, running offline. What would you like to talk through?";
  }
  if (/\bhow are you\b/.test(lower)) {
    return "Running smoothly and completely offline. How's your day going?";
  }
  if (/\b(who|what) are you\b/.test(lower)) {
    return "I'm Kora, your private offline voice assistant. I can chat, track study plans, and save reminders locally.";
  }
  if (/\b(thank you|thanks)\b/.test(lower)) {
    return "Anytime. Let me know when you're ready for the next step.";
  }
  if (/\b(c\+\+|cpp)\b/.test(lower)) {
    return 'Sure—in C++, start with variables, references, and RAII smart pointers. Want a quick 3-line example or memory tips?';
  }
  if (/\b(python|javascript|typescript|java|rust)\b/.test(lower)) {
    return 'Happy to help with that. Ask me a specific concept, syntax question, or debugging problem and I will keep it short.';
  }
  if (/\b(can you|could you|teach me|explain|what is|what's|why does|how do|how does)\b/.test(lower)) {
    return `Load a .gguf model in the Engine tab for full offline Q&A. Right now I can still track ${state.tracking.activity.toLowerCase()}, exams, and reminders.`;
  }
  return `Got it. Ask me a question anytime, or say "remind me at 9 PM" or "add OS quiz next week" to save something.`;
}

export function processUserMessage(
  state: AgentStore,
  rawText: string,
  nowLabel: string = formatCurrentTime()
): ProcessReplyResult {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  // 0. If waiting for confirmation on a destructive/ambiguous action, handle it FIRST without timeline noise
  if (state.pendingConfirmation) {
    const decision = detectConfirmationIntent(text);
    if (decision) {
      const resolved = resolvePendingConfirmation(state, decision, nowLabel);
      const userMsg: TranscriptMessage = {
        id: `m-u-${Date.now()}-${state.messages.length}`,
        speaker: 'user',
        text,
        timestamp: nowLabel,
      };
      const agentMsg: TranscriptMessage = {
        id: `m-a-${Date.now()}-${state.messages.length + 1}`,
        speaker: 'agent',
        text: resolved.agentReply,
        timestamp: nowLabel,
      };
      return {
        ...resolved,
        nextState: {
          ...resolved.nextState,
          voiceState: 'speaking',
          messages: [...resolved.nextState.messages, userMsg, agentMsg],
        },
      };
    }
  }

  // 0a. Active Recall Quiz Mode answer routing
  if (state.activeQuiz) {
    if (/\b(stop quiz|end quiz|cancel quiz|quit quiz)\b/i.test(lower)) {
      const userMsg: TranscriptMessage = {
        id: `m-u-${Date.now()}-${state.messages.length}`,
        speaker: 'user',
        text,
        timestamp: nowLabel,
      };
      const reply = 'Quiz ended. Say "quiz me" anytime to jump back in.';
      const agentMsg: TranscriptMessage = {
        id: `m-a-${Date.now()}-${state.messages.length + 1}`,
        speaker: 'agent',
        text: reply,
        timestamp: nowLabel,
      };
      return {
        agentReply: reply,
        action: null,
        didMutateMemory: false,
        nextState: {
          ...state,
          activeQuiz: null,
          voiceState: 'speaking',
          messages: [...state.messages, userMsg, agentMsg],
        },
      };
    }
    const quizRes = evaluateQuizAnswer(state, text, nowLabel);
    const userMsg: TranscriptMessage = {
      id: `m-u-${Date.now()}-${state.messages.length}`,
      speaker: 'user',
      text,
      timestamp: nowLabel,
    };
    const agentMsg: TranscriptMessage = {
      id: `m-a-${Date.now()}-${state.messages.length + 1}`,
      speaker: 'agent',
      text: quizRes.reply,
      timestamp: nowLabel,
    };
    return {
      agentReply: quizRes.reply,
      action: null,
      didMutateMemory: Boolean(quizRes.scheduledReminder),
      scheduledReminder: quizRes.scheduledReminder,
      nextState: {
        ...quizRes.nextState,
        voiceState: 'speaking',
        messages: [...quizRes.nextState.messages, userMsg, agentMsg],
      },
    };
  }

  // 0a2. Spoken Daily Briefing (instant, deterministic, zero LLM latency)
  if (/\b(morning briefing|daily briefing|give me my briefing|brief me)\b/i.test(lower)) {
    const briefing = buildDailyBriefing(state);
    const userMsg: TranscriptMessage = {
      id: `m-u-${Date.now()}-${state.messages.length}`,
      speaker: 'user',
      text,
      timestamp: nowLabel,
    };
    const agentMsg: TranscriptMessage = {
      id: `m-a-${Date.now()}-${state.messages.length + 1}`,
      speaker: 'agent',
      text: briefing,
      timestamp: nowLabel,
    };
    return {
      agentReply: briefing,
      action: { action: 'query_tasks', scope: 'all' },
      didMutateMemory: false,
      nextState: {
        ...state,
        voiceState: 'speaking',
        messages: [...state.messages, userMsg, agentMsg],
      },
    };
  }

  // 0a3. Active Recall Quiz Mode start ("quiz me on Computer Security")
  if (/\bquiz me\b/i.test(lower)) {
    const topic =
      text.match(/quiz me\s+(?:on|about)\s+(.+)/i)?.[1]?.trim() ||
      state.memories[0]?.title ||
      'Computer Security';
    const started = startQuizSession(state, topic);
    const userMsg: TranscriptMessage = {
      id: `m-u-${Date.now()}-${state.messages.length}`,
      speaker: 'user',
      text,
      timestamp: nowLabel,
    };
    const agentMsg: TranscriptMessage = {
      id: `m-a-${Date.now()}-${state.messages.length + 1}`,
      speaker: 'agent',
      text: started.reply,
      timestamp: nowLabel,
    };
    return {
      agentReply: started.reply,
      action: null,
      didMutateMemory: false,
      nextState: {
        ...started.nextState,
        voiceState: 'speaking',
        messages: [...started.nextState.messages, userMsg, agentMsg],
      },
    };
  }

  // 0a4. Smart Snooze ("snooze 15 min")
  if (/\bsnooze\b/i.test(lower)) {
    const mins = Number(lower.match(/\b(\d{1,3})\s*(?:m|min|mins|minutes)\b/)?.[1] ?? 15);
    const snoozeRes = executeAgentAction(
      state,
      { action: 'set_reminder', time: `In ${mins} min`, message: `Snoozed check-in` },
      nowLabel
    );
    const userMsg: TranscriptMessage = {
      id: `m-u-${Date.now()}-${state.messages.length}`,
      speaker: 'user',
      text,
      timestamp: nowLabel,
    };
    const agentMsg: TranscriptMessage = {
      id: `m-a-${Date.now()}-${state.messages.length + 1}`,
      speaker: 'agent',
      text: `Snoozed for ${mins} minutes.`,
      timestamp: nowLabel,
    };
    return {
      agentReply: `Snoozed for ${mins} minutes.`,
      action: { action: 'set_reminder', time: `In ${mins} min`, message: 'Snoozed check-in' },
      didMutateMemory: true,
      scheduledReminder: snoozeRes.scheduledReminder,
      nextState: {
        ...snoozeRes.nextState,
        voiceState: 'speaking',
        messages: [...snoozeRes.nextState.messages, userMsg, agentMsg],
      },
    };
  }

  // 0a5. Direct Voice Focus Timer ("start a 45 minute timer", "start a 25m focus timer")
  const timerMatch = lower.match(
    /\bstart\s+(?:a\s+)?(?:(\d{1,3})\s*(?:m|min|mins|minute|minutes)\s+)?(?:focus\s+)?timer(?:\s+for\s+(\d{1,3})\s*(?:m|min|mins|minute|minutes))?\b/i
  );
  if (timerMatch) {
    const mins = Number(timerMatch[1] ?? timerMatch[2] ?? 25);
    const label =
      text
        .replace(/^.*?\btimer\b/i, '')
        .replace(/^\s*(?:for\s+\d{1,3}\s*(?:m|min|mins|minute|minutes))?\s*(?:for|on)?\s*/i, '')
        .trim() || state.tracking.activity || 'Focus Block';
    const started = startFocusTimer(state, label, mins);
    const userMsg: TranscriptMessage = {
      id: `m-u-${Date.now()}-${state.messages.length}`,
      speaker: 'user',
      text,
      timestamp: nowLabel,
    };
    const agentMsg: TranscriptMessage = {
      id: `m-a-${Date.now()}-${state.messages.length + 1}`,
      speaker: 'agent',
      text: started.reply,
      timestamp: nowLabel,
    };
    return {
      agentReply: started.reply,
      action: null,
      didMutateMemory: false,
      nextState: {
        ...started.nextState,
        voiceState: 'speaking',
        messages: [...started.nextState.messages, userMsg, agentMsg],
      },
    };
  }

  // 0a6. Attach note to a task/exam ("add note to security midterm: focus on Kerberos")
  const noteMatch = text.match(/^(?:add\s+)?note\s+to\s+([^:]+):\s*(.+)$/i);
  if (noteMatch) {
    const noteRes = executeAgentAction(
      state,
      { action: 'add_note', taskQuery: noteMatch[1].trim(), content: noteMatch[2].trim() },
      nowLabel
    );
    const userMsg: TranscriptMessage = {
      id: `m-u-${Date.now()}-${state.messages.length}`,
      speaker: 'user',
      text,
      timestamp: nowLabel,
    };
    const agentMsg: TranscriptMessage = {
      id: `m-a-${Date.now()}-${state.messages.length + 1}`,
      speaker: 'agent',
      text: noteRes.reply,
      timestamp: nowLabel,
    };
    return {
      agentReply: noteRes.reply,
      action: { action: 'add_note', taskQuery: noteMatch[1].trim(), content: noteMatch[2].trim() },
      didMutateMemory: true,
      nextState: {
        ...noteRes.nextState,
        voiceState: 'speaking',
        messages: [...noteRes.nextState.messages, userMsg, agentMsg],
      },
    };
  }

  const userMsg: TranscriptMessage = {
    id: `m-u-${Date.now()}-${state.messages.length}`,
    speaker: 'user',
    text,
    timestamp: nowLabel,
  };

  let nextTracking: TrackingContext = { ...state.tracking };
  let nextMemories: MemoryItem[] = [...state.memories];
  let nextGoals: GoalItem[] = [...state.goals];
  let nextReminders: ReminderItem[] = [...state.reminders];
  let nextSpokenTimeline: SpokenLogEntry[] = [...state.spokenTimeline];
  let nextDayBlocks: DayBlock[] = [...state.dayBlocks];
  let nextPendingConfirmation: PendingConfirmation | null = state.pendingConfirmation;
  let scheduledReminder: ReminderItem | null = null;
  let agentReply = '';
  let action: AgentAction | null = null;
  let didMutateMemory = false;

  const extractedTime = extractTimeFromText(text);

  // 0b. Delete task / cancel reminder or schedule (ALWAYS requires confirmation!)
  if (/\b(delete|remove|cancel)\b/.test(lower) && /\b(reminder|nudge|schedule)\b/.test(lower)) {
    const cancelRes = executeAgentAction(
      state,
      { action: 'cancel_reminder', query: extractedTime ?? text, time: extractedTime ?? undefined },
      nowLabel
    );
    action = { action: 'cancel_reminder', query: extractedTime ?? text };
    nextPendingConfirmation = cancelRes.pendingConfirmation;
    agentReply = cancelRes.reply;
  } else if (/\b(delete|remove|forget)\b/.test(lower)) {
    const cleanedQuery = text
      .replace(/^(please\s+)?(delete|remove|forget)\s+(the\s+|my\s+)?/i, '')
      .replace(/\s+(task|exam|quiz|item)$/i, '')
      .trim();
    const deleteRes = executeAgentAction(
      state,
      { action: 'delete_task', query: cleanedQuery || text },
      nowLabel
    );
    action = { action: 'delete_task', query: cleanedQuery || text };
    nextPendingConfirmation = deleteRes.pendingConfirmation;
    agentReply = deleteRes.reply;
  }
  // 0c. Set goal
  else if (/\b(set a goal|new goal|my goal is|add goal|goal:)\b/i.test(lower)) {
    const goalTitle = text
      .replace(/^(please\s+)?(set a goal|new goal|my goal is|add goal|goal:)\s*(to\s+)?/i, '')
      .trim();
    if (goalTitle.length >= 3) {
      const goalRes = executeAgentAction(
        state,
        { action: 'set_goal', title: goalTitle.charAt(0).toUpperCase() + goalTitle.slice(1) },
        nowLabel
      );
      nextGoals = goalRes.nextState.goals;
      nextSpokenTimeline = goalRes.nextState.spokenTimeline;
      action = { action: 'set_goal', title: goalTitle.charAt(0).toUpperCase() + goalTitle.slice(1) };
      didMutateMemory = goalRes.didMutateMemory;
      agentReply = goalRes.reply;
    }
  }
  // 0d. Fuzzy task completion ("I already finished the security notes")
  else if (
    !/^(log|record|track)\s+/i.test(text) &&
    /\b(already finished|finished|completed|done with|mark .* done|mark .* complete)\b/i.test(
      lower
    ) &&
    !/\b(done coding|finished coding|wrapped up)\b/i.test(lower)
  ) {
    const query = text
      .replace(/^(i\s+)?(already\s+)?(finished|completed|done with|mark)\s+(the\s+|my\s+)?/i, '')
      .replace(/\s+(as\s+)?(done|complete|completed)$/i, '')
      .trim();
    const compRes = executeAgentAction(state, { action: 'complete_task', query }, nowLabel);
    nextMemories = compRes.nextState.memories;
    nextSpokenTimeline = compRes.nextState.spokenTimeline;
    nextPendingConfirmation = compRes.pendingConfirmation;
    action = { action: 'complete_task', query };
    didMutateMemory = compRes.didMutateMemory;
    agentReply = compRes.reply;
  }
  // 0e. Query tasks / goals / reminders (read-only)
  else if (
    /\b(what are my tasks|list my tasks|show my tasks|my goals|my reminders|what do i have due|what tasks|on my plate|what's on my plate|whats on my plate|due today|today's plan)\b/i.test(
      lower
    )
  ) {
    const scope = /goal/i.test(lower) ? 'goals' : /reminder/i.test(lower) ? 'reminders' : 'all';
    action = { action: 'query_tasks', scope };
    agentReply = buildTaskQuerySummary(state, scope);
  }
  // 1. Explicit add exam/task/deadline
  else if (
    /\b(add|remember|save|have a|have an|new)\b/.test(lower) &&
    /\b(exam|quiz|midterm|lab|assignment|homework|paper|task|deadline|due)\b/.test(lower)
  ) {
    const cleaned = text
      .replace(/^(add|remember|save|i have a|i have an|new)\s+/i, '')
      .replace(/\s+(on|due|for)\s+(next week|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday).*$/i, '')
      .replace(/\s+(next week|tomorrow).*$/i, '')
      .trim();
    const title =
      cleaned.length > 2
        ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
        : 'Upcoming Exam';
    const isNextWeek = /\bnext week\b/i.test(lower);
    const dueMatch = text.match(/\b(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
    const dueLabel = isNextWeek
      ? 'next week'
      : dueMatch
        ? `due ${dueMatch[1].charAt(0).toUpperCase() + dueMatch[1].slice(1).toLowerCase()}`
        : 'this week';
    const countdownLabel = isNextWeek
      ? 'Next week'
      : dueMatch && dueMatch[1].toLowerCase() === 'tomorrow'
        ? '1d left'
        : dueMatch
          ? `Due ${dueMatch[1].slice(0, 3).charAt(0).toUpperCase() + dueMatch[1].slice(1, 3).toLowerCase()}`
          : '4d left';
    const isExam = /\b(exam|quiz|midterm)\b/i.test(lower);

    const newItem: MemoryItem = {
      id: `mem-${Date.now()}`,
      title,
      category: isExam ? 'exam' : 'task',
      dueLabel,
      countdownLabel,
      heardAtLabel: `Heard at ${nowLabel}`,
      contextNote: 'Captured from voice conversation.',
      durationMinutes: isExam ? 45 : 30,
      priority: isExam ? 'high' : 'medium',
    };

    nextMemories = [newItem, ...nextMemories];
    nextSpokenTimeline = [
      ...nextSpokenTimeline,
      {
        id: `log-${Date.now()}`,
        timeLabel: nowLabel,
        summary: `Captured ${title} (${countdownLabel})`,
      },
    ];
    action = {
      action: 'add_task',
      title,
      category: isExam ? 'exam' : 'task',
      countdown: countdownLabel,
      durationMinutes: newItem.durationMinutes,
    };
    didMutateMemory = true;
    agentReply = `Saved ${title} (${countdownLabel}) to memory. I'll fold a prep block into your plan.`;
  }
  // 2. Explicit transition to studying / review
  else if (/\b(done coding|finished coding|wrapped up|ready to review|start studying|let's study|quiz me)\b/.test(lower)) {
    const primaryExam =
      nextMemories.find((m) => m.category === 'exam') ?? nextMemories[0];
    const focusTitle = primaryExam ? primaryExam.title : 'Midterm Review';
    const activityName = focusTitle.includes('Review') ? focusTitle : `${focusTitle} Review`;

    nextTracking = {
      activity: 'Midterm Review',
      nextNudge: extractedTime ?? '9:15 PM',
      activeItemId: primaryExam?.id ?? null,
    };

    nextSpokenTimeline = [
      ...nextSpokenTimeline,
      {
        id: `log-${Date.now()}`,
        timeLabel: nowLabel,
        summary: `Started ${focusTitle} review`,
      },
    ];

    nextDayBlocks = [
      {
        id: 'blk-active-review',
        timeLabel: 'Now',
        title: activityName,
        detail: '45 min active recall · crypto & access control',
        status: 'active',
      },
      {
        id: 'blk-after-review',
        timeLabel: nextTracking.nextNudge,
        title: 'Quick Recall Check',
        detail: '3-question verbal check before break',
        status: 'next',
      },
      {
        id: 'blk-winddown',
        timeLabel: '10:00 PM',
        title: 'Wind Down',
        detail: 'Wrap up study notes for tomorrow',
        status: 'later',
      },
    ];

    action = {
      action: 'log_activity',
      summary: `Started ${focusTitle} review`,
      activity: 'Midterm Review',
    };
    didMutateMemory = true;
    agentReply = `Nice work wrapping up. Starting your 45-minute ${focusTitle} block now—want to open with asymmetric crypto or access control?`;
  }
  // 3. Explicit reminder / schedule / reschedule (including "put dentist tomorrow at 10:30" & "move dinner reminder to 9 PM")
  else if (
    extractedTime &&
    /\b(push|remind|move|later|delay|nudge|schedule|set|add|put)\b/.test(lower)
  ) {
    const isMoveExisting =
      /\b(move|reschedule|shift|push)\b/.test(lower) && /\breminder\b/.test(lower);
    const moveMatch = isMoveExisting
      ? findMatchingRemindersInStore(
          state,
          text
            .replace(/^(please\s+)?(move|reschedule|shift|push)\s+(the\s+|my\s+)?/i, '')
            .replace(/\s+(reminder\s+)?(to|for|at)\s+.*$/i, '')
            .trim()
        )[0]?.item
      : undefined;

    if (moveMatch) {
      nextTracking = { ...nextTracking, nextNudge: extractedTime };
      nextReminders = nextReminders.map((r) =>
        r.id === moveMatch.id ? { ...r, timeLabel: extractedTime } : r
      );
      scheduledReminder = { ...moveMatch, timeLabel: extractedTime };
      action = {
        action: 'set_reminder',
        time: extractedTime,
        message: moveMatch.message,
      };
      didMutateMemory = true;
      agentReply = `Moved "${moveMatch.message}" to ${extractedTime}.`;
    } else {
      const reminderMsg = text
        .replace(
          /^(please\s+)?(add a reminder|add a schedule|remind me to|remind me|set a reminder to|set a reminder|schedule|put)\s*/i,
          ''
        )
        .replace(/\b(tomorrow|today)\b/gi, '')
        .replace(/\b(at|for)\s+\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)?.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const res = executeAgentAction(
        {
          ...state,
          tracking: nextTracking,
          memories: nextMemories,
          goals: nextGoals,
          reminders: nextReminders,
          spokenTimeline: nextSpokenTimeline,
          dayBlocks: nextDayBlocks,
        },
        {
          action: 'set_reminder',
          time: extractedTime,
          message:
            reminderMsg.length > 2
              ? reminderMsg
              : `Check back in on ${nextTracking.activity}`,
        },
        nowLabel
      );
      nextTracking = res.nextState.tracking;
      nextReminders = res.nextState.reminders;
      nextSpokenTimeline = res.nextState.spokenTimeline;
      nextDayBlocks = res.nextState.dayBlocks;
      scheduledReminder = res.scheduledReminder;
      action = {
        action: 'set_reminder',
        time: extractedTime,
        message:
          reminderMsg.length > 2
            ? reminderMsg
            : `Check back in on ${nextTracking.activity}`,
      };
      didMutateMemory = res.didMutateMemory;
      agentReply = res.didMutateMemory
        ? `Reminder scheduled for ${extractedTime}.`
        : res.reply;
    }
  }
  // 4. Explicit log activity command (e.g. "log finished chapter 3")
  else if (/^(log|record|track)\s+(.+)/i.test(text)) {
    const summaryRaw = text.replace(/^(log|record|track)\s+/i, '').trim();
    if (!isTimelineNoise(summaryRaw)) {
      nextSpokenTimeline = [
        ...nextSpokenTimeline,
        {
          id: `log-${Date.now()}`,
          timeLabel: nowLabel,
          summary: summaryRaw.charAt(0).toUpperCase() + summaryRaw.slice(1),
        },
      ];
      action = {
        action: 'log_activity',
        summary: summaryRaw.charAt(0).toUpperCase() + summaryRaw.slice(1),
      };
      didMutateMemory = true;
      agentReply = `Logged "${summaryRaw}" to today's timeline.`;
    } else {
      agentReply = 'Tell me a quick note with a few words and I will log it.';
    }
  }
  // 5. Priority / schedule question (read-only: zero DB writes)
  else if (/\b(what next|what should i do|what's my plan|whats my plan|priority|prioritize|my schedule)\b/.test(lower)) {
    const urgent = nextMemories.find((m) => m.priority === 'high') ?? nextMemories[0];
    if (urgent) {
      agentReply = `${urgent.title} (${urgent.dueLabel}) is your highest priority. Finish ${nextTracking.activity.toLowerCase()} by ${nextTracking.nextNudge}, then give it ${urgent.durationMinutes} minutes.`;
    } else {
      agentReply = `Your slate is clear right now. Wrap up ${nextTracking.activity.toLowerCase()} and take the evening off.`;
    }
  }
  // 6. Casual greetings, fragments, and general Q&A (ZERO DB writes!)
  else {
    agentReply = buildCasualReply(lower, state);
  }

  const agentMsg: TranscriptMessage = {
    id: `m-a-${Date.now()}-${state.messages.length + 1}`,
    speaker: 'agent',
    text: agentReply,
    timestamp: nowLabel,
  };

  return {
    agentReply,
    action,
    didMutateMemory,
    pendingConfirmation: nextPendingConfirmation,
    scheduledReminder,
    nextState: {
      ...state,
      voiceState: 'speaking',
      messages: [...state.messages, userMsg, agentMsg],
      tracking: nextTracking,
      memories: nextMemories,
      goals: nextGoals,
      reminders: nextReminders,
      spokenTimeline: nextSpokenTimeline,
      dayBlocks: nextDayBlocks,
      pendingConfirmation: nextPendingConfirmation,
    },
  };
}

export function generateProactiveNudge(
  state: AgentStore,
  nowLabel: string = formatCurrentTime()
): ProcessReplyResult {
  const highPriority = state.memories[0];
  const prompts = [
    highPriority
      ? `Quick check-in—still planning to switch to ${highPriority.title} at ${state.tracking.nextNudge}?`
      : `Quick check-in—how's ${state.tracking.activity.toLowerCase()} going?`,
    'If your code is compiling cleanly, we can do a 10-minute verbal warmup right now.',
    `Still holding your ${state.tracking.nextNudge} nudge. Just say the word to push it back.`,
  ];

  const agentReply = prompts[state.nudgeCursor % prompts.length];
  const agentMsg: TranscriptMessage = {
    id: `m-proactive-${Date.now()}-${state.messages.length}`,
    speaker: 'agent',
    text: agentReply,
    timestamp: nowLabel,
  };

  return {
    agentReply,
    action: null,
    didMutateMemory: false,
    nextState: {
      ...state,
      voiceState: 'speaking',
      messages: [...state.messages, agentMsg],
      nudgeCursor: state.nudgeCursor + 1,
    },
  };
}

export function startNewMemoryPrompt(
  state: AgentStore,
  nowLabel: string = formatCurrentTime()
): ProcessReplyResult {
  const agentReply = "I'm listening—say an exam, task, or reminder to save it.";
  const agentMsg: TranscriptMessage = {
    id: `m-capture-${Date.now()}-${state.messages.length}`,
    speaker: 'agent',
    text: agentReply,
    timestamp: nowLabel,
  };
  return {
    agentReply,
    action: null,
    didMutateMemory: false,
    nextState: {
      ...state,
      voiceState: 'listening',
      messages: [...state.messages, agentMsg],
    },
  };
}

export function focusMemoryItem(
  state: AgentStore,
  itemId: string,
  nowLabel: string = formatCurrentTime()
): ProcessReplyResult {
  const item = state.memories.find((m) => m.id === itemId);
  if (!item) {
    return {
      nextState: state,
      agentReply: '',
      action: null,
      didMutateMemory: false,
    };
  }

  const shortActivity = item.title.length > 20 ? `${item.title.slice(0, 18).trim()}…` : item.title;
  const agentReply = `Switching focus to ${item.title}. Let's run a ${item.durationMinutes}-minute block.`;
  const agentMsg: TranscriptMessage = {
    id: `m-focus-${Date.now()}`,
    speaker: 'agent',
    text: agentReply,
    timestamp: nowLabel,
  };

  const nextDayBlocks: DayBlock[] = [
    {
      id: `blk-focus-${item.id}`,
      timeLabel: 'Now',
      title: item.title,
      detail: `${item.durationMinutes} min focused session`,
      status: 'active',
    },
    ...state.dayBlocks.filter((b) => b.status !== 'active'),
  ];

  return {
    agentReply,
    action: {
      action: 'log_activity',
      summary: `Pivoted focus to ${item.title}`,
      activity: shortActivity,
    },
    didMutateMemory: true,
    nextState: {
      ...state,
      voiceState: 'speaking',
      tracking: {
        activity: shortActivity,
        nextNudge: `In ${item.durationMinutes} min`,
        activeItemId: item.id,
      },
      spokenTimeline: [
        ...state.spokenTimeline,
        {
          id: `log-focus-${Date.now()}`,
          timeLabel: nowLabel,
          summary: `Pivoted focus to ${item.title}`,
        },
      ],
      dayBlocks: nextDayBlocks,
      messages: [...state.messages, agentMsg],
    },
  };
}

export function updateMemoryItem(
  state: AgentStore,
  itemId: string,
  patch: { title: string; countdownLabel: string }
): AgentStore {
  return {
    ...state,
    memories: state.memories.map((item) =>
      item.id === itemId
        ? {
            ...item,
            title: patch.title.trim(),
            countdownLabel: patch.countdownLabel.trim(),
            dueLabel: patch.countdownLabel.trim().toLowerCase(),
          }
        : item
    ),
  };
}

export function forgetMemoryItem(state: AgentStore, itemId: string): AgentStore {
  const remaining = state.memories.filter((m) => m.id !== itemId);
  const tracking =
    state.tracking.activeItemId === itemId
      ? { ...state.tracking, activeItemId: remaining[0]?.id ?? null }
      : state.tracking;
  return {
    ...state,
    memories: remaining,
    tracking,
  };
}

export function deleteTimelineEntry(state: AgentStore, entryId: string): AgentStore {
  return {
    ...state,
    spokenTimeline: state.spokenTimeline.filter((e) => e.id !== entryId),
  };
}

export function cleanupNoiseFromTimeline(state: AgentStore): AgentStore {
  return {
    ...state,
    spokenTimeline: filterNoiseTimelineEntries(state.spokenTimeline),
  };
}

export function getProactivePriorityCopy(state: AgentStore): {
  headline: string;
  body: string;
  itemId: string | null;
  durationMinutes: number;
} {
  const topItem =
    state.memories.find((m) => m.id === state.tracking.activeItemId) ??
    state.memories.find((m) => m.priority === 'high') ??
    state.memories[0];

  if (!topItem) {
    return {
      headline: 'Clear evening ahead',
      body: `No urgent deadlines captured. Currently tracking ${state.tracking.activity.toLowerCase()} with your next check-in at ${state.tracking.nextNudge}.`,
      itemId: null,
      durationMinutes: 30,
    };
  }

  return {
    headline: `${topItem.title} (${topItem.dueLabel})`,
    body: `You planned to study tonight at ${state.tracking.nextNudge}.`,
    itemId: topItem.id,
    durationMinutes: topItem.durationMinutes,
  };
}

export function getRamPressure(
  ramUsedGb: number,
  ramTotalGb: number
): { percent: number; level: RamPressureLevel; label: string } {
  const safeTotal = ramTotalGb > 0 ? ramTotalGb : 4.0;
  const percent = Math.min(100, Math.max(0, Math.round((ramUsedGb / safeTotal) * 100)));
  if (percent >= 83) {
    return { percent, level: 'tight', label: 'Tight RAM' };
  }
  if (percent >= 65) {
    return { percent, level: 'elevated', label: 'Elevated' };
  }
  return { percent, level: 'optimal', label: 'Optimal' };
}

export function getRelativeNudgeHint(
  nextNudge: string,
  now: Date = new Date()
): string | null {
  if (/^in\s+\d+/i.test(nextNudge)) return null;
  const parsed = parseTimeLabelToHourMinute(nextNudge);
  if (!parsed) return null;

  const target = new Date(now.getTime());
  target.setHours(parsed.hour, parsed.minute, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  const diffMin = Math.round((target.getTime() - now.getTime()) / 60000);
  if (diffMin <= 0) return 'now';
  if (diffMin < 60) return `in ${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
}

export function formatTime24To12(time24: string): string | null {
  const match = time24.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  const rawHour = Number(match[1]);
  const minute = match[2];
  const meridiem = rawHour >= 12 ? 'PM' : 'AM';
  const hour12 = rawHour % 12 || 12;
  const paddedHour = hour12.toString().padStart(2, '0');
  return `${paddedHour}:${minute} ${meridiem}`;
}

export function parseTimeLabelToHourMinute(
  label: string
): { hour: number; minute: number } | null {
  const match = label.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hour = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hour += 12;
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function parseTimeLabelToMinutes(label: string): number {
  const parsed = parseTimeLabelToHourMinute(label);
  if (!parsed) return 0;
  return parsed.hour * 60 + parsed.minute;
}

export function addCheckInSlot(
  slots: CheckInSlot[],
  time24: string
): { slots: CheckInSlot[]; error?: string } {
  const formatted = formatTime24To12(time24);
  if (!formatted) {
    return { slots, error: 'Choose a valid check-in time (HH:MM).' };
  }
  const exists = slots.some(
    (s) => s.timeLabel.toLowerCase() === formatted.toLowerCase()
  );
  if (exists) {
    return { slots, error: `${formatted} is already scheduled.` };
  }
  const next = [
    ...slots,
    {
      id: `slot-${time24.replace(':', '')}-${Date.now()}`,
      timeLabel: formatted,
      enabled: true,
      isCustom: true,
    },
  ].sort(
    (a, b) => parseTimeLabelToMinutes(a.timeLabel) - parseTimeLabelToMinutes(b.timeLabel)
  );
  return { slots: next };
}

export function toggleCheckInSlot(slots: CheckInSlot[], slotId: string): CheckInSlot[] {
  return slots.map((slot) =>
    slot.id === slotId ? { ...slot, enabled: !slot.enabled } : slot
  );
}

export function removeCheckInSlot(slots: CheckInSlot[], slotId: string): CheckInSlot[] {
  return slots.filter((slot) => slot.id !== slotId);
}

export function createModelFromFilename(
  filename: string,
  sizeBytes?: number,
  fileUri?: string
): LocalModelOption {
  const cleanBase = filename.replace(/\.gguf$/i, '').trim() || 'Custom-Local-Model';
  const quantMatch = cleanBase.match(/(Q\d_[A-Z0-9_]+|F16|IQ\d_[A-Z]+)/i);
  const quantization = quantMatch ? quantMatch[1].toUpperCase() : 'Q4_K_M';
  const nameWithoutQuant = cleanBase.replace(new RegExp(`[-_.]?${quantization}`, 'i'), '');
  const sizeMb =
    sizeBytes && sizeBytes > 0
      ? Math.max(1, Math.round(sizeBytes / (1024 * 1024)))
      : 540;
  const ramUsedGb = Number(
    Math.min(3.6, Math.max(0.9, 0.95 + (sizeMb / 1024) * 1.15)).toFixed(1)
  );

  return {
    id: `imported-${cleanBase.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: `${nameWithoutQuant || cleanBase} (${quantization})`,
    quantization,
    sizeMb,
    contextLength: 1024,
    ramUsedGb,
    ramTotalGb: 4.0,
    statusLabel: 'On disk · Tap to load · n_ctx 1024',
    fileUri,
    isCatalogPreset: false,
  };
}

export function getStatusLabel(voiceState: AgentVoiceState): string {
  switch (voiceState) {
    case 'idle':
      return 'Offline Agent · Ready';
    case 'listening':
      return 'Offline Agent · Listening';
    case 'settling':
      return 'Offline Agent · Settling…';
    case 'speaking':
      return 'Offline Agent · Speaking';
    case 'thinking':
      return 'Offline Agent · Thinking';
    case 'cooldown':
      return 'Offline Agent · Ready Soon';
    case 'paused':
      return 'Offline Agent · Mic Paused';
    case 'ended':
      return 'Offline Agent · Standby';
  }
}
