import * as SQLite from 'expo-sqlite';
import {
  createInitialState,
  filterNoiseTimelineEntries,
  isTimelineNoise,
  type AgentStore,
  type CheckInSlot,
  type EngineSettings,
  type MemoryItem,
  type SpokenLogEntry,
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
      'SELECT id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, created_at FROM tasks ORDER BY created_at DESC;'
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

    const memories: MemoryItem[] = taskRows.map((row) => ({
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
    }));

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
      spokenTimeline,
      dayBlocks: Array.isArray(dayBlocks) && dayBlocks.length > 0 ? dayBlocks : fallback.dayBlocks,
      settings,
      nudgeCursor,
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
           (id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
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
            Date.now() - i * 1000,
          ]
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
     (id, title, category, due_label, countdown_label, heard_at_label, context_note, duration_minutes, priority, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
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
      Date.now(),
    ]
  );
}

export async function deleteTask(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM tasks WHERE id = ?;', [id]);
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
