import { NodeResizer, type Node } from '@xyflow/react';
import { useRef, type CSSProperties } from 'react';
import { colorOf } from '../data/color';
import type { Entry } from '../data/types';
import { resizePlacement } from '../store/actions';
import { updateEntry } from '../store/actions';

export interface CardData extends Record<string, unknown> {
  placementId: string;
  entryId: string;
}
export type CardNode = Node<CardData, 'note' | 'image' | 'board'>;

export function Resizer({ selected, placementId }: { selected: boolean; placementId: string }) {
  return (
    <NodeResizer
      isVisible={selected}
      minWidth={120}
      minHeight={70}
      onResizeEnd={(_e, p) =>
        resizePlacement(placementId, { x: p.x, y: p.y, width: p.width, height: p.height })
      }
    />
  );
}

/** Title field that commits on blur or Enter. Remounts when the stored title changes (undo). */
export function TitleInput({
  entryId,
  title,
  placeholder,
}: {
  entryId: string;
  title: string;
  placeholder: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const commit = () => {
    const v = ref.current?.value ?? title;
    if (v !== title) updateEntry(entryId, { title: v });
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
        if (e.key === 'Enter') e.currentTarget.blur();
        e.stopPropagation();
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
