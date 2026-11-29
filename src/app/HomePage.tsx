import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backupReminderDays } from '../features/backup';
import { useAuth } from './auth';
import { getStore } from '../data';
import { newEntry } from '../data/factory';
import type { Entry } from '../data/types';
import { emptyPatch } from '../store/patch';
import type { NavState } from './nav';

const ACCENTS = ['#5b6cff', '#ff8a5b', '#1fa37a', '#d9486b', '#8a5bff', '#d99a00'];

export function HomePage() {
  const navigate = useNavigate();
  const { local } = useAuth();
  const reminderDays = backupReminderDays();
  const [worlds, setWorlds] = useState<Entry[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [accent, setAccent] = useState(ACCENTS[0]!);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    getStore()
      .listWorlds()
      .then((w) => {
        setWorlds(w);
        setError(null);
      })
      .catch((e: Error) => {
        setWorlds([]);
        setError(`Could not load your worlds: ${e.message}`);
      });
  }, []);
  useEffect(refresh, [refresh]);

  const open = (id: string) => navigate(`/b/${id}`, { state: { path: [id] } satisfies NavState });

  async function create() {
    const world = newEntry('board', { title: title.trim() || 'Untitled world', accent });
    setBusy(true);
    setError(null);
    try {
      await getStore().write({ ...emptyPatch(), entries: { [world.id]: world } });
      open(world.id);
    } catch (e) {
      setError(`Could not create the world: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(w: Entry) {
    if (!confirm(`Move “${w.title || 'Untitled world'}” to the trash?`)) return;
    try {
      const r = await getStore().write({
        ...emptyPatch(),
        entries: { [w.id]: { ...w, deletedAt: Date.now(), updatedAt: Date.now() } },
      });
      if (r.conflicts.length) setError('This world was changed elsewhere. Reloaded; try again.');
    } catch (e) {
      setError(`Could not delete the world: ${(e as Error).message}`);
    }
    refresh();
  }

  return (
    <div className="page home">
      <header className="topbar">
        <h1>WB-Editor</h1>
        {local && <span className="muted small">Local mode · data lives in this browser only</span>}
        <nav className="top-links">
          <Link to="/search">Search</Link>
          <Link to="/trash">Trash</Link>
          <Link to="/settings">Settings</Link>
        </nav>
      </header>
      {error && (
        <div className="banner error-banner" role="alert">
          {error}
        </div>
      )}
      {reminderDays !== null && worlds && worlds.length > 0 && (
        <div className="banner" role="status">
          No backup for {reminderDays} days. <Link to="/settings">Export now</Link>
        </div>
      )}
      <main className="worlds">
        {worlds?.map((w) => (
          <div
            key={w.id}
            className="world"
            style={{ '--accent': w.accent ?? ACCENTS[0] } as CSSProperties}
          >
            <button className="world-open" onClick={() => open(w.id)}>
              <span className="world-stripe" />
              <span className="world-title">{w.title || 'Untitled world'}</span>
            </button>
            <button
              className="world-delete"
              aria-label="Delete world"
              onClick={() => void remove(w)}
            >
              ×
            </button>
          </div>
        ))}

        {creating ? (
          <form
            className="world new"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="World name"
              aria-label="World name"
            />
            <div className="swatches">
              <label
                className={`swatch custom-swatch${ACCENTS.includes(accent) ? '' : ' on'}`}
                style={{ background: ACCENTS.includes(accent) ? undefined : accent }}
                title="Custom colour"
              >
                <input
                  type="color"
                  aria-label="Custom accent colour"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                />
              </label>
              {ACCENTS.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`swatch${c === accent ? ' on' : ''}`}
                  style={{ background: c }}
                  aria-label={`Accent ${c}`}
                  onClick={() => setAccent(c)}
                />
              ))}
            </div>
            <div className="row">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Creating…' : 'Create'}
              </button>
              <button type="button" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button className="world add" onClick={() => setCreating(true)}>
            ＋ New world
          </button>
        )}
        {worlds?.length === 0 && !creating && (
          <p className="muted">No worlds yet. A world is a top-level board.</p>
        )}
      </main>
    </div>
  );
}
