import { describe, expect, it } from 'vitest';
import { newEntry } from '../src/data/factory';
import {
  backlinks,
  extractLinks,
  extractText,
  linkCandidates,
  normaliseTags,
  searchEntries,
} from '../src/features/search';

const doc = (...blocks: unknown[]) => ({ type: 'doc', content: blocks });
const para = (...inline: unknown[]) => ({ type: 'paragraph', content: inline });
const text = (t: string) => ({ type: 'text', text: t });
const link = (id: string, label: string) => ({ type: 'entryLink', attrs: { id, label } });

describe('text and links in notes', () => {
  const content = doc(
    para(text('The '), link('e1', 'Iron Throne'), text(' falls.')),
    para(link('e2', 'Dragon'), link('e1', 'Iron Throne')),
    {
      type: 'bulletList',
      content: [{ type: 'listItem', content: [para(text('second item'))] }],
    },
  );

  it('extracts words, with links as their titles, blocks separated', () => {
    expect(extractText(content)).toBe('The Iron Throne falls. Dragon Iron Throne second item');
    expect(extractText(null)).toBe('');
  });

  it('extracts each linked entry once, in order', () => {
    expect(extractLinks(content)).toEqual(['e1', 'e2']);
    expect(extractLinks(null)).toEqual([]);
    expect(extractLinks(doc(para(text('no links'))))).toEqual([]);
  });

  it('ignores malformed content instead of throwing', () => {
    expect(extractText({ type: 'doc', content: 'nope' } as never)).toBe('');
    expect(
      extractLinks({ type: 'doc', content: [null, 5, { type: 'entryLink' }] } as never),
    ).toEqual([]);
  });
});

describe('backlinks', () => {
  it('lists the notes that link to an entry, not the entry itself', () => {
    const target = newEntry('note', { id: 't', title: 'Target' });
    const a = newEntry('note', { title: 'B note', content: doc(para(link('t', 'Target'))) });
    const b = newEntry('note', { title: 'A note', content: doc(para(link('t', 'Target'))) });
    const self = newEntry('note', {
      id: 't2',
      title: 'Self',
      content: doc(para(link('t2', 'Self'))),
    });
    const none = newEntry('note', { title: 'Unrelated', content: doc(para(text('x'))) });
    expect(backlinks([target, a, b, none], 't').map((e) => e.title)).toEqual(['A note', 'B note']);
    expect(backlinks([self], 't2')).toEqual([]);
  });
});

describe('search', () => {
  const entries = [
    newEntry('note', {
      title: 'Dragons of the North',
      tags: ['lore'],
      content: doc(para(text('They sleep under the mountain.'))),
    }),
    newEntry('note', {
      title: 'Mountain pass',
      tags: ['geography'],
      content: doc(para(text('A dragon was seen here once.'))),
    }),
    newEntry('board', { title: 'Aldoria', accent: '#5b6cff' }),
    newEntry('note', { title: 'Shopping', tags: ['dragon'], content: null }),
  ];

  it('ranks title above tag above text, and finds text hits with a snippet', () => {
    const r = searchEntries(entries, 'dragon');
    expect(r.map((x) => x.entry.title)).toEqual([
      'Dragons of the North',
      'Shopping',
      'Mountain pass',
    ]);
    expect(r[2]!.snippet).toContain('dragon was seen');
  });

  it('needs every word, in any order, and is case-insensitive', () => {
    expect(searchEntries(entries, 'MOUNTAIN dragon').map((x) => x.entry.title)).toEqual([
      'Dragons of the North',
      'Mountain pass',
    ]);
    expect(searchEntries(entries, 'dragon zebra')).toEqual([]);
  });

  it('finds worlds and boards by title, nothing for an empty query, and respects the limit', () => {
    expect(searchEntries(entries, 'aldor')[0]?.entry.type).toBe('board');
    expect(searchEntries(entries, '   ')).toEqual([]);
    expect(searchEntries(entries, 'o', 2)).toHaveLength(2);
  });

  it('offers recent entries for an empty [[ and matches while typing', () => {
    const recent = [
      newEntry('note', { title: 'old', updatedAt: 1 }),
      newEntry('note', { title: 'newest', updatedAt: 3 }),
      newEntry('note', { title: 'middle', updatedAt: 2 }),
    ];
    expect(linkCandidates(recent, '', 2).map((e) => e.title)).toEqual(['newest', 'middle']);
    expect(linkCandidates(entries, 'mount').map((e) => e.title)).toEqual([
      'Mountain pass',
      'Dragons of the North',
    ]);
  });
});

describe('tags', () => {
  it('lowercases, trims, drops empties, commas and repeats', () => {
    expect(normaliseTags(['  Lore ', 'lore', '', 'North  Realm', 'a,b', 'Magic'])).toEqual([
      'lore',
      'north realm',
      'magic',
    ]);
  });
});
