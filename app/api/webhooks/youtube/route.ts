import { createHmac, timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { decryptToken } from '@/lib/token-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Database connection is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

function channelIdFromTopic(topic: string | null) {
  if (!topic) return null
  try {
    const url = new URL(topic)
    if (url.origin !== 'https://www.youtube.com' || url.pathname !== '/xml/feeds/videos.xml') return null
    const id = url.searchParams.get('channel_id')
    return id && /^UC[A-Za-z0-9_-]{20,}$/.test(id) ? id : null
  } catch { return null }
}

function decodeXml(value: string) {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}

async function readBoundedBody(request: NextRequest, limit: number) {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const chunks: Buffer[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const mode = params.get('hub.mode')
  const channelId = channelIdFromTopic(params.get('hub.topic'))
  const challenge = params.get('hub.challenge')
  const verifyToken = params.get('hub.verify_token')
  if (!channelId || !challenge || !['subscribe', 'unsubscribe'].includes(mode || '')) return new NextResponse('Invalid subscription challenge.', { status: 400 })
  try {
    const db = dbClient()
    const { data: channels, error } = await db.from('connected_channels')
      .select('owner_google_sub,websub_verify_token_ciphertext')
      .eq('channel_id', channelId)
      .eq('auth_method', 'oauth')
      .not('websub_verify_token_ciphertext', 'is', null)
    if (error) throw error
    const matches = (channels || []).filter(channel => {
      const expected = Buffer.from(decryptToken(channel.websub_verify_token_ciphertext))
      const supplied = Buffer.from(verifyToken || '')
      return expected.length === supplied.length && timingSafeEqual(expected, supplied)
    })
    if (!matches.length) return new NextResponse('Subscription not found.', { status: 404 })
    const leaseSeconds = Number(params.get('hub.lease_seconds') || 0)
    await db.from('connected_channels').update({
      websub_expires_at: mode === 'subscribe' && leaseSeconds > 0 ? new Date(Date.now() + leaseSeconds * 1000).toISOString() : null,
    }).eq('channel_id', channelId).in('owner_google_sub', matches.map(row => row.owner_google_sub))
    return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  } catch (error) {
    console.error('YouTube subscription verification failed:', error)
    return new NextResponse('Could not verify subscription.', { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  if (Number(request.headers.get('content-length') || 0) > 256_000) return new NextResponse('Invalid notification body.', { status: 413 })
  const rawBody = await readBoundedBody(request, 256_000)
  if (!rawBody || rawBody.length > 256_000) return new NextResponse('Invalid notification body.', { status: 413 })
  const signature = request.headers.get('x-hub-signature') || ''
  const signatureMatch = signature.match(/^sha1=([a-f0-9]{40})$/i)
  if (!signatureMatch) return new NextResponse('Missing notification signature.', { status: 401 })

  const entry = rawBody.match(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/)?.[1] || rawBody
  const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]
  const channelId = entry.match(/<yt:channelId>([^<]+)<\/yt:channelId>/)?.[1]
  const title = decodeXml(entry.match(/<title>([^<]*)<\/title>/)?.[1] || 'New YouTube upload')
  if (!videoId || !channelId || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || !/^UC[A-Za-z0-9_-]{20,}$/.test(channelId)) return new NextResponse('Invalid YouTube notification.', { status: 400 })

  try {
    const db = dbClient()
    const { data: channels, error } = await db.from('connected_channels')
      .select('owner_google_sub,channel_id,websub_secret_ciphertext')
      .eq('channel_id', channelId)
      .eq('auth_method', 'oauth')
      .not('websub_secret_ciphertext', 'is', null)
    if (error) throw error
    const body = Buffer.from(rawBody)
    const supplied = Buffer.from(signatureMatch[1], 'hex')
    const channel = (channels || []).find(row => {
      const expected = createHmac('sha1', decryptToken(row.websub_secret_ciphertext)).update(body).digest()
      return expected.length === supplied.length && timingSafeEqual(expected, supplied)
    })
    if (!channel) return new NextResponse('Invalid notification signature.', { status: 401 })

    const { error: jobError } = await db.from('processing_jobs').upsert({
      owner_google_sub: channel.owner_google_sub,
      channel_id: channel.channel_id,
      youtube_video_id: videoId,
      job_type: 'auto_clip',
      status: 'queued',
      result: { title, stage: 'awaiting_authorized_media_worker', source: 'youtube_websub' },
    }, { onConflict: 'owner_google_sub,channel_id,youtube_video_id,job_type', ignoreDuplicates: true })
    if (jobError) throw jobError
    await db.from('connected_channels').update({ last_video_id: videoId, last_checked_at: new Date().toISOString() })
      .eq('owner_google_sub', channel.owner_google_sub).eq('channel_id', channelId)
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('YouTube upload notification failed:', error)
    return new NextResponse('Could not process notification.', { status: 500 })
  }
}


