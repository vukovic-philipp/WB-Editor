import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';

export interface LinkItem {
  id: string;
  label: string;
  type: string;
}

const ICON: Record<string, string> = { note: '📝', image: '🖼', file: '📎', board: '▦' };

/** The `[[` suggestion list: plain DOM, so it needs no extra library. Arrow keys, Enter, or tap. */
export function linkPopup() {
  let el: HTMLDivElement | null = null;
  let items: LinkItem[] = [];
  let index = 0;
  let command: (item: { id: string; label: string }) => void = () => {};

  const pick = (i: number) => {
    const item = items[i];
    if (item) command({ id: item.id, label: item.label });
  };

  const draw = () => {
    if (!el) return;
    el.replaceChildren();
    if (!items.length) {
      const none = document.createElement('div');
      none.className = 'link-pop-empty';
      none.textContent = 'No matching entries';
      el.append(none);
      return;
    }
    items.forEach((item, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === index));
      row.className = `link-pop-item${i === index ? ' on' : ''}`;
      row.textContent = `${ICON[item.type] ?? '•'}  ${item.label}`;
      // pointerdown, not click, so the editor keeps focus and the `[[query` is still there.
      row.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pick(i);
      });
      el!.append(row);
    });
  };

  const place = (props: SuggestionProps<LinkItem, { id: string; label: string }>) => {
    const rect = props.clientRect?.();
    if (!el || !rect) return;
    const width = 260;
    el.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    el.style.top = `${rect.bottom + 6}px`;
  };

  return {
    onStart(props: SuggestionProps<LinkItem, { id: string; label: string }>) {
      el = document.createElement('div');
      el.className = 'link-pop';
      el.setAttribute('role', 'listbox');
      document.body.append(el);
      items = props.items;
      command = props.command;
      index = 0;
      draw();
      place(props);
    },
    onUpdate(props: SuggestionProps<LinkItem, { id: string; label: string }>) {
      items = props.items;
      command = props.command;
      index = Math.min(index, Math.max(0, items.length - 1));
      draw();
      place(props);
    },
    onKeyDown({ event }: SuggestionKeyDownProps) {
      if (!items.length) return event.key === 'Escape' ? false : false;
      if (event.key === 'ArrowDown') index = (index + 1) % items.length;
      else if (event.key === 'ArrowUp') index = (index - 1 + items.length) % items.length;
      else if (event.key === 'Enter' || event.key === 'Tab') {
        pick(index);
        return true;
      } else return false;
      draw();
      return true;
    },
    onExit() {
      el?.remove();
      el = null;
    },
  };
}
