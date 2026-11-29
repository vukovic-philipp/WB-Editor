import type { Entry, RichText } from '../data/types';

/** Name of the Tiptap node that stores a `[[link]]` to another entry. */
export const ENTRY_LINK = 'entryLink';

interface DocNode {
  type?: string;
  text?: string;
  attrs?: { id?: unknown; label?: unknown };
  content?: DocNode[];
}

function walk(node: DocNode | null | undefined, visit: (n: DocNode) => void): void {
  if (!node || typeof node !== 'object') return;
  visit(node);
  if (Array.isArray(node.content)) for (const c of node.content) walk(c, visit);
}

/** Plain text of a note: its words, with `[[links]]` as their titles. Blocks are separated by a space. */
export function extractText(content: RichText | null): string {
  const parts: string[] = [];
  walk(content as DocNode | null, (n) => {
    if (typeof n.text === 'string') parts.push(n.text);
    else if (n.type === ENTRY_LINK && typeof n.attrs?.label === 'string') parts.push(n.attrs.label);
    else if (n.type && n.type !== 'doc' && !n.content) parts.push(' ');
  });
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** Ids of the entries a note links to with `[[...]]`, without repeats. */
export function extractLinks(content: RichText | null): string[] {
  const ids = new Set<string>();
  walk(content as DocNode | null, (n) => {
    if (n.type === ENTRY_LINK && typeof n.attrs?.id === 'string') ids.add(n.attrs.id);
  });
  return [...ids];
}

/** Notes (and everything else with text) that link to `targetId`. */
export function backlinks(entries: Entry[], targetId: string): Entry[] {
  return entries
    .filter((e) => e.id !== targetId && extractLinks(e.content).includes(targetId))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export interface SearchResult {
  entry: Entry;
  score: number;
  snippet: string;
}

const norm = (s: string) => s.toLowerCase();

function snippetAround(text: string, token: string): string {
  const at = norm(text).indexOf(token);
  if (at < 0) return text.slice(0, 90);
  const from = Math.max(0, at - 35);
  const to = Math.min(text.length, at + token.length + 55);
  return `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
}

/**
 * Search over titles, tags and text. Every word of the query must match somewhere; a hit in the
 * title ranks above a tag, above the text. Empty query: nothing.
 */
export function searchEntries(entries: Entry[], query: string, limit = 30): SearchResult[] {
  const tokens = norm(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const results: SearchResult[] = [];
  for (const entry of entries) {
    const title = norm(entry.title);
    const tags = entry.tags.map(norm);
    const text = extractText(entry.content);
    const body = norm(text);
    let score = 0;
    let ok = true;
    for (const t of tokens) {
      let s = 0;
      if (title === t) s += 14;
      else if (title.startsWith(t)) s += 10;
      else if (title.includes(t)) s += 6;
      if (tags.some((g) => g === t)) s += 5;
      else if (tags.some((g) => g.includes(t))) s += 3;
      if (body.includes(t)) s += 1;
      if (s === 0) {
        ok = false;
        break;
      }
      score += s;
    }
    if (!ok) continue;
    const inBody = tokens.find((t) => body.includes(t));
    results.push({
      entry,
      score,
      snippet: inBody ? snippetAround(text, inBody) : text.slice(0, 90),
    });
  }
  return results
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, limit);
}

/** Candidates for `[[`: matches for the query, or the most recently edited entries when it is empty. */
export function linkCandidates(entries: Entry[], query: string, limit = 8): Entry[] {
  if (!query.trim()) {
    return [...entries].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
  }
  return searchEntries(entries, query, limit).map((r) => r.entry);
}

/** Lowercase, trimmed, no commas or empties, no repeats. Used for tags. */
export function normaliseTags(input: string[]): string[] {
  const out: string[] = [];
  for (const raw of input) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (tag && !tag.includes(',') && !out.includes(tag)) out.push(tag);
  }
  return out;
}
