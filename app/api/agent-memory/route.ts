/**
 * /api/agent-memory — Persistent agent memory CRUD
 *
 * Applies "agent-memory" + "agent-memory-systems" skills:
 * - GET: Load discovery agent memory from Supabase (account-level)
 * - POST: Update memory after a post completes
 * - DELETE: Reset memory (fresh start)
 *
 * Memory is stored in Supabase as a JSON blob in the `agent_memory` table.
 * Falls back to defaultMemory if no record exists yet.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { defaultMemory, buildMemoryUpdate, DiscoveryMemory } from '@/lib/agents/discovery-agent'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

// Session verification uses Node's crypto APIs to validate the signed cookie.
export const runtime = 'nodejs'

function getServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

// GET /api/agent-memory — load current memory
export async function GET(req: NextRequest) {
  const session = readSession(req)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  const supabase = getServiceClient()

  const { data, error } = await supabase
    .from('agent_memory')
    .select('memory_data')
    .eq('owner_google_sub', session.sub)
    .eq('memory_key', 'discovery_agent')
    .single()

  if (error || !data) {
    // No memory yet — return defaults
    return NextResponse.json({ memory: defaultMemory, isNew: true })
  }

  return NextResponse.json({ memory: data.memory_data as DiscoveryMemory, isNew: false })
}

// POST /api/agent-memory — update memory after a clip completes
export async function POST(req: NextRequest) {
  const session = readSession(req)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(req)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const body = await req.json()
  const { clipResult } = body  // { channelId, channelName, category, viralityScore, wasSuccessful, ... }

  if (!clipResult) {
    return NextResponse.json({ error: 'clipResult required' }, { status: 400 })
  }

  const supabase = getServiceClient()

  // Load existing memory
  const { data: existing } = await supabase
    .from('agent_memory')
    .select('memory_data')
    .eq('owner_google_sub', session.sub)
    .eq('memory_key', 'discovery_agent')
    .single()

  const currentMemory: DiscoveryMemory = (existing?.memory_data as DiscoveryMemory) ?? defaultMemory

  // Apply update
  const updatedFields = buildMemoryUpdate(currentMemory, clipResult)
  const newMemory: DiscoveryMemory = { ...currentMemory, ...updatedFields }

  // Upsert to Supabase
  const { error: upsertError } = await supabase
    .from('agent_memory')
    .upsert({
      owner_google_sub: session.sub,
      memory_key: 'discovery_agent',
      memory_data: newMemory,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_google_sub,memory_key' })

  if (upsertError) {
    return NextResponse.json({ error: 'Failed to save memory' }, { status: 500 })
  }

  return NextResponse.json({ memory: newMemory, updated: true })
}

// DELETE /api/agent-memory — reset to defaults
export async function DELETE(req: NextRequest) {
  const session = readSession(req)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(req)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const supabase = getServiceClient()

  await supabase
    .from('agent_memory')
    .delete()
    .eq('owner_google_sub', session.sub)
    .eq('memory_key', 'discovery_agent')

  return NextResponse.json({ memory: defaultMemory, reset: true })
}
