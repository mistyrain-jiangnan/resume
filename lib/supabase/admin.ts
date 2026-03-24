import { createClient } from "@supabase/supabase-js";
import { getRequiredEnv } from "@/lib/env";

export function createSupabaseAdminClient() {
  return createClient(
    getRequiredEnv.supabaseUrl(),
    getRequiredEnv.supabaseServiceRoleKey(),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}
