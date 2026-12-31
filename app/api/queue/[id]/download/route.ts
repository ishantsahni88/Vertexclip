import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession } from '@/lib/server-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to download this clip.' }, { status: 401 })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: clip, error } = await db.from('clip_queue')
    .select('id,status,clip_storage_path,title')
    .eq('id', params.id)
    .eq('owner_google_sub', session.sub)
    .maybeSingle()
  if (error) return NextResponse.json({ error: 'Could not look up this clip.' }, { status: 503 })
  if (!clip) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 })
  if (clip.status !== 'ready' || !clip.clip_storage_path || !clip.clip_storage_path.startsWith(`${session.sub}/`)) {
    return NextResponse.json({ error: 'This clip is not ready to download.' }, { status: 409 })
  }

  const filename = `${String(clip.title || 'vertexclip').replace(/[^a-z0-9._-]+/gi, '-').slice(0, 80)}.mp4`
  const { data, error: signError } = await db.storage.from('rendered-clips').createSignedUrl(clip.clip_storage_path, 60, { download: filename })
  if (signError || !data?.signedUrl) return NextResponse.json({ error: 'Could not prepare the private clip download.' }, { status: 503 })
  return NextResponse.redirect(data.signedUrl, 302)
}
