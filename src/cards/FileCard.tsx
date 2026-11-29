import type { NodeProps } from '@xyflow/react';
import { downloadEntryFile, fileBadge } from '../features/files';
import { useBoardStore } from '../store/boardStore';
import { useUi } from '../ui/uiStore';
import { useDoubleActivate } from '../ui/useDoubleActivate';
import { Handles, Resizer, TitleInput, cardColor, type CardNode } from './shared';

/** An uploaded file. Only ever offered as a download, never shown inline. */
export function FileCard({ data, selected }: NodeProps<CardNode>) {
  const entry = useBoardStore((s) => s.state.entries[data.entryId]);
  const download = () => {
    if (!entry) return;
    downloadEntryFile(entry).catch((e: Error) =>
      useUi.getState().showNotice(`Download failed: ${e.message}`),
    );
  };
  const activate = useDoubleActivate(download);
  if (!entry) return null;
  return (
    <div
      className={`card file${cardColor(entry).className}`}
      style={cardColor(entry).style}
      {...activate}
    >
      <Resizer selected={selected} placementId={data.placementId} />
      <Handles />
      <div className="file-row">
        <span className="file-badge" aria-hidden>
          {fileBadge(entry.title)}
        </span>
        <TitleInput
          entryId={entry.id}
          title={entry.title}
          placeholder="File name"
          placementId={data.placementId}
        />
        <button
          className="file-download nodrag"
          aria-label={`Download ${entry.title}`}
          onClick={download}
        >
          ⬇
        </button>
      </div>
    </div>
  );
}
