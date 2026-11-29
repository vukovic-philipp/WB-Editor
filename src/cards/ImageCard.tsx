import type { NodeProps } from '@xyflow/react';
import { useBoardStore } from '../store/boardStore';
import { useAssetUrl } from '../ui/useAssetUrl';
import { Resizer, TitleInput, cardColor, type CardNode } from './shared';

export function ImageCard({ data, selected, width }: NodeProps<CardNode>) {
  const entry = useBoardStore((s) => s.state.entries[data.entryId]);
  const url = useAssetUrl(entry?.assetId ?? null, (width ?? 0) > 400);
  if (!entry) return null;
  return (
    <div className={`card image${cardColor(entry).className}`} style={cardColor(entry).style}>
      <Resizer selected={selected} placementId={data.placementId} />
      <div className="image-frame">
        {url ? (
          <img src={url} alt={entry.title} draggable={false} />
        ) : (
          <span className="muted">…</span>
        )}
      </div>
      <TitleInput entryId={entry.id} title={entry.title} placeholder="Caption" />
    </div>
  );
}
