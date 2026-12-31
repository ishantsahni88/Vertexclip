import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

const allowedPlatforms = new Set(['youtube_shorts'])

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Database connection is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export async function GET(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  try {
    const db = serviceClient()
    const [{ data, error }, { data: posts, error: postsError }] = await Promise.all([
      db.from('clip_queue')
      .select('*, video:videos(id,youtube_id,title,channel_name,channel_id,view_count,like_count,duration_seconds,thumbnail_url,license,cc_license_type,category,published_at,fetched_at,created_at)')
      .eq('owner_google_sub', session.sub)
      .order('created_at', { ascending: false }),
      db.from('posts').select('id,clip_queue_id,platform,platform_post_id,post_url,status,scheduled_at,posted_at,error_message')
        .eq('owner_google_sub', session.sub),
    ])
    if (error || postsError) throw error || postsError
    const postsByClip = new Map<string, typeof posts>()
    for (const post of posts || []) {
      if (!post.clip_queue_id) continue
      const list = postsByClip.get(post.clip_queue_id) || []
      list.push(post)
      postsByClip.set(post.clip_queue_id, list)
    }
    return NextResponse.json({ items: (data || []).map(item => ({ ...item, posts: postsByClip.get(item.id) || [] })) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load the clip queue.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { videoId?: string; sourceStoragePath?: string; rightsConfirmed?: boolean; startSeconds?: number; endSeconds?: number; caption?: string; platforms?: string[] }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid queue request.' }, { status: 400 }) }
  const start = Number(body.startSeconds)
  const end = Number(body.endSeconds)
  const platforms = Array.isArray(body.platforms) ? [...new Set(body.platforms)] : []
  if (body.rightsConfirmed !== true) return NextResponse.json({ error: 'Confirm that you own or are licensed to use this source video and audio.' }, { status: 400 })
  if (!body.sourceStoragePath || !body.sourceStoragePath.startsWith(`${session.sub}/`)) return NextResponse.json({ error: 'Upload an authorized source video file before queueing.' }, { status: 400 })
  if (!body.videoId || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end - start > 90) {
    return NextResponse.json({ error: 'Choose a clip segment from 1 to 90 seconds.' }, { status: 400 })
  }
  if (!platforms.length || platforms.some(platform => !allowedPlatforms.has(platform))) {
    return NextResponse.json({ error: 'Select one or more supported publishing platforms.' }, { status: 400 })
  }
  if (typeof body.caption === 'string' && body.caption.length > 2000) return NextResponse.json({ error: 'Caption must be 2,000 characters or less.' }, { status: 400 })

  try {
    const db = serviceClient()
    const { data: signedSource, error: sourceError } = await db.storage.from('source-media').createSignedUrl(body.sourceStoragePath, 60)
    if (sourceError || !signedSource?.signedUrl) return NextResponse.json({ error: 'The uploaded source file could not be verified.' }, { status: 400 })
    const { data: video, error: videoError } = await db.from('videos').select('*').eq('id', body.videoId).maybeSingle()
    if (videoError) throw videoError
    if (!video) return NextResponse.json({ error: 'Video not found.' }, { status: 404 })
    if (video.duration_seconds && end > video.duration_seconds) return NextResponse.json({ error: 'Clip end time exceeds the source video duration.' }, { status: 400 })

    if (video.license !== 'cc') {
      const { data: ownedChannel, error: ownerError } = await db.from('connected_channels')
        .select('channel_id')
        .eq('owner_google_sub', session.sub)
        .eq('channel_id', video.channel_id)
        .eq('auth_method', 'oauth')
        .maybeSingle()
      if (ownerError) throw ownerError
      if (!ownedChannel) {
        return NextResponse.json({ error: 'Only CC-licensed sources or videos from your OAuth-verified channel can be queued.' }, { status: 403 })
      }
    }

    const attribution = video.license === 'cc'
      ? `Video by ${video.channel_name} licensed under ${video.cc_license_type || 'Creative Commons'} via YouTube`
      : `Original video from ${video.channel_name}`
    const { data: item, error } = await db.from('clip_queue').insert({
      owner_google_sub: session.sub,
      video_id: video.id,
      youtube_video_id: video.youtube_id,
      start_time_seconds: start,
      end_time_seconds: end,
      title: `Clip: ${String(video.title).slice(0, 60)}`,
      caption: typeof body.caption === 'string' && body.caption.trim() ? body.caption.trim() : String(video.title).slice(0, 180),
      attribution,
      platforms,
      source_storage_path: body.sourceStoragePath,
      rights_confirmed_at: new Date().toISOString(),
      status: 'pending',
    }).select('*, video:videos(id,youtube_id,title,channel_name,channel_id,view_count,like_count,duration_seconds,thumbnail_url,license,cc_license_type,category,published_at,fetched_at,created_at)').single()
    if (error) throw error
    return NextResponse.json({ item }, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not add this clip.' }, { status: 503 })
  }
}
