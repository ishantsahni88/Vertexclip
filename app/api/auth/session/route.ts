import { NextRequest, NextResponse } from 'next/server'
import { clearSessionCookie, readSession, requireSameOrigin } from '@/lib/server-auth'

export async function GET(request: NextRequest) {
  const session = readSession(request)
  return NextResponse.json({ authenticated: !!session, user: session ? { email: session.email, name: session.name, picture: session.picture } : null })
}

export async function DELETE(request: NextRequest) {
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const response = NextResponse.json({ signedOut: true })
  clearSessionCookie(response)
  return response
}
