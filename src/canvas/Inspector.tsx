import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavState } from '../app/nav';
import { useOpenEntry } from '../app/useOpenEntry';
import { getStore } from '../data';
import type { Entry, Placement } from '../data/types';
import { getLiveEntries } from '../features/entryIndex';
import { downloadEntryFile } from '../features/files';
import { backlinks, normaliseTags } from '../features/search';
import { updateEntry } from '../store/actions';
import { saveQueue, useBoardStore } from '../store/boardStore';
import { useUi } from '../ui/uiStore';

const TYPE_LABEL: Record<string, string> = {
  note: 'Note',
  image: 'Image',
  file: 'File',
  board: 'Board',
};

interface Where {
  placement: Placement;
  boardTitle: string;
}

/** Slide-in panel for the selected card: title, tags, backlinks, and everywhere it appears. */
export function Inspector({ entryId, onClose }: { entryId: string; onClose(): void }) {
  const entry = useBoardStore((s) => s.state.entries[entryId]);
  const currentBoard = useBoardStore((s) => s.boardId);
  const openEntry = useOpenEntry();
  const navigate = useNavigate();
  const [tagInput, setTagInput] = useState('');
  const [links, setLinks] = useState<Entry[] | null>(null);
  const [where, setWhere] = useState<Where[] | null>(null);

  // Backlinks and appearances come from storage, so they are read when the panel opens or the
  // selection changes, not on every keystroke.
  useEffect(() => {
    let alive = true;
    setLinks(null);
    setWhere(null);
    void getLiveEntries()
      .then((all) => alive && setLinks(backlinks(all, entryId)))
      .catch(() => alive && setLinks([]));
    // Unsaved changes are not in storage yet, so send them first, then add what this board holds.
    void saveQueue
      .flush()
      .then(() => getStore().listPlacementsOfEntry(entryId))
      .then(async (saved) => {
        const here = Object.values(useBoardStore.getState().state.placements).filter(
          (p) => p.entryId === entryId,
        );
        const places = [...new Map([...saved, ...here].map((p) => [p.id, p])).values()];
        const rows = await Promise.all(
          places.map(async (placement) => ({
            placement,
            boardTitle:
              useBoardStore.getState().state.entries[placement.boardId]?.title ??
              (await getStore().getEntry(placement.boardId))?.title ??
              '',
          })),
        );
        if (alive) setWhere(rows);
      })
      .catch(() => alive && setWhere([]));
    return () => {
      alive = false;
    };
  }, [entryId]);

  if (!entry) return null;

  const addTags = (raw: string) => {
    const next = normaliseTags([...entry.tags, ...raw.split(',')]);
    if (next.length !== entry.tags.length) updateEntry(entry.id, { tags: next });
    setTagInput('');
  };

  return (
    <aside className="inspector" aria-label="Details">
      <header>
        <strong>{TYPE_LABEL[entry.type] ?? 'Entry'}</strong>
        <button onClick={onClose} aria-label="Close details">
          ✕
        </button>
      </header>

      <label className="field">
        Title
        <input
          key={entry.title}
          defaultValue={entry.title}
          placeholder="Untitled"
          onBlur={(e) =>
            e.target.value !== entry.title && updateEntry(entry.id, { title: e.target.value })
          }
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </label>

      <section>
        <h3>Tags</h3>
        <div className="chips">
          {entry.tags.map((t) => (
            <span className="chip" key={t}>
              {t}
              <button
                aria-label={`Remove tag ${t}`}
                onClick={() => updateEntry(entry.id, { tags: entry.tags.filter((x) => x !== t) })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <input
          value={tagInput}
          placeholder="Add a tag, press Enter"
          aria-label="Add a tag"
          onChange={(e) => {
            // A comma ends a tag, which also covers phone keyboards without Enter.
            if (e.target.value.endsWith(',')) addTags(e.target.value);
            else setTagInput(e.target.value);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && tagInput.trim()) addTags(tagInput);
          }}
          onBlur={() => tagInput.trim() && addTags(tagInput)}
        />
      </section>

      {(entry.type === 'file' || entry.type === 'image') && entry.assetId && (
        <section>
          <button
            onClick={() =>
              downloadEntryFile(entry).catch((e: Error) =>
                useUi.getState().showNotice(`Download failed: ${e.message}`),
              )
            }
          >
            ⬇ Download
          </button>
        </section>
      )}

      <section>
        <h3>Linked from</h3>
        {links === null ? (
          <p className="muted small">…</p>
        ) : links.length === 0 ? (
          <p className="muted small">
            Nothing links here yet. Type <code>[[</code> in a note to link to this.
          </p>
        ) : (
          <ul className="plain-list">
            {links.map((l) => (
              <li key={l.id}>
                <button onClick={() => void openEntry(l)}>{l.title || `Untitled ${l.type}`}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3>Appears on</h3>
        {where === null ? (
          <p className="muted small">…</p>
        ) : (
          <ul className="plain-list">
            {where.map(({ placement, boardTitle }) => (
              <li key={placement.id}>
                {placement.boardId === currentBoard ? (
                  <span className="muted">{boardTitle || 'Untitled board'} (this board)</span>
                ) : (
                  <button
                    onClick={() =>
                      navigate(`/b/${placement.boardId}`, {
                        state: {
                          path: [placement.boardId],
                          focusEntry: entry.id,
                        } satisfies NavState,
                      })
                    }
                  >
                    {boardTitle || 'Untitled board'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="muted small">Edited {new Date(entry.updatedAt).toLocaleString()}</p>
    </aside>
  );
}
