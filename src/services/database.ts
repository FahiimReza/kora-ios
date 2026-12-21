import * as SQLite from 'expo-sqlite';
import {
  createInitialState,
  filterNoiseTimelineEntries,
  findMatchingItems,
  isTimelineNoise,
  type AgentStore,
  type CheckInSlot,
  type EngineSettings,
  type FuzzyMatchResult,
  type GoalItem,
  type GoalStatus,
  type MemoryItem,
  type ReminderItem,
  type ReminderStatus,
  type RepeatRule,
  type SpokenLogEntry,
  type StudyNote,
  type TrackingContext,
} from '../engine/agentEngine';

const DB_NAME = 'kora_offline.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

interface ActivityLogRow {
  id: string;
  time_label: string;
  summary: string;
  created_at: number;
}

interface TaskRow {
  id: string;
  title: string;
  category: string;
  due_label: string;
  countdown_label: string;
  heard_at_label: string;
  context_note: string;
  duration_minutes: number;
  priority: string;
  completed?: number | null;
  completed_at?: string | null;
  created_at: number;
}

interface GoalRow {
  id: string;
  title: string;
  target_label: string;
  status: string;
  created_at: number;
  updated_at: number;
}

interface ReminderRow {
  id: string;
  time_label: string;
  message: string;
  status: string;
  notification_id: string | null;
  repeat_rule?: string | null;
  created_at: number;
  fired_at: number | null;
}

interface NoteRow {
  id: string;
  task_id: string | null;
  title: string;
  content: string;
  created_at: number;
}

interface CheckInRow {
  id: string;
  time_label: string;
  enabled: number;
  is_custom: number;
}

interface AppStateRow {
  key: string;
  value: string;
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  dbInstance = db;
  return db;
}

function mapTaskRow(row: TaskRow): MemoryItem {
  return {
    id: row.id,
    title: row.title,
    category:
      row.category === 'exam' || row.category === 'task' || row.category === 'routine'
        ? row.category
        : 'task',
    dueLabel: row.due_label,
    countdownLabel: row.countdown_label,
    heardAtLabel: row.heard_at_label,
    contextNote: row.context_note,
    durationMinutes: row.duration_minutes,
    priority:
      row.priority === 'high' || row.priority === 'medium' || row.priority === 'low'
        ? row.priority
        : 'medium',
    completed: row.completed === 1,
    completedAt: row.completed_at ?? undefined,
  };
}

function mapGoalRow(row: GoalRow): GoalItem {
  const status: GoalStatus =
    row.status === 'active' || row.status === 'completed' || row.status === 'paused'
      ? row.status
      : 'active';
  return {
    id: row.id,
    title: row.title,
    targetLabel: row.target_label,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReminderRow(row: ReminderRow): ReminderItem {
  const status: ReminderStatus =
    row.status === 'scheduled' || row.status === 'fired' || row.status === 'cancelled'
      ? row.status
      : 'scheduled';
  const repeatRule: RepeatRule =
    row.repeat_rule === 'daily' || row.repeat_rule === 'weekdays' || row.repeat_rule === 'weekly'
      ? row.repeat_rule
      : 'none';
  return {
    id: row.id,
    timeLabel: row.time_label,
    message: row.message,
    status,
    notificationId: row.notification_id,
    repeatRule,
    createdAt: row.created_at,
    firedAt: row.fired_at,
  };
}

function mapNoteRow(row: NoteRow): StudyNote {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
  };
}

async function ensureTaskColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  try {
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(tasks);');
    const names = new Set(columns.map((c) => c.name));
    if (!names.has('completed')) {
      await db.execAsync('ALTER TABLE tasks ADD COLUMN completed INTEGER NOT NULL DEFAULT 0;');
    }
    if (!names.has('completed_at')) {
      await db.execAsync('ALTER TABLE tasks ADD COLUMN completed_at TEXT;');
    }

    const remColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(reminders);');
    const remNames = new Set(remColumns.map((c) => c.name));
    if (!remNames.has('repeat_rule')) {
      await db.execAsync(
        "ALTER TABLE reminders ADD COLUMN repeat_rule TEXT NOT NULL DEFAULT 'none';"
      );
    }
  } catch (err) {
    console.warn('[SQLite] Column migration skipped:', err);
  }
}

