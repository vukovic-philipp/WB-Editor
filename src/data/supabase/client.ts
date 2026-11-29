import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Only the public (anon / publishable) key ever reaches the browser. */
export const supabase = url && key ? createClient(url, key) : null;
