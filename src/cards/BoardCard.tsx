import type { NodeProps } from '@xyflow/react';
import { useNavigate } from 'react-router-dom';
import { openBoard } from '../app/nav';
import { useBoardStore } from '../store/boardStore';
import { useDoubleActivate } from '../ui/useDoubleActivate';
import { Handles, Resizer, TitleInput, cardColor, type CardNode } from './shared';
import { useBoardPath } from '../app/PathContext';

export function BoardCard({ data, selected }: NodeProps<CardNode>) {
  const entry = useBoardStore((s) => s.state.entries[data.entryId]);
  const navigate = useNavigate();
  const path = useBoardPath();
  const activate = useDoubleActivate(() => openBoard(navigate, path, data.entryId));
  if (!entry) return null;
  return (
    <div
      className={`card board${cardColor(entry).className}`}
      style={cardColor(entry).style}
      {...activate}
    >
      <Resizer selected={selected} placementId={data.placementId} />
      <Handles />
      <div className="board-icon" aria-hidden>
        ▦
      </div>
      <TitleInput
        entryId={entry.id}
        title={entry.title}
        placeholder="Board name"
        placementId={data.placementId}
      />
      <div className="muted small">Double-click to open</div>
    </div>
  );
}
