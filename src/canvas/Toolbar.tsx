import { useRef } from 'react';
import { useBoardStore } from '../store/boardStore';
import { useUi } from '../ui/uiStore';

interface Props {
  onNote(): void;
  onBoard(): void;
  onImages(files: File[]): void;
}

export function Toolbar({ onNote, onBoard, onImages }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const selectMode = useUi((s) => s.selectMode);
  const setSelectMode = useUi((s) => s.setSelectMode);
  const canUndo = useBoardStore((s) => s.undoStack.length > 0);
  const canRedo = useBoardStore((s) => s.redoStack.length > 0);
  const undo = useBoardStore((s) => s.undo);
  const redo = useBoardStore((s) => s.redo);

  return (
    <div className="toolbar" role="toolbar" aria-label="Board tools">
      <button onClick={onNote}>＋ Note</button>
      <button onClick={onBoard}>＋ Board</button>
      <button onClick={() => fileRef.current?.click()}>＋ Image</button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          onImages(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <span className="sep" />
      <button
        aria-pressed={selectMode}
        className={selectMode ? 'active' : ''}
        onClick={() => setSelectMode(!selectMode)}
        title="Drag on the canvas to select several cards"
      >
        Select
      </button>
      <button disabled={!canUndo} onClick={undo} aria-label="Undo">
        ↶
      </button>
      <button disabled={!canRedo} onClick={redo} aria-label="Redo">
        ↷
      </button>
    </div>
  );
}