export async function initDatabase(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY NOT NULL,
      time_label TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      due_label TEXT NOT NULL,
      countdown_label TEXT NOT NULL,
      heard_at_label TEXT NOT NULL,
      context_note TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      priority TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      target_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY NOT NULL,
      time_label TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      notification_id TEXT,
      repeat_rule TEXT NOT NULL DEFAULT 'none',
      created_at INTEGER NOT NULL,
      fired_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY NOT NULL,
      task_id TEXT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY NOT NULL,
      time_label TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      is_custom INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  // Safe incremental migration for existing iPhone 11 installs
  await ensureTaskColumns(db);

  const countRow = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM tasks;');
  if (!countRow || countRow.cnt === 0) {
    const initializedFlag = await db.getFirstAsync<AppStateRow>(
      'SELECT key, value FROM app_state WHERE key = ?;',
      ['seeded_v1']
    );
    if (!initializedFlag) {
      const seed = createInitialState();
      await syncStoreToDb(seed);
      await db.runAsync(
        'INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?);',
        ['seeded_v1', '1']
      );
    }
  }
}

export async function loadStoreFromDb(): Promise<AgentStore> {
  const fallback = createInitialState();
  try {
    const db = await getDb();

    const logRows = await db.getAllAsync<ActivityLogRow>(
      'SELECT id, time_label, summary, created_at FROM activity_logs ORDER BY created_at ASC;'
    );
    const taskRows = await db.getAllAsync<TaskRow>(
      'SELECT id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, completed, completed_at, created_at FROM tasks ORDER BY created_at DESC;'
    );
    const goalRows = await db.getAllAsync<GoalRow>(
      'SELECT id, title, target_label, status, created_at, updated_at FROM goals ORDER BY updated_at DESC;'
    );
    const reminderRows = await db.getAllAsync<ReminderRow>(
      'SELECT id, time_label, message, status, notification_id, repeat_rule, created_at, fired_at FROM reminders ORDER BY created_at DESC;'
    );
    const noteRows = await db.getAllAsync<NoteRow>(
      'SELECT id, task_id, title, content, created_at FROM notes ORDER BY created_at DESC;'
    );
    const checkInRows = await db.getAllAsync<CheckInRow>(
      'SELECT id, time_label, enabled, is_custom FROM checkins;'
    );
    const stateRows = await db.getAllAsync<AppStateRow>('SELECT key, value FROM app_state;');

    const stateMap = new Map<string, string>();
    for (const row of stateRows) {
      stateMap.set(row.key, row.value);
    }

    const spokenTimeline: SpokenLogEntry[] = filterNoiseTimelineEntries(
      logRows.map((row) => ({
        id: row.id,
        timeLabel: row.time_label,
        summary: row.summary,
      }))
    );

    const memories: MemoryItem[] = taskRows.map(mapTaskRow);
    const goals: GoalItem[] = goalRows.map(mapGoalRow);
    const reminders: ReminderItem[] = reminderRows.map(mapReminderRow);
    const notes: StudyNote[] = noteRows.map(mapNoteRow);

    const checkInSlots: CheckInSlot[] =
      checkInRows.length > 0
        ? checkInRows.map((row) => ({
            id: row.id,
            timeLabel: row.time_label,
            enabled: row.enabled === 1,
            isCustom: row.is_custom === 1,
          }))
        : fallback.settings.checkInSlots;

    const rawTracking = stateMap.get('tracking');
    const tracking: TrackingContext = rawTracking
      ? { ...fallback.tracking, ...(JSON.parse(rawTracking) as Partial<TrackingContext>) }
      : fallback.tracking;

    const rawSettings = stateMap.get('settings');
    const settings: EngineSettings = rawSettings
      ? {
          ...fallback.settings,
          ...(JSON.parse(rawSettings) as Partial<EngineSettings>),
          checkInSlots,
        }
      : { ...fallback.settings, checkInSlots };

    const rawMessages = stateMap.get('messages');
    const messages = rawMessages ? JSON.parse(rawMessages) : fallback.messages;

    const rawDayBlocks = stateMap.get('dayBlocks');
    const dayBlocks = rawDayBlocks ? JSON.parse(rawDayBlocks) : fallback.dayBlocks;

    const nudgeCursor = Number(stateMap.get('nudgeCursor') ?? 0) || 0;

    return {
      voiceState: 'idle',
      messages: Array.isArray(messages) && messages.length > 0 ? messages : fallback.messages,
      tracking,
      memories,
      goals,
      reminders,
      notes,
      spokenTimeline,
      dayBlocks: Array.isArray(dayBlocks) && dayBlocks.length > 0 ? dayBlocks : fallback.dayBlocks,
      settings,
      nudgeCursor,
      pendingConfirmation: null,
      activeQuiz: null,
      focusTimer: null,
      lowPowerMode: false,
    };
  } catch (err) {
    console.warn('[SQLite] Failed to load store, falling back to defaults:', err);
    return fallback;
  }
}

