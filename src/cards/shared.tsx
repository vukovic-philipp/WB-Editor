import { Handle, NodeResizer, Position, type Node, type ResizeParams } from '@xyflow/react';
import { useCallback, useEffect, useRef, type CSSProperties } from 'react';
import { colorOf } from '../data/color';
import type { Entry } from '../data/types';
import {
  addMindmapChild,
  addMindmapSibling,
  isMindmapCard,
  resizePlacement,
  updateEntry,
} from '../store/actions';
import { useUi } from '../ui/uiStore';

export interface CardData extends Record<string, unknown> {
  placementId: string;
  entryId: string;
}
export type CardNode = Node<CardData, 'note' | 'image' | 'board' | 'file'>;

/**
 * Resize handles. The callbacks MUST keep the same identity between renders: React Flow re-binds
 * its drag handler whenever one of them changes, and every resize step re-renders the card. On a
 * mouse that is harmless, but on a touch screen the gesture in progress belongs to the old
 * handler, so every move after the first is ignored (resizing "does not work on iPad").
 */
export function Resizer({ selected, placementId }: { selected: boolean; placementId: string }) {
  const onResizeStart = useCallback(() => useUi.getState().setInteracting(true), []);
  const onResizeEnd = useCallback(
    (_e: unknown, p: ResizeParams) => {
      useUi.getState().setInteracting(false);
      resizePlacement(placementId, { x: p.x, y: p.y, width: p.width, height: p.height });
    },
    [placementId],
  );
  return (
    <NodeResizer
      isVisible={selected}
      minWidth={120}
      minHeight={70}
      onResizeStart={onResizeStart}
      onResizeEnd={onResizeEnd}
    />
  );
}

/**
 * Connection points on every side. Connections attach to the card as a whole (the line is drawn
 * between the card borders), so which handle you drag from does not matter.
 */
export function Handles() {
  return (
    <>
      {/* Card-sized drop target, live only while a connection is being dragged (see the CSS), so
          you can drop anywhere on a card rather than having to hit one of its small handles. */}
      <Handle
        id="drop"
        type="target"
        position={Position.Top}
        className="wb-drop"
        isConnectableStart={false}
      />
      {([Position.Top, Position.Right, Position.Bottom, Position.Left] as const).map((pos) => (
        <Handle key={pos} id={pos} type="source" position={pos} className="wb-handle" />
      ))}
    </>
  );
}

/**
 * Title field. Commits on blur or Enter. Remounts when the stored title changes (undo).
 * Mindmap keys: Tab adds a child card; Enter, on a card that is part of a mindmap, adds a sibling.
 */
export function TitleInput({
  entryId,
  title,
  placeholder,
  placementId,
}: {
  entryId: string;
  title: string;
  placeholder: string;
  placementId?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const focusId = useUi((s) => s.titleFocusId);

  // New mindmap cards ask for the cursor.
  useEffect(() => {
    if (placementId && focusId === placementId) {
      ref.current?.focus();
      ref.current?.select();
      useUi.getState().setTitleFocus(null);
    }
  }, [focusId, placementId]);

  const commit = () => {
    const v = ref.current?.value ?? title;
    if (v !== title) updateEntry(entryId, { title: v });
  };

  const branch = (make: (id: string) => string | null) => {
    if (!placementId) return false;
    commit();
    const created = make(placementId);
    if (created) useUi.getState().setTitleFocus(created);
    return created !== null;
  };

  return (
    <input
      key={title}
      ref={ref}
      className="card-title nodrag"
      defaultValue={title}
      placeholder={placeholder}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Tab' && !e.shiftKey) {
          e.preventDefault();
          branch(addMindmapChild);
        } else if (e.key === 'Enter') {
          if (placementId && isMindmapCard(placementId)) {
            e.preventDefault();
            branch(addMindmapSibling);
          } else {
            e.currentTarget.blur();
          }
        }
      }}
    />
  );
}

/** Class and CSS variable that tint a card with its entry's colour. */
export function cardColor(entry: Entry | undefined): { className: string; style?: CSSProperties } {
  const color = colorOf(entry?.color);
  return color
    ? { className: ' colored', style: { '--card-color': color } as CSSProperties }
    : { className: '' };
}
