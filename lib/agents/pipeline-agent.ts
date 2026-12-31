/**
 * PIPELINE AGENT — applies "ai-agent-workflow" + "multi-agent-orchestration" skills
 *
 * Implements a durable, resumable clip-to-post pipeline with:
 * - Defined state machine (pending → queued → clipping → captioning → ready → posting → posted)
 * - Checkpointing at each stage (status persisted to Supabase)
 * - Sub-agent delegation (discovery → clipping → captioning → posting)
 * - Error recovery with automatic retry logic
 *
 * Architecture: Supervisor pattern (this agent) + specialist sub-agents
 */

export type PipelineStage =
  | 'pending'
  | 'queued'
  | 'clipping'
  | 'captioning'
  | 'caption_ready'
  | 'posting'
  | 'posted'
  | 'failed'
  | 'skipped'  // non-CC video blocked from pipeline

export interface PipelineState {
  clipId: string
  videoId: string
  videoTitle: string
  channelName: string
  youtubeId: string
  license: string
  stage: PipelineStage
  platforms: string[]
  clipStartTime?: number
  clipEndTime?: number
  clipStoragePath?: string
  captions?: Record<string, {  // keyed by platform
    caption: string
    hashtags: string[]
    cta: string
    attribution: string
  }>
  error?: string
  attempts: number
  maxAttempts: number
  createdAt: string
  updatedAt: string
  completedAt?: string
}

// Stage transition rules — "ai-agent-workflow" durable execution graph
export const STAGE_TRANSITIONS: Record<PipelineStage, PipelineStage[]> = {
  pending:        ['queued', 'skipped'],
  queued:         ['clipping', 'failed'],
  clipping:       ['captioning', 'failed'],
  captioning:     ['caption_ready', 'failed'],
  caption_ready:  ['posting', 'failed'],
  posting:        ['posted', 'failed'],
  posted:         [],  // terminal
  failed:         ['queued'],  // retryable
  skipped:        [],  // terminal
}

/**
 * Check if a stage transition is valid.
 */
export function canTransition(from: PipelineStage, to: PipelineStage): boolean {
  return STAGE_TRANSITIONS[from]?.includes(to) ?? false
}

/**
 * Determine what work a pipeline state needs next.
 * The supervisor agent calls this to decide which sub-agent to invoke.
 * Applies "multi-agent-orchestration": task delegation based on current state.
 */
export function getNextAction(state: PipelineState): {
  action: 'skip' | 'clip' | 'caption' | 'post' | 'retry' | 'done' | 'wait'
  reason: string
} {
  // Hard stop: non-CC video
  if (state.license !== 'cc') {
    return { action: 'skip', reason: 'Standard copyright — cannot clip without permission' }
  }

  switch (state.stage) {
    case 'pending':
    case 'queued':
      return { action: 'clip', reason: 'Video queued — start clip extraction' }

    case 'clipping':
      if (state.attempts >= state.maxAttempts) {
        return { action: 'skip', reason: `Max clip attempts (${state.maxAttempts}) reached` }
      }
      return { action: 'wait', reason: 'Clip extraction in progress' }

    case 'captioning':
      return { action: 'wait', reason: 'Caption generation in progress' }

    case 'caption_ready':
      if (!state.captions || Object.keys(state.captions).length === 0) {
        return { action: 'caption', reason: 'No captions yet — generate them' }
      }
      return { action: 'post', reason: 'Captions ready — proceed to posting' }

    case 'failed':
      if (state.attempts < state.maxAttempts) {
        return { action: 'retry', reason: `Attempt ${state.attempts}/${state.maxAttempts} — retry eligible` }
      }
      return { action: 'skip', reason: 'Max attempts reached — giving up' }

    case 'posting':
      return { action: 'wait', reason: 'Post submission in progress' }

    case 'posted':
    case 'skipped':
      return { action: 'done', reason: `Pipeline complete: ${state.stage}` }

    default:
      return { action: 'wait', reason: 'Unknown state' }
  }
}

/**
 * Build a resumable pipeline checkpoint payload for Supabase.
 * Applies "ai-agent-workflow" skill: checkpointing for durable execution.
 */
export function buildCheckpoint(
  clipId: string,
  stage: PipelineStage,
  updates: Partial<PipelineState>
): Record<string, unknown> {
  return {
    id: clipId,
    status: stage,
    ...updates.clipStoragePath && { clip_storage_path: updates.clipStoragePath },
    ...updates.captions && { captions: JSON.stringify(updates.captions) },
    ...updates.error && { error_message: updates.error },
    attempts: (updates.attempts ?? 0),
    updated_at: new Date().toISOString(),
    ...stage === 'posted' && { completed_at: new Date().toISOString() },
  }
}

/**
 * Retry budget calculator — exponential back-off timing.
 * Applies "ai-agent-workflow" resilience patterns.
 */
export function retryDelayMs(attempt: number): number {
  return Math.min(1000 * Math.pow(2, attempt), 30000)  // cap at 30s
}

/**
 * Orchestrator status summary for the queue UI.
 * Returns a human-readable progress description for each pipeline stage.
 */
export function stageBadge(stage: PipelineStage): {
  label: string
  color: string
  isTerminal: boolean
  isActive: boolean
} {
  const map: Record<PipelineStage, { label: string; color: string; isTerminal: boolean; isActive: boolean }> = {
    pending:       { label: 'Pending',       color: 'text-white/50 bg-white/5',    isTerminal: false, isActive: false },
    queued:        { label: 'Queued',         color: 'text-amber bg-amber/10',      isTerminal: false, isActive: false },
    clipping:      { label: 'Clipping…',      color: 'text-violet bg-violet/10',    isTerminal: false, isActive: true  },
    captioning:    { label: 'Captioning…',    color: 'text-violet bg-violet/10',    isTerminal: false, isActive: true  },
    caption_ready: { label: 'Ready to Post',  color: 'text-mint bg-mint/10',        isTerminal: false, isActive: false },
    posting:       { label: 'Posting…',       color: 'text-amber bg-amber/10',      isTerminal: false, isActive: true  },
    posted:        { label: 'Posted',         color: 'text-success bg-success/10',  isTerminal: true,  isActive: false },
    failed:        { label: 'Failed',         color: 'text-danger bg-danger/10',    isTerminal: false, isActive: false },
    skipped:       { label: 'Skipped',        color: 'text-white/30 bg-white/5',    isTerminal: true,  isActive: false },
  }
  return map[stage] ?? { label: stage, color: 'text-white/50 bg-white/5', isTerminal: false, isActive: false }
}
