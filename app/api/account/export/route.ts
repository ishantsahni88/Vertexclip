import { NextRequest, NextResponse } from 'next/server'
import { getServiceClient } from '@/lib/supabase'
import { readSession } from '@/lib/server-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to export your VertexClip data.' }, { status: 401 })
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  }
  const db = getServiceClient()
  const [channels, preferences, queue, posts, jobs, memory, consent, socialAccounts] = await Promise.all([
    db.from('connected_channels').select('channel_id,channel_name,channel_handle,thumbnail_url,uploads_playlist_id,subscriber_count,auth_method,connected_at,last_checked_at').eq('owner_google_sub', session.sub),
    db.from('creator_preferences').select('clip_count,min_video_duration_seconds,topics,target_platforms,caption_style,posting_times,timezone,updated_at').eq('owner_google_sub', session.sub).maybeSingle(),
    db.from('clip_queue').select('id,youtube_video_id,start_time_seconds,end_time_seconds,title,caption,attribution,status,platforms,clip_storage_path,created_at,updated_at,video:videos(id,title,channel_name,channel_id,license,cc_license_type,published_at)').eq('owner_google_sub', session.sub).order('created_at', { ascending: false }),
      db.from('posts').select('id,clip_queue_id,platform,platform_post_id,post_url,status,scheduled_at,posted_at,views,likes,error_message,updated_at').eq('owner_google_sub', session.sub),
    db.from('processing_jobs').select('id,channel_id,youtube_video_id,job_type,status,attempts,error_message,result,created_at,updated_at').eq('owner_google_sub', session.sub),
    db.from('agent_memory').select('memory_key,memory_data,updated_at').eq('owner_google_sub', session.sub),
    db.from('user_consents').select('privacy_policy_version,terms_version,accepted_at').eq('owner_google_sub', session.sub).maybeSingle(),
    db.from('social_accounts').select('id,platform,account_name,token_expires_at,connected_at').eq('owner_google_sub', session.sub),
  ])
  const result = [channels, preferences, queue, posts, jobs, memory, consent, socialAccounts].find(query => query.error)
  if (result?.error) return NextResponse.json({ error: 'Could not assemble your data export.' }, { status: 503 })

  const payload = {
    exportedAt: new Date().toISOString(),
    account: { email: session.email, name: session.name },
    connectedChannels: channels.data || [],
    preferences: preferences.data,
    clipQueue: queue.data || [],
    posts: posts.data || [],
    processingJobs: jobs.data || [],
    agentMemory: memory.data || [],
    policyConsent: consent.data,
    socialAccounts: socialAccounts.data || [],
    excluded: 'OAuth tokens, signed storage URLs, and private upload file contents are not included.',
  }
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="vertexclip-data-${new Date().toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store, private',
    },
  })
}
