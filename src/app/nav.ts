import type { NavigateFunction } from 'react-router-dom';

/** Breadcrumbs follow the path you navigated; it lives in the history entry. */
export interface NavState {
  path?: string[];
  /** Entry to select (and scroll to) when the board opens. Used by links, search and the inspector. */
  focusEntry?: string;
}

export function resolvePath(state: NavState | null, boardId: string): string[] {
  const path = state?.path ?? [];
  const i = path.indexOf(boardId);
  return i >= 0 ? path.slice(0, i + 1) : [...path, boardId];
}

export function openBoard(navigate: NavigateFunction, path: string[], id: string): void {
  navigate(`/b/${id}`, { state: { path: [...path, id] } satisfies NavState });
}
