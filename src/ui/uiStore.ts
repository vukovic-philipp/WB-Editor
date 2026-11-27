import { create } from 'zustand';

interface UiStore {
  /** Placement whose note is being edited. */
  editingId: string | null;
  /** Touch-friendly mode where dragging on the canvas draws a selection box. */
  selectMode: boolean;
  notice: string | null;
  setEditing(id: string | null): void;
  setSelectMode(on: boolean): void;
  showNotice(text: string): void;
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiStore>((set) => ({
  editingId: null,
  selectMode: false,
  notice: null,
  setEditing: (editingId) => set({ editingId }),
  setSelectMode: (selectMode) => set({ selectMode }),
  showNotice(text) {
    clearTimeout(noticeTimer);
    set({ notice: text });
    noticeTimer = setTimeout(() => set({ notice: null }), 4000);
  },
}));
