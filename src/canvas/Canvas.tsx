import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MarkerType,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { openBoard, type NavState } from '../app/nav';
import { useBoardPath } from '../app/PathContext';
import { BoardCard } from '../cards/BoardCard';
import { FileCard } from '../cards/FileCard';
import { ImageCard } from '../cards/ImageCard';
import { NoteCard } from '../cards/NoteCard';
import type { CardNode } from '../cards/shared';
import { colorOf } from '../data/color';
import type { BoardState, EdgeKind } from '../data/types';
import { downloadEntryFile } from '../features/files';
import { isSupportedImage } from '../features/images';
import {
  addFile,
  addImage,
  addMindmapChild,
  addMindmapSibling,
  connect,
  createBoardCard,
  createNote,
  deleteEdges,
  deletePlacements,
  duplicatePlacements,
  movePlacements,
  setColor,
  tidySelection,
  updateEdge,
} from '../store/actions';
import { useBoardStore } from '../store/boardStore';
import { ColorPicker } from '../ui/ColorPicker';
import { primeKeyboard } from '../ui/keyboard';
import { useUi } from '../ui/uiStore';
import { useCoarsePointer } from '../ui/useCoarsePointer';
import { AddToBoardDialog } from './AddToBoardDialog';
import { Inspector } from './Inspector';
import { NoteSheet } from './NoteSheet';
import { Toolbar } from './Toolbar';
import { WbEdge, type WbEdgeType } from './WbEdge';

const nodeTypes = { note: NoteCard, image: ImageCard, board: BoardCard, file: FileCard };
const edgeTypes = { wb: WbEdge };

const KIND_LABEL: Record<EdgeKind, string> = { mindmap: 'Mindmap', flow: 'Flow', free: 'Line' };

function toNodes(state: BoardState, selected: Set<string>, connectFrom: string | null): CardNode[] {
  return Object.values(state.placements).flatMap((p) => {
    const entry = state.entries[p.entryId];
    if (!entry) return [];
    const type =
      entry.type === 'image' || entry.type === 'board' || entry.type === 'file'
        ? entry.type
        : 'note';
    return [
      {
        id: p.id,
        type,
        position: { x: p.x, y: p.y },
        width: p.width,
        height: p.height,
        zIndex: p.z,
        selected: selected.has(p.id),
        className: connectFrom === p.id ? 'connect-from' : undefined,
        data: { placementId: p.id, entryId: p.entryId },
      } satisfies CardNode,
    ];
  });
}

function toEdges(state: BoardState, selected: Set<string>): WbEdgeType[] {
  return Object.values(state.edges).flatMap((e) =>
    state.placements[e.fromPlacement] && state.placements[e.toPlacement]
      ? [
          {
            id: e.id,
            source: e.fromPlacement,
            target: e.toPlacement,
            type: 'wb',
            selected: selected.has(e.id),
            className: `edge-${e.kind}`,
            markerEnd:
              e.kind === 'flow'
                ? { type: MarkerType.ArrowClosed, width: 18, height: 18 }
                : undefined,
            data: { kind: e.kind, label: e.label, edgeId: e.id },
          } satisfies WbEdgeType,
        ]
      : [],
  );
}

const hasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  Array.from(e.dataTransfer?.types ?? []).includes('Files');

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Shortcuts such as Tab and Enter must not hijack a focused button or link. */
const isControl = (t: EventTarget | null) =>
  t instanceof HTMLElement && /^(BUTTON|A)$/.test(t.tagName);

const newCardSpot = (
  centre: { x: number; y: number },
  placements: BoardState['placements'],
): [number, number] => {
  let x = centre.x - 130;
  let y = centre.y - 80;
  const taken = () =>
    Object.values(placements).some((p) => Math.abs(p.x - x) < 20 && Math.abs(p.y - y) < 20);
  while (taken()) {
    x += 28;
    y += 28;
  }
  return [x, y];
};

