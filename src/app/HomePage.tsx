import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backupReminderDays } from '../features/backup';
import { useAuth } from './auth';
import { getStore } from '../data';
import { newEntry } from '../data/factory';
import type { Entry } from '../data/types';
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

  const refresh = useCallback(() => void getStore().listWorlds().then(setWorlds), []);
  useEffect(refresh, [refresh]);

  const open = (id: string) => navigate(`/b/${id}`, { state: { path: [id] } satisfies NavState });

  async function create() {
    const world = newEntry('board', { title: title.trim() || 'Untitled world', accent });
    await getStore().write({ entries: { [world.id]: world }, placements: {} });
    open(world.id);
  }

  async function remove(w: Entry) {
    if (!confirm(`Move “${w.title || 'Untitled world'}” to the trash?`)) return;
    await getStore().write({
      entries: {
        [w.id]: { ...w, deletedAt: Date.now(), version: w.version + 1, updatedAt: Date.now() },
      },
      placements: {},
    });
    refresh();
  }

  return (
    <div className="page home">
      <header className="topbar">
        <h1>WB-Editor</h1>
        {local && <span className="muted small">Local mode · data lives in this browser only</span>}
        <nav className="top-links">
          <Link to="/trash">Trash</Link>
          <Link to="/settings">Settings</Link>
        </nav>
      </header>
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
              <button type="submit" className="primary">
                Create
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
