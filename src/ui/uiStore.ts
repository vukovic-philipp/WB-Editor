import { create } from 'zustand';
import type { EdgeKind } from '../data/types';

interface UiStore {
  /** Placement whose note is being edited. */
  editingId: string | null;
  /** Placement whose title field should take focus as soon as it appears (new mindmap cards). */
  titleFocusId: string | null;
  /** Touch-friendly mode where dragging on the canvas draws a selection box. */
  selectMode: boolean;
  /** Tap a card, then another, to connect them. Needs no handles, so it works with a finger. */
  connectMode: boolean;
  connectFrom: string | null;
  /** Kind of connection made by dragging from a handle or in connect mode. */
  edgeKind: EdgeKind;
  inspectorOpen: boolean;
  /** A drag or resize is in progress. The board is not rebuilt from the store meanwhile. */
  interacting: boolean;
  notice: string | null;
  setEditing(id: string | null): void;
  setTitleFocus(id: string | null): void;
  setSelectMode(on: boolean): void;
  setConnectMode(on: boolean, from?: string | null): void;
  setConnectFrom(id: string | null): void;
  setEdgeKind(kind: EdgeKind): void;
  setInspectorOpen(open: boolean): void;
  setInteracting(on: boolean): void;
  showNotice(text: string): void;
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiStore>((set) => ({
  editingId: null,
  titleFocusId: null,
  selectMode: false,
  connectMode: false,
  connectFrom: null,
  edgeKind: 'free',
  inspectorOpen: false,
  interacting: false,
  notice: null,
  setEditing: (editingId) => set({ editingId }),
  setTitleFocus: (titleFocusId) => set({ titleFocusId }),
  setSelectMode: (selectMode) => set({ selectMode, ...(selectMode && { connectMode: false }) }),
  setConnectMode: (connectMode, from = null) =>
    set({
      connectMode,
      connectFrom: connectMode ? from : null,
      ...(connectMode && { selectMode: false }),
    }),
  setConnectFrom: (connectFrom) => set({ connectFrom }),
  setEdgeKind: (edgeKind) => set({ edgeKind }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setInteracting: (interacting) => set({ interacting }),
  showNotice(text) {
    clearTimeout(noticeTimer);
    set({ notice: text });
    noticeTimer = setTimeout(() => set({ notice: null }), 4000);
  },
}));
