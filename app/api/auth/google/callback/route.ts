import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { exchangeGoogleCode, getGoogleProfile, getOwnedYouTubeChannels, YOUTUBE_READ_SCOPE } from '@/lib/google'
import { setSessionCookie, verifyValue } from '@/lib/server-auth'
import { encryptToken } from '@/lib/token-crypto'
import { createWebSubCredentials, encryptedWebSubCredentials, subscribeChannel } from '@/lib/youtube-websub'
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from '@/lib/policy'

const STATE_COOKIE = 'vertexclip_oauth_state'
const CONSENT_COOKIE = 'vertexclip_policy_consent'

type OAuthState = { state: string; verifier: string; exp: number }
type PolicyConsent = { privacyVersion: string; termsVersion: string; acceptedAt: number; exp: number }

function redirectError(request: NextRequest, code: string) {
  const response = NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(code)}`, request.url))
  response.cookies.set(STATE_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth/google', maxAge: 0 })
  response.cookies.set(CONSENT_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth/google', maxAge: 0 })
  return response
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl
  if (url.searchParams.has('error')) return redirectError(request, 'google-consent')
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const storedState = verifyValue<OAuthState>(request.cookies.get(STATE_COOKIE)?.value)
  if (!code || !state || !storedState || state !== storedState.state || storedState.exp < Date.now()) {
    return redirectError(request, 'oauth-state')
  }
  const consent = verifyValue<PolicyConsent>(request.cookies.get(CONSENT_COOKIE)?.value)
  if (!consent || consent.privacyVersion !== PRIVACY_POLICY_VERSION || consent.termsVersion !== TERMS_VERSION || consent.exp < Date.now()) {
    return redirectError(request, 'policy-consent')
  }

  try {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || !process.env.GOOGLE_REDIRECT_URI || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.TOKEN_ENCRYPTION_KEY || !process.env.AUTH_SECRET) {
      return redirectError(request, 'oauth-config')
    }
    const token = await exchangeGoogleCode(code, storedState.verifier)
    const grantedScopes = new Set((token.scope || '').split(/\s+/).filter(Boolean))
    if (!grantedScopes.has(YOUTUBE_READ_SCOPE)) return redirectError(request, 'youtube-scope')
    if (!token.refresh_token) throw new Error('Google did not return offline access. Reconnect and approve the requested access.')
    const [profile, channels] = await Promise.all([
      getGoogleProfile(token.access_token),
      getOwnedYouTubeChannels(token.access_token),
    ])

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const records = channels.map(channel => ({
      owner_google_sub: profile.sub,
      owner_email: profile.email,
      channel_id: channel.id,
      channel_name: channel.title,
      channel_handle: channel.handle,
      thumbnail_url: channel.thumbnailUrl,
      uploads_playlist_id: channel.uploadsPlaylistId,
      subscriber_count: channel.subscriberCount,
      auth_method: 'oauth',
      access_token_ciphertext: encryptToken(token.access_token),
      refresh_token_ciphertext: encryptToken(token.refresh_token!),
      token_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
      connected_at: new Date().toISOString(),
    }))
    const { error } = await supabase.from('connected_channels').upsert(records, { onConflict: 'owner_google_sub,channel_id' })
    if (error) throw new Error(`Could not save the channel connection: ${error.message}`)

    const { error: consentError } = await supabase.from('user_consents').upsert({
      owner_google_sub: profile.sub,
      privacy_policy_version: consent.privacyVersion,
      terms_version: consent.termsVersion,
      accepted_at: new Date(consent.acceptedAt).toISOString(),
    }, { onConflict: 'owner_google_sub' })
    if (consentError) throw new Error(`Could not save policy acceptance: ${consentError.message}`)

    await Promise.all(channels.map(async channel => {
      const { secret, verifyToken } = createWebSubCredentials()
      const { error: credentialError } = await supabase.from('connected_channels').update({
        ...encryptedWebSubCredentials(secret, verifyToken),
        websub_expires_at: null,
        websub_last_attempt_at: new Date().toISOString(),
      }).eq('owner_google_sub', profile.sub).eq('channel_id', channel.id)
      if (credentialError) {
        console.error('Could not save YouTube push notification credentials:', credentialError.message)
        return
      }
      try {
        const subscribed = await subscribeChannel(channel.id, secret, verifyToken)
        if (!subscribed) console.warn(`YouTube push notifications unavailable for ${channel.id}; scheduled polling will be used.`)
      } catch (subscribeError) {
        console.warn(`YouTube push notification setup failed for ${channel.id}; scheduled polling will be used.`, subscribeError)
      }
    }))

    const response = NextResponse.redirect(new URL('/automation?connected=1', request.url))
    setSessionCookie(response, {
      sub: profile.sub,
      email: profile.email,
      name: profile.name || profile.email,
      picture: profile.picture || '',
      exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
      privacyPolicyVersion: consent.privacyVersion,
      termsVersion: consent.termsVersion,
    })
    response.cookies.set(STATE_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth/google', maxAge: 0 })
    response.cookies.set(CONSENT_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth/google', maxAge: 0 })
    return response
  } catch (error) {
    console.error('Google OAuth callback failed:', error)
    if (error instanceof Error && /insufficient authentication scopes/i.test(error.message)) {
      return redirectError(request, 'youtube-scope')
    }
    return redirectError(request, 'oauth-failed')
  }
}
