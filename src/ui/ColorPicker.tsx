import { useEffect, useRef, useState } from 'react';
import { PALETTE } from './palette';

interface Props {
  label: string;
  value: string | null;
  onChange(color: string | null): void;
  /** Offer a "None" button. Off for things that must always have a colour (a world's accent). */
  allowNone?: boolean;
}

/** Swatches, a custom colour, and optionally "None". 44 px targets, no hover needed. */
export function ColorPicker({ label, value, onChange, allowNone = true }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const custom = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  // The native picker fires `input` continuously while dragging; only its final `change` counts,
  // otherwise one drag would flood the undo stack and the save queue.
  useEffect(() => {
    const el = custom.current;
    if (!open || !el) return;
    const done = () => onChange(el.value);
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, [open, onChange]);

  return (
    <div className="color-picker" ref={root}>
      <button
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dot" style={value ? { background: value } : undefined} aria-hidden />
        {label}
      </button>
      {open && (
        <div className="color-pop" role="dialog" aria-label={label}>
          <div className="swatches">
            {PALETTE.map((c) => (
              <button
                key={c.value}
                className={`swatch${c.value === value ? ' on' : ''}`}
                style={{ background: c.value }}
                aria-label={c.name}
                aria-pressed={c.value === value}
                onClick={() => {
                  onChange(c.value);
                  setOpen(false);
                }}
              />
            ))}
          </div>
          <div className="row">
            <label className="custom">
              Custom
              <input ref={custom} type="color" defaultValue={value ?? '#3e63dd'} />
            </label>
            {allowNone && (
              <button
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                None
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
