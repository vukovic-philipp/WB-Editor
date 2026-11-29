import type { BoardState, Patch } from '../data/types';

export const emptyPatch = (): Patch => ({ entries: {}, placements: {}, edges: {} });

/**
 * The state only holds what is on the board. A row with `deletedAt` set is in the trash: it is
 * written to storage but leaves the state, exactly as if it had been hard-deleted.
 */
export function applyPatch(state: BoardState, patch: Patch): BoardState {
  const entries = { ...state.entries };
  for (const [id, v] of Object.entries(patch.entries)) {
    if (v && v.deletedAt === null) entries[id] = v;
    else delete entries[id];
  }
  const placements = { ...state.placements };
  for (const [id, v] of Object.entries(patch.placements)) {
    if (v && v.deletedAt === null) placements[id] = v;
    else delete placements[id];
  }
  const edges = { ...state.edges };
  for (const [id, v] of Object.entries(patch.edges)) {
    if (v && v.deletedAt === null) edges[id] = v;
    else delete edges[id];
  }
  return { entries, placements, edges };
}

/** Later writes win. */
export function mergePatches(a: Patch, b: Patch): Patch {
  return {
    entries: { ...a.entries, ...b.entries },
    placements: { ...a.placements, ...b.placements },
    edges: { ...a.edges, ...b.edges },
  };
}

export interface Command {
  label: string;
  before: Patch;
  after: Patch;
}

/** Builds an undoable command; `before` is read from the current state. */
export function makeCommand(label: string, state: BoardState, after: Patch): Command {
  const before = emptyPatch();
  for (const id of Object.keys(after.entries)) before.entries[id] = state.entries[id] ?? null;
  for (const id of Object.keys(after.placements))
    before.placements[id] = state.placements[id] ?? null;
  for (const id of Object.keys(after.edges)) before.edges[id] = state.edges[id] ?? null;
  return { label, before, after };
}

export function isEmptyPatch(p: Patch): boolean {
  return (
    Object.keys(p.entries).length === 0 &&
    Object.keys(p.placements).length === 0 &&
    Object.keys(p.edges).length === 0
  );
}

/**
 * Snapshots in the undo stack carry the versions they were taken at. Before re-applying one,
 * bring each row up to the newest server version we know, or the save would look like a conflict.
 */
export function rebase(patch: Patch, known: (id: string) => number | undefined): Patch {
  const out = emptyPatch();
  for (const [id, v] of Object.entries(patch.entries))
    out.entries[id] = v ? { ...v, version: known(id) ?? v.version } : null;
  for (const [id, v] of Object.entries(patch.placements))
    out.placements[id] = v ? { ...v, version: known(id) ?? v.version } : null;
  for (const [id, v] of Object.entries(patch.edges))
    out.edges[id] = v ? { ...v, version: known(id) ?? v.version } : null;
  return out;
}
