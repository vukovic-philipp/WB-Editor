import { useReactFlow, type NodeProps } from '@xyflow/react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect } from 'react';
import { useBoardStore } from '../store/boardStore';
import { updateEntry } from '../store/actions';
import { useUi } from '../ui/uiStore';
import { useDoubleActivate } from '../ui/useDoubleActivate';
import { EntryLink } from './entryLink';
import { Handles, Resizer, TitleInput, cardColor, type CardNode } from './shared';
import { useOpenEntry } from '../app/useOpenEntry';
import { getStore } from '../data';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function NoteCard({ id, data, selected }: NodeProps<CardNode>) {
  const entry = useBoardStore((s) => s.state.entries[data.entryId]);
  const editing = useUi((s) => s.editingId === data.placementId);
  const setEditing = useUi((s) => s.setEditing);
  const { getNode, setCenter, getZoom } = useReactFlow();
  const activate = useDoubleActivate(() => setEditing(data.placementId));
  const openEntry = useOpenEntry();

  // A `[[link]]` in a read-only note opens what it points to.
  const onLinkClick = (e: React.MouseEvent) => {
    if (editing) return;
    const link = (e.target as HTMLElement).closest<HTMLElement>('[data-entry-link]');
    const id = link?.dataset.entryLink;
    if (!id) return;
    e.stopPropagation();
    const known = useBoardStore.getState().state.entries[id];
    void (known ? Promise.resolve(known) : getStore().getEntry(id)).then((target) => {
      if (target && target.deletedAt === null) void openEntry(target);
      else useUi.getState().showNotice('That entry no longer exists.');
    });
  };

  const editor = useEditor({
    extensions: [StarterKit, EntryLink],
    content: (entry?.content as JSONContent | null) ?? '',
    editable: false,
    onBlur: ({ editor: ed }) => {
      setEditing(null);
      const e = useBoardStore.getState().state.entries[data.entryId];
      if (!e) return;
      const json = ed.isEmpty ? null : ed.getJSON();
      if (!same(json, e.content)) updateEntry(e.id, { content: json });
    },
  });

  // Enter and leave edit mode. On touch, scroll the note into the area above the keyboard.
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editing);
    if (!editing) return;
    editor.commands.focus('end');
    const n = getNode(id);
    if (n) {
      const w = n.width ?? 260;
      void setCenter(n.position.x + w / 2, n.position.y + 40, { zoom: getZoom(), duration: 200 });
    }
  }, [editing, editor, getNode, id, setCenter, getZoom]);

  // Pick up changes made elsewhere (undo, redo, another board showing this entry).
  useEffect(() => {
    if (!editor || editing || !entry) return;
    const current = editor.isEmpty ? null : editor.getJSON();
    if (!same(current, entry.content)) {
      editor.commands.setContent((entry.content as JSONContent | null) ?? '', {
        emitUpdate: false,
      });
    }
  }, [entry, editor, editing]);

  if (!entry) return null;
  return (
    <div
      className={`card note${editing ? ' editing' : ''}${cardColor(entry).className}`}
      style={cardColor(entry).style}
      {...activate}
    >
      <Resizer selected={selected} placementId={data.placementId} />
      <Handles />
      <TitleInput
        entryId={entry.id}
        title={entry.title}
        placeholder="Title"
        placementId={data.placementId}
      />
      <div className={`note-body${editing ? ' nodrag nowheel nopan' : ''}`} onClick={onLinkClick}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
