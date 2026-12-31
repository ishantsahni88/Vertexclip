import { createClient, SupabaseClient } from '@supabase/supabase-js'

// Client-side singleton (browser only — env vars are public)
let _client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (!_client) {
    _client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://localhost',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder'
    )
  }
  return _client
}

// Named export used by client components — returns the real client at runtime
export const supabase = new Proxy({} as SupabaseClient, {
  get(_t, prop: string) {
    return (getSupabase() as unknown as Record<string, unknown>)[prop]
  },
})

export function getServiceClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://localhost',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'placeholder'
  )
}
