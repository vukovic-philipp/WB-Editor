import {
  Background,
  BackgroundVariant,
  ReactFlow,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { openBoard } from '../app/nav';
import { useBoardPath } from '../app/PathContext';
import { BoardCard } from '../cards/BoardCard';
import { ImageCard } from '../cards/ImageCard';
import { NoteCard } from '../cards/NoteCard';
import type { CardNode } from '../cards/shared';
import { isSupportedImage } from '../features/images';
import {
  addImage,
  createBoardCard,
  createNote,
  deletePlacements,
  duplicatePlacements,
  movePlacements,
  setColor,
} from '../store/actions';
import { useBoardStore } from '../store/boardStore';
import type { BoardState } from '../data/types';
import { ColorPicker } from '../ui/ColorPicker';
import { useUi } from '../ui/uiStore';
import { colorOf } from '../data/color';
import { Toolbar } from './Toolbar';

const nodeTypes = { note: NoteCard, image: ImageCard, board: BoardCard };

function toNodes(state: BoardState, selected: Set<string>): CardNode[] {
  return Object.values(state.placements).flatMap((p) => {
    const entry = state.entries[p.entryId];
    if (!entry) return [];
    const type = entry.type === 'image' || entry.type === 'board' ? entry.type : 'note';
    return [
      {
        id: p.id,
        type,
        position: { x: p.x, y: p.y },
        width: p.width,
        height: p.height,
        zIndex: p.z,
        selected: selected.has(p.id),
        data: { placementId: p.id, entryId: p.entryId },
      } satisfies CardNode,
    ];
  });
}

const hasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  Array.from(e.dataTransfer?.types ?? []).includes('Files');

export function Canvas() {
  const placementsState = useBoardStore((s) => s.state);
  const selectMode = useUi((s) => s.selectMode);
  const setEditing = useUi((s) => s.setEditing);
  const showNotice = useUi((s) => s.showNotice);
  const boardTint = useBoardStore((s) => colorOf(s.state.entries[s.boardId ?? '']?.color));
  const rf = useReactFlow<CardNode>();
  const navigate = useNavigate();
  const path = useBoardPath();
  const wrapRef = useRef<HTMLDivElement>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(
    toNodes(placementsState, new Set()),
  );

  // The store is the source of truth; local nodes only carry in-flight drag/resize state.
  useEffect(() => {
    setNodes((prev) =>
      toNodes(placementsState, new Set(prev.filter((n) => n.selected).map((n) => n.id))),
    );
  }, [placementsState, setNodes]);

  const selected = useMemo(() => nodes.filter((n) => n.selected), [nodes]);

  const centre = useCallback(() => {
    const r = wrapRef.current?.getBoundingClientRect();
    return rf.screenToFlowPosition({
      x: (r?.left ?? 0) + (r?.width ?? 600) / 2,
      y: (r?.top ?? 0) + (r?.height ?? 400) / 2,
    });
  }, [rf]);

  const importFiles = useCallback(
    async (files: File[], at: { x: number; y: number }) => {
      let i = 0;
      for (const f of files) {
        if (!isSupportedImage(f)) {
          showNotice(`“${f.name}” is not an image. File cards arrive in phase 2.`);
          continue;
        }
        try {
          await addImage(f, at.x + i * 28, at.y + i * 28);
          i++;
        } catch {
          showNotice(`Could not read “${f.name}”.`);
        }
      }
    },
    [showNotice],
  );

  // Paste images from the clipboard (not while typing).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName)))
        return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void importFiles(files, centre());
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importFiles, centre]);

  const single = selected.length === 1 ? selected[0] : undefined;
  const singleType = single ? placementsState.entries[single.data.entryId]?.type : undefined;

  return (
    <div
      ref={wrapRef}
      className={`canvas-wrap${boardTint ? ' tinted' : ''}`}
      style={boardTint ? ({ '--board-tint': boardTint } as React.CSSProperties) : undefined}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        const at = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
        void importFiles(Array.from(e.dataTransfer.files), at);
      }}
    >
      <ReactFlow<CardNode>
        nodes={nodes}
        edges={[]}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_e, _n, dragged) =>
          movePlacements(
            Object.fromEntries(dragged.map((n) => [n.id, { x: n.position.x, y: n.position.y }])),
          )
        }
        onNodesDelete={(ns) => void deletePlacements(ns.map((n) => n.id))}
        onPaneClick={() => setEditing(null)}
        fitView
        fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
        minZoom={0.1}
        maxZoom={3}
        zoomOnDoubleClick={false}
        panOnScroll
        zoomActivationKeyCode={['Control', 'Meta']}
        panOnDrag={!selectMode}
        selectionOnDrag={selectMode}
        selectionKeyCode="Shift"
        deleteKeyCode={['Delete', 'Backspace']}
        onlyRenderVisibleElements
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} />
      </ReactFlow>

      {selected.length > 0 && (
        <div className="action-bar" role="toolbar" aria-label="Selection">
          <span className="muted">{selected.length} selected</span>
          {single && singleType === 'note' && (
            <button onClick={() => setEditing(single.id)}>Edit</button>
          )}
          {single && singleType === 'board' && (
            <button onClick={() => openBoard(navigate, path, single.data.entryId)}>Open</button>
          )}
          <ColorPicker
            label="Colour"
            value={single ? colorOf(placementsState.entries[single.data.entryId]?.color) : null}
            onChange={(c) =>
              setColor(
                selected.map((n) => n.id),
                c,
              )
            }
          />
          <button onClick={() => duplicatePlacements(selected.map((n) => n.id))}>Duplicate</button>
          <button
            className="danger"
            onClick={() => void deletePlacements(selected.map((n) => n.id))}
          >
            Delete
          </button>
        </div>
      )}

      <Toolbar
        onNote={() => setEditing(createNote(...newCardSpot(centre(), placementsState.placements)))}
        onBoard={() => createBoardCard(...newCardSpot(centre(), placementsState.placements))}
        onImages={(files) => void importFiles(files, centre())}
      />
    </div>
  );
}

/** Centres a new card on a point, stepping aside while another card sits at that spot. */
function newCardSpot(
  centre: { x: number; y: number },
  placements: BoardState['placements'],
): [number, number] {
  let x = centre.x - 130;
  let y = centre.y - 80;
  const taken = () =>
    Object.values(placements).some((p) => Math.abs(p.x - x) < 20 && Math.abs(p.y - y) < 20);
  while (taken()) {
    x += 28;
    y += 28;
  }
  return [x, y];
}
