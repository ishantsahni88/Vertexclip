import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServiceClient } from '@/lib/supabase'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_FILE_BYTES = 500 * 1024 * 1024
const ALLOWED_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm'])

function configured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

export async function POST(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  if (!configured()) return NextResponse.json({ error: 'Private source storage is not configured.' }, { status: 503 })

  let body: { fileName?: string; contentType?: string; size?: number }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Send source file details.' }, { status: 400 }) }
  const contentType = String(body.contentType || '').toLowerCase()
  const size = Number(body.size)
  if (!ALLOWED_TYPES.has(contentType)) return NextResponse.json({ error: 'Upload an MP4, MOV, or WebM source video.' }, { status: 400 })
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_BYTES) return NextResponse.json({ error: 'Source files must be smaller than 500 MB.' }, { status: 413 })

  const extension = contentType === 'video/quicktime' ? 'mov' : contentType === 'video/webm' ? 'webm' : 'mp4'
  const path = `${session.sub}/${randomUUID()}.${extension}`
  const { data, error } = await getServiceClient().storage.from('source-media').createSignedUploadUrl(path, { upsert: false })
  if (error || !data?.token) return NextResponse.json({ error: 'Could not prepare a private upload. Check the source-media bucket setup.' }, { status: 503 })
  return NextResponse.json({ path, token: data.token, maxBytes: MAX_FILE_BYTES })
}

export async function DELETE(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  if (!configured()) return NextResponse.json({ error: 'Private source storage is not configured.' }, { status: 503 })
  let body: { path?: string }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Send a source path.' }, { status: 400 }) }
  if (!body.path || !body.path.startsWith(`${session.sub}/`)) return NextResponse.json({ error: 'Source path is invalid.' }, { status: 403 })
  const { error } = await getServiceClient().storage.from('source-media').remove([body.path])
  if (error) return NextResponse.json({ error: 'Could not remove the uploaded source.' }, { status: 503 })
  return NextResponse.json({ removed: true })
}
