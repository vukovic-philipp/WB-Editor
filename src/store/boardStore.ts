import { create } from 'zustand';
import { getStore } from '../data';
import type { BoardState } from '../data/types';
import { applyPatch, type Command } from './patch';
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
  load(id: string): Promise<void>;
  commit(cmd: Command): void;
  undo(): void;
  redo(): void;
}

const empty: BoardState = { entries: {}, placements: {} };

export const saveQueue = new SaveQueue(getStore, (status) => useBoardStore.setState({ status }));

export const useBoardStore = create<BoardStore>((set, get) => ({
  boardId: null,
  loaded: false,
  missing: false,
  state: empty,
  undoStack: [],
  redoStack: [],
  status: 'saved',

  async load(id) {
    await saveQueue.flush();
    set({ boardId: id, loaded: false, missing: false, state: empty, undoStack: [], redoStack: [] });
    const data = await getStore().loadBoard(id);
    // Ignore a stale response if the user navigated away meanwhile.
    if (get().boardId !== id) return;
    if (!data) set({ loaded: true, missing: true });
    else set({ loaded: true, state: { entries: data.entries, placements: data.placements } });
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
    set({
      state: applyPatch(state, cmd.before),
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cmd],
    });
    saveQueue.enqueue(cmd.before);
  },

  redo() {
    const { undoStack, redoStack, state } = get();
    const cmd = redoStack[redoStack.length - 1];
    if (!cmd) return;
    set({
      state: applyPatch(state, cmd.after),
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, cmd],
    });
    saveQueue.enqueue(cmd.after);
  },
}));
