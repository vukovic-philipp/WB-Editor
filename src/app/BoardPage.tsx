import { ReactFlowProvider } from '@xyflow/react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Canvas } from '../canvas/Canvas';
import { getStore } from '../data';
import { updateEntry } from '../store/actions';
import { saveQueue, useBoardStore } from '../store/boardStore';
import { colorOf } from '../data/color';
import { ColorPicker } from '../ui/ColorPicker';
import { useUi } from '../ui/uiStore';
import { useShortcuts } from '../ui/useShortcuts';
import { resolvePath, type NavState } from './nav';
import { PathProvider } from './PathContext';

const STATUS_TEXT = { saved: 'Saved', saving: 'Saving…', error: 'Not saved' } as const;

export function BoardPage() {
  const { boardId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const path = useMemo(
    () => resolvePath(location.state as NavState | null, boardId),
    [location.state, boardId],
  );
  const { loaded, missing, status, saveError, loadError } = useBoardStore();
  const board = useBoardStore((s) => s.state.entries[boardId]);
  const notice = useUi((s) => s.notice);
  const [crumbs, setCrumbs] = useState<Record<string, { title: string; accent: string | null }>>(
    {},
  );
  useShortcuts();

  // Ctrl/Cmd + K opens search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  useEffect(() => {
    void useBoardStore.getState().load(boardId);
    useUi.getState().setEditing(null);
    // Send unsent changes when the page is hidden; refetch the board when it comes back.
    const onVisible = () => {
      if (document.visibilityState === 'hidden') void saveQueue.flush();
      else if (!useUi.getState().editingId) void useBoardStore.getState().refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const onHide = () => void saveQueue.flush();
    window.addEventListener('pagehide', onHide); // Safari: more reliable than visibilitychange
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pagehide', onHide);
      void saveQueue.flush();
    };
  }, [boardId]);

  const conflictNotice = useBoardStore((s) => s.conflictNotice);
  useEffect(() => {
    if (!conflictNotice) return;
    useUi.getState().showNotice(conflictNotice);
    useBoardStore.setState({ conflictNotice: null });
  }, [conflictNotice]);

  // Breadcrumb titles of the ancestors (the current board's own title comes from the store).
  useEffect(() => {
    let alive = true;
    Promise.all(path.map((id) => getStore().getEntry(id)))
      .then((rows) => {
        if (!alive) return;
        const next: typeof crumbs = {};
        for (const e of rows) if (e) next[e.id] = { title: e.title, accent: e.accent };
        setCrumbs(next);
      })
      .catch(() => undefined); // breadcrumbs are cosmetic; the board reports its own load error
    return () => {
      alive = false;
    };
  }, [path]);

  // Warn before closing with unsent changes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saveQueue.hasPending) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // The world's accent colours the whole path. Read it live when the world itself is open,
  // so a change shows at once.
  const rootId = path[0] ?? '';
  const accent =
    colorOf(rootId === boardId ? board?.accent : crumbs[rootId]?.accent) ??
    colorOf(board?.accent) ??
    undefined;

  if (loaded && missing) {
    return (
      <div className="page center">
        <p>This board does not exist or is in the trash.</p>
        <Link to="/">Back to worlds</Link>
      </div>
    );
  }

  return (
    <div
      className="page board-page"
      style={accent ? ({ '--accent': accent } as React.CSSProperties) : undefined}
    >
      <header className="topbar">
        <Link to="/" className="home-link" aria-label="Home">
          ⌂
        </Link>
        <Link
          to="/search"
          className="home-link"
          aria-label="Search (Ctrl+K)"
          title="Search (Ctrl+K)"
        >
          ⌕
        </Link>
        <nav className="crumbs" aria-label="Breadcrumbs">
          {path.slice(0, -1).map((id, i) => (
            <button
              key={`${id}-${i}`}
              className="crumb"
              onClick={() => navigate(`/b/${id}`, { state: { path: path.slice(0, i + 1) } })}
            >
              {crumbs[id]?.title || 'Untitled'}
            </button>
          ))}
        </nav>
        {board && (
          <input
            key={board.title}
            className="board-title"
            defaultValue={board.title}
            placeholder="Untitled board"
            aria-label="Board name"
            onBlur={(e) =>
              e.target.value !== board.title && updateEntry(board.id, { title: e.target.value })
            }
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        )}
        {board && (
          <div className="header-colors">
            <ColorPicker
              label="Background"
              value={colorOf(board.color)}
              onChange={(c) => updateEntry(board.id, { color: c })}
            />
            {board.accent !== null && (
              <ColorPicker
                label="Accent"
                allowNone={false}
                value={colorOf(board.accent)}
                onChange={(c) => c && updateEntry(board.id, { accent: c })}
              />
            )}
          </div>
        )}
        <span className={`status ${status}`} role="status" title={saveError ?? undefined}>
          {STATUS_TEXT[status]}
        </span>
      </header>
      {saveError && status === 'error' && (
        <div className="banner error-banner" role="alert">
          Could not save: {saveError}. Your changes are kept and will be retried.
        </div>
      )}
      {loadError ? (
        <div className="center">
          <p className="error" role="alert">
            Could not load this board: {loadError}
          </p>
          <button onClick={() => void useBoardStore.getState().load(boardId)}>Try again</button>
        </div>
      ) : loaded && board ? (
        <PathProvider value={path}>
          <ReactFlowProvider>
            <Canvas key={boardId} />
          </ReactFlowProvider>
        </PathProvider>
      ) : (
        <div className="center muted">Loading…</div>
      )}
      {notice && <div className="notice">{notice}</div>}
    </div>
  );
}
