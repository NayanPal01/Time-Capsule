// supabase.js — Initialize the Supabase client
// Uses the global `supabase` object loaded via CDN script tag in index.html

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const { createClient } = window.supabase;
export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
