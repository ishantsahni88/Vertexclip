/**
 * VIRALITY EVAL AGENT — applies "agentic-eval" + "ai-prompt-engineering-safety-review" skills
 *
 * Self-scoring loop that:
 * 1. Predicts virality BEFORE clipping (pre-clip score)
 * 2. Measures actual engagement AFTER posting (post-clip score)
 * 3. Computes prediction accuracy and feeds back into discovery agent memory
 *
 * This closes the feedback loop: predict → act → measure → learn.
 */

export interface ViralityPrediction {
  videoId: string
  preClipScore: number       // raw virality score from YouTube stats
  memoryAdjustedScore: number // discovery-agent boosted score
  predictedEngagementRate: number  // estimated likes/views ratio post-post
  confidenceLevel: 'low' | 'medium' | 'high'
  reasoning: string[]        // why this score was assigned
  riskFlags: string[]        // content flags, copyright edge cases
}

export interface PostPerformance {
  clipId: string
  platform: string
  actualViews: number
  actualLikes: number
  actualShares: number
  actualEngagementRate: number
  postedAt: string
  measuredAt: string
}

export interface EvalResult {
  predictionAccuracy: number  // 0-100, how close pre-clip prediction was
  learningSignal: 'reinforce' | 'correct' | 'neutral'
  delta: number               // actual - predicted engagement rate
  note: string
}

/**
 * Generate a structured virality prediction with reasoning.
 * Applies "agentic-eval" self-critique: the agent explains its score,
 * which makes errors traceable and the memory update meaningful.
 */
export function buildViralityPrediction(params: {
  videoId: string
  title: string
  channelName: string
  category?: string
  viewCount: number
  likeCount: number
  durationSeconds: number
  publishedAt: string
  license: string
  rawViralityScore: number
  memoryAdjustedScore: number
}): ViralityPrediction {
  const {
    videoId, title, viewCount, likeCount, durationSeconds,
    publishedAt, license, rawViralityScore, memoryAdjustedScore, category
  } = params

  const ageMs = Date.now() - new Date(publishedAt).getTime()
  const ageDays = Math.max(ageMs / (1000 * 60 * 60 * 24), 1)
  const likeRatio = likeCount / Math.max(viewCount, 1)

  const reasoning: string[] = []
  const riskFlags: string[] = []

  // Build reasoning chain (the "explainability" from agentic-eval)
  const viewsPerDay = Math.round(viewCount / ageDays)
  reasoning.push(`${(viewCount / 1_000_000).toFixed(1)}M views over ${Math.round(ageDays)} days (${(viewsPerDay / 1000).toFixed(0)}K/day)`)

  if (likeRatio > 0.08) reasoning.push(`Strong like ratio: ${(likeRatio * 100).toFixed(1)}% (benchmark: >5%)`)
  else if (likeRatio < 0.03) reasoning.push(`Weak like ratio: ${(likeRatio * 100).toFixed(1)}% (may indicate controversy)`)

  if (durationSeconds < 180) reasoning.push('Short form (< 3 min) — high clip suitability')
  else if (durationSeconds > 3600) reasoning.push('Long form (> 60 min) — clip selection will be critical')

  if (ageDays < 7) reasoning.push('Trending now — freshness boost')
  else if (ageDays > 90) reasoning.push('Older video — proven evergreen content')

  if (rawViralityScore !== memoryAdjustedScore) {
    const diff = memoryAdjustedScore - rawViralityScore
    reasoning.push(`Memory adjustment: ${diff > 0 ? '+' : ''}${diff} pts from channel/category history`)
  }

  // Risk flags (applies "ai-prompt-engineering-safety-review" — flag edge cases)
  if (license !== 'cc') {
    riskFlags.push('⚠️ Standard copyright — verify CC claim before clipping')
  }
  if (likeRatio < 0.01) {
    riskFlags.push('⚠️ Very low engagement — possible spam or bot-inflated views')
  }
  if (ageDays < 1) {
    riskFlags.push('⚠️ < 24 hours old — virality score may not be stable yet')
  }

  // SAFETY REVIEW: flag categories that commonly trigger platform content policies
  const sensitiveCategories = ['politics', 'religion', 'health', 'medical', 'finance', 'legal']
  if (sensitiveCategories.some(c => category?.toLowerCase().includes(c))) {
    riskFlags.push(`⚠️ Category "${category}" may require platform-specific content labels`)
  }

  // Confidence level based on data quality
  let confidenceLevel: 'low' | 'medium' | 'high' = 'medium'
  if (viewCount > 1_000_000 && ageDays > 3 && ageDays < 60) confidenceLevel = 'high'
  if (viewCount < 100_000 || ageDays < 1) confidenceLevel = 'low'

  // Estimated post engagement rate (benchmark: 3-8% for Shorts/Reels)
  const baseEngagementRate = 0.04  // 4% baseline
  const scoreMultiplier = memoryAdjustedScore / 100
  const predictedEngagementRate = Math.round((baseEngagementRate * (0.5 + scoreMultiplier)) * 1000) / 1000

  return {
    videoId,
    preClipScore: rawViralityScore,
    memoryAdjustedScore,
    predictedEngagementRate,
    confidenceLevel,
    reasoning,
    riskFlags,
  }
}

