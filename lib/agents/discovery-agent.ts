/**
 * DISCOVERY AGENT — applies "agent-memory" + "ai-rag-pipeline" skills
 *
 * Maintains persistent memory of which topics, channels, and formats perform
 * best for this account. Uses that memory to bias future video discovery
 * toward high-performing niches (RAG over past performance data).
 */

export interface DiscoveryMemory {
  topPerformingCategories: Array<{ category: string; avgViralityScore: number; clipCount: number }>
  topChannels: Array<{ channelName: string; channelId: string; successRate: number }>
  bestPostingTimes: Array<{ platform: string; hour: number; dayOfWeek: number; engagementRate: number }>
  avoidChannels: string[]  // channels that got DMCA or low engagement despite CC license
  lastUpdated: string
}

export interface DiscoveryContext {
  query?: string
  preferredCategories?: string[]
  minViralityScore?: number
  licenseFilter?: 'cc' | 'standard' | 'all'
  memory?: DiscoveryMemory
}

/**
 * Builds a YouTube search query biased by agent memory.
 * Applies "ai-rag-pipeline" skill: uses past performance as retrieval context
 * to steer the generative search query.
 */
export function buildSmartQuery(context: DiscoveryContext): {
  ccQuery: string
  stdQuery: string
  searchTopics: string[]
} {
  const { memory, preferredCategories = [], query } = context

  // Base topics from user preference
  let topics = preferredCategories.length > 0
    ? preferredCategories
    : ['technology', 'science', 'business', 'health', 'education']

  // AGENT MEMORY: boost topics that historically outperform
  if (memory?.topPerformingCategories?.length) {
    const highPerformers = memory.topPerformingCategories
      .filter(c => c.avgViralityScore >= 70)
      .map(c => c.category.toLowerCase())
    // Deduplicate and put high-performers first
    topics = [...new Set([...highPerformers, ...topics])].slice(0, 5)
  }

  const topicStr = query || topics.join(' OR ')

  return {
    ccQuery: `${topicStr} viral educational`,
    stdQuery: `${topicStr} trending`,
    searchTopics: topics,
  }
}

/**
 * Score a freshly discovered video against agent memory.
 * Returns a 0-100 memory-adjusted score.
 * Applies "agentic-eval" skill: self-scoring loop on predictions.
 */
export function memoryAdjustedScore(
  viralityScore: number,
  channelId: string,
  category: string,
  memory?: DiscoveryMemory
): number {
  if (!memory) return viralityScore

  let adjustment = 0

  // Boost if from a historically successful channel
  const channelHistory = memory.topChannels.find(c => c.channelId === channelId)
  if (channelHistory) {
    adjustment += Math.round((channelHistory.successRate - 0.5) * 20)
  }

  // Boost if in a top-performing category
  const categoryHistory = memory.topPerformingCategories.find(
    c => c.category.toLowerCase() === category?.toLowerCase()
  )
  if (categoryHistory) {
    adjustment += Math.round((categoryHistory.avgViralityScore - 50) / 10)
  }

  // Penalise avoided channels
  if (memory.avoidChannels.includes(channelId)) {
    adjustment -= 30
  }

  return Math.max(0, Math.min(100, viralityScore + adjustment))
}

/**
 * Update agent memory based on a completed clip's performance.
 * Call this after a post is confirmed live and engagement data is available.
 * Implements "agent-memory-systems": short-term (this session) + long-term (Supabase).
 */
export function buildMemoryUpdate(
  memory: DiscoveryMemory,
  update: {
    channelId: string
    channelName: string
    category: string
    viralityScore: number
    wasSuccessful: boolean  // did the clip get posted successfully?
    platform?: string
    postedHour?: number
    postedDayOfWeek?: number
    engagementRate?: number
  }
): Partial<DiscoveryMemory> {
  const {
    channelId, channelName, category, viralityScore,
    wasSuccessful, platform, postedHour, postedDayOfWeek, engagementRate
  } = update

  // Update channel history
  const existingChannel = memory.topChannels.find(c => c.channelId === channelId)
  const updatedChannels = existingChannel
    ? memory.topChannels.map(c => c.channelId === channelId
        ? { ...c, successRate: (c.successRate * 0.8) + (wasSuccessful ? 0.2 : 0) }
        : c
      )
    : [...memory.topChannels, { channelName, channelId, successRate: wasSuccessful ? 1 : 0 }]

  // Update category history
  const existingCat = memory.topPerformingCategories.find(
    c => c.category.toLowerCase() === category?.toLowerCase()
  )
  const updatedCategories = existingCat
    ? memory.topPerformingCategories.map(c =>
        c.category.toLowerCase() === category?.toLowerCase()
          ? {
              ...c,
              avgViralityScore: Math.round((c.avgViralityScore * c.clipCount + viralityScore) / (c.clipCount + 1)),
              clipCount: c.clipCount + 1,
            }
          : c
      )
    : [...memory.topPerformingCategories, { category, avgViralityScore: viralityScore, clipCount: 1 }]

  // Update posting time data
  const updatedTimes =
    platform && postedHour !== undefined && postedDayOfWeek !== undefined && engagementRate !== undefined
      ? (() => {
          const existing = memory.bestPostingTimes.find(
            t => t.platform === platform && t.hour === postedHour && t.dayOfWeek === postedDayOfWeek
          )
          return existing
            ? memory.bestPostingTimes.map(t =>
                t.platform === platform && t.hour === postedHour && t.dayOfWeek === postedDayOfWeek
                  ? { ...t, engagementRate: (t.engagementRate * 0.7) + (engagementRate * 0.3) }
                  : t
              )
            : [...memory.bestPostingTimes, { platform, hour: postedHour, dayOfWeek: postedDayOfWeek, engagementRate }]
        })()
      : memory.bestPostingTimes

  return {
    topChannels: updatedChannels.sort((a, b) => b.successRate - a.successRate).slice(0, 20),
    topPerformingCategories: updatedCategories.sort((a, b) => b.avgViralityScore - a.avgViralityScore).slice(0, 10),
    bestPostingTimes: updatedTimes.sort((a, b) => b.engagementRate - a.engagementRate).slice(0, 30),
    lastUpdated: new Date().toISOString(),
  }
}

/**
 * Default empty memory for new accounts.
 */
export const defaultMemory: DiscoveryMemory = {
  topPerformingCategories: [],
  topChannels: [],
  bestPostingTimes: [],
  avoidChannels: [],
  lastUpdated: new Date().toISOString(),
}
