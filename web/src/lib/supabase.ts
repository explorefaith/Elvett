import { createClient } from '@supabase/supabase-js';

export const backendConfigured = Boolean(__SUPABASE_URL__ && __SUPABASE_ANON_KEY__);

// Only the public anon/publishable key is compiled into the browser bundle.
export const supabase = createClient(
  __SUPABASE_URL__ || 'https://not-configured.supabase.co',
  __SUPABASE_ANON_KEY__ || 'not-configured',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);
