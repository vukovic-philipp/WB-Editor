import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getBezierPath,
  getStraightPath,
  useInternalNode,
  type Edge as RFEdge,
  type EdgeProps,
  type InternalNode,
} from '@xyflow/react';
import { useRef, useState } from 'react';
import type { EdgeKind } from '../data/types';
import { updateEdge } from '../store/actions';
import { useDoubleActivate } from '../ui/useDoubleActivate';

export type WbEdgeData = { kind: EdgeKind; label: string; edgeId: string };
export type WbEdgeType = RFEdge<WbEdgeData, 'wb'>;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function box(n: InternalNode): Box {
  return {
    x: n.internals.positionAbsolute.x,
    y: n.internals.positionAbsolute.y,
    width: n.measured.width ?? n.width ?? 0,
    height: n.measured.height ?? n.height ?? 0,
  };
}

/** Where the line from this card's centre towards the other card's centre crosses this card's border. */
function borderPoint(from: Box, to: Box): { x: number; y: number } {
  const w = from.width / 2;
  const h = from.height / 2;
  const cx = from.x + w;
  const cy = from.y + h;
  const dx = to.x + to.width / 2 - cx;
  const dy = to.y + to.height / 2 - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  // Scale the direction until it touches the rectangle.
  const t = 1 / Math.max(Math.abs(dx) / w, Math.abs(dy) / h);
  return { x: cx + dx * t, y: cy + dy * t };
}

function sideOf(b: Box, p: { x: number; y: number }): Position {
  if (p.x <= b.x + 1) return Position.Left;
  if (p.x >= b.x + b.width - 1) return Position.Right;
  if (p.y <= b.y + 1) return Position.Top;
  return Position.Bottom;
}

/** Floating connection: runs between the two card borders, wherever the cards are. */
export function WbEdge({ id, source, target, selected, data, markerEnd }: EdgeProps<WbEdgeType>) {
  const a = useInternalNode(source);
  const b = useInternalNode(target);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const activate = useDoubleActivate(() => setEditing(true));
  if (!a || !b || !data) return null;

  const ba = box(a);
  const bb = box(b);
  if (!ba.width || !bb.width) return null;
  const s = borderPoint(ba, bb);
  const t = borderPoint(bb, ba);
  const [path, lx, ly] =
    data.kind === 'free'
      ? getStraightPath({ sourceX: s.x, sourceY: s.y, targetX: t.x, targetY: t.y })
      : getBezierPath({
          sourceX: s.x,
          sourceY: s.y,
          sourcePosition: sideOf(ba, s),
          targetX: t.x,
          targetY: t.y,
          targetPosition: sideOf(bb, t),
        });

  const commit = () => {
    setEditing(false);
    const v = input.current?.value.trim() ?? data.label;
    if (v !== data.label) updateEdge(data.edgeId, { label: v });
  };

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={36} />
      <EdgeLabelRenderer>
        {(data.label || selected || editing) && (
          <div
            className={`edge-label nodrag nopan${selected ? ' selected' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
            {...activate}
          >
            {editing ? (
              <input
                ref={input}
                autoFocus
                defaultValue={data.label}
                aria-label="Connection label"
                onBlur={commit}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setEditing(false);
                }}
              />
            ) : (
              <span>{data.label || 'Add label'}</span>
            )}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}
