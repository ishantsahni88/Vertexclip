import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin, clearSessionCookie } from '@/lib/server-auth'
import { decryptToken } from '@/lib/token-crypto'
import { getServiceClient } from '@/lib/supabase'
import { nangoFetch } from '@/lib/nango'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function DELETE(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to delete your VertexClip account.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  }
  let body: { confirmation?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Confirm account deletion by entering DELETE.' }, { status: 400 }) }
  if (body.confirmation !== 'DELETE') return NextResponse.json({ error: 'Confirm account deletion by entering DELETE.' }, { status: 400 })

  const db = getServiceClient()
  const [{ data: channels, error: channelError }, { data: clips, error: clipError }, { data: socialAccounts, error: socialError }] = await Promise.all([
    db.from('connected_channels').select('refresh_token_ciphertext').eq('owner_google_sub', session.sub).eq('auth_method', 'oauth').not('refresh_token_ciphertext', 'is', null),
    db.from('clip_queue').select('source_storage_path,clip_storage_path').eq('owner_google_sub', session.sub),
    db.from('social_accounts').select('nango_connection_id,nango_integration_id').eq('owner_google_sub', session.sub).not('nango_connection_id', 'is', null),
  ])
  if (channelError || clipError || socialError) return NextResponse.json({ error: 'Could not prepare account deletion.' }, { status: 503 })

  if (socialAccounts?.length) {
    if (!process.env.NANGO_SECRET_KEY) return NextResponse.json({ error: 'Nango is not configured to revoke connected publishing accounts. Account data was kept; configure NANGO_SECRET_KEY and retry.' }, { status: 503 })
    try {
      const revocations = await Promise.all(socialAccounts.map(account => {
        if (!account.nango_connection_id || !account.nango_integration_id) return Promise.resolve(false)
        return nangoFetch(`/connections/${encodeURIComponent(account.nango_connection_id)}?provider_config_key=${encodeURIComponent(account.nango_integration_id)}`, { method: 'DELETE' })
          .then(response => response.ok || response.status === 404)
      }))
      if (revocations.some(revoked => !revoked)) return NextResponse.json({ error: 'Nango could not revoke every publishing connection. Account data was kept; retry after checking the Nango API key permissions.' }, { status: 502 })
    } catch {
      return NextResponse.json({ error: 'Nango could not revoke every publishing connection. Account data was kept; retry after checking the Nango API key.' }, { status: 502 })
    }
  }
  const sourcePaths = (clips || []).map(clip => clip.source_storage_path).filter((path): path is string => typeof path === 'string' && path.startsWith(`${session.sub}/`))
  const renderedPaths = (clips || []).map(clip => clip.clip_storage_path).filter((path): path is string => typeof path === 'string' && path.startsWith(`${session.sub}/`))

  const workerUrl = process.env.CLIP_WORKER_URL
  const workerToken = process.env.CLIP_WORKER_TOKEN
  if (workerUrl && workerToken) {
    try {
      const cleanup = await fetch(new URL('/jobs/delete-user-data', workerUrl), {
        method: 'POST',
        headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerGoogleSub: session.sub, sourceStoragePaths: sourcePaths, renderedStoragePaths: renderedPaths }),
        signal: AbortSignal.timeout(30000),
      })
      if (!cleanup.ok) return NextResponse.json({ error: 'The media worker could not confirm deletion of its stored data. Account records were kept; retry after fixing the worker deletion endpoint.' }, { status: 502 })
    } catch {
      return NextResponse.json({ error: 'The media worker could not confirm deletion of its stored data. Account records were kept; retry after fixing the worker deletion endpoint.' }, { status: 502 })
    }
  }

  const { error: sourceRemovalError } = sourcePaths.length ? await db.storage.from('source-media').remove(sourcePaths) : { error: null }
  const { error: renderedRemovalError } = renderedPaths.length ? await db.storage.from('rendered-clips').remove(renderedPaths) : { error: null }
  if (sourceRemovalError || renderedRemovalError) return NextResponse.json({ error: 'Could not remove stored video files. Account records were kept; retry the deletion.' }, { status: 503 })

  let googleRevoked = false
  const encryptedRefreshToken = channels?.[0]?.refresh_token_ciphertext
  if (encryptedRefreshToken) {
    try {
      const response = await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: decryptToken(encryptedRefreshToken) }),
        signal: AbortSignal.timeout(10000),
      })
      googleRevoked = response.ok
    } catch { /* Local account data is still removed; the user can revoke in Google security settings. */ }
  }

  const deletions = [
    db.from('posts').delete().eq('owner_google_sub', session.sub),
    db.from('clip_captions').delete().eq('owner_google_sub', session.sub),
    db.from('virality_predictions').delete().eq('owner_google_sub', session.sub),
    db.from('clip_queue').delete().eq('owner_google_sub', session.sub),
    db.from('processing_jobs').delete().eq('owner_google_sub', session.sub),
    db.from('creator_preferences').delete().eq('owner_google_sub', session.sub),
    db.from('agent_memory').delete().eq('owner_google_sub', session.sub),
    db.from('connected_channels').delete().eq('owner_google_sub', session.sub),
    db.from('social_accounts').delete().eq('owner_google_sub', session.sub),
    db.from('videos').delete().eq('owner_google_sub', session.sub),
    db.from('user_consents').delete().eq('owner_google_sub', session.sub),
  ]
  const results = await Promise.all(deletions)
  if (results.some(result => result.error)) return NextResponse.json({ error: 'Account deletion was incomplete. Contact support and include the time of this request.' }, { status: 503 })
  const response = NextResponse.json({ deleted: true, googleRevoked })
  clearSessionCookie(response)
  return response
}
