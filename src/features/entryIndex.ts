import type { Entry } from '../data/types';
import { useBoardStore } from '../store/boardStore';
import { loadEntries } from './entryCache';

/**
 * All live entries, with the open board's current state on top, so edits that are not saved yet
 * are already searchable and linkable.
 */
export async function getLiveEntries(): Promise<Entry[]> {
  const saved = await loadEntries();
  const live = useBoardStore.getState().state.entries;
  const byId = new Map(saved.map((e) => [e.id, e]));
  for (const e of Object.values(live)) byId.set(e.id, e);
  return [...byId.values()];
}
