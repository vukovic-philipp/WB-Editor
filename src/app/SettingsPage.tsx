import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getStore } from '../data';
import { lastExportAt, markExported } from '../features/backup';
import { downloadBlob, exportZip, importZip } from '../features/exportImport';
import { saveQueue } from '../store/boardStore';
import { useTheme, type ThemeSetting } from '../ui/theme';
import { signOut, useAuth } from './auth';

const FILE_LIMIT = 1024 ** 3; // free plan: 1 GB of files

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function SettingsPage() {
  const { email, local } = useAuth();
  const theme = useTheme((s) => s.theme);
  const setTheme = useTheme((s) => s.setTheme);
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [used, setUsed] = useState<number | null>(null);
  const [empty, setEmpty] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [exportedAt, setExportedAt] = useState(lastExportAt());

  useEffect(() => {
    const store = getStore();
    void store
      .storageUsed()
      .then(setUsed)
      .catch(() => setUsed(null));
    void store
      .isEmpty()
      .then(setEmpty)
      .catch(() => setEmpty(null));
  }, []);

  async function doExport() {
    setBusy('Exporting…');
    setMessage(null);
    try {
      await saveQueue.flush();
      const blob = await exportZip(getStore(), (d, t) => setBusy(`Exporting images ${d}/${t}…`));
      downloadBlob(blob, `wb-editor-backup-${new Date().toISOString().slice(0, 10)}.zip`);
      markExported();
      setExportedAt(lastExportAt());
      setMessage({ text: 'Backup downloaded.', error: false });
    } catch (e) {
      setMessage({ text: `Export failed: ${(e as Error).message}`, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function doImport(file: File) {
    setBusy('Importing…');
    setMessage(null);
    try {
      const r = await importZip(getStore(), file, (d, t) => setBusy(`Importing images ${d}/${t}…`));
      setMessage({
        text: `Restored ${r.entries} entries, ${r.placements} placements and ${r.assets} images.`,
        error: false,
      });
      setEmpty(false);
      setTimeout(() => navigate('/'), 1200);
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function doSignOut() {
    await saveQueue.flush();
    if (saveQueue.hasPending && !confirm('Some changes are not saved yet. Sign out anyway?'))
      return;
    await signOut();
  }

  return (
    <div className="page settings">
      <header className="topbar">
        <Link to="/" className="home-link" aria-label="Home">
          ⌂
        </Link>
        <h1>Settings</h1>
      </header>
      <main className="panel">
        <section>
          <h2>Account</h2>
          {local ? (
            <p className="muted">
              Local mode: Supabase is not configured, so data stays in this browser.
            </p>
          ) : (
            <>
              <p>Signed in as {email}</p>
              <button onClick={() => void doSignOut()}>Sign out</button>
            </>
          )}
        </section>

        <section>
          <h2>Appearance</h2>
          <div className="row" role="group" aria-label="Theme">
            {(['auto', 'light', 'dark'] as ThemeSetting[]).map((t) => (
              <button
                key={t}
                aria-pressed={theme === t}
                className={theme === t ? 'active' : ''}
                onClick={() => setTheme(t)}
              >
                {t === 'auto' ? 'Match system' : t === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          <p className="muted small">
            Colours of worlds, boards and cards are set on the boards themselves.
          </p>
        </section>

        <section>
          <h2>Storage</h2>
          {used === null ? (
            <p className="muted">…</p>
          ) : (
            <>
              <progress value={used} max={FILE_LIMIT} />
              <p>
                {formatBytes(used)} of {formatBytes(FILE_LIMIT)} used by images
              </p>
            </>
          )}
        </section>

        <section>
          <h2>Backup</h2>
          <p className="muted">
            The free plan has no daily backups. Export regularly.{' '}
            {exportedAt
              ? `Last export: ${new Date(exportedAt).toLocaleDateString()}.`
              : 'No export yet.'}
          </p>
          <div className="row">
            <button className="primary" disabled={!!busy} onClick={() => void doExport()}>
              Export everything (ZIP)
            </button>
            <button
              disabled={!!busy || empty === false}
              onClick={() => fileRef.current?.click()}
              title={empty === false ? 'Import only works into an empty account' : undefined}
            >
              Import backup…
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void doImport(f);
              }}
            />
          </div>
          {empty === false && (
            <p className="muted small">Import is only possible into an empty account.</p>
          )}
          {busy && <p role="status">{busy}</p>}
          {message && (
            <p className={message.error ? 'error' : ''} role={message.error ? 'alert' : 'status'}>
              {message.text}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
