import { getStore } from '../data';
import { colorOf } from '../data/color';
import { newEntry, newId, newPlacement } from '../data/factory';
import type { AssetRecord, Entry, Patch, Placement } from '../data/types';
import { processImage } from '../features/images';
import { useBoardStore, saveQueue } from './boardStore';
import { emptyPatch, makeCommand } from './patch';

const DEFAULTS = {
  note: { width: 260, height: 180 },
  board: { width: 220, height: 130 },
};

const maxZ = (ps: Record<string, Placement>) =>
  Object.values(ps).reduce((m, p) => Math.max(m, p.z), 0);

function ctx() {
  const s = useBoardStore.getState();
  if (!s.boardId) throw new Error('No board loaded');
  return { boardId: s.boardId, state: s.state, commit: s.commit };
}

/** `version` is the last server version we saw; only the database increments it. */
function touch<T extends { updatedAt: number }>(v: T): T {
  return { ...v, updatedAt: Date.now() };
}

/** Returns the id of the new placement. */
export function createNote(x: number, y: number): string {
  const { boardId, state, commit } = ctx();
  const entry = newEntry('note');
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    ...DEFAULTS.note,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add note', state, {
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

export function createBoardCard(x: number, y: number, title = 'Untitled board'): string {
  const { boardId, state, commit } = ctx();
  const entry = newEntry('board', { title });
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    ...DEFAULTS.board,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add board', state, {
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

export async function addImage(file: File, x: number, y: number): Promise<string> {
  const img = await processImage(file);
  const asset: AssetRecord = {
    id: newId(),
    filename: file.name,
    mime: img.mime,
    bytes: img.blob.size,
    blob: img.blob,
    thumb: img.thumb,
  };
  await getStore().putAsset(asset);
  const { boardId, state, commit } = ctx();
  const width = Math.min(320, img.width);
  const height = Math.round((width * img.height) / img.width);
  const entry = newEntry('image', {
    title: file.name.replace(/\.[^.]+$/, ''),
    assetId: asset.id,
  });
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    width,
    height,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add image', state, {
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One undo step for any number of moved cards. Also brings them to the front. */
export function movePlacements(moves: Record<string, { x: number; y: number }>): void {
  const { state, commit } = ctx();
  const after = emptyPatch();
  let z = maxZ(state.placements);
  for (const [id, pos] of Object.entries(moves)) {
    const p = state.placements[id];
    if (!p) continue;
    if (p.x === pos.x && p.y === pos.y) continue;
    after.placements[id] = touch({ ...p, x: pos.x, y: pos.y, z: ++z });
  }
  if (Object.keys(after.placements).length) commit(makeCommand('Move', state, after));
}

export function resizePlacement(id: string, box: Box): void {
  const { state, commit } = ctx();
  const p = state.placements[id];
  if (!p) return;
  commit(
    makeCommand('Resize', state, { entries: {}, placements: { [id]: touch({ ...p, ...box }) } }),
  );
}

export type EntryChanges = Partial<Pick<Entry, 'title' | 'content' | 'tags' | 'accent' | 'color'>>;

export function updateEntry(id: string, changes: EntryChanges): void {
  const { state, commit } = ctx();
  const e = state.entries[id];
  if (!e) return;
  const next: EntryChanges = { ...changes };
  if ('color' in next) next.color = colorOf(next.color);
  // Only a world has an accent, and it must stay a real colour.
  if ('accent' in next) {
    const accent = colorOf(next.accent);
    if (e.accent === null || accent === null) delete next.accent;
    else next.accent = accent;
  }
  commit(
    makeCommand('Edit', state, { entries: { [id]: touch({ ...e, ...next }) }, placements: {} }),
  );
}

/** Tints the entries behind the given cards. One undo step. `null` clears the tint. */
export function setColor(placementIds: string[], color: string | null): void {
  const { state, commit } = ctx();
  const next = colorOf(color);
  const after = emptyPatch();
  for (const id of placementIds) {
    const e = state.entries[state.placements[id]?.entryId ?? ''];
    if (e && colorOf(e.color) !== next) after.entries[e.id] = touch({ ...e, color: next });
  }
  if (Object.keys(after.entries).length) commit(makeCommand('Colour', state, after));
}

/**
 * Removing a card removes that placement. An entry left with no placements goes to the trash.
 */
export async function deletePlacements(ids: string[]): Promise<void> {
  await saveQueue.flush();
  const { state, commit } = ctx();
  const after = emptyPatch();
  const removedPerEntry = new Map<string, number>();
  for (const id of ids) {
    const p = state.placements[id];
    if (!p) continue;
    // Soft delete: the placement comes back if the entry is restored from the trash.
    after.placements[id] = { ...touch(p), deletedAt: Date.now() };
    removedPerEntry.set(p.entryId, (removedPerEntry.get(p.entryId) ?? 0) + 1);
  }
  const now = Date.now();
  for (const [entryId, removed] of removedPerEntry) {
    const entry = state.entries[entryId];
    if (!entry) continue;
    const total = await getStore().countPlacements(entryId);
    if (total - removed <= 0) after.entries[entryId] = { ...touch(entry), deletedAt: now };
  }
  if (Object.keys(after.placements).length) commit(makeCommand('Delete', state, after));
}

/** Notes and images are copied. A board gets a second appearance of the same board. */
export function duplicatePlacements(ids: string[]): string[] {
  const { state, commit } = ctx();
  const after: Patch = emptyPatch();
  const created: string[] = [];
  let z = maxZ(state.placements);
  for (const id of ids) {
    const p = state.placements[id];
    const e = p && state.entries[p.entryId];
    if (!p || !e) continue;
    let entryId = e.id;
    if (e.type !== 'board') {
      const copy = newEntry(e.type, {
        title: e.title,
        content: e.content,
        tags: [...e.tags],
        assetId: e.assetId,
      });
      after.entries[copy.id] = copy;
      entryId = copy.id;
    }
    const np = newPlacement(p.boardId, entryId, {
      x: p.x + 28,
      y: p.y + 28,
      width: p.width,
      height: p.height,
      z: ++z,
    });
    after.placements[np.id] = np;
    created.push(np.id);
  }
  if (created.length) commit(makeCommand('Duplicate', state, after));
  return created;
}
