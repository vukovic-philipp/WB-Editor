import { useRef } from 'react';
import type { EdgeKind } from '../data/types';
import { useBoardStore } from '../store/boardStore';
import { useUi } from '../ui/uiStore';

interface Props {
  edgeKind: EdgeKind;
  onNote(): void;
  onBoard(): void;
  onFiles(files: File[]): void;
}

const KINDS: { kind: EdgeKind; label: string }[] = [
  { kind: 'free', label: 'Line' },
  { kind: 'flow', label: 'Arrow' },
  { kind: 'mindmap', label: 'Mindmap' },
];

export function Toolbar({ edgeKind, onNote, onBoard, onFiles }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const selectMode = useUi((s) => s.selectMode);
  const setSelectMode = useUi((s) => s.setSelectMode);
  const connectMode = useUi((s) => s.connectMode);
  const setConnectMode = useUi((s) => s.setConnectMode);
  const setEdgeKind = useUi((s) => s.setEdgeKind);
  const canUndo = useBoardStore((s) => s.undoStack.length > 0);
  const canRedo = useBoardStore((s) => s.redoStack.length > 0);
  const undo = useBoardStore((s) => s.undo);
  const redo = useBoardStore((s) => s.redo);

  return (
    <div className="toolbar" role="toolbar" aria-label="Board tools">
      <button onClick={onNote}>＋ Note</button>
      <button onClick={onBoard}>＋ Board</button>
      <button onClick={() => fileRef.current?.click()}>＋ File</button>
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <span className="sep" />
      <button
        aria-pressed={connectMode}
        className={connectMode ? 'active' : ''}
        onClick={() => setConnectMode(!connectMode)}
        title="Tap a card, then another, to connect them. On a computer you can also drag from a card's edge."
      >
        Connect
      </button>
      <select
        aria-label="Style of new connections"
        value={edgeKind}
        onChange={(e) => setEdgeKind(e.target.value as EdgeKind)}
      >
        {KINDS.map((k) => (
          <option key={k.kind} value={k.kind}>
            {k.label}
          </option>
        ))}
      </select>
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
