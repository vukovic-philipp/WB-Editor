import { create } from 'zustand';

export type ThemeSetting = 'auto' | 'light' | 'dark';
const KEY = 'wb.theme';

export function readTheme(kv?: Pick<Storage, 'getItem'>): ThemeSetting {
  try {
    // Even touching `localStorage` can throw when storage is blocked, so look it up in here.
    const v = (kv ?? localStorage).getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto'; // storage can be blocked (private mode)
  }
}

/** `auto` follows the system; the stylesheet reads `data-theme` only for an explicit choice. */
export function applyTheme(t: ThemeSetting, root: HTMLElement = document.documentElement): void {
  if (t === 'auto') delete root.dataset.theme;
  else root.dataset.theme = t;
}

interface ThemeStore {
  theme: ThemeSetting;
  setTheme(t: ThemeSetting): void;
}

export const useTheme = create<ThemeStore>((set) => ({
  theme: readTheme(),
  setTheme(theme) {
    try {
      if (theme === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, theme);
    } catch {
      /* the choice still applies for this visit */
    }
    applyTheme(theme);
    set({ theme });
  },
}));
