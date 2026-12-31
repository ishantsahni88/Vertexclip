import { NextRequest, NextResponse } from 'next/server'
import { getServiceClient } from '@/lib/supabase'
import { nangoFetch } from '@/lib/nango'
import { readSession, requireSameOrigin } from '@/lib/server-auth'
import type { Platform } from '@/types'

type ConnectedAccount = {
  platform: Platform
  account_name: string | null
  nango_connection_id: string
  nango_integration_id: string
}

type ProviderCredentials = { access_token?: string; oauth_token?: string; token?: string; [key: string]: unknown }
type NangoConnection = {
  connection_id?: string
  provider_config_key?: string
  tags?: Record<string, string>
  credentials?: ProviderCredentials
}

type WorkerPostResult = {
  platform: Platform
  status: 'posted' | 'failed'
  postId?: string
  postUrl?: string
  error?: string
}

const allowedPlatforms = new Set<Platform>(['youtube_shorts'])

function safePostUrl(value?: string) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch { return null }
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  const cronSecret = process.env.CRON_SECRET
  const isCron = Boolean(cronSecret && request.headers.get('authorization') === `Bearer ${cronSecret}`)
  if (!session && !isCron) return NextResponse.json({ error: 'Sign in to publish a clip.' }, { status: 401 })
  if (!isCron && !requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { clipId?: string; scheduled?: boolean; ownerGoogleSub?: string }
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid body')
    body = parsed as { clipId?: string; scheduled?: boolean; ownerGoogleSub?: string }
  } catch { return NextResponse.json({ error: 'Choose a rendered clip to publish.' }, { status: 400 }) }
  if (!body.clipId) return NextResponse.json({ error: 'clipId required' }, { status: 400 })
  if (!session && (!isCron || body.scheduled !== true || !body.ownerGoogleSub)) return NextResponse.json({ error: 'Scheduled publishing request is invalid.' }, { status: 403 })
  const ownerGoogleSub = session?.sub || body.ownerGoogleSub!

  const workerUrl = process.env.CLIP_WORKER_URL
  const workerToken = process.env.CLIP_WORKER_TOKEN
  if (!workerUrl || !workerToken) return NextResponse.json({ error: 'Publishing is not configured. Set CLIP_WORKER_URL and CLIP_WORKER_TOKEN.' }, { status: 503 })
  try {
    const parsedWorkerUrl = new URL(workerUrl)
    if (parsedWorkerUrl.protocol !== 'https:' && parsedWorkerUrl.hostname !== 'localhost' && parsedWorkerUrl.hostname !== '127.0.0.1') {
      return NextResponse.json({ error: 'The publishing worker must use HTTPS.' }, { status: 503 })
    }
  } catch { return NextResponse.json({ error: 'CLIP_WORKER_URL is not a valid URL.' }, { status: 503 }) }

  const db = getServiceClient()
  const { data: clip, error: clipError } = await db.from('clip_queue')
    .select('id,owner_google_sub,title,caption,attribution,platforms,status,clip_storage_path')
    .eq('id', body.clipId)
    .eq('owner_google_sub', ownerGoogleSub)
    .single()
  if (clipError || !clip) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 })
  if (clip.status !== 'ready' || !clip.clip_storage_path || !clip.clip_storage_path.startsWith(`${ownerGoogleSub}/`)) {
    return NextResponse.json({ error: 'Render this clip before publishing it.' }, { status: 409 })
  }

  const rawPlatforms: unknown = clip.platforms
  let requestedPlatforms = [...new Set((Array.isArray(rawPlatforms) ? rawPlatforms : []).filter((platform): platform is Platform => typeof platform === 'string' && allowedPlatforms.has(platform as Platform)))]
  if (!requestedPlatforms.length) return NextResponse.json({ error: 'This clip has no supported publishing destinations.' }, { status: 400 })
  if (body.scheduled) {
    if (!isCron) return NextResponse.json({ error: 'Scheduled publishing requires the cron credential.' }, { status: 403 })
    const { data: claimed, error: claimError } = await db.from('posts').update({ status: 'pending', updated_at: new Date().toISOString() })
      .eq('owner_google_sub', ownerGoogleSub).eq('clip_queue_id', clip.id).eq('status', 'scheduled')
      .lte('scheduled_at', new Date().toISOString()).select('platform')
    if (claimError) return NextResponse.json({ error: 'Could not claim the scheduled post.' }, { status: 503 })
    requestedPlatforms = (claimed || []).map(row => row.platform as Platform).filter(platform => allowedPlatforms.has(platform))
    if (!requestedPlatforms.length) return NextResponse.json({ error: 'No due schedule was available to publish.' }, { status: 409 })
  }
  const { data: priorPosts, error: priorPostError } = await db.from('posts')
    .select('platform,status')
    .eq('owner_google_sub', ownerGoogleSub)
    .eq('clip_queue_id', clip.id)
  if (priorPostError) return NextResponse.json({ error: 'Could not load existing post results.' }, { status: 503 })
  const alreadyPosted = new Set((priorPosts || []).filter(post => post.status === 'posted').map(post => post.platform))
  const platforms = requestedPlatforms.filter(platform => !alreadyPosted.has(platform))
  if (!platforms.length) return NextResponse.json({ results: priorPosts || [], published: 0, failed: 0, message: 'This clip is already published to every selected platform.' })
  const { data: accounts, error: accountError } = await db.from('social_accounts')
    .select('platform,account_name,nango_connection_id,nango_integration_id,connected_at')
    .eq('owner_google_sub', ownerGoogleSub)
    .in('platform', platforms)
    .not('nango_connection_id', 'is', null)
    .order('connected_at', { ascending: false })
  if (accountError) return NextResponse.json({ error: 'Could not load connected publishing accounts.' }, { status: 503 })

  const accountForPlatform = new Map<Platform, ConnectedAccount>()
  for (const account of (accounts || []) as ConnectedAccount[]) if (!accountForPlatform.has(account.platform)) accountForPlatform.set(account.platform, account)
  const missingPlatforms = platforms.filter(platform => !accountForPlatform.has(platform))
  if (missingPlatforms.length) return NextResponse.json({ error: `Connect ${missingPlatforms.join(', ')} in Settings before publishing.` }, { status: 409 })

  try {
    const media = await db.storage.from('rendered-clips').createSignedUrl(clip.clip_storage_path, 10 * 60)
    if (media.error || !media.data?.signedUrl) return NextResponse.json({ error: 'Could not prepare the private rendered clip for publishing.' }, { status: 503 })

    const targets = await Promise.all(platforms.map(async platform => {
      const account = accountForPlatform.get(platform)!
      const nangoResponse = await nangoFetch(`/connections/${encodeURIComponent(account.nango_connection_id)}?provider_config_key=${encodeURIComponent(account.nango_integration_id)}`)
      const connection = await nangoResponse.json() as NangoConnection
      if (!nangoResponse.ok || connection.connection_id !== account.nango_connection_id || connection.provider_config_key !== account.nango_integration_id || connection.tags?.end_user_id !== ownerGoogleSub) {
        throw new Error(`Could not verify the connected ${platform} account.`)
      }
      const accessToken = connection.credentials?.access_token || connection.credentials?.oauth_token || connection.credentials?.token
      if (!accessToken) throw new Error(`Nango did not return an active ${platform} access token.`)
      return {
        platform,
        accountName: account.account_name,
        integrationId: account.nango_integration_id,
        connectionId: account.nango_connection_id,
        credentials: { access_token: accessToken },
      }
    }))

    const now = new Date().toISOString()
    const pendingRows = platforms.map(platform => ({
      owner_google_sub: ownerGoogleSub,
      clip_queue_id: clip.id,
      platform,
      status: 'pending',
      error_message: null,
      updated_at: now,
    }))
    const { error: pendingError } = await db.from('posts').upsert(pendingRows, { onConflict: 'owner_google_sub,clip_queue_id,platform' })
    if (pendingError) return NextResponse.json({ error: 'Could not prepare post records. Run the latest schema migration.' }, { status: 503 })

    const response = await fetch(new URL('/jobs/publish-clip', workerUrl), {
      method: 'POST',
      headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clipId: clip.id,
        idempotencyKey: clip.id,
        title: clip.title,
        caption: clip.caption,
        attribution: clip.attribution,
        mediaUrl: media.data.signedUrl,
        targets,
      }),
      signal: AbortSignal.timeout(120000),
    })
    const result = await response.json().catch(() => ({})) as { results?: WorkerPostResult[]; error?: string }
    if (!response.ok || !Array.isArray(result.results)) throw new Error(result.error || `Publishing worker returned HTTP ${response.status} or an invalid result.`)

    const results = platforms.map(platform => {
      const workerResult = result.results!.find(item => item.platform === platform)
      if (!workerResult || !['posted', 'failed'].includes(workerResult.status)) {
        return { platform, status: 'failed' as const, error: 'The publishing worker did not return a result for this platform.' }
      }
      return {
        platform,
        status: workerResult.status,
        platform_post_id: workerResult.postId || null,
        post_url: safePostUrl(workerResult.postUrl),
        posted_at: workerResult.status === 'posted' ? new Date().toISOString() : null,
        error_message: workerResult.status === 'failed' ? (workerResult.error || 'The platform did not accept this clip.').slice(0, 500) : null,
        updated_at: new Date().toISOString(),
      }
    })
    const { error: updateError } = await db.from('posts').upsert(results.map(item => ({ ...item, owner_google_sub: ownerGoogleSub, clip_queue_id: clip.id })), { onConflict: 'owner_google_sub,clip_queue_id,platform' })
    if (updateError) return NextResponse.json({ error: 'The platform results arrived, but VertexClip could not save them.' }, { status: 503 })
    const failed = results.filter(item => item.status === 'failed')
    return NextResponse.json({ results, published: results.length - failed.length, failed: failed.length }, { status: failed.length ? 207 : 200 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not publish this clip.'
    await db.from('posts').update({ status: 'failed', error_message: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq('owner_google_sub', ownerGoogleSub).eq('clip_queue_id', clip.id).eq('status', 'pending')
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
