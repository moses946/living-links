import { createClient } from '@supabase/supabase-js'

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

// Service-role client for server-only routes. Bypasses RLS — this is the ONLY
// way the app writes to living_links; no client ever gets a row-level write.
export function getSupabaseAdmin() {
  return createClient(requiredEnv('NEXT_PUBLIC_SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'))
}
