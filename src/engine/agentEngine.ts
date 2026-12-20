import type {
  AgentAction,
  AgentStore,
  AgentVoiceState,
  CheckInSlot,
  DayBlock,
  LocalModelOption,
  MemoryItem,
  ParsedLlmResponse,
  ProcessReplyResult,
  RamPressureLevel,
  SpokenLogEntry,
  TrackingContext,
  TranscriptMessage,
  VoiceProfile,
} from './types';

export * from './types';

export const LOCAL_MODELS: LocalModelOption[] = [
  {
    id: 'qwen2.5-0.5b-q4',
    name: 'Qwen2.5-0.5B-Instruct (Q4_K_M)',
    quantization: 'Q4_K_M',
    sizeMb: 412,
    contextLength: 1024,
    ramUsedGb: 1.4,
    ramTotalGb: 4.0,
    statusLabel: 'Not imported · Import .gguf from Files',
    isCatalogPreset: true,
  },
  {
    id: 'llama-3.2-1b-q4',
    name: 'Llama-3.2-1B-Instruct (Q4_K_M)',
    quantization: 'Q4_K_M',
    sizeMb: 768,
    contextLength: 1024,
    ramUsedGb: 2.8,
    ramTotalGb: 4.0,
    statusLabel: 'Not imported · Import .gguf from Files',
    isCatalogPreset: true,
  },
  {
    id: 'phi-3.5-mini-q4',
    name: 'Phi-3.5-Mini-3.8B (Q4_K_S)',
    quantization: 'Q4_K_S',
    sizeMb: 2180,
    contextLength: 1024,
    ramUsedGb: 3.5,
    ramTotalGb: 4.0,
    statusLabel: 'Not imported · Heavy for 4 GB RAM',
    isCatalogPreset: true,
  },
];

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
  /^(hi|hey|hello|yo|sup|ok|okay|yeah|yep|yup|no|nope|nah|um+|uh+|hmm+|hm+|ah+|oh+|not|im|i'm|the|and|but|so|well|test|testing|mic|kora)[.!?,\s]*$/i,
  /^(how are you|what's up|whats up|good morning|good afternoon|good evening|good night|thank you|thanks|bye|goodbye|never mind|nevermind)[.!?,\s]*$/i,
];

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
  return entries.filter((entry) => !isTimelineNoise(entry.summary));
}

