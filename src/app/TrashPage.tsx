import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getStore } from '../data';
import type { Entry } from '../data/types';

export const RESTORE_DAYS = 30;
const DAY = 86_400_000;

export const daysLeft = (e: Entry, now = Date.now()): number =>
  RESTORE_DAYS - Math.floor((now - (e.deletedAt ?? now)) / DAY);

const label = (e: Entry) => e.title || `Untitled ${e.accent ? 'world' : e.type}`;

export function TrashPage() {
  const [items, setItems] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    getStore()
      .listTrash()
      .then(setItems)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);

  async function act(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
    refresh();
  }

  return (
    <div className="page settings">
      <header className="topbar">
        <Link to="/" className="home-link" aria-label="Home">
          ⌂
        </Link>
        <h1>Trash</h1>
      </header>
      <main className="panel">
        <p className="muted">
          Deleted entries can be restored for {RESTORE_DAYS} days, back onto the board they were
          removed from. Deleting forever is permanent.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {items?.length === 0 && <p className="muted">The trash is empty.</p>}
        <ul className="trash-list">
          {items?.map((e) => {
            const left = daysLeft(e);
            return (
              <li key={e.id}>
                <div>
                  <strong>{label(e)}</strong>
                  <div className="muted small">
                    {e.accent ? 'world' : e.type} ·{' '}
                    {left > 0 ? `${left} days left to restore` : 'restore window over'}
                  </div>
                </div>
                <div className="row">
                  <button
                    disabled={left <= 0}
                    onClick={() => void act(() => getStore().restoreEntry(e.id))}
                  >
                    Restore
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (confirm(`Delete “${label(e)}” forever? This cannot be undone.`))
                        void act(() => getStore().purgeEntry(e.id));
                    }}
                  >
                    Delete forever
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
