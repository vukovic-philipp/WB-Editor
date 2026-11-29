import { getStore } from '../data';
import type { Entry } from '../data/types';

const KB = 1024;

export function formatSize(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  if (bytes < KB ** 2) return `${(bytes / KB).toFixed(1)} KB`;
  if (bytes < KB ** 3) return `${(bytes / KB ** 2).toFixed(1)} MB`;
  return `${(bytes / KB ** 3).toFixed(2)} GB`;
}

/** Extension in capitals for the file card badge: "lore.pdf" → "PDF". */
export function fileBadge(name: string): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name);
  return m ? m[1]!.toUpperCase() : 'FILE';
}

/**
 * Downloads the file behind an entry. It is always handed over as an attachment, never opened in
 * the page, so an uploaded HTML or SVG file cannot run.
 */
export async function downloadEntryFile(entry: Entry): Promise<void> {
  if (!entry.assetId) throw new Error('This entry has no file.');
  const name = entry.title || 'file';
  const url = await getStore().getAssetUrl(entry.assetId, false, name);
  if (!url) throw new Error('The file could not be found.');
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
}
