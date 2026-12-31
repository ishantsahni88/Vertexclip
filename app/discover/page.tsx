'use client'
import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { Video } from '@/types'
import VideoCard from '@/components/VideoCard'
import { Film, RefreshCw } from 'lucide-react'

const CATEGORIES = ['All', 'Science', 'Technology', 'Business', 'Health', 'Gaming', 'Travel', 'Fitness', 'Food', 'Entertainment']

export default function DiscoverPage() {
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [license, setLicense] = useState<'all' | 'cc' | 'standard'>('all')
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState<'views' | 'recent'>('views')
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null)
  const [ownedChannelIds, setOwnedChannelIds] = useState<string[]>([])

  useEffect(() => {
    fetch('/api/channels', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => setOwnedChannelIds((data?.channels || []).filter((channel: { authMethod?: string }) => channel.authMethod === 'oauth').map((channel: { id: string }) => channel.id)))
      .catch(() => setOwnedChannelIds([]))
  }, [])

  const fetchVideos = useCallback(async () => {
    setLoading(true)
    let query = supabase.from('videos').select('*')
    if (license !== 'all') query = query.eq('license', license)
    if (category !== 'All') query = query.eq('category', category)
    if (sort === 'views') query = query.order('view_count', { ascending: false })
    else query = query.order('published_at', { ascending: false })

    const { data } = await query.limit(50)
    setVideos(data || [])
    setLoading(false)
  }, [license, category, sort])

  useEffect(() => { fetchVideos() }, [fetchVideos])

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      const res = await fetch('/api/fetch-videos', { method: 'POST' })
      const data = await res.json()
      if (data.error) {
        alert(data.error)
      } else {
        setLastRefreshed(new Date().toLocaleTimeString())
        await fetchVideos()
      }
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-white">Discover YouTube videos</h1>
          <p className="text-white/40 text-sm mt-0.5">
            {lastRefreshed ? `Last refreshed: ${lastRefreshed}` : 'Search current public video metadata from YouTube'}
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 bg-mint text-bg font-bold text-sm px-4 py-2 rounded-xl hover:bg-mint/90 transition-all disabled:opacity-60"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Refreshing...' : 'Refresh Feed'}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="flex bg-surface rounded-lg border border-white/8 overflow-hidden">
          {(['all', 'cc', 'standard'] as const).map(l => (
            <button
              key={l}
              onClick={() => setLicense(l)}
              className={`px-3 py-2 text-xs font-medium transition-all ${license === l ? 'bg-mint/15 text-mint' : 'text-white/50 hover:text-white'}`}
            >
              {l === 'all' ? 'All' : l === 'cc' ? 'CC Only' : 'Standard'}
            </button>
          ))}
        </div>

        <select
          value={category}
          onChange={e => setCategory(e.target.value)}
          className="bg-surface border border-white/8 rounded-lg px-3 py-2 text-xs text-white/70 focus:outline-none focus:border-mint/40"
        >
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select
          value={sort}
          onChange={e => setSort(e.target.value as typeof sort)}
          className="bg-surface border border-white/8 rounded-lg px-3 py-2 text-xs text-white/70 focus:outline-none focus:border-mint/40"
        >
          <option value="views">Sort: Views</option>
          <option value="recent">Sort: Recent</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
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
          <Film size={40} className="mx-auto mb-4 opacity-30" />
          <p className="font-display font-bold text-lg mb-2">No videos yet</p>
          <p className="text-sm">Click "Refresh Feed" to pull live videos from YouTube</p>
          <p className="text-xs mt-1 text-white/20">(Requires YOUTUBE_API_KEY in .env)</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {videos.map(v => <VideoCard key={v.id} video={v} canClip={v.license === 'cc' || ownedChannelIds.includes(v.channel_id)} />)}
        </div>
      )}
    </div>
  )
}
