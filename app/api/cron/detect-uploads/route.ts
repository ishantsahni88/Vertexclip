import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { refreshGoogleToken } from '@/lib/google'
import { decryptToken, encryptToken } from '@/lib/token-crypto'
import { decryptWebSubCredentials, subscribeChannel } from '@/lib/youtube-websub'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Channel = {
  owner_google_sub: string
  channel_id: string
  uploads_playlist_id: string
  auth_method: string
  access_token_ciphertext: string | null
  refresh_token_ciphertext: string | null
  token_expires_at: string | null
  last_video_id: string | null
  websub_secret_ciphertext: string | null
  websub_verify_token_ciphertext: string | null
  websub_expires_at: string | null
  websub_last_attempt_at: string | null
  poll_failure_count: number
  next_poll_at: string
}

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Database connection is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  return Boolean(secret && request.headers.get('authorization') === `Bearer ${secret}`)
}

async function latestUploads(accessToken: string, playlistId: string): Promise<Array<{ id: string; title: string; publishedAt: string | null }>> {
  const params = new URLSearchParams({ part: 'snippet,contentDetails', playlistId, maxResults: '50' })
  const response = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error?.message || 'YouTube uploads request failed.')
  return (data.items || []).map((item: { contentDetails?: { videoId?: string }; snippet?: { title?: string; publishedAt?: string } }) => ({
    id: item.contentDetails?.videoId || '',
    title: item.snippet?.title || 'Untitled video',
    publishedAt: item.snippet?.publishedAt || null,
  })).filter((item: { id: string }) => item.id)
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  try {
    const db = dbClient()
    // YouTube API data must be refreshed or removed within the API retention window.
    const staleBefore = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const { error: staleVideoError } = await db.from('videos')
      .delete()
      .is('owner_google_sub', null)
      .lt('fetched_at', staleBefore)
    if (staleVideoError) throw staleVideoError
    const { data, error } = await db.from('connected_channels')
      .select('owner_google_sub,channel_id,uploads_playlist_id,auth_method,access_token_ciphertext,refresh_token_ciphertext,token_expires_at,last_video_id,websub_secret_ciphertext,websub_verify_token_ciphertext,websub_expires_at,websub_last_attempt_at,poll_failure_count,next_poll_at')
      .eq('auth_method', 'oauth')
    if (error) throw error

    let checked = 0
    let detected = 0
    const errors: string[] = []
    for (const channel of (data || []) as Channel[]) {
      try {
        if (!channel.refresh_token_ciphertext) continue
        const websubNeedsRenewal = !channel.websub_expires_at || Date.parse(channel.websub_expires_at) < Date.now() + 24 * 60 * 60 * 1000
        const attemptedRecently = channel.websub_last_attempt_at && Date.parse(channel.websub_last_attempt_at) > Date.now() - 12 * 60 * 60 * 1000
        if (websubNeedsRenewal && !attemptedRecently && channel.websub_secret_ciphertext && channel.websub_verify_token_ciphertext) {
          try {
            const credentials = decryptWebSubCredentials(channel.websub_secret_ciphertext, channel.websub_verify_token_ciphertext)
            await db.from('connected_channels').update({ websub_last_attempt_at: new Date().toISOString() })
              .eq('owner_google_sub', channel.owner_google_sub).eq('channel_id', channel.channel_id)
            await subscribeChannel(channel.channel_id, credentials.secret, credentials.verifyToken)
          } catch (renewError) {
            console.warn(`YouTube push renewal failed for ${channel.channel_id}:`, renewError)
          }
        }
        if (Date.parse(channel.next_poll_at) > Date.now()) continue
        let accessToken = channel.access_token_ciphertext && channel.token_expires_at && Date.parse(channel.token_expires_at) > Date.now() + 120000
          ? decryptToken(channel.access_token_ciphertext)
          : ''
        let expiresAt = channel.token_expires_at
        if (!accessToken) {
          const refreshToken = decryptToken(channel.refresh_token_ciphertext)
          const token = await refreshGoogleToken(refreshToken)
          accessToken = token.access_token
          expiresAt = new Date(Date.now() + token.expires_in * 1000).toISOString()
        }
        const uploads = await latestUploads(accessToken, channel.uploads_playlist_id)
        const anchorIndex = uploads.findIndex(upload => upload.id === channel.last_video_id)
        const unseen = channel.last_video_id ? (anchorIndex >= 0 ? uploads.slice(0, anchorIndex) : uploads) : []
        if (unseen.length) {
          const { data: insertedJobs, error: jobError } = await db.from('processing_jobs').upsert(
            unseen.map(upload => ({
              owner_google_sub: channel.owner_google_sub,
              channel_id: channel.channel_id,
              youtube_video_id: upload.id,
              job_type: 'auto_clip',
              status: 'queued',
              result: { title: upload.title, publishedAt: upload.publishedAt, stage: 'awaiting_authorized_media_worker' },
            })),
            { onConflict: 'owner_google_sub,channel_id,youtube_video_id,job_type', ignoreDuplicates: true },
          ).select('id')
          if (jobError) throw jobError
          detected += insertedJobs?.length || 0
        }

        const { error: updateError } = await db.from('connected_channels').update({
          last_video_id: uploads[0]?.id || channel.last_video_id,
          last_checked_at: new Date().toISOString(),
          poll_failure_count: 0,
          next_poll_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          access_token_ciphertext: encryptToken(accessToken),
          token_expires_at: expiresAt,
        }).eq('owner_google_sub', channel.owner_google_sub).eq('channel_id', channel.channel_id)
        if (updateError) throw updateError
        checked++
      } catch (error) {
        errors.push(`${channel.channel_id}: ${error instanceof Error ? error.message : 'check failed'}`)
        const failures = Math.min((channel.poll_failure_count || 0) + 1, 8)
        const backoffMinutes = Math.min(360, 5 * 2 ** failures)
        await db.from('connected_channels').update({
          poll_failure_count: failures,
          next_poll_at: new Date(Date.now() + backoffMinutes * 60 * 1000).toISOString(),
        }).eq('owner_google_sub', channel.owner_google_sub).eq('channel_id', channel.channel_id)
      }
    }

    let scheduled = 0
    let scheduleErrors = 0
    const appUrl = process.env.APP_URL
    if (appUrl) {
      const publishUrl = new URL('/api/publish-clip', appUrl)
      if (publishUrl.protocol !== 'https:' && publishUrl.hostname !== 'localhost' && publishUrl.hostname !== '127.0.0.1') {
        throw new Error('APP_URL must use HTTPS for scheduled publishing.')
      }
      const { data: due, error: dueError } = await db.from('posts')
        .select('clip_queue_id,owner_google_sub')
        .eq('status', 'scheduled').lte('scheduled_at', new Date().toISOString())
      if (dueError) throw dueError
      const uniqueClips = new Map<string, string>()
      for (const row of due || []) if (row.clip_queue_id && row.owner_google_sub) uniqueClips.set(`${row.owner_google_sub}:${row.clip_queue_id}`, row.owner_google_sub)
      for (const [key, ownerGoogleSub] of uniqueClips) {
        const clipId = key.slice(ownerGoogleSub.length + 1)
        try {
          const response = await fetch(publishUrl, {
            method: 'POST',
            headers: { Authorization: `Bearer ${process.env.CRON_SECRET}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ clipId, ownerGoogleSub, scheduled: true }),
            signal: AbortSignal.timeout(120000),
          })
          if (response.ok || response.status === 207) scheduled++
          else scheduleErrors++
        } catch { scheduleErrors++ }
      }
    }
    return NextResponse.json({ checked, detected, scheduled, scheduleErrors, errors })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Upload monitor failed.' }, { status: 500 })
  }
}