export async function syncStoreToDb(store: AgentStore): Promise<void> {
  try {
    const db = await getDb();

    await db.execAsync('BEGIN TRANSACTION;');
    try {
      await db.runAsync('DELETE FROM activity_logs;');
      const cleanTimeline = filterNoiseTimelineEntries(store.spokenTimeline);
      const nowBase = Date.now() - cleanTimeline.length * 1000;
      for (let i = 0; i < cleanTimeline.length; i++) {
        const entry = cleanTimeline[i];
        await db.runAsync(
          'INSERT OR REPLACE INTO activity_logs (id, time_label, summary, created_at) VALUES (?, ?, ?, ?);',
          [entry.id, entry.timeLabel, entry.summary, nowBase + i * 1000]
        );
      }

      await db.runAsync('DELETE FROM tasks;');
      for (let i = 0; i < store.memories.length; i++) {
        const item = store.memories[i];
        await db.runAsync(
          `INSERT OR REPLACE INTO tasks
           (id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, completed, completed_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            item.id,
            item.title,
            item.category,
            item.dueLabel,
            item.countdownLabel,
            item.heardAtLabel,
            item.contextNote,
            item.durationMinutes,
            item.priority,
            item.completed ? 1 : 0,
            item.completedAt ?? null,
            Date.now() - i * 1000,
          ]
        );
      }

      await db.runAsync('DELETE FROM goals;');
      for (const goal of store.goals) {
        await db.runAsync(
          `INSERT OR REPLACE INTO goals
           (id, title, target_label, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [goal.id, goal.title, goal.targetLabel, goal.status, goal.createdAt, goal.updatedAt]
        );
      }

      await db.runAsync('DELETE FROM reminders;');
      for (const reminder of store.reminders) {
        await db.runAsync(
          `INSERT OR REPLACE INTO reminders
           (id, time_label, message, status, notification_id, repeat_rule, created_at, fired_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            reminder.id,
            reminder.timeLabel,
            reminder.message,
            reminder.status,
            reminder.notificationId ?? null,
            reminder.repeatRule ?? 'none',
            reminder.createdAt,
            reminder.firedAt ?? null,
          ]
        );
      }

      await db.runAsync('DELETE FROM notes;');
      for (const note of store.notes) {
        await db.runAsync(
          `INSERT OR REPLACE INTO notes
           (id, task_id, title, content, created_at)
           VALUES (?, ?, ?, ?, ?);`,
          [note.id, note.taskId ?? null, note.title, note.content, note.createdAt]
        );
      }

      await db.runAsync('DELETE FROM checkins;');
      for (const slot of store.settings.checkInSlots) {
        await db.runAsync(
          'INSERT OR REPLACE INTO checkins (id, time_label, enabled, is_custom) VALUES (?, ?, ?, ?);',
          [slot.id, slot.timeLabel, slot.enabled ? 1 : 0, slot.isCustom ? 1 : 0]
        );
      }

      const settingsWithoutSlots = { ...store.settings, checkInSlots: undefined };
      const kvPairs: [string, string][] = [
        ['tracking', JSON.stringify(store.tracking)],
        ['settings', JSON.stringify(settingsWithoutSlots)],
        ['messages', JSON.stringify(store.messages.slice(-30))],
        ['dayBlocks', JSON.stringify(store.dayBlocks)],
        ['nudgeCursor', String(store.nudgeCursor)],
      ];

      for (const [key, value] of kvPairs) {
        await db.runAsync(
          'INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?);',
          [key, value]
        );
      }

      await db.execAsync('COMMIT;');
    } catch (innerErr) {
      await db.execAsync('ROLLBACK;');
      throw innerErr;
    }
  } catch (err) {
    console.warn('[SQLite] Failed to persist store:', err);
  }
}

export async function insertActivityLog(entry: SpokenLogEntry): Promise<void> {
  if (isTimelineNoise(entry.summary)) return;
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO activity_logs (id, time_label, summary, created_at) VALUES (?, ?, ?, ?);',
    [entry.id, entry.timeLabel, entry.summary, Date.now()]
  );
}

export async function deleteActivityLog(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM activity_logs WHERE id = ?;', [id]);
}

export async function upsertTask(item: MemoryItem): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO tasks
     (id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, completed, completed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      item.id,
      item.title,
      item.category,
      item.dueLabel,
      item.countdownLabel,
      item.heardAtLabel,
      item.contextNote,
      item.durationMinutes,
      item.priority,
      item.completed ? 1 : 0,
      item.completedAt ?? null,
      Date.now(),
    ]
  );
}

export async function deleteTask(id: string): Promise<void> {
  await deleteTaskById(id);
}

export async function deleteTaskById(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM tasks WHERE id = ?;', [id]);
}

export async function completeTaskById(
  id: string,
  completedAt: string = new Date().toISOString()
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE tasks SET completed = 1, completed_at = ? WHERE id = ?;',
    [completedAt, id]
  );
}

export async function updateTaskTitleOrDue(
  id: string,
  patch: { title?: string; dueLabel?: string; countdownLabel?: string; durationMinutes?: number }
): Promise<void> {
  const db = await getDb();
  const existing = await db.getFirstAsync<TaskRow>(
    'SELECT id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, completed, completed_at, created_at FROM tasks WHERE id = ?;',
    [id]
  );
  if (!existing) return;
  await db.runAsync(
    'UPDATE tasks SET title = ?, due_label = ?, countdown_label = ?, duration_minutes = ? WHERE id = ?;',
    [
      patch.title?.trim() || existing.title,
      patch.dueLabel?.trim() || existing.due_label,
      patch.countdownLabel?.trim() || existing.countdown_label,
      typeof patch.durationMinutes === 'number' ? patch.durationMinutes : existing.duration_minutes,
      id,
    ]
  );
}

export async function findMatchingTasks(query: string): Promise<FuzzyMatchResult<MemoryItem>[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<TaskRow>(
    'SELECT id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, completed, completed_at, created_at FROM tasks ORDER BY created_at DESC;'
  );
  const items = rows.map(mapTaskRow);
  return findMatchingItems(query, items, (t) => `${t.title} ${t.contextNote}`);
}

export async function createGoal(title: string, targetLabel = 'Ongoing'): Promise<GoalItem> {
  const now = Date.now();
  const goal: GoalItem = {
    id: `goal-${now}`,
    title: title.trim(),
    targetLabel: targetLabel.trim() || 'Ongoing',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO goals (id, title, target_label, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    [goal.id, goal.title, goal.targetLabel, goal.status, goal.createdAt, goal.updatedAt]
  );
  return goal;
}

export async function updateGoalStatus(id: string, status: GoalStatus): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE goals SET status = ?, updated_at = ? WHERE id = ?;', [
    status,
    Date.now(),
    id,
  ]);
}

export async function listGoals(): Promise<GoalItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<GoalRow>(
    'SELECT id, title, target_label, status, created_at, updated_at FROM goals ORDER BY updated_at DESC;'
  );
  return rows.map(mapGoalRow);
}

export async function createReminder(
  timeLabel: string,
  message: string,
  notificationId: string | null = null
): Promise<ReminderItem> {
  const now = Date.now();
  const reminder: ReminderItem = {
    id: `rem-${now}`,
    timeLabel: timeLabel.trim(),
    message: message.trim() || `Reminder at ${timeLabel.trim()}`,
    status: 'scheduled',
    notificationId,
    createdAt: now,
    firedAt: null,
  };
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO reminders (id, time_label, message, status, notification_id, created_at, fired_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    [
      reminder.id,
      reminder.timeLabel,
      reminder.message,
      reminder.status,
      reminder.notificationId ?? null,
      reminder.createdAt,
      null,
    ]
  );
  return reminder;
}

export async function cancelReminder(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE reminders SET status = ? WHERE id = ?;', ['cancelled', id]);
}

export async function updateReminderNotificationId(
  id: string,
  notificationId: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE reminders SET notification_id = ? WHERE id = ?;', [
    notificationId,
    id,
  ]);
}

export async function markReminderFired(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE reminders SET status = ?, fired_at = ? WHERE id = ?;', [
    'fired',
    Date.now(),
    id,
  ]);
}

export async function listReminders(): Promise<ReminderItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ReminderRow>(
    'SELECT id, time_label, message, status, notification_id, created_at, fired_at FROM reminders ORDER BY created_at DESC;'
  );
  return rows.map(mapReminderRow);
}

export async function createNote(
  title: string,
  content: string,
  taskId: string | null = null
): Promise<StudyNote> {
  const note: StudyNote = {
    id: `note-${Date.now()}`,
    taskId,
    title: title.trim() || 'Study Note',
    content: content.trim(),
    createdAt: Date.now(),
  };
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO notes (id, task_id, title, content, created_at) VALUES (?, ?, ?, ?, ?);',
    [note.id, note.taskId ?? null, note.title, note.content, note.createdAt]
  );
  return note;
}

export async function listNotes(): Promise<StudyNote[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<NoteRow>(
    'SELECT id, task_id, title, content, created_at FROM notes ORDER BY created_at DESC;'
  );
  return rows.map(mapNoteRow);
}

export async function deleteNoteById(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM notes WHERE id = ?;', [id]);
}

export async function syncCheckIns(slots: CheckInSlot[]): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM checkins;');
  for (const slot of slots) {
    await db.runAsync(
      'INSERT OR REPLACE INTO checkins (id, time_label, enabled, is_custom) VALUES (?, ?, ?, ?);',
      [slot.id, slot.timeLabel, slot.enabled ? 1 : 0, slot.isCustom ? 1 : 0]
    );
  }
}
