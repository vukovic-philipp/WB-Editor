import { create } from 'zustand';
import { getStore } from '../data';
import { newEntry, newPlacement } from '../data/factory';
import type { BoardState, Edge, Entry, Patch, Placement, WriteResult } from '../data/types';
import { invalidateEntries } from '../features/entryCache';
import { applyPatch, emptyPatch, rebase, type Command } from './patch';
import { createQueuePersist } from './queuePersist';
import { SaveQueue, type SaveStatus } from './saveQueue';

const MAX_UNDO = 200;

interface BoardStore {
  boardId: string | null;
  loaded: boolean;
  missing: boolean;
  state: BoardState;
  undoStack: Command[];
  redoStack: Command[];
  status: SaveStatus;
  /** Why the last save failed (shown next to "Not saved"). */
  saveError: string | null;
  /** Why the board could not be loaded. */
  loadError: string | null;
  /** Set when a save found that a note was edited elsewhere. Cleared by the UI. */
  conflictNotice: string | null;
  load(id: string): Promise<void>;
  /** Re-reads the open board (when the app regains focus). Keeps the undo stack. */
  refresh(): Promise<void>;
  commit(cmd: Command): void;
  undo(): void;
  redo(): void;
}

const empty: BoardState = { entries: {}, placements: {}, edges: {} };

/** Newest server version we know for every row, including rows no longer on screen. */
const knownVersions = new Map<string, number>();
const known = (id: string) => knownVersions.get(id);

function remember(state: BoardState): void {
  for (const e of Object.values(state.entries)) knownVersions.set(e.id, e.version);
  for (const p of Object.values(state.placements)) knownVersions.set(p.id, p.version);
  for (const e of Object.values(state.edges)) knownVersions.set(e.id, e.version);
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Applies new server versions and resolves conflicts for rows that changed elsewhere. */
function onWriteResult(result: WriteResult): void {
  const store = useBoardStore;
  for (const [id, v] of Object.entries(result.versions)) knownVersions.set(id, v);

  let state = store.getState().state;
  const entries = { ...state.entries };
  const placements = { ...state.placements };
  const edges = { ...state.edges };
  for (const [id, v] of Object.entries(result.versions)) {
    const e = entries[id];
    if (e) entries[id] = { ...e, version: v };
    const p = placements[id];
    if (p) placements[id] = { ...p, version: v };
    const d = edges[id];
    if (d) edges[id] = { ...d, version: v };
  }
  state = { entries, placements, edges };
  invalidateEntries(); // search and links must see what was just saved

  const fix: Patch = emptyPatch();
  let copies = 0;
  for (const c of result.conflicts) {
    knownVersions.set(c.id, c.server.version);
    if (c.kind === 'placement') {
      fix.placements[c.id] = c.server as Placement;
      continue;
    }
    if (c.kind === 'edge') {
      fix.edges[c.id] = c.server as Edge;
      continue;
    }
    const local = c.local as Entry;
    const server = c.server as Entry;
    fix.entries[c.id] = server;
    // Never drop unsent note text: keep it as a conflict copy next to the original.
    const differs = local.title !== server.title || !sameJson(local.content, server.content);
    const boardId = store.getState().boardId;
    if (local.type === 'note' && differs && boardId) {
      const copy = newEntry('note', {
        title: `${local.title || 'Untitled'} (conflict copy)`,
        content: local.content,
        tags: [...local.tags],
      });
      const original = Object.values(placements).find((p) => p.entryId === local.id);
      const z = Object.values(placements).reduce((m, p) => Math.max(m, p.z), 0) + 1;
      const placement = newPlacement(boardId, copy.id, {
        x: (original?.x ?? 0) + 40,
        y: (original?.y ?? 0) + 40,
        width: original?.width ?? 260,
        height: original?.height ?? 180,
        z,
      });
      fix.entries[copy.id] = copy;
      fix.placements[placement.id] = placement;
      copies++;
    }
  }

  if (result.conflicts.length) {
    state = applyPatch(state, fix);
    remember(state);
  }
  store.setState({
    state,
    ...(result.conflicts.length && {
      conflictNotice: copies
        ? 'A note was edited on another device. Your version was kept as a conflict copy.'
        : 'Some cards were changed on another device and were reloaded.',
    }),
  });
  if (result.conflicts.length) saveQueue.enqueue(fix);
}

export const saveQueue = new SaveQueue(
  getStore,
  (status, error) =>
    useBoardStore.setState({ status, saveError: status === 'error' ? (error ?? null) : null }),
  {
    onResult: onWriteResult,
    persist: createQueuePersist(),
  },
);

export const useBoardStore = create<BoardStore>((set, get) => ({
  boardId: null,
  loaded: false,
  missing: false,
  state: empty,
  undoStack: [],
  redoStack: [],
  status: 'saved',
  saveError: null,
  loadError: null,
  conflictNotice: null,

  async load(id) {
    await saveQueue.flush();
    set({
      boardId: id,
      loaded: false,
      missing: false,
      loadError: null,
      state: empty,
      undoStack: [],
      redoStack: [],
    });
    let data;
    try {
      data = await getStore().loadBoard(id);
    } catch (e) {
      if (get().boardId === id) set({ loadError: e instanceof Error ? e.message : String(e) });
      return;
    }
    // Ignore a stale response if the user navigated away meanwhile.
    if (get().boardId !== id) return;
    if (!data) {
      set({ loaded: true, missing: true });
      return;
    }
    const state = { entries: data.entries, placements: data.placements, edges: data.edges };
    remember(state);
    set({ loaded: true, state });
  },

  async refresh() {
    const id = get().boardId;
    if (!id || !get().loaded) return;
    await saveQueue.flush();
    if (saveQueue.hasPending) return; // a save failed: do not overwrite unsent work
    // A failed refresh is not worth interrupting the user for; the next focus tries again.
    let data;
    try {
      data = await getStore().loadBoard(id);
    } catch {
      return;
    }
    if (get().boardId !== id || saveQueue.hasPending) return;
    if (!data) {
      set({ missing: true });
      return;
    }
    const state = { entries: data.entries, placements: data.placements, edges: data.edges };
    remember(state);
    set({ state });
  },

  commit(cmd) {
    const { state, undoStack } = get();
    set({
      state: applyPatch(state, cmd.after),
      undoStack: [...undoStack, cmd].slice(-MAX_UNDO),
      redoStack: [],
    });
    saveQueue.enqueue(cmd.after);
  },

  undo() {
    const { undoStack, redoStack, state } = get();
    const cmd = undoStack[undoStack.length - 1];
    if (!cmd) return;
    const patch = rebase(cmd.before, known);
    set({
      state: applyPatch(state, patch),
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cmd],
    });
    saveQueue.enqueue(patch);
  },

  redo() {
    const { undoStack, redoStack, state } = get();
    const cmd = redoStack[redoStack.length - 1];
    if (!cmd) return;
    const patch = rebase(cmd.after, known);
    set({
      state: applyPatch(state, patch),
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, cmd],
    });
    saveQueue.enqueue(patch);
  },
}));
