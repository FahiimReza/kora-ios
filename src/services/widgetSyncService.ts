import * as FileSystem from 'expo-file-system';
import type { AgentStore } from '../engine/types';

export interface WidgetSnapshot {
  updatedAt: string;
  activeFocus: string;
  nextNudge: string;
  openTaskCount: number;
  timerEndsAt: number | null;
  timerLabel: string | null;
  deepLinkMic: string;
}

export function buildWidgetSnapshot(store: AgentStore): WidgetSnapshot {
  return {
    updatedAt: new Date().toISOString(),
    activeFocus: store.tracking.activity,
    nextNudge: store.tracking.nextNudge,
    openTaskCount: store.memories.filter((m) => !m.completed).length,
    timerEndsAt: store.focusTimer?.active ? store.focusTimer.endsAt : null,
    timerLabel: store.focusTimer?.active ? store.focusTimer.label : null,
    deepLinkMic: 'kora://mic',
  };
}

/**
 * Persists a compact JSON widget/Live Activity snapshot in app storage so a companion
 * iOS WidgetKit extension (via shared App Group container) can read focus & countdown state.
 */
export async function syncWidgetSnapshot(store: AgentStore): Promise<void> {
  try {
    const docDir = FileSystem.documentDirectory;
    if (!docDir) return;
    const snapshot = buildWidgetSnapshot(store);
    await FileSystem.writeAsStringAsync(
      `${docDir}widget-snapshot.json`,
      JSON.stringify(snapshot),
      { encoding: FileSystem.EncodingType.UTF8 }
    );
  } catch {
    // Best-effort sync; never interrupt the voice loop
  }
}
