import { mergeAttributes } from '@tiptap/core';
import Mention from '@tiptap/extension-mention';
import { getLiveEntries } from '../features/entryIndex';
import { ENTRY_LINK, linkCandidates } from '../features/search';
import { linkPopup, type LinkItem } from './linkPopup';

/**
 * `[[` opens a list of entries; choosing one inserts a link to it. The link is stored in the note
 * as an `entryLink` node (id and title), which backlinks and search read.
 */
export const EntryLink = Mention.extend({ name: ENTRY_LINK }).configure({
  HTMLAttributes: { class: 'entry-link' },
  renderText: ({ node }) => `[[${String(node.attrs.label ?? node.attrs.id)}]]`,
  renderHTML: ({ options, node }) => [
    'span',
    mergeAttributes({ 'data-entry-link': String(node.attrs.id) }, options.HTMLAttributes),
    String(node.attrs.label ?? ''),
  ],
  suggestion: {
    char: '[[',
    allowSpaces: true,
    items: async ({ query }): Promise<LinkItem[]> =>
      linkCandidates(await getLiveEntries(), query).map((e) => ({
        id: e.id,
        label: e.title || `Untitled ${e.type}`,
        type: e.type,
      })),
    render: linkPopup,
  },
});
