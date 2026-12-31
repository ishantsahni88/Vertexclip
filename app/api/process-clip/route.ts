import { NextRequest, NextResponse } from 'next/server'
import { getServiceClient } from '@/lib/supabase'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

type WorkerResult = {
  status?: 'ready'
  error?: string
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  let body: { clipId?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Send a clipId.' }, { status: 400 })
  }
  if (!body.clipId) return NextResponse.json({ error: 'clipId required' }, { status: 400 })

  const workerUrl = process.env.CLIP_WORKER_URL
  const workerToken = process.env.CLIP_WORKER_TOKEN
  if (!workerUrl || !workerToken) {
    return NextResponse.json({ error: 'Clip rendering is not configured. Set CLIP_WORKER_URL and CLIP_WORKER_TOKEN.' }, { status: 503 })
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  }

  const supabase = getServiceClient()
  const { data: clip, error: fetchError } = await supabase
    .from('clip_queue')
    .select('*, video:videos(id,youtube_id,title,channel_name,channel_id,license,cc_license_type)')
    .eq('id', body.clipId)
    .eq('owner_google_sub', session.sub)
    .single()

  if (fetchError || !clip) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 })
  if (!['pending', 'failed'].includes(clip.status)) {
    return NextResponse.json({ error: `This clip is already ${clip.status}.` }, { status: 409 })
  }
  if (clip.video?.license !== 'cc') {
    const { data: ownedChannel } = await supabase.from('connected_channels')
      .select('channel_id')
      .eq('owner_google_sub', session.sub)
      .eq('channel_id', clip.video?.channel_id || '')
      .eq('auth_method', 'oauth')
      .maybeSingle()
    if (!ownedChannel) {
      return NextResponse.json({ error: 'This source is not a CC-licensed video or a video from your OAuth-verified channel.' }, { status: 403 })
    }
  }
  if (!clip.platforms?.length) return NextResponse.json({ error: 'Choose at least one publishing platform.' }, { status: 400 })
  if (!clip.source_storage_path || !clip.source_storage_path.startsWith(`${session.sub}/`) || !clip.rights_confirmed_at) {
    return NextResponse.json({ error: 'This clip is missing its user-provided source file or rights confirmation.' }, { status: 400 })
  }

  const { data: preferences } = await supabase.from('creator_preferences')
    .select('clip_count,min_video_duration_seconds,topics,target_platforms,caption_style,posting_times,timezone')
    .eq('owner_google_sub', session.sub)
    .maybeSingle()

  const { data: claimed, error: claimError } = await supabase.from('clip_queue')
    .update({ status: 'processing', error_message: null, updated_at: new Date().toISOString() })
    .eq('id', body.clipId)
    .eq('owner_google_sub', session.sub)
    .in('status', ['pending', 'failed'])
    .select('id')
    .maybeSingle()
  if (claimError) return NextResponse.json({ error: 'Could not start processing this clip.' }, { status: 503 })
  if (!claimed) return NextResponse.json({ error: 'This clip is already being processed.' }, { status: 409 })

  try {
    const { data: source, error: sourceError } = await supabase.storage.from('source-media').createSignedUrl(clip.source_storage_path, 10 * 60)
    if (sourceError || !source?.signedUrl) throw new Error('The private source file is missing or expired. Re-upload it before retrying.')
    const renderedPath = `${session.sub}/${clip.id}.mp4`
    const { data: renderedUpload, error: renderUploadError } = await supabase.storage.from('rendered-clips').createSignedUploadUrl(renderedPath, { upsert: true })
    if (renderUploadError || !renderedUpload?.token) throw new Error('Could not prepare private rendered-clip storage.')
    const workerResponse = await fetch(new URL('/jobs/render-clip', workerUrl), {
      method: 'POST',
      headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clipId: clip.id,
        clipStatus: clip.status,
        action: 'render_only',
        source: {
          mediaUrl: source.signedUrl,
          title: clip.video?.title || clip.title,
          license: clip.video?.license,
          attribution: clip.attribution,
        },
        segment: { startSeconds: clip.start_time_seconds, endSeconds: clip.end_time_seconds },
        renderedOutput: { bucket: 'rendered-clips', path: renderedPath, uploadToken: renderedUpload.token, contentType: 'video/mp4' },
        caption: clip.caption,
        platforms: clip.platforms,
        preferences,
      }),
      signal: AbortSignal.timeout(120000),
    })

    const result = await workerResponse.json().catch(() => ({})) as WorkerResult & { error?: string }
    if (!workerResponse.ok) throw new Error(result.error || `Clip worker returned HTTP ${workerResponse.status}.`)
    if (result.status !== 'ready') throw new Error('Clip worker did not confirm a completed render.')

    const completedAt = new Date().toISOString()
    const { error: updateError } = await supabase.from('clip_queue').update({
      status: 'ready',
      clip_storage_path: renderedPath,
      error_message: null,
      updated_at: completedAt,
    }).eq('id', body.clipId)
    if (updateError) throw updateError

    const { error: sourceRemovalError } = await supabase.storage.from('source-media').remove([clip.source_storage_path])
    if (sourceRemovalError) throw new Error('The clip rendered, but its source could not be removed. Retry after checking private storage access.')

    return NextResponse.json({ message: 'Clip rendered by the configured worker. No social post was made.', clipId: clip.id, status: 'ready' })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Clip worker request failed.'
    await supabase.storage.from('rendered-clips').remove([`${session.sub}/${clip.id}.mp4`])
    await supabase.from('clip_queue').update({ status: 'failed', error_message: message, updated_at: new Date().toISOString() }).eq('id', body.clipId)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
