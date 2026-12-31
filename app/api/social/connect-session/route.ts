import { NextRequest, NextResponse } from 'next/server'
import { nangoFetch, platformIntegrationId } from '@/lib/nango'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in to connect a publishing account.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  let body: { platform?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Choose a platform to connect.' }, { status: 400 }) }
  const integrationId = platformIntegrationId(body.platform || '')
  if (!integrationId) return NextResponse.json({ error: 'This publishing integration is not configured yet.' }, { status: 503 })

  try {
    const response = await nangoFetch('/connect/sessions', {
      method: 'POST',
      body: JSON.stringify({
        tags: { end_user_id: session.sub, end_user_email: session.email },
        allowed_integrations: [integrationId],
      }),
    })
    const result = await response.json() as { data?: { token?: unknown }; error?: { message?: string } }
    if (!response.ok || typeof result?.data?.token !== 'string') {
      console.error('Nango connect session failed:', response.status, result?.error?.message || 'Invalid response')
      return NextResponse.json({ error: 'Could not start the platform connection. Check the Nango integration and API key.' }, { status: 502 })
    }
    return NextResponse.json({ sessionToken: result.data.token })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not start the platform connection.' }, { status: 503 })
  }
}
