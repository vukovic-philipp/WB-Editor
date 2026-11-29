import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Entry } from '../data/types';
import { entryTarget } from '../features/openEntry';
import { useBoardStore } from '../store/boardStore';
import { useUi } from '../ui/uiStore';
import type { NavState } from './nav';

/** Opens the board that shows an entry and selects it there. */
export function useOpenEntry(): (entry: Entry) => Promise<void> {
  const navigate = useNavigate();
  return useCallback(
    async (entry) => {
      try {
        const target = await entryTarget(entry, useBoardStore.getState().boardId ?? undefined);
        if (!target) {
          useUi.getState().showNotice(`“${entry.title || 'Untitled'}” is not on any board.`);
          return;
        }
        navigate(`/b/${target.boardId}`, {
          state: { path: [target.boardId], focusEntry: target.focusEntry } satisfies NavState,
        });
      } catch (e) {
        useUi.getState().showNotice(`Could not open it: ${(e as Error).message}`);
      }
    },
    [navigate],
  );
}
