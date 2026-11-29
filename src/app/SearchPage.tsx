import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getLiveEntries } from '../features/entryIndex';
import { searchEntries } from '../features/search';
import type { Entry } from '../data/types';
import { useOpenEntry } from './useOpenEntry';

const ICON: Record<string, string> = { note: '📝', image: '🖼', file: '📎', board: '▦' };

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = useOpenEntry();

  useEffect(() => {
    let alive = true;
    getLiveEntries()
      .then((e) => alive && setEntries(e))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  // Keep the query in the address so a reload (or back) restores it.
  useEffect(() => {
    const id = setTimeout(() => setParams(query ? { q: query } : {}, { replace: true }), 250);
    return () => clearTimeout(id);
  }, [query, setParams]);

  const results = useMemo(() => (entries ? searchEntries(entries, query) : []), [entries, query]);

  return (
    <div className="page settings">
      <header className="topbar">
        <Link to="/" className="home-link" aria-label="Home">
          ⌂
        </Link>
        <h1>Search</h1>
      </header>
      <main className="panel">
        <input
          className="search-input"
          autoFocus
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search titles, tags and text"
          aria-label="Search"
        />
        {error && (
          <p className="error" role="alert">
            Could not load your entries: {error}
          </p>
        )}
        {!error && entries === null && <p className="muted">Loading…</p>}
        {query.trim() && entries && results.length === 0 && <p className="muted">Nothing found.</p>}
        <ul className="results">
          {results.map(({ entry, snippet }) => (
            <li key={entry.id}>
              <button onClick={() => void open(entry)}>
                <span className="result-title">
                  <span aria-hidden>{ICON[entry.type] ?? '•'}</span>{' '}
                  {entry.title || `Untitled ${entry.type}`}
                </span>
                {snippet && <span className="result-snippet">{snippet}</span>}
                {entry.tags.length > 0 && (
                  <span className="result-tags">{entry.tags.map((t) => `#${t}`).join(' ')}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
