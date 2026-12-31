import { createHmac, timingSafeEqual } from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from '@/lib/policy'

export type AppSession = { sub: string; email: string; name: string; picture: string; exp: number; privacyPolicyVersion: string; termsVersion: string }
export const SESSION_COOKIE = 'vertexclip_session'

function authSecret() {
  const value = process.env.AUTH_SECRET
  if (!value || value.length < 32) throw new Error('AUTH_SECRET must contain at least 32 characters.')
  return value
}

function signature(value: string) {
  return createHmac('sha256', authSecret()).update(value).digest('base64url')
}

export function signValue(value: unknown) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${payload}.${signature(payload)}`
}

export function verifyValue<T>(value: string | undefined): T | null {
  if (!value) return null
  const [payload, supplied] = value.split('.')
  if (!payload || !supplied) return null
  const expected = Buffer.from(signature(payload))
  const actual = Buffer.from(supplied)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T } catch { return null }
}

export function encodeSession(session: AppSession) {
  return signValue(session)
}

export function readSession(request: NextRequest): AppSession | null {
  const cookie = request.cookies.get(SESSION_COOKIE)?.value
  if (!cookie) return null
  try {
    const session = verifyValue<AppSession>(cookie)
    if (!session || !session.sub || !session.email || session.exp <= Math.floor(Date.now() / 1000) || session.privacyPolicyVersion !== PRIVACY_POLICY_VERSION || session.termsVersion !== TERMS_VERSION) return null
    return session
  } catch {
    return null
  }
}

export function setSessionCookie(response: NextResponse, session: AppSession) {
  response.cookies.set(SESSION_COOKIE, encodeSession(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: Math.max(0, session.exp - Math.floor(Date.now() / 1000)),
  })
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 })
}

export function requireSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  const expected = process.env.APP_URL || request.nextUrl.origin
  if (!origin) return true
  try { return new URL(origin).origin === new URL(expected).origin } catch { return false }
}
