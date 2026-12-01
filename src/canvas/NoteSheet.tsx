import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef } from 'react';
import { EntryLink } from '../cards/entryLink';
import { updateEntry, type EntryChanges } from '../store/actions';
import { useBoardStore } from '../store/boardStore';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Full-screen note editor for touch devices. Editing on the canvas itself does not work well with
 * a finger: the card can be small, off screen or under the keyboard. The sheet is exactly as tall
 * as the visible area (so it sits above the keyboard), with large text and the formatting
 * buttons right above the keys. Title and text are saved together as one undo step.
 */
export function NoteSheet({ entryId, onClose }: { entryId: string; onClose(): void }) {
  const entry = useBoardStore((s) => s.state.entries[entryId]);
  const title = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [StarterKit, EntryLink],
    content: (entry?.content as JSONContent | null) ?? '',
    editorProps: { attributes: { 'aria-label': 'Note text', autocapitalize: 'sentences' } },
  });

  const commit = () => {
    const e = useBoardStore.getState().state.entries[entryId];
    if (!e || !editor) return;
    const changes: EntryChanges = {};
    const nextTitle = title.current?.value ?? e.title;
    const content = editor.isEmpty ? null : editor.getJSON();
    if (nextTitle !== e.title) changes.title = nextTitle;
    if (!same(content, e.content)) changes.content = content;
    if (Object.keys(changes).length) updateEntry(e.id, changes);
  };

  // The keyboard was primed by the tap that opened the sheet; now hand focus to the text.
  useEffect(() => {
    if (!editor) return;
    editor.commands.focus('end');
    const retry = setTimeout(() => editor.commands.focus('end'), 60);
    return () => clearTimeout(retry);
  }, [editor]);

  // Never lose text: save when the sheet goes away for any reason.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => () => commitRef.current(), []);

  // The note was removed while the sheet was open.
  useEffect(() => {
    if (!entry) onClose();
  }, [entry, onClose]);

  if (!entry) return null;

  const done = () => {
    commit();
    onClose();
  };
  // Buttons must not take focus from the text, or the keyboard would drop.
  const keep = (e: React.MouseEvent | React.PointerEvent) => e.preventDefault();
  const tool = (label: string, aria: string, run: () => void, active = false) => (
    <button
      type="button"
      aria-label={aria}
      aria-pressed={active}
      className={active ? 'active' : ''}
      onMouseDown={keep}
      onPointerDown={keep}
      onClick={run}
    >
      {label}
    </button>
  );

  return (
    <div className="note-sheet" role="dialog" aria-label="Edit note">
      <header>
        <input
          ref={title}
          defaultValue={entry.title}
          placeholder="Title"
          aria-label="Title"
          enterKeyHint="next"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              editor?.commands.focus('start');
            }
          }}
        />
        <button className="primary" onClick={done}>
          Done
        </button>
      </header>
      <div className="sheet-body" onClick={() => editor?.commands.focus()}>
        <EditorContent editor={editor} />
      </div>
      <footer role="toolbar" aria-label="Formatting">
        {tool(
          'B',
          'Bold',
          () => editor?.chain().focus().toggleBold().run(),
          editor?.isActive('bold'),
        )}
        {tool(
          'I',
          'Italic',
          () => editor?.chain().focus().toggleItalic().run(),
          editor?.isActive('italic'),
        )}
        {tool(
          'H',
          'Heading',
          () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
          editor?.isActive('heading'),
        )}
        {tool(
          '•',
          'Bullet list',
          () => editor?.chain().focus().toggleBulletList().run(),
          editor?.isActive('bulletList'),
        )}
        {tool('[[ ]]', 'Link to an entry', () => editor?.chain().focus().insertContent('[[').run())}
        {tool('↶', 'Undo', () => editor?.chain().focus().undo().run())}
      </footer>
    </div>
  );
}
