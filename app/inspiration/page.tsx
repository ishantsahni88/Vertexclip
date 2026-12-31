'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Video } from '@/types'
import { formatViews } from '@/lib/utils'
import { Lightbulb, AlertTriangle, Eye, ThumbsUp } from 'lucide-react'

export default function InspirationPage() {
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('videos')
      .select('*')
      .eq('license', 'standard')
      .order('view_count', { ascending: false })
      .then(({ data }) => { setVideos(data || []); setLoading(false) })
  }, [])

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="font-display font-extrabold text-2xl text-white flex items-center gap-2">
          <Lightbulb size={22} className="text-amber" /> Inspiration Board
        </h1>
        <p className="text-white/40 text-sm mt-0.5">Study what makes viral content work — for research only</p>
      </div>

      <div className="bg-amber/8 border border-amber/30 rounded-xl p-4 mb-6 flex gap-3">
        <AlertTriangle size={18} className="text-amber mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-amber mb-0.5">Study, Don't Copy</p>
          <p className="text-xs text-white/50">
            These videos are under standard copyright. You cannot clip, download, or re-post them. Use this board to analyze patterns — hooks, pacing, thumbnails, and audio choices — then apply those learnings to your own CC-licensed content.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface border border-white/8 rounded-xl overflow-hidden animate-pulse">
              <div className="aspect-video bg-surface2" />
              <div className="p-3 space-y-2">
                <div className="h-4 bg-surface2 rounded w-3/4" />
                <div className="h-3 bg-surface2 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="text-center py-20 text-white/30">
          <Lightbulb size={40} className="mx-auto mb-4 opacity-30" />
          <p>No inspiration videos yet. Refresh the feed from Discover.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {videos.map(video => (
            <div key={video.id} className="bg-surface border border-amber/15 rounded-xl overflow-hidden">
              <div className="relative aspect-video bg-surface2">
                {video.thumbnail_url ? (
                  <img src={video.thumbnail_url} alt={video.title} className="w-full h-full object-cover opacity-80" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-4xl text-white/10">▶</div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                <div className="absolute top-2 left-2">
                  <span className="bg-amber/20 text-amber text-xs px-2 py-0.5 rounded-full border border-amber/30 font-medium">© Standard</span>
                </div>
              </div>

              <div className="p-3">
                <p className="text-sm font-medium text-white line-clamp-2 mb-1">{video.title}</p>
                <p className="text-xs text-white/50 mb-2">{video.channel_name}</p>

                <div className="flex items-center gap-3 text-xs text-white/40 mb-3">
                  <span className="flex items-center gap-1"><Eye size={11} />{formatViews(video.view_count)}</span>
                  {video.like_count && <span className="flex items-center gap-1"><ThumbsUp size={11} />{formatViews(video.like_count)}</span>}
                </div>

                <p className="text-xs leading-relaxed text-white/35">Study the opening, pacing, and presentation before applying those ideas to your own work.</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
