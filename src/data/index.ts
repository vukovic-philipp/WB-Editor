import type { Store } from './store';
import { createLocalStore } from './local/localStore';
import { createSupabaseStore } from './supabase/supabaseStore';
import { supabase } from './supabase/client';

let current: Store | null = null;

/** Supabase when configured, otherwise the browser-only store (no login needed). */
export function getStore(): Store {
  return (current ??= supabase ? createSupabaseStore(supabase) : createLocalStore());
}

/** For tests. */
export function setStore(store: Store): void {
  current = store;
}

export const isOnline = (): boolean => supabase !== null;
