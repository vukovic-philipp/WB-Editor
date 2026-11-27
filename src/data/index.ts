import type { Store } from './store';
import { createLocalStore } from './local/localStore';

let current: Store | null = null;

export function getStore(): Store {
  return (current ??= createLocalStore());
}

/** For tests, and for swapping in the Supabase store in phase 2. */
export function setStore(store: Store): void {
  current = store;
}
