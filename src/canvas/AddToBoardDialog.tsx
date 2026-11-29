import { useEffect, useMemo, useState } from 'react';
import type { Entry } from '../data/types';
import { getLiveEntries } from '../features/entryIndex';
import { searchEntries } from '../features/search';
import { addToBoard } from '../store/actions';
import { useBoardStore } from '../store/boardStore';
import { useUi } from '../ui/uiStore';

/** Pick a board to show the selected cards on as well. They stay the same entries. */
export function AddToBoardDialog({
  placementIds,
  onClose,
}: {
  placementIds: string[];
  onClose(): void;
}) {
  const [boards, setBoards] = useState<Entry[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const current = useBoardStore((s) => s.boardId);

  useEffect(() => {
    let alive = true;
    void getLiveEntries()
      .then((all) => alive && setBoards(all.filter((e) => e.type === 'board' && e.id !== current)))
      .catch(() => alive && setBoards([]));
    return () => {
      alive = false;
    };
  }, [current]);

  const shown = useMemo(() => {
    if (!boards) return [];
    if (!query.trim()) return [...boards].sort((a, b) => a.title.localeCompare(b.title));
    return searchEntries(boards, query, 50).map((r) => r.entry);
  }, [boards, query]);

  async function pick(board: Entry) {
    setBusy(true);
    try {
      const { added, skipped } = await addToBoard(placementIds, board.id);
      const name = board.title || 'Untitled board';
      useUi
        .getState()
        .showNotice(
          added === 0
            ? `Already on “${name}”.`
            : `Added ${added} to “${name}”${skipped ? `, ${skipped} already there` : ''}.`,
        );
      onClose();
    } catch (e) {
      useUi.getState().showNotice(`Could not add: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-label="Add to board"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <strong>Show on another board</strong>
          <button onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a board"
          aria-label="Find a board"
        />
        <ul className="plain-list scroll">
          {boards === null && <li className="muted">Loading…</li>}
          {boards && shown.length === 0 && <li className="muted">No other boards.</li>}
          {shown.map((b) => (
            <li key={b.id}>
              <button disabled={busy} onClick={() => void pick(b)}>
                <span
                  className="dot"
                  style={{ background: b.accent ?? b.color ?? undefined }}
                  aria-hidden
                />
                {b.title || 'Untitled board'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
