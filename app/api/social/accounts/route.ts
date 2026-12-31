import { NextRequest, NextResponse } from 'next/server'
import { getServiceClient } from '@/lib/supabase'
import { configuredSocialPlatforms, nangoFetch, platformIntegrationId } from '@/lib/nango'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

type NangoConnection = {
  connection_id?: string
  provider_config_key?: string
  provider?: string
  tags?: Record<string, string>
  metadata?: Record<string, unknown> | null
  error?: { message?: string }
}

export async function GET(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to manage publishing accounts.' }, { status: 401 })
  const { data, error } = await getServiceClient().from('social_accounts')
    .select('id,platform,account_name,connected_at')
    .eq('owner_google_sub', session.sub)
    .not('nango_connection_id', 'is', null)
    .order('connected_at', { ascending: false })
  if (error) return NextResponse.json({ error: 'Could not load publishing accounts.' }, { status: 503 })
  return NextResponse.json({ accounts: data || [], platforms: configuredSocialPlatforms() })
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to connect a publishing account.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { platform?: string; connectionId?: string; providerConfigKey?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Connection details are missing.' }, { status: 400 }) }
  const platform = body.platform || ''
  const integrationId = platformIntegrationId(platform)
  if (!integrationId || body.providerConfigKey !== integrationId || !body.connectionId || body.connectionId.length > 200) {
    return NextResponse.json({ error: 'The platform connection did not match its configured integration.' }, { status: 400 })
  }

  try {
    const response = await nangoFetch(`/connections/${encodeURIComponent(body.connectionId)}?provider_config_key=${encodeURIComponent(integrationId)}`)
    const connection = await response.json() as NangoConnection
    if (!response.ok || connection.connection_id !== body.connectionId || connection.provider_config_key !== integrationId || connection.tags?.end_user_id !== session.sub) {
      console.error('Nango connection verification failed:', response.status, connection.error?.message || 'Connection owner or integration did not match')
      return NextResponse.json({ error: 'Could not verify the authorized publishing account.' }, { status: 403 })
    }

    const metadata = connection.metadata || {}
    const accountName = [metadata.display_name, metadata.name, metadata.username, metadata.handle]
      .find(value => typeof value === 'string' && value.trim())
    const { data, error } = await getServiceClient().from('social_accounts').upsert({
      owner_google_sub: session.sub,
      platform,
      account_name: typeof accountName === 'string' ? accountName.slice(0, 120) : connection.provider || platform,
      nango_connection_id: body.connectionId,
      nango_integration_id: integrationId,
      connected_at: new Date().toISOString(),
    }, { onConflict: 'owner_google_sub,nango_connection_id' })
      .select('id,platform,account_name,connected_at')
      .single()
    if (error || !data) {
      console.error('Could not store publishing account:', error?.message)
      return NextResponse.json({ error: 'The platform account connected, but VertexClip could not save it.' }, { status: 503 })
    }
    return NextResponse.json({ account: data })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not verify the publishing account.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to disconnect a publishing account.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const accountId = request.nextUrl.searchParams.get('accountId')
  if (!accountId) return NextResponse.json({ error: 'Choose a publishing account to disconnect.' }, { status: 400 })

  const db = getServiceClient()
  const { data: account, error: lookupError } = await db.from('social_accounts')
    .select('id,nango_connection_id,nango_integration_id')
    .eq('id', accountId)
    .eq('owner_google_sub', session.sub)
    .single()
  if (lookupError || !account?.nango_connection_id || !account.nango_integration_id) return NextResponse.json({ error: 'Publishing account was not found.' }, { status: 404 })

  try {
    const response = await nangoFetch(`/connections/${encodeURIComponent(account.nango_connection_id)}?provider_config_key=${encodeURIComponent(account.nango_integration_id)}`, { method: 'DELETE' })
    if (!response.ok && response.status !== 404) return NextResponse.json({ error: 'Nango could not revoke the platform connection. The account was kept; try again.' }, { status: 502 })
    const { error } = await db.from('social_accounts').delete().eq('id', accountId).eq('owner_google_sub', session.sub)
    if (error) return NextResponse.json({ error: 'The provider connection was revoked, but its local record could not be removed.' }, { status: 503 })
    return NextResponse.json({ disconnected: true })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not revoke the platform connection.' }, { status: 503 })
  }
}