/**
 * Evaluate prediction accuracy after a post goes live.
 * Applies "agentic-eval" self-critique loop: measure prediction vs reality.
 */
export function evaluatePrediction(
  prediction: ViralityPrediction,
  performance: PostPerformance
): EvalResult {
  const delta = performance.actualEngagementRate - prediction.predictedEngagementRate
  const predictionAccuracy = Math.max(0, Math.min(100,
    100 - Math.round(Math.abs(delta) / prediction.predictedEngagementRate * 100)
  ))

  let learningSignal: EvalResult['learningSignal'] = 'neutral'
  let note = ''

  if (Math.abs(delta) < 0.01) {
    learningSignal = 'neutral'
    note = 'Prediction matched actual performance — model is well-calibrated'
  } else if (delta > 0.02) {
    learningSignal = 'reinforce'
    note = `Outperformed by ${(delta * 100).toFixed(1)}% — boost this channel/category in memory`
  } else if (delta < -0.02) {
    learningSignal = 'correct'
    note = `Underperformed by ${(Math.abs(delta) * 100).toFixed(1)}% — reduce weight for this channel/category`
  }

  return { predictionAccuracy, learningSignal, delta, note }
}

/**
 * Build the structured prompt for an LLM-powered virality assessment.
 * For when you want to pass the video to Claude/GPT for a richer analysis
 * beyond the rule-based score above.
 */
export function buildViralityPrompt(params: {
  title: string
  channelName: string
  category?: string
  viewCount: number
  likeCount: number
  durationSeconds: number
  publishedAt: string
}): string {
  const { title, channelName, category, viewCount, likeCount, durationSeconds, publishedAt } = params
  const ageDays = Math.round((Date.now() - new Date(publishedAt).getTime()) / 86400000)

  return `You are a viral content analyst. Evaluate this YouTube video's short-form clip potential.

## Video Stats
- Title: "${title}"
- Channel: ${channelName}
- Category: ${category || 'Unknown'}
- Views: ${(viewCount / 1_000_000).toFixed(1)}M in ${ageDays} days
- Like ratio: ${((likeCount / Math.max(viewCount, 1)) * 100).toFixed(1)}%
- Duration: ${Math.round(durationSeconds / 60)} minutes

## Evaluate On
1. Hook potential: Is there a 15-30s moment that would stop the scroll?
2. Clip-ability: Can a value-packed segment stand alone without full context?
3. Platform fit: TikTok / Reels / Shorts compatibility
4. Audience clarity: Who specifically would share this?
5. Risk level: Any content policy concerns?

## Output Format (JSON only)
{
  "hookScore": <0-100>,
  "clipabilityScore": <0-100>,
  "platformFitScore": <0-100>,
  "audienceClarity": "<one sentence>",
  "bestClipWindow": "<e.g. '2:15-2:45 — the core insight'>",
  "riskLevel": "low" | "medium" | "high",
  "riskNote": "<brief explanation if medium/high>",
  "overallRecommendation": "clip" | "skip" | "study_only"
}

Respond with JSON only:`
}
