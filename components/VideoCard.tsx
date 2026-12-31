'use client'
import { useState } from 'react'
import { Video } from '@/types'
import { formatViews, formatDuration } from '@/lib/utils'
import { Plus, Eye, ThumbsUp, Clock } from 'lucide-react'
import ClipModal from './ClipModal'

export default function VideoCard({ video, showAddToQueue = true, canClip = video.license === 'cc' }: { video: Video; showAddToQueue?: boolean; canClip?: boolean }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <div
        className="bg-surface rounded-xl border border-white/8 overflow-hidden hover:border-white/20 transition-all cursor-pointer group"
        onClick={() => setOpen(true)}
      >
        <div className="relative aspect-video bg-surface2">
          {video.thumbnail_url ? (
            <img
              src={video.thumbnail_url}
              alt={video.title}
              className="w-full h-full object-cover"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white/20 text-4xl">▶</div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
          <div className="absolute bottom-2 right-2 flex gap-1.5">
            {video.license === 'cc' && (
              <span className="bg-mint/20 text-mint text-xs px-2 py-0.5 rounded-full font-medium border border-mint/30">
                {video.cc_license_type || 'CC'}
              </span>
            )}
            {video.duration_seconds && (
              <span className="bg-black/60 text-white/80 text-xs px-2 py-0.5 rounded-full">
                {formatDuration(video.duration_seconds)}
              </span>
            )}
          </div>
        </div>

        <div className="p-3">
          <p className="text-sm font-medium text-white leading-snug line-clamp-2 mb-1.5">{video.title}</p>
          <p className="text-xs text-white/50 mb-2">{video.channel_name}</p>
          <div className="flex items-center gap-3 text-xs text-white/40">
            <span className="flex items-center gap-1"><Eye size={11} />{formatViews(video.view_count)}</span>
            {video.like_count && <span className="flex items-center gap-1"><ThumbsUp size={11} />{formatViews(video.like_count)}</span>}
          </div>
          {showAddToQueue && canClip && (
            <button
              onClick={(e) => { e.stopPropagation(); setOpen(true) }}
              className="mt-3 w-full flex items-center justify-center gap-1.5 text-xs bg-mint/10 hover:bg-mint/20 text-mint border border-mint/20 hover:border-mint/40 py-2 rounded-lg transition-all font-medium"
            >
              <Plus size={12} /> Add to Queue
            </button>
          )}
        </div>
      </div>

      <ClipModal video={video} open={open} onClose={() => setOpen(false)} canClip={canClip} />
    </>
  )
}
