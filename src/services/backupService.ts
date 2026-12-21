import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Share } from 'react-native';
import type {
  AgentStore,
  GoalItem,
  MemoryItem,
  ReminderItem,
  SpokenLogEntry,
  StudyNote,
  TrackingContext,
} from '../engine/types';

export function buildJsonBackup(store: AgentStore): string {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'Kora Offline Voice Agent',
    version: '1.0.0',
    tracking: store.tracking,
    tasks: store.memories,
    goals: store.goals,
    reminders: store.reminders,
    notes: store.notes,
    activityLogs: store.spokenTimeline,
  };
  return JSON.stringify(payload, null, 2);
}

export function buildMarkdownBackup(store: AgentStore): string {
  const lines: string[] = [
    '# Kora Local Backup',
    `Exported: ${new Date().toISOString()}`,
    '',
    `## Active Focus`,
    `- Activity: ${store.tracking.activity}`,
    `- Next nudge: ${store.tracking.nextNudge}`,
    '',
    `## Tasks (${store.memories.length})`,
  ];

  if (store.memories.length === 0) {
    lines.push('- None');
  } else {
    for (const t of store.memories) {
      const box = t.completed ? 'x' : ' ';
      lines.push(`- [${box}] ${t.title} (${t.countdownLabel})`);
    }
  }

  lines.push('', `## Goals (${store.goals.length})`);
  if (store.goals.length === 0) {
    lines.push('- None');
  } else {
    for (const g of store.goals) {
      lines.push(`- [${g.status}] ${g.title} (${g.targetLabel})`);
    }
  }

  lines.push('', `## Reminders (${store.reminders.length})`);
  if (store.reminders.length === 0) {
    lines.push('- None');
  } else {
    for (const r of store.reminders) {
      const repeat = r.repeatRule && r.repeatRule !== 'none' ? ` · ${r.repeatRule}` : '';
      lines.push(`- [${r.status}] ${r.timeLabel} — ${r.message}${repeat}`);
    }
  }

  lines.push('', `## Notes (${store.notes.length})`);
  if (store.notes.length === 0) {
    lines.push('- None');
  } else {
    for (const n of store.notes) {
      lines.push(`- **${n.title}**: ${n.content}`);
    }
  }

  lines.push('', `## Today's Spoken Timeline (${store.spokenTimeline.length})`);
  if (store.spokenTimeline.length === 0) {
    lines.push('- None');
  } else {
    for (const e of store.spokenTimeline) {
      lines.push(`- ${e.timeLabel} — ${e.summary}`);
    }
  }

  return lines.join('\n');
}

export interface ParsedBackupPayload {
  tracking?: Partial<TrackingContext>;
  tasks: MemoryItem[];
  goals: GoalItem[];
  reminders: ReminderItem[];
  notes: StudyNote[];
  activityLogs: SpokenLogEntry[];
}

export function parseJsonBackup(rawJson: string): {
  ok: boolean;
  data?: ParsedBackupPayload;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Backup file is not a valid JSON object.' };
    }
    const tasks = Array.isArray(parsed.tasks) ? (parsed.tasks as MemoryItem[]) : [];
    const goals = Array.isArray(parsed.goals) ? (parsed.goals as GoalItem[]) : [];
    const reminders = Array.isArray(parsed.reminders) ? (parsed.reminders as ReminderItem[]) : [];
    const notes = Array.isArray(parsed.notes) ? (parsed.notes as StudyNote[]) : [];
    const activityLogs = Array.isArray(parsed.activityLogs)
      ? (parsed.activityLogs as SpokenLogEntry[])
      : [];
    const tracking =
      parsed.tracking && typeof parsed.tracking === 'object'
        ? (parsed.tracking as Partial<TrackingContext>)
        : undefined;

    if (
      tasks.length === 0 &&
      goals.length === 0 &&
      reminders.length === 0 &&
      notes.length === 0 &&
      activityLogs.length === 0
    ) {
      return { ok: false, error: 'Backup JSON contains no restorable items.' };
    }

    return {
      ok: true,
      data: { tracking, tasks, goals, reminders, notes, activityLogs },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON backup file.',
    };
  }
}

export function mergeBackupIntoStore(
  current: AgentStore,
  backup: ParsedBackupPayload
): AgentStore {
  const dedupeById = <T extends { id: string }>(incoming: T[], existing: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of existing) map.set(item.id, item);
    for (const item of incoming) {
      if (item && typeof item.id === 'string') map.set(item.id, item);
    }
    return Array.from(map.values());
  };

  return {
    ...current,
    tracking: backup.tracking ? { ...current.tracking, ...backup.tracking } : current.tracking,
    memories: dedupeById(backup.tasks, current.memories),
    goals: dedupeById(backup.goals, current.goals),
    reminders: dedupeById(backup.reminders, current.reminders),
    notes: dedupeById(backup.notes, current.notes),
    spokenTimeline: dedupeById(backup.activityLogs, current.spokenTimeline),
  };
}

export async function importBackupFromFiles(): Promise<{
  ok: boolean;
  data?: ParsedBackupPayload;
  cancelled?: boolean;
  error?: string;
}> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { ok: false, cancelled: true };
    }
    const asset = result.assets[0];
    const raw = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return parseJsonBackup(raw);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to read backup file.',
    };
  }
}

export async function exportBackupToFiles(
  store: AgentStore,
  format: 'json' | 'md'
): Promise<{ ok: boolean; fileUri?: string; error?: string }> {
  try {
    const docDir = FileSystem.documentDirectory;
    if (!docDir) {
      return { ok: false, error: 'Document directory unavailable.' };
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `kora-backup-${stamp}.${format}`;
    const fileUri = `${docDir}${filename}`;
    const content = format === 'json' ? buildJsonBackup(store) : buildMarkdownBackup(store);

    await FileSystem.writeAsStringAsync(fileUri, content, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    try {
      await Share.share({
        title: `Kora Backup (${format.toUpperCase()})`,
        message: format === 'md' ? content : `Saved ${filename} to Kora Files.`,
        url: fileUri,
      });
    } catch {
      // File is still saved in Kora's Files directory even if share sheet is dismissed
    }

    return { ok: true, fileUri };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to export backup.',
    };
  }
}
