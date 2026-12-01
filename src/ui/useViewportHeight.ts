import { useEffect } from 'react';

/**
 * Tracks the part of the screen that is really visible. With the iPad keyboard open that is less
 * than the window, and Safari may also scroll the page up behind it. `--app-height` is the visible
 * height and `--vv-top` how far the visible area has been pushed down; the layout uses both so
 * nothing ends up under the keyboard or scrolled out of reach.
 */
export function useViewportHeight(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement.style;
    const set = () => {
      root.setProperty('--app-height', `${vv?.height ?? window.innerHeight}px`);
      root.setProperty('--vv-top', `${vv?.offsetTop ?? 0}px`);
    };
    set();
    vv?.addEventListener('resize', set);
    vv?.addEventListener('scroll', set);
    window.addEventListener('resize', set);
    return () => {
      vv?.removeEventListener('resize', set);
      vv?.removeEventListener('scroll', set);
      window.removeEventListener('resize', set);
    };
  }, []);
}
