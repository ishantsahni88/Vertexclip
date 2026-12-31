import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin } from '@/lib/server-auth'
import { decryptToken } from '@/lib/token-crypto'

export async function DELETE(request: NextRequest, context: { params: { channelId: string } }) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: channel, error: readError } = await db.from('connected_channels')
    .select('refresh_token_ciphertext')
    .eq('owner_google_sub', session.sub)
    .eq('channel_id', context.params.channelId)
    .maybeSingle()
  if (readError) return NextResponse.json({ error: 'Could not read the channel connection.' }, { status: 503 })
  if (!channel) return NextResponse.json({ error: 'Channel not found.' }, { status: 404 })

  if (channel.refresh_token_ciphertext) {
    try {
      const { count, error: remainingError } = await db.from('connected_channels')
        .select('channel_id', { count: 'exact', head: true })
        .eq('owner_google_sub', session.sub)
        .eq('auth_method', 'oauth')
        .neq('channel_id', context.params.channelId)
      if (remainingError) throw remainingError
      if (!count) {
        const token = decryptToken(channel.refresh_token_ciphertext)
        await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token }),
        })
      }
    } catch {
      // The local connection is still removed if remote revocation is unavailable.
    }
  }

  const { error } = await db.from('connected_channels')
    .delete()
    .eq('owner_google_sub', session.sub)
    .eq('channel_id', context.params.channelId)
  if (error) return NextResponse.json({ error: 'Could not disconnect the channel.' }, { status: 503 })
  return NextResponse.json({ disconnected: true })
}
