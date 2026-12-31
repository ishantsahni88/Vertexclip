import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatViews(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toString()
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function viralityColor(score: number): string {
  if (score >= 80) return 'text-success bg-success/10'
  if (score >= 60) return 'text-mint bg-mint/10'
  if (score >= 40) return 'text-amber bg-amber/10'
  return 'text-white/50 bg-white/5'
}

export function statusColor(status: string): string {
  switch (status) {
    case 'posted': return 'text-success bg-success/10'
    case 'ready': return 'text-mint bg-mint/10'
    case 'processing': return 'text-amber bg-amber/10'
    case 'failed': return 'text-danger bg-danger/10'
    default: return 'text-white/50 bg-white/5'
  }
}

export function platformIcon(platform: string): string {
  switch (platform) {
    case 'tiktok': return '🎵'
    case 'instagram': return '📸'
    case 'youtube_shorts': return '▶️'
    case 'facebook': return 'f'
    default: return '📱'
  }
}
