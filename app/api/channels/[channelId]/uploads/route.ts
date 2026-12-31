import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession } from '@/lib/server-auth'
import { refreshGoogleToken } from '@/lib/google'
import { decryptToken, encryptToken } from '@/lib/token-crypto'

type PlaylistItem = {
  snippet?: { title?: string; publishedAt?: string; thumbnails?: { medium?: { url?: string } } }
  contentDetails?: { videoId?: string; videoPublishedAt?: string }
}

export async function GET(request: NextRequest, context: { params: { channelId: string } }) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: channel, error: readError } = await db.from('connected_channels')
    .select('channel_id,uploads_playlist_id,auth_method,access_token_ciphertext,refresh_token_ciphertext,token_expires_at')
    .eq('owner_google_sub', session.sub)
    .eq('channel_id', context.params.channelId)
    .maybeSingle()
  if (readError) return NextResponse.json({ error: 'Could not read the channel connection.' }, { status: 503 })
  if (!channel) return NextResponse.json({ error: 'Channel not found.' }, { status: 404 })

  let accessToken: string | null = null
  if (channel.auth_method === 'oauth') {
    try {
      accessToken = decryptToken(channel.access_token_ciphertext)
      if (Date.parse(channel.token_expires_at) < Date.now() + 120000) {
        const refreshToken = decryptToken(channel.refresh_token_ciphertext)
        const refreshed = await refreshGoogleToken(refreshToken)
        accessToken = refreshed.access_token
        const update: Record<string, string> = {
          access_token_ciphertext: encryptToken(accessToken),
          token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
        }
        if (refreshed.refresh_token) update.refresh_token_ciphertext = encryptToken(refreshed.refresh_token)
        const { error } = await db.from('connected_channels').update(update)
          .eq('owner_google_sub', session.sub).eq('channel_id', context.params.channelId)
        if (error) throw error
      }
    } catch {
      return NextResponse.json({ error: 'Google access expired. Reconnect this channel from Settings.' }, { status: 401 })
    }
  }

  try {
    const params = new URLSearchParams({ part: 'snippet,contentDetails', playlistId: channel.uploads_playlist_id, maxResults: '10' })
    const headers: Record<string, string> = {}
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`
    else {
      if (!process.env.YOUTUBE_API_KEY) return NextResponse.json({ error: 'YOUTUBE_API_KEY is not configured for URL-only channel monitoring.' }, { status: 503 })
      params.set('key', process.env.YOUTUBE_API_KEY)
    }
    const response = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`, { headers, cache: 'no-store' })
    const data = await response.json()
    if (!response.ok) return NextResponse.json({ error: data.error?.message || 'YouTube upload check failed.' }, { status: 502 })
    const uploads = (data.items || []).flatMap((item: PlaylistItem) => {
      const videoId = item.contentDetails?.videoId
      if (!videoId) return []
      return [{
        id: videoId,
        title: item.snippet?.title || 'Untitled video',
        publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || null,
        thumbnailUrl: item.snippet?.thumbnails?.medium?.url || null,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      }]
    })
    return NextResponse.json({ channelId: channel.channel_id, uploads })
  } catch {
    return NextResponse.json({ error: 'Could not reach YouTube. Try again in a moment.' }, { status: 502 })
  }
}
