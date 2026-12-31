import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

export async function DELETE(request: NextRequest, context: { params: { id: string } }) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: clip, error: readError } = await db.from('clip_queue')
    .select('id,status,source_storage_path,clip_storage_path')
    .eq('id', context.params.id)
    .eq('owner_google_sub', session.sub)
    .maybeSingle()
  if (readError) return NextResponse.json({ error: 'Could not read the queued clip.' }, { status: 503 })
  if (!clip) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 })
  if (clip.status === 'processing') return NextResponse.json({ error: 'Wait until processing finishes before deleting this clip.' }, { status: 409 })
  const sourcePath = clip.source_storage_path?.startsWith(`${session.sub}/`) ? clip.source_storage_path : null
  const renderedPath = clip.clip_storage_path?.startsWith(`${session.sub}/`) ? clip.clip_storage_path : null
  if (sourcePath) {
    const { error: storageError } = await db.storage.from('source-media').remove([sourcePath])
    if (storageError) return NextResponse.json({ error: 'Could not remove the uploaded source file. The clip was kept so you can retry.' }, { status: 503 })
  }
  if (renderedPath) {
    const { error: storageError } = await db.storage.from('rendered-clips').remove([renderedPath])
    if (storageError) return NextResponse.json({ error: 'Could not remove the rendered clip. The queue item was kept so you can retry.' }, { status: 503 })
  }
  const { error } = await db.from('clip_queue')
    .delete()
    .eq('id', context.params.id)
    .eq('owner_google_sub', session.sub)
  if (error) return NextResponse.json({ error: 'Could not delete the queued clip.' }, { status: 503 })
  return NextResponse.json({ deleted: true })
}
