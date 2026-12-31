import { createHash, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { requireSameOrigin, signValue } from '@/lib/server-auth'
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from '@/lib/policy'
import { YOUTUBE_READ_SCOPE } from '@/lib/google'

const STATE_COOKIE = 'vertexclip_oauth_state'
const CONSENT_COOKIE = 'vertexclip_policy_consent'
type PolicyConsent = { privacyVersion: string; termsVersion: string; acceptedAt: number; exp: number }

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const form = await request.formData().catch(() => null)
  if (form?.get('privacyAccepted') !== 'true' || form?.get('termsAccepted') !== 'true') {
    return NextResponse.redirect(new URL('/login?error=policy-consent', request.url), 303)
  }
  const clientId = process.env.GOOGLE_CLIENT_ID
  const redirectUri = process.env.GOOGLE_REDIRECT_URI
  if (!clientId || !redirectUri || !process.env.AUTH_SECRET) {
    return NextResponse.redirect(new URL('/login?error=oauth-config', request.url), 303)
  }

  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `openid email profile ${YOUTUBE_READ_SCOPE}`,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
  }).toString()

  const response = NextResponse.redirect(authUrl, 303)
  response.cookies.set(STATE_COOKIE, signValue({ state, verifier, exp: Date.now() + 10 * 60 * 1000 }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: 600,
  })
  response.cookies.set(CONSENT_COOKIE, signValue({
    privacyVersion: PRIVACY_POLICY_VERSION,
    termsVersion: TERMS_VERSION,
    acceptedAt: Date.now(),
    exp: Date.now() + 30 * 60 * 1000,
  } satisfies PolicyConsent), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: 1800,
  })
  return response
}
