'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Video } from '@/types'
import VideoCard from '@/components/VideoCard'
import { Star, Shield } from 'lucide-react'

export default function CCLicensedPage() {
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('videos')
      .select('*')
      .eq('license', 'cc')
      .order('view_count', { ascending: false })
      .then(({ data }) => { setVideos(data || []); setLoading(false) })
  }, [])

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="font-display font-extrabold text-2xl text-white flex items-center gap-2">
          <Star size={22} className="text-mint" /> CC Licensed
        </h1>
        <p className="text-white/40 text-sm mt-0.5">Videos whose YouTube metadata reports a Creative Commons license</p>
      </div>

      <div className="bg-mint/8 border border-mint/20 rounded-xl p-4 mb-6 flex gap-3">
        <Shield size={18} className="text-mint mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-mint mb-0.5">Review rights before clipping</p>
          <p className="text-xs text-white/50">
            A Creative Commons label does not necessarily clear every element in a video, including music. Review the original license and rights for the source file you upload, then follow the license terms and include attribution where required.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6 text-center">
        {[
          { label: 'CC Videos', value: videos.length },
          { label: 'Clippable', value: videos.length },
        ].map(({ label, value }) => (
          <div key={label} className="bg-surface border border-white/8 rounded-xl p-4">
            <p className="text-xs text-white/40 mb-1">{label}</p>
            <p className="font-display font-bold text-2xl text-mint">{value}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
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
          <Star size={40} className="mx-auto mb-4 opacity-30" />
          <p>No CC licensed videos yet. Refresh the feed from Discover.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {videos.map(v => <VideoCard key={v.id} video={v} />)}
        </div>
      )}
    </div>
  )
}
