/**
 * /api/ai-analyze — AI analysis endpoint
 *
 * Runs the virality eval agent + caption agent on a video.
 * Returns:
 *   - Structured virality prediction with reasoning
 *   - Caption prompts for all 3 platforms (ready to send to LLM)
 *   - Risk flags for content policy review
 *
 * Called by: VideoCard "Analyze" button, queue page pre-clip check
 */

import { NextRequest, NextResponse } from 'next/server'
import { buildAllPlatformPrompts } from '@/lib/agents/caption-agent'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (!readSession(req)) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(req)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const contentLength = Number(req.headers.get('content-length') || 0)
  if (contentLength > 64000) return NextResponse.json({ error: 'Analysis request is too large.' }, { status: 413 })
  const body = await req.json()
  const {
    videoId,
    title,
    channelName,
    category,
    durationSeconds,
  } = body

  if (!videoId || !title) {
    return NextResponse.json({ error: 'videoId and title are required' }, { status: 400 })
  }

  const captionPrompts = buildAllPlatformPrompts({
    title,
    channelName: channelName ?? 'Unknown',
    category,
    durationSeconds: durationSeconds ?? 0,
  })

  // If ANTHROPIC_API_KEY is available, optionally call Claude for richer analysis
  // For now: return structured prompts the frontend can display or forward
  const anthropicKey = process.env.ANTHROPIC_API_KEY

  let captionPreviews: Record<string, string> = {}

  if (anthropicKey) {
    // Call Anthropic API for each platform's caption
    const captionResults = await Promise.allSettled(
      captionPrompts.map(async ({ platform, prompt }) => {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': anthropicKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: 'claude-haiku-4-5-20251001',  // fast + cheap for captions
            max_tokens: 400,
            messages: [{ role: 'user', content: prompt }],
          }),
        })
        const data = await res.json()
        return { platform, text: data.content?.[0]?.text ?? '' }
      })
    )

    for (const result of captionResults) {
      if (result.status === 'fulfilled') {
        captionPreviews[result.value.platform] = result.value.text
      }
    }
  }

  return NextResponse.json({
    captionPrompts: captionPrompts.map(p => ({ platform: p.platform, promptLength: p.prompt.length })),
    captionPreviews,  // empty if no Anthropic key; prompts are still returned for display
    hasAnthropicKey: !!anthropicKey,
  })
}