export function isCasualGreetingOrQuestion(rawText: string): boolean {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return true;

  const hasExplicitActionIntent =
    /\b(add|remember|save|log|record|track|remind|push|move|delay|nudge|schedule|set\s+(?:a\s+)?reminder)\b/.test(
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
      activeModel: LOCAL_MODELS[0],
      selectedVoiceId: KOKORO_VOICE_PRESETS[0].id,
      continuousHandsFree: true,
      fullDuplexBargeIn: false,
      speechSpeed: 1.0,
      proactiveNudges: true,
      checkInSlots: DEFAULT_CHECK_IN_SLOTS.map((slot) => ({ ...slot })),
      speakerMuted: false,
      gpuLayers: 24,
    },
    nudgeCursor: 0,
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
  const exactMatch = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (exactMatch) {
    const hour = exactMatch[1];
    const minute = exactMatch[2] ?? '00';
    const meridiem = exactMatch[3].toUpperCase();
    return `${hour}:${minute} ${meridiem}`;
  }

  const relativeMinutes = text.match(/\bin\s+(\d{1,2})\s*(?:min|mins|minutes)\b/i);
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
export function buildLlmPrompt(transcript: string, state: AgentStore): string {
  const topDeadlines = state.memories
    .slice(0, 3)
    .map((m) => `- ${m.title} (${m.countdownLabel})`)
    .join('\n');

  const isCasual = isCasualGreetingOrQuestion(transcript);

  const systemPrompt = isCasual
    ? [
        'You are Kora, a sharp, direct offline voice assistant.',
        'Answer in 1-2 short spoken sentences (max 30 words). Plain text only. NO JSON.',
        `Focus: ${state.tracking.activity} | Nudge: ${state.tracking.nextNudge}`,
        topDeadlines ? `Deadlines:\n${topDeadlines}` : 'Deadlines: none',
      ].join('\n')
    : [
        'You are Kora, a sharp, direct offline voice assistant.',
        'Reply in 1 short sentence (max 20 words), then a single JSON action line. Copy exact times and topics from the user.',
        '- Started/finished/working on an activity (e.g. "I just started studying...", "I finished..."):',
        '{"action":"log_activity","summary":"Finished reading chapter 3 notes","activity":"Reading"}',
        '- Add/save an exam, quiz, or task:',
        '{"action":"add_task","title":"OS Quiz","category":"exam","countdown":"Next week","durationMinutes":45}',
        '- Set/move a reminder (always include "message" with the topic when present, e.g. "review after dinner"):',
        '{"action":"set_reminder","time":"7:00 AM","message":"stretch before work"}',
        'If none apply, reply in plain text with NO JSON.',
        `Focus: ${state.tracking.activity} | Nudge: ${state.tracking.nextNudge}`,
        topDeadlines ? `Deadlines:\n${topDeadlines}` : 'Deadlines: none',
      ].join('\n');

  if (isCasual) {
    return `<|im_start|>system\n${systemPrompt}<|im_end|>\n<|im_start|>user\n${transcript.trim()}<|im_end|>\n<|im_start|>assistant\n`;
  }

  return [
    `<|im_start|>system\n${systemPrompt}<|im_end|>`,
    `<|im_start|>user\nI finished reading chapter 3 notes<|im_end|>`,
    `<|im_start|>assistant\nNice work logging that.\n{"action":"log_activity","summary":"Finished reading chapter 3 notes","activity":"Reading"}<|im_end|>`,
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

  if (action === 'add_task' && typeof obj.title === 'string' && obj.title.trim().length >= 3) {
    const rawCat = obj.category;
    const category =
      rawCat === 'exam' || rawCat === 'task' || rawCat === 'routine' ? rawCat : 'task';
    const durationMinutes =
      typeof obj.durationMinutes === 'number' && Number.isFinite(obj.durationMinutes)
        ? Math.max(10, Math.min(240, Math.round(obj.durationMinutes)))
        : category === 'exam'
          ? 45
          : 30;
    return {
      action: 'add_task',
      title: obj.title.trim(),
      category,
      countdown:
        typeof obj.countdown === 'string' && obj.countdown.trim()
          ? obj.countdown.trim()
          : '4d left',
      durationMinutes,
    };
  }

  if (action === 'set_reminder' && typeof obj.time === 'string' && obj.time.trim()) {
    return {
      action: 'set_reminder',
      time: obj.time.trim(),
      message:
        typeof obj.message === 'string' && obj.message.trim()
          ? obj.message.trim()
          : undefined,
    };
  }

  return null;
}

/**
 * Separates a raw LLM response into a clean short spoken reply and an optional valid JSON action.
 * Malformed or incomplete JSON fragments are stripped cleanly from the spoken reply.
 */
export function parseLlmResponse(rawText: string): ParsedLlmResponse {
  const cleaned = rawText
    .replace(/<\|im_end\|>/g, '')
    .replace(/<\|endoftext\|>/g, '')
    .replace(/<\/s>/g, '')
    .trim();

  if (!cleaned) {
    return { reply: "I'm listening—what's on your mind?", action: null };
  }

  let jsonSnippet: string | null = null;
  let fullMatchText: string | null = null;
  let hadMalformedJson = false;

  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    jsonSnippet = fencedMatch[1].trim();
    fullMatchText = fencedMatch[0];
  } else {
    const inlineMatch = cleaned.match(/(\{[^{}]*"action"[^{}]*\})\s*$/);
    if (inlineMatch) {
      jsonSnippet = inlineMatch[1];
      fullMatchText = inlineMatch[0];
    } else {
      // Catch truncated/malformed JSON trailing after text (e.g. `{"action":"add_ta`)
      const brokenMatch = cleaned.match(/(\{\s*"action"[\s\S]*)$/);
      if (brokenMatch) {
        hadMalformedJson = true;
        fullMatchText = brokenMatch[0];
      }
    }
  }

  let parsedAction: AgentAction | null = null;
  let reply = cleaned;

  if (jsonSnippet && fullMatchText) {
    try {
      const obj = JSON.parse(jsonSnippet);
      parsedAction = normalizeAction(obj);
      if (!parsedAction) hadMalformedJson = true;
    } catch {
      parsedAction = null;
      hadMalformedJson = true;
    }
    reply = cleaned.replace(fullMatchText, '').trim();
  } else if (hadMalformedJson && fullMatchText) {
    reply = cleaned.replace(fullMatchText, '').trim();
  }

  reply = reply.replace(/```/g, '').replace(/\s+/g, ' ').trim();
  if (!reply && parsedAction) {
    if (parsedAction.action === 'log_activity') reply = `Logged: ${parsedAction.summary}.`;
    if (parsedAction.action === 'add_task') reply = `Saved ${parsedAction.title} to memory.`;
    if (parsedAction.action === 'set_reminder') reply = `Reminder set for ${parsedAction.time}.`;
  }

  return {
    reply: reply || 'Got it.',
    action: parsedAction,
    hadMalformedJson: hadMalformedJson || undefined,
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
  if (action.action === 'log_activity') {
    if (isTimelineNoise(action.summary)) {
      return state;
    }
    const newLog: SpokenLogEntry = {
      id: `log-${Date.now()}`,
      timeLabel: nowLabel,
      summary: action.summary,
    };
    return {
      ...state,
      tracking: action.activity
        ? { ...state.tracking, activity: action.activity }
        : state.tracking,
      spokenTimeline: [...state.spokenTimeline, newLog],
    };
  }

  if (action.action === 'add_task') {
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
      priority: category === 'exam' ? 'high' : 'medium',
    };
    const newLog: SpokenLogEntry = {
      id: `log-${Date.now()}`,
      timeLabel: nowLabel,
      summary: `Captured ${action.title} (${countdown})`,
    };
    return {
      ...state,
      memories: [newItem, ...state.memories],
      spokenTimeline: [...state.spokenTimeline, newLog],
    };
  }

  // set_reminder
  const newLog: SpokenLogEntry = {
    id: `log-${Date.now()}`,
    timeLabel: nowLabel,
    summary: action.message
      ? `Reminder at ${action.time}: ${action.message}`
      : `Moved study nudge to ${action.time}`,
  };
  return {
    ...state,
    tracking: {
      ...state.tracking,
      nextNudge: action.time,
    },
    dayBlocks: state.dayBlocks.map((block) =>
      block.status === 'next' ? { ...block, timeLabel: action.time } : block
    ),
    spokenTimeline: [...state.spokenTimeline, newLog],
  };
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

  const userMsg: TranscriptMessage = {
    id: `m-u-${Date.now()}-${state.messages.length}`,
    speaker: 'user',
    text,
    timestamp: nowLabel,
  };

  let nextTracking: TrackingContext = { ...state.tracking };
  let nextMemories: MemoryItem[] = [...state.memories];
  let nextSpokenTimeline: SpokenLogEntry[] = [...state.spokenTimeline];
  let nextDayBlocks: DayBlock[] = [...state.dayBlocks];
  let agentReply = '';
  let action: AgentAction | null = null;
  let didMutateMemory = false;

  const extractedTime = extractTimeFromText(text);

  // 1. Explicit add exam/task/deadline
  if (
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
  // 3. Explicit reminder / reschedule
  else if (extractedTime && /\b(push|remind|move|later|delay|nudge|schedule|set)\b/.test(lower)) {
    nextTracking = {
      ...nextTracking,
      nextNudge: extractedTime,
    };
    nextSpokenTimeline = [
      ...nextSpokenTimeline,
      {
        id: `log-${Date.now()}`,
        timeLabel: nowLabel,
        summary: `Moved study nudge to ${extractedTime}`,
      },
    ];
    nextDayBlocks = nextDayBlocks.map((block) =>
      block.status === 'next' ? { ...block, timeLabel: extractedTime } : block
    );
    action = {
      action: 'set_reminder',
      time: extractedTime,
      message: `Check back in on ${nextTracking.activity}`,
    };
    didMutateMemory = true;
    agentReply = `Moved it. Stay focused on ${nextTracking.activity.toLowerCase()}—I'll check back in at ${extractedTime}.`;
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
    nextState: {
      ...state,
      voiceState: 'speaking',
      messages: [...state.messages, userMsg, agentMsg],
      tracking: nextTracking,
      memories: nextMemories,
      spokenTimeline: nextSpokenTimeline,
      dayBlocks: nextDayBlocks,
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

export function getRelativeNudgeHint(nextNudge: string): string | null {
  if (/^in\s+\d+/i.test(nextNudge)) return null;
  if (nextNudge === '8:30 PM') return 'in 48m';
  if (nextNudge === '9:15 PM') return 'in 1h 33m';
  if (nextNudge === '8:45 PM') return 'in 1h 3m';
  return null;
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
    case 'speaking':
      return 'Offline Agent · Speaking';
    case 'thinking':
      return 'Offline Agent · Thinking';
    case 'paused':
      return 'Offline Agent · Mic Paused';
    case 'ended':
      return 'Offline Agent · Standby';
  }
}
