import { useEffect } from 'react';

/** Keeps `--app-height` equal to the visible area, so the iPad keyboard does not cover the page. */
export function useViewportHeight(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const set = () =>
      document.documentElement.style.setProperty(
        '--app-height',
        `${vv?.height ?? window.innerHeight}px`,
      );
    set();
    vv?.addEventListener('resize', set);
    window.addEventListener('resize', set);
    return () => {
      vv?.removeEventListener('resize', set);
      window.removeEventListener('resize', set);
    };
  }, []);
}
