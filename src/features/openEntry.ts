import { getStore } from '../data';
import type { Entry } from '../data/types';

export interface EntryTarget {
  boardId: string;
  /** Entry to select once the board is open. */
  focusEntry?: string;
}

/**
 * Where to go to see an entry: a board opens itself; anything else opens a board that shows it
 * (the one you are on, if it is there).
 */
export async function entryTarget(
  entry: Entry,
  currentBoardId?: string,
): Promise<EntryTarget | null> {
  if (entry.type === 'board') return { boardId: entry.id };
  const places = await getStore().listPlacementsOfEntry(entry.id);
  if (!places.length) return null;
  const here = places.find((p) => p.boardId === currentBoardId);
  return { boardId: (here ?? places[0]!).boardId, focusEntry: entry.id };
}
