import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { env } from './http.ts';

/** Service-role client. Server-side only; bypasses RLS — always authorize before using it. */
export function adminClient(): SupabaseClient {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? env('SUPABASE_SECRET_KEY');
  return createClient(env('SUPABASE_URL'), key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Client acting as the calling user (RLS applies). */
export function userClient(authorization: string): SupabaseClient {
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? env('SUPABASE_PUBLISHABLE_KEY');
  return createClient(env('SUPABASE_URL'), key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
}