export function Canvas() {
  const board = useBoardStore((s) => s.state);
  const boardTint = useBoardStore((s) => colorOf(s.state.entries[s.boardId ?? '']?.color));
  const selectMode = useUi((s) => s.selectMode);
  const connectMode = useUi((s) => s.connectMode);
  const connectFrom = useUi((s) => s.connectFrom);
  const edgeKind = useUi((s) => s.edgeKind);
  const inspectorOpen = useUi((s) => s.inspectorOpen);
  const interacting = useUi((s) => s.interacting);
  const titleFocusId = useUi((s) => s.titleFocusId);
  const editingId = useUi((s) => s.editingId);
  const coarse = useCoarsePointer();
  const setEditing = useUi((s) => s.setEditing);
  const showNotice = useUi((s) => s.showNotice);
  const [addToOpen, setAddToOpen] = useState(false);
  const [draggingConnection, setDraggingConnection] = useState(false);
  const rf = useReactFlow<CardNode, WbEdgeType>();
  const navigate = useNavigate();
  const location = useLocation();
  const path = useBoardPath();
  const wrapRef = useRef<HTMLDivElement>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(toNodes(board, new Set(), null));
  const [edges, setEdges, onEdgesChange] = useEdgesState<WbEdgeType>(toEdges(board, new Set()));

  // The store is the source of truth; local nodes and edges only carry in-flight drag/resize
  // state and which ones are selected.
  // Not while a drag or resize is in progress: a save finishing or a refresh arriving mid-gesture
  // would reset the card under the finger. It catches up as soon as the gesture ends.
  useEffect(() => {
    if (interacting) return;
    setNodes((prev) =>
      toNodes(board, new Set(prev.filter((n) => n.selected).map((n) => n.id)), connectFrom),
    );
    setEdges((prev) => toEdges(board, new Set(prev.filter((e) => e.selected).map((e) => e.id))));
  }, [board, connectFrom, interacting, setNodes, setEdges]);

  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const selectedEdges = useMemo(() => edges.filter((e) => e.selected), [edges]);
  const single = selectedNodes.length === 1 ? selectedNodes[0] : undefined;
  const singleEntry = single ? board.entries[single.data.entryId] : undefined;
  const nodeIds = useMemo(() => selectedNodes.map((n) => n.id), [selectedNodes]);

  const centre = useCallback(() => {
    const r = wrapRef.current?.getBoundingClientRect();
    return rf.screenToFlowPosition({
      x: (r?.left ?? 0) + (r?.width ?? 600) / 2,
      y: (r?.top ?? 0) + (r?.height ?? 400) / 2,
    });
  }, [rf]);

  /** Images become image cards; everything else (and images the browser cannot read) a file card. */
  const importFiles = useCallback(
    async (files: File[], at: { x: number; y: number }) => {
      let i = 0;
      for (const f of files) {
        const x = at.x + i * 28;
        const y = at.y + i * 28;
        try {
          if (isSupportedImage(f)) {
            try {
              await addImage(f, x, y);
            } catch {
              await addFile(f, x, y); // e.g. HEIC in a browser that cannot decode it
            }
          } else {
            await addFile(f, x, y);
          }
          i++;
        } catch (e) {
          showNotice((e as Error).message || `Could not add “${f.name}”.`);
        }
      }
    },
    [showNotice],
  );

  // Paste images or files (not while typing).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void importFiles(files, centre());
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importFiles, centre]);

  // Mindmap keys on the selected card: Tab = child, Enter = sibling. Escape leaves connect mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        useUi.getState().setConnectMode(false);
        return;
      }
      if (nodeIds.length !== 1 || useUi.getState().editingId || isControl(e.target)) return;
      const make = e.key === 'Tab' ? addMindmapChild : e.key === 'Enter' ? addMindmapSibling : null;
      if (!make) return;
      e.preventDefault();
      const created = make(nodeIds[0]!);
      if (created) useUi.getState().setTitleFocus(created);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nodeIds]);

  // When the keyboard comes up for a field on a card (a title or caption), slide the canvas so the
  // card is not underneath it.
  useEffect(() => {
    const vv = window.visualViewport;
    const keepVisible = () => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement) || !el.matches('input, [contenteditable="true"]')) return;
      const card = el.closest('.react-flow__node');
      const wrap = wrapRef.current;
      if (!card || !wrap?.contains(card)) return;
      const r = card.getBoundingClientRect();
      const top = wrap.getBoundingClientRect().top + 16;
      const bottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - 16;
      // Move the card up above the keyboard, but never push its top out of view.
      let dy = bottom - r.bottom < 0 ? bottom - r.bottom : 0;
      if (r.top + dy < top) dy = top - r.top;
      if (Math.abs(dy) < 2) return;
      const v = rf.getViewport();
      void rf.setViewport({ x: v.x, y: v.y + dy, zoom: v.zoom }, { duration: 180 });
    };
    // The keyboard takes a moment to slide in; the resize event says when it has.
    const onFocus = () => setTimeout(keepVisible, 350);
    vv?.addEventListener('resize', keepVisible);
    document.addEventListener('focusin', onFocus);
    return () => {
      vv?.removeEventListener('resize', keepVisible);
      document.removeEventListener('focusin', onFocus);
    };
  }, [rf]);

  // Scroll a new mindmap card into view if it landed off screen.
  useEffect(() => {
    if (!titleFocusId) return;
    const n = nodes.find((x) => x.id === titleFocusId);
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!n || !rect) return;
    const { x, y, zoom } = rf.getViewport();
    const w = n.width ?? 200;
    const h = n.height ?? 84;
    const sx = n.position.x * zoom + x;
    const sy = n.position.y * zoom + y;
    if (sx < 0 || sy < 0 || sx + w * zoom > rect.width || sy + h * zoom > rect.height) {
      void rf.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom, duration: 200 });
    }
  }, [titleFocusId, nodes, rf]);

  // Arriving from a link, search or the inspector: select the entry and bring it into view.
  const focusEntry = (location.state as NavState | null)?.focusEntry;
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!focusEntry || focused.current === focusEntry) return;
    const p = Object.values(board.placements).find((x) => x.entryId === focusEntry);
    if (!p) return;
    focused.current = focusEntry;
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === p.id })));
    const id = setTimeout(
      () => void rf.fitView({ nodes: [{ id: p.id }], maxZoom: 1.2, padding: 0.6, duration: 300 }),
      80,
    );
    return () => clearTimeout(id);
  }, [focusEntry, board.placements, setNodes, rf]);

  const onConnect = useCallback((c: Connection) => {
    if (c.source && c.target) connect(c.source, c.target, useUi.getState().edgeKind);
  }, []);

  const onNodeClick = useCallback((_e: unknown, node: CardNode) => {
    const ui = useUi.getState();
    if (!ui.connectMode) return;
    if (!ui.connectFrom) {
      ui.setConnectFrom(node.id);
    } else if (ui.connectFrom !== node.id) {
      const made = connect(ui.connectFrom, node.id, ui.edgeKind);
      if (!made) ui.showNotice('Those two cards are already connected that way.');
      ui.setConnectFrom(null);
    }
  }, []);

  const single1 = selectedEdges.length === 1 ? selectedEdges[0] : undefined;
  const edgeBar = selectedEdges.length > 0 && selectedNodes.length === 0;
  // Tidy needs a group: several cards, or one card that is connected to something.
  const canTidy =
    selectedNodes.length >= 2 ||
    (single !== undefined &&
      Object.values(board.edges).some(
        (e) => e.fromPlacement === single.id || e.toPlacement === single.id,
      ));

  return (
    <div
      ref={wrapRef}
      className={`canvas-wrap${boardTint ? ' tinted' : ''}${connectMode ? ' connecting' : ''}${draggingConnection ? ' dragging-connection' : ''}${inspectorOpen && single ? ' with-inspector' : ''}`}
      style={boardTint ? ({ '--board-tint': boardTint } as CSSProperties) : undefined}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        const at = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
        void importFiles(Array.from(e.dataTransfer.files), at);
      }}
    >
      <ReactFlow<CardNode, WbEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={() => setDraggingConnection(true)}
        onConnectEnd={() => setDraggingConnection(false)}
        onNodeClick={onNodeClick}
        connectionMode={ConnectionMode.Loose}
        isValidConnection={(c) => c.source !== c.target}
        onNodeDragStart={() => useUi.getState().setInteracting(true)}
        onNodeDragStop={(_e, _n, dragged) => {
          useUi.getState().setInteracting(false);
          movePlacements(
            Object.fromEntries(dragged.map((n) => [n.id, { x: n.position.x, y: n.position.y }])),
          );
        }}
        onDelete={({ nodes: gone, edges: goneEdges }) => {
          const ids = new Set(gone.map((n) => n.id));
          if (ids.size) void deletePlacements([...ids]);
          // Connections of a deleted card are removed with it; only the others are deleted here.
          const own = goneEdges.filter((e) => !ids.has(e.source) && !ids.has(e.target));
          if (own.length) deleteEdges(own.map((e) => e.id));
        }}
        onPaneClick={() => {
          setEditing(null);
          useUi.getState().setConnectFrom(null);
        }}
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

      {connectMode && (
        <div className="hint" role="status">
          {connectFrom ? 'Now tap the card to connect to' : 'Tap the card to connect from'} ·{' '}
          <button onClick={() => useUi.getState().setConnectMode(false)}>Done</button>
        </div>
      )}

      {selectedNodes.length > 0 && !connectMode && (
        <div className="action-bar" role="toolbar" aria-label="Selection">
          <span className="muted">{selectedNodes.length} selected</span>
          {single && singleEntry?.type === 'note' && (
            <button
              onClick={() => {
                primeKeyboard();
                setEditing(single.id);
              }}
            >
              Edit
            </button>
          )}
          {single && singleEntry?.type === 'board' && (
            <button onClick={() => openBoard(navigate, path, single.data.entryId)}>Open</button>
          )}
          {single && (singleEntry?.type === 'file' || singleEntry?.type === 'image') && (
            <button
              onClick={() =>
                singleEntry &&
                downloadEntryFile(singleEntry).catch((e: Error) =>
                  showNotice(`Download failed: ${e.message}`),
                )
              }
            >
              Download
            </button>
          )}
          <ColorPicker
            label="Colour"
            value={single ? colorOf(singleEntry?.color) : null}
            onChange={(c) => setColor(nodeIds, c)}
          />
          {single && (
            <>
              <button
                title="Tab"
                onClick={() => {
                  primeKeyboard();
                  const c = addMindmapChild(single.id);
                  if (c) useUi.getState().setTitleFocus(c);
                }}
              >
                Child
              </button>
              <button
                title="Enter"
                onClick={() => {
                  primeKeyboard();
                  const c = addMindmapSibling(single.id);
                  if (c) useUi.getState().setTitleFocus(c);
                }}
              >
                Sibling
              </button>
              <button onClick={() => useUi.getState().setConnectMode(true, single.id)}>
                Connect
              </button>
            </>
          )}
          {canTidy && (
            <button
              title="Arrange the selected cards, or everything connected to the selected card"
              onClick={() => {
                if (!tidySelection(nodeIds))
                  showNotice('Nothing to tidy: select two or more cards, or a connected card.');
              }}
            >
              Tidy
            </button>
          )}
          {single && (
            <button
              aria-pressed={inspectorOpen}
              className={inspectorOpen ? 'active' : ''}
              onClick={() => useUi.getState().setInspectorOpen(!inspectorOpen)}
            >
              Details
            </button>
          )}
          <button onClick={() => setAddToOpen(true)}>Add to board…</button>
          <button onClick={() => duplicatePlacements(nodeIds)}>Duplicate</button>
          <button className="danger" onClick={() => void deletePlacements(nodeIds)}>
            Delete
          </button>
        </div>
      )}

      {edgeBar && (
        <div className="action-bar" role="toolbar" aria-label="Connection">
          <span className="muted">
            {selectedEdges.length === 1 ? 'Connection' : `${selectedEdges.length} connections`}
          </span>
          {single1 && (
            <input
              key={`${single1.id}-${single1.data?.label}`}
              className="edge-input"
              defaultValue={single1.data?.label ?? ''}
              placeholder="Label"
              aria-label="Connection label"
              onBlur={(e) => updateEdge(single1.id, { label: e.target.value.trim() })}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
          )}
          {(['mindmap', 'flow', 'free'] as EdgeKind[]).map((k) => (
            <button
              key={k}
              aria-pressed={selectedEdges.every((e) => e.data?.kind === k)}
              className={selectedEdges.every((e) => e.data?.kind === k) ? 'active' : ''}
              onClick={() => selectedEdges.forEach((e) => updateEdge(e.id, { kind: k }))}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
          <button className="danger" onClick={() => deleteEdges(selectedEdges.map((e) => e.id))}>
            Delete
          </button>
        </div>
      )}

      {inspectorOpen && single && (
        <Inspector
          entryId={single.data.entryId}
          onClose={() => useUi.getState().setInspectorOpen(false)}
        />
      )}
      {coarse && editingId && board.placements[editingId] && (
        <NoteSheet
          key={editingId}
          entryId={board.placements[editingId]!.entryId}
          onClose={() => setEditing(null)}
        />
      )}
      {addToOpen && <AddToBoardDialog placementIds={nodeIds} onClose={() => setAddToOpen(false)} />}

      <Toolbar
        edgeKind={edgeKind}
        onNote={() => {
          primeKeyboard();
          setEditing(createNote(...newCardSpot(centre(), board.placements)));
        }}
        onBoard={() => createBoardCard(...newCardSpot(centre(), board.placements))}
        onFiles={(files) => void importFiles(files, centre())}
      />
    </div>
  );
}
