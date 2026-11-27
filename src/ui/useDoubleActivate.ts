import { useRef, type PointerEvent } from 'react';

/**
 * Double-click on PC, double-tap on iPad. Safari does not always fire `dblclick` for taps,
 * so touch is detected by hand and the duplicate `dblclick` that may follow is ignored.
 */
export function useDoubleActivate(handler: () => void) {
  const last = useRef({ t: 0, x: 0, y: 0 });
  const handledAt = useRef(0);

  return {
    onDoubleClick: () => {
      if (Date.now() - handledAt.current < 600) return;
      handler();
    },
    onPointerUp: (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      const now = Date.now();
      const l = last.current;
      if (now - l.t < 350 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30) {
        handledAt.current = now;
        last.current = { t: 0, x: 0, y: 0 };
        handler();
      } else {
        last.current = { t: now, x: e.clientX, y: e.clientY };
      }
    },
  };
}
