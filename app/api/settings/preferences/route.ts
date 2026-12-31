import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

const platforms = new Set(['youtube_shorts'])
const captionStyles = new Set(['pop', 'clean', 'highlight'])
const defaults = {
  clipCount: 5,
  minVideoDurationSeconds: 180,
  topics: [] as string[],
  targetPlatforms: ['youtube_shorts'],
  captionStyle: 'clean',
  postingTimes: ['09:00', '12:00', '17:00'],
  timezone: 'UTC',
}

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Database connection is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

function toClient(row: Record<string, unknown> | null) {
  if (!row) return defaults
  return {
    clipCount: row.clip_count,
    minVideoDurationSeconds: row.min_video_duration_seconds,
    topics: row.topics,
    targetPlatforms: ['youtube_shorts'],
    captionStyle: row.caption_style,
    postingTimes: row.posting_times,
    timezone: row.timezone,
  }
}

export async function GET(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  try {
    const { data, error } = await dbClient().from('creator_preferences').select('*').eq('owner_google_sub', session.sub).maybeSingle()
    if (error) throw error
    return NextResponse.json({ preferences: toClient(data) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load creator preferences.' }, { status: 503 })
  }
}

export async function PUT(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 16000) return NextResponse.json({ error: 'Preferences request is too large.' }, { status: 413 })

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Send valid preferences.' }, { status: 400 }) }

  const clipCount = Number(body.clipCount)
  const minVideoDurationSeconds = Number(body.minVideoDurationSeconds)
  const targetPlatforms = Array.isArray(body.targetPlatforms) ? [...new Set(body.targetPlatforms)] : []
  const topics = Array.isArray(body.topics) ? [...new Set(body.topics.map(topic => String(topic).trim()).filter(Boolean))] : []
  const postingTimes = Array.isArray(body.postingTimes) ? [...new Set(body.postingTimes.map(time => String(time).trim()))] : []
  const captionStyle = String(body.captionStyle || '')
  const timezone = typeof body.timezone === 'string' ? body.timezone.trim() : ''

  if (!Number.isInteger(clipCount) || clipCount < 3 || clipCount > 10) return NextResponse.json({ error: 'Choose 3 to 10 clips per video.' }, { status: 400 })
  if (!Number.isInteger(minVideoDurationSeconds) || minVideoDurationSeconds < 180 || minVideoDurationSeconds > 86400) return NextResponse.json({ error: 'Minimum source length must be between 3 minutes and 24 hours.' }, { status: 400 })
  if (!targetPlatforms.length || targetPlatforms.some(platform => typeof platform !== 'string' || !platforms.has(platform))) return NextResponse.json({ error: 'Choose at least one supported platform.' }, { status: 400 })
  if (topics.length > 10 || topics.some(topic => topic.length > 60)) return NextResponse.json({ error: 'Choose up to 10 topics, with 60 characters or fewer each.' }, { status: 400 })
  if (!captionStyles.has(captionStyle)) return NextResponse.json({ error: 'Choose a supported caption style.' }, { status: 400 })
  if (!postingTimes.length || postingTimes.length > 5 || postingTimes.some(time => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return NextResponse.json({ error: 'Enter 1 to 5 posting times in 24-hour HH:MM format.' }, { status: 400 })
  if (!timezone || timezone.length > 80) return NextResponse.json({ error: 'Enter a valid timezone name.' }, { status: 400 })
  try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }) } catch { return NextResponse.json({ error: 'Enter a valid timezone name, such as America/Toronto.' }, { status: 400 }) }

  try {
    const { data, error } = await dbClient().from('creator_preferences').upsert({
      owner_google_sub: session.sub,
      clip_count: clipCount,
      min_video_duration_seconds: minVideoDurationSeconds,
      topics,
      target_platforms: targetPlatforms,
      caption_style: captionStyle,
      posting_times: postingTimes,
      timezone,
      updated_at: new Date().toISOString(),
    }).select('*').single()
    if (error) throw error
    return NextResponse.json({ preferences: toClient(data) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not save creator preferences.' }, { status: 503 })
  }
}

