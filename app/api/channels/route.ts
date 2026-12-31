import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

type YouTubeChannel = {
  id: string
  snippet: { title: string; customUrl?: string; thumbnails?: { default?: { url: string } } }
  contentDetails: { relatedPlaylists: { uploads: string } }
  statistics?: { subscriberCount?: string }
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Database connection is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

type ChannelReference = { id: string } | { handle: string } | { username: string }

function channelReference(value: string): ChannelReference | null {
  const trimmed = value.trim()
  if (/^UC[A-Za-z0-9_-]{20,}$/.test(trimmed)) return { id: trimmed }
  try {
    const normalized = trimmed.startsWith('@') ? `https://youtube.com/${trimmed}` : /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    const url = new URL(normalized)
    if (url.hostname !== 'youtube.com' && !url.hostname.endsWith('.youtube.com')) return null
    const channel = url.pathname.match(/^\/channel\/(UC[A-Za-z0-9_-]{20,})/)
    if (channel) return { id: channel[1] }
    const handle = url.pathname.match(/^\/@([A-Za-z0-9._-]+)/)
    if (handle) return { handle: handle[1] }
    const user = url.pathname.match(/^\/user\/([^/]+)/)
    if (user) return { username: user[1] }
  } catch {
    if (/^UC[A-Za-z0-9_-]{20,}$/.test(trimmed)) return { id: trimmed }
    if (/^@[A-Za-z0-9._-]+$/.test(trimmed)) return { handle: trimmed.slice(1) }
  }
  return null
}

function clientChannel(row: Record<string, unknown>) {
  return {
    id: row.channel_id,
    title: row.channel_name,
    handle: row.channel_handle || null,
    thumbnailUrl: row.thumbnail_url || null,
    uploadsPlaylistId: row.uploads_playlist_id,
    subscriberCount: row.subscriber_count ?? null,
    authMethod: row.auth_method,
    pushEnabled: Boolean(row.websub_expires_at && Date.parse(String(row.websub_expires_at)) > Date.now()),
    lastCheckedAt: row.last_checked_at || null,
  }
}

export async function GET(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  try {
    const { data, error } = await serviceClient()
      .from('connected_channels')
      .select('channel_id,channel_name,channel_handle,thumbnail_url,uploads_playlist_id,subscriber_count,auth_method,connected_at,websub_expires_at,last_checked_at')
      .eq('owner_google_sub', session.sub)
      .order('connected_at', { ascending: false })
    if (error) throw error
    return NextResponse.json({ channels: (data || []).map(clientChannel) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load channels.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'Add YOUTUBE_API_KEY to .env.local to connect a channel URL.' }, { status: 503 })

  let body: { channelUrl?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Send a YouTube channel URL or handle.' }, { status: 400 }) }
  const reference = channelReference(body.channelUrl || '')
  if (!reference) return NextResponse.json({ error: 'Use a YouTube channel URL such as youtube.com/@creator or youtube.com/channel/UC…' }, { status: 400 })

  const params = new URLSearchParams({ part: 'snippet,contentDetails,statistics', key: apiKey })
  if ('id' in reference) params.set('id', reference.id)
  else if ('handle' in reference) params.set('forHandle', reference.handle)
  else params.set('forUsername', reference.username)

  try {
    const response = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`, { cache: 'no-store' })
    const data = await response.json()
    if (!response.ok) return NextResponse.json({ error: data.error?.message || 'YouTube could not look up that channel.' }, { status: 502 })
    const channel = (data.items || [])[0] as YouTubeChannel | undefined
    if (!channel) return NextResponse.json({ error: 'No channel found for that URL.' }, { status: 404 })

    const db = serviceClient()
    const { data: existing, error: readError } = await db.from('connected_channels')
      .select('channel_id,channel_name,channel_handle,thumbnail_url,uploads_playlist_id,subscriber_count,auth_method,websub_expires_at,last_checked_at')
      .eq('owner_google_sub', session.sub).eq('channel_id', channel.id).maybeSingle()
    if (readError) throw readError
    if (existing?.auth_method === 'oauth') return NextResponse.json({ channel: clientChannel(existing), alreadyConnected: true })

    const record = {
      owner_google_sub: session.sub,
      owner_email: session.email,
      channel_id: channel.id,
      channel_name: channel.snippet.title,
      channel_handle: channel.snippet.customUrl || null,
      thumbnail_url: channel.snippet.thumbnails?.default?.url || null,
      uploads_playlist_id: channel.contentDetails.relatedPlaylists.uploads,
      subscriber_count: channel.statistics?.subscriberCount ? Number(channel.statistics.subscriberCount) : null,
      auth_method: 'url',
      connected_at: new Date().toISOString(),
    }
    const { data: saved, error } = await db.from('connected_channels').upsert(record, { onConflict: 'owner_google_sub,channel_id' })
      .select('channel_id,channel_name,channel_handle,thumbnail_url,uploads_playlist_id,subscriber_count,auth_method,websub_expires_at,last_checked_at').single()
    if (error) throw error
    return NextResponse.json({ channel: clientChannel(saved) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not save the channel.' }, { status: 502 })
  }
}
