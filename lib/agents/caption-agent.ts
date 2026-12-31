/**
 * CAPTION AGENT — applies "ai-prompt-engineering" + "anthropic-prompt-engineer" skills
 *
 * Generates platform-optimised captions, hashtags, and CTAs for each clip.
 * Uses structured prompts with role definition, context injection, output schema,
 * and safety constraints — the core of the Anthropic prompt engineering framework.
 */

export interface VideoContext {
  title: string
  channelName: string
  category?: string
  durationSeconds: number
  clipStartTime?: number
  clipEndTime?: number
}

export interface CaptionResult {
  platform: 'tiktok' | 'instagram' | 'youtube_shorts' | 'facebook'
  caption: string
  hashtags: string[]
  cta: string
  attribution: string  // CC license attribution (required by law)
}

// Platform-specific constraints — prompt engineering "rules" layer
const PLATFORM_RULES = {
  tiktok: {
    maxCaptionChars: 150,
    maxHashtags: 10,
    tone: 'casual, energetic, Gen Z friendly',
    ctaStyle: 'follow for more, duet this, comment your thoughts',
    hashtagMix: '50% niche + 30% trending + 20% branded',
  },
  instagram: {
    maxCaptionChars: 300,
    maxHashtags: 15,
    tone: 'aspirational, professional, story-driven',
    ctaStyle: 'save this, share with someone who needs this, link in bio',
    hashtagMix: '40% niche + 40% mid-range + 20% broad',
  },
  youtube_shorts: {
    maxCaptionChars: 100,
    maxHashtags: 5,
    tone: 'educational, clear, search-optimised',
    ctaStyle: 'subscribe for more, watch full video, comment below',
    hashtagMix: '60% SEO keywords + 40% topic tags',
  },
  facebook: {
    maxCaptionChars: 250,
    maxHashtags: 8,
    tone: 'clear, conversational, community-minded',
    ctaStyle: 'share this, tell us what you think, follow for more',
    hashtagMix: 'topic-specific and community tags',
  },
}

/**
 * Build a structured prompt for caption generation.
 * Applies "anthropic-prompt-engineer" skill:
 * - Clear role definition
 * - Explicit output format (JSON schema)
 * - Platform rules injected as constraints
 * - CC attribution rule baked in
 * - Self-critique step (the agent checks its own output)
 */
export function buildCaptionPrompt(
  video: VideoContext,
  platform: 'tiktok' | 'instagram' | 'youtube_shorts' | 'facebook'
): string {
  const rules = PLATFORM_RULES[platform]
  const clipRange = video.clipStartTime !== undefined && video.clipEndTime !== undefined
    ? `${video.clipStartTime}s–${video.clipEndTime}s clip`
    : 'clip'

  return `You are a viral social media content writer specialising in ${platform} repurposed clips.

## Video Context
- Title: "${video.title}"
- Creator: ${video.channelName}
- Category: ${video.category || 'General'}
- This is a ${clipRange} from a ${Math.round(video.durationSeconds / 60)}-minute video

## Platform Rules for ${platform.toUpperCase()}
- Max caption length: ${rules.maxCaptionChars} characters
- Max hashtags: ${rules.maxHashtags}
- Tone: ${rules.tone}
- CTA style: ${rules.ctaStyle}
- Hashtag mix: ${rules.hashtagMix}

## Hard Requirements
1. Caption MUST be under ${rules.maxCaptionChars} characters
2. Attribution line (required by Creative Commons license): "Original by @${video.channelName}"
3. Do NOT make false claims about the content
4. Do NOT use clickbait that misrepresents the clip

## Output Format (JSON only, no extra text)
{
  "caption": "<hook line>\\n\\n<1-2 sentence body>\\n\\n<CTA>",
  "hashtags": ["<tag1>", "<tag2>", ...],
  "cta": "<call to action text>",
  "attribution": "Original by @${video.channelName} • CC License"
}

## Self-Check Before Responding
1. Is the caption under ${rules.maxCaptionChars} chars? If not, trim it.
2. Are there ${rules.maxHashtags} or fewer hashtags? If not, cut the weakest.
3. Does the attribution line appear? If not, add it.

Write the JSON now:`
}

/**
 * Parse and validate the LLM's JSON response.
 * Applies "agentic-eval" skill: validates output against known schema,
 * falls back to a safe template if parsing fails.
 */
export function parseCaptionResponse(
  raw: string,
  video: VideoContext,
  platform: 'tiktok' | 'instagram' | 'youtube_shorts'
): CaptionResult {
  try {
    // Extract JSON if wrapped in markdown code fences
    const jsonMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/) || raw.match(/(\{[\s\S]*\})/)
    const jsonStr = jsonMatch ? jsonMatch[1] : raw
    const parsed = JSON.parse(jsonStr.trim())

    const rules = PLATFORM_RULES[platform]

    // Enforce hard constraints
    let caption = parsed.caption || ''
    if (caption.length > rules.maxCaptionChars) {
      caption = caption.substring(0, rules.maxCaptionChars - 3) + '...'
    }

    let hashtags: string[] = parsed.hashtags || []
    if (hashtags.length > rules.maxHashtags) {
      hashtags = hashtags.slice(0, rules.maxHashtags)
    }
    // Ensure hashtags have # prefix
    hashtags = hashtags.map((h: string) => h.startsWith('#') ? h : `#${h}`)

    return {
      platform,
      caption,
      hashtags,
      cta: parsed.cta || 'Follow for more',
      attribution: `Original by @${video.channelName} • CC License`,
    }
  } catch {
    // Fallback template — safe default when LLM output is unparseable
    return buildFallbackCaption(video, platform)
  }
}

function buildFallbackCaption(
  video: VideoContext,
  platform: 'tiktok' | 'instagram' | 'youtube_shorts'
): CaptionResult {
  const categoryTags: Record<string, string[]> = {
    Technology: ['#tech', '#ai', '#innovation', '#futuretech'],
    Science: ['#science', '#learning', '#facts', '#education'],
    Business: ['#business', '#entrepreneur', '#success', '#mindset'],
    Health: ['#health', '#wellness', '#fitness', '#selfcare'],
    Travel: ['#travel', '#explore', '#wanderlust', '#adventure'],
  }

  const tags = categoryTags[video.category || ''] || ['#viral', '#trending', '#mustwatch']

  return {
    platform,
    caption: `${video.title}`,
    hashtags: [...tags, '#shorts', '#trending'].slice(0, PLATFORM_RULES[platform].maxHashtags),
    cta: 'Follow for more',
    attribution: `Original by @${video.channelName} • CC License`,
  }
}

/**
 * Generate captions for all 3 platforms at once.
 * Returns an array of prompts ready to send to an LLM endpoint.
 * Applies "multi-agent-patterns" skill: fan out to parallel tasks.
 */
export function buildAllPlatformPrompts(video: VideoContext): Array<{
  platform: 'tiktok' | 'instagram' | 'youtube_shorts' | 'facebook'
  prompt: string
}> {
  return (['tiktok', 'instagram', 'youtube_shorts', 'facebook'] as const).map(platform => ({
    platform,
    prompt: buildCaptionPrompt(video, platform),
  }))
}
