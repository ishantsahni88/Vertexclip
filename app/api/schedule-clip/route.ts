import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin } from '@/lib/server-auth'
import type { Platform } from '@/types'

export const dynamic = 'force-dynamic'

const supported = new Set<Platform>(['youtube_shorts'])

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Database connection is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to schedule a clip.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { clipId?: string; scheduledAt?: string }
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid request')
    body = value as { clipId?: string; scheduledAt?: string }
  } catch { return NextResponse.json({ error: 'Choose a clip and publish time.' }, { status: 400 }) }
  const scheduledAt = body.scheduledAt ? Date.parse(body.scheduledAt) : NaN
  if (!body.clipId || !Number.isFinite(scheduledAt) || scheduledAt < Date.now() + 60_000 || scheduledAt > Date.now() + 30 * 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: 'Choose a publish time between one minute and 30 days from now.' }, { status: 400 })
  }

  try {
    const db = dbClient()
    const { data: clip, error } = await db.from('clip_queue').select('id,status,platforms,clip_storage_path')
      .eq('id', body.clipId).eq('owner_google_sub', session.sub).maybeSingle()
    if (error) throw error
    if (!clip) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 })
    if (clip.status !== 'ready' || !clip.clip_storage_path) return NextResponse.json({ error: 'Render this clip before scheduling it.' }, { status: 409 })

    const platforms = (Array.isArray(clip.platforms) ? clip.platforms : []).filter((platform): platform is Platform => typeof platform === 'string' && supported.has(platform as Platform))
    if (!platforms.length) return NextResponse.json({ error: 'This clip has no supported destinations.' }, { status: 400 })
    const { data: existing, error: existingError } = await db.from('posts').select('platform,status')
      .eq('owner_google_sub', session.sub).eq('clip_queue_id', clip.id).in('platform', platforms)
    if (existingError) throw existingError
    if ((existing || []).some(post => post.status === 'posted' || post.status === 'pending')) {
      return NextResponse.json({ error: 'A destination has already published or is currently publishing this clip.' }, { status: 409 })
    }
    const { data: accounts, error: accountError } = await db.from('social_accounts').select('platform')
      .eq('owner_google_sub', session.sub).in('platform', platforms).not('nango_connection_id', 'is', null)
    if (accountError) throw accountError
    const connected = new Set((accounts || []).map(account => account.platform))
    const missing = platforms.filter(platform => !connected.has(platform))
    if (missing.length) return NextResponse.json({ error: `Connect ${missing.join(', ')} in Settings before scheduling.` }, { status: 409 })

    const rows = platforms.map(platform => ({
      owner_google_sub: session.sub,
      clip_queue_id: clip.id,
      platform,
      status: 'scheduled',
      scheduled_at: new Date(scheduledAt).toISOString(),
      error_message: null,
      updated_at: new Date().toISOString(),
    }))
    const { error: saveError } = await db.from('posts').upsert(rows, { onConflict: 'owner_google_sub,clip_queue_id,platform' })
    if (saveError) throw saveError
    return NextResponse.json({ scheduled: true, scheduledAt: new Date(scheduledAt).toISOString(), platforms })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not schedule this clip.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to cancel a scheduled clip.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const clipId = request.nextUrl.searchParams.get('clipId')
  if (!clipId) return NextResponse.json({ error: 'Choose a scheduled clip.' }, { status: 400 })
  const { data, error } = await dbClient().from('posts').update({ status: 'cancelled', scheduled_at: null, error_message: null, updated_at: new Date().toISOString() })
    .eq('owner_google_sub', session.sub).eq('clip_queue_id', clipId).eq('status', 'scheduled').select('id')
  if (error) return NextResponse.json({ error: 'Could not cancel the schedule.' }, { status: 503 })
  if (!data?.length) return NextResponse.json({ error: 'No pending schedule was found.' }, { status: 404 })
  return NextResponse.json({ cancelled: true })
}
