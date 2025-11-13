/**
 * Supabase Admin Client (Service Role)
 * Use this ONLY for server-side operations that require elevated privileges
 * WARNING: Never expose this client to the browser
 */

import { createClient } from '@supabase/supabase-js';
import { Database } from '@/types/supabase';

export function createAdminClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
