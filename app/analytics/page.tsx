'use client'

import { useEffect, useState } from 'react'
import { formatViews, platformIcon } from '@/lib/utils'
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { BarChart2, TrendingUp, Eye, Film, AlertCircle } from 'lucide-react'

type AnalyticsData = {
  summary: { totalPosted: number; totalViews: number; bestPlatform: string | null; averageViews: number }
  platformTotals: Array<{ platform: string; clips: number; views: number }>
  daily: Array<{ day: string; tiktok: number; instagram: number; youtube_shorts: number; facebook: number }>
  posts: Array<{ id: string; platform: string; status: string; posted_at: string | null; views: number; likes: number; error_message: string | null }>
  whopEarnings: number | null
}

const LABEL: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube_shorts: 'YouTube Shorts', facebook: 'Facebook Reels' }

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/analytics', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not load analytics.')
        setData(result)
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Could not load analytics.'))
      .finally(() => setLoading(false))
  }, [])

  const summary = data?.summary || { totalPosted: 0, totalViews: 0, bestPlatform: null, averageViews: 0 }
  const cards = [
    { label: 'Total Posted', value: summary.totalPosted.toLocaleString(), icon: Film, color: 'text-mint' },
    { label: 'Total Views', value: formatViews(summary.totalViews), icon: Eye, color: 'text-violet' },
    { label: 'Best Platform', value: summary.bestPlatform ? LABEL[summary.bestPlatform] || summary.bestPlatform : '—', icon: TrendingUp, color: 'text-success' },
    { label: 'Avg Views / Post', value: formatViews(summary.averageViews), icon: BarChart2, color: 'text-amber' },
  ]

  return (
    <div className="p-6">
      <div className="mb-6"><h1 className="font-display font-extrabold text-2xl text-white flex items-center gap-2"><BarChart2 size={22} className="text-violet" /> Analytics</h1><p className="text-white/40 text-sm mt-1">Confirmed post results from connected platforms</p></div>
      {error && <div role="alert" className="mb-4 rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 flex gap-2 text-sm text-rose-200"><AlertCircle size={15} className="shrink-0 mt-0.5" />{error}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {cards.map(({ label, value, icon: Icon, color }) => <div key={label} className="bg-surface border border-white/8 rounded-xl p-4"><div className="flex items-center gap-2 text-white/40 text-xs mb-2"><Icon size={12} />{label}</div><p className={`font-display font-bold text-2xl ${color}`}>{loading ? '—' : value}</p></div>)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="lg:col-span-2 bg-surface border border-white/8 rounded-xl p-5"><h2 className="font-display font-bold text-white mb-4">Views — Last 30 Days</h2>{data?.posts.length && data.daily.length ? <ResponsiveContainer width="100%" height={220}><LineChart data={data.daily}><CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" /><XAxis dataKey="day" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10 }} interval={6} /><YAxis tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10 }} tickFormatter={value => formatViews(value)} /><Tooltip contentStyle={{ background: '#13131A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'white' }} /><Legend wrapperStyle={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }} /><Line type="monotone" dataKey="tiktok" stroke="#5EEAD4" strokeWidth={2} dot={false} name="TikTok" /><Line type="monotone" dataKey="instagram" stroke="#A78BFA" strokeWidth={2} dot={false} name="Instagram" /><Line type="monotone" dataKey="youtube_shorts" stroke="#FBB040" strokeWidth={2} dot={false} name="YT Shorts" /><Line type="monotone" dataKey="facebook" stroke="#60A5FA" strokeWidth={2} dot={false} name="Facebook" /></LineChart></ResponsiveContainer> : <div className="h-[220px] flex items-center justify-center text-sm text-white/30">Post data will appear here after the platforms return view counts.</div>}</div>
        <div className="bg-surface border border-white/8 rounded-xl p-5"><h2 className="font-display font-bold text-white mb-4">Clips by Platform</h2>{data?.platformTotals.length ? <ResponsiveContainer width="100%" height={220}><BarChart data={data.platformTotals.map(item => ({ ...item, label: LABEL[item.platform] || item.platform }))} layout="vertical"><CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" /><XAxis type="number" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10 }} /><YAxis type="category" dataKey="label" tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }} width={90} /><Tooltip contentStyle={{ background: '#13131A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'white' }} /><Bar dataKey="clips" fill="#5EEAD4" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer> : <div className="h-[220px] flex items-center justify-center text-sm text-white/30">No platform posts yet.</div>}</div>
      </div>

      <div className="bg-surface border border-white/8 rounded-xl overflow-hidden"><div className="px-5 py-4 border-b border-white/8"><h2 className="font-display font-bold text-white">Recent Posts</h2></div>{!data?.posts.length ? <div className="text-center py-12 text-white/30 text-sm">No confirmed posts yet. Post results appear after a connected platform accepts a clip.</div> : <div className="overflow-x-auto"><table className="w-full"><thead><tr className="border-b border-white/8">{['Platform', 'Views', 'Likes', 'Status', 'Posted'].map(label => <th key={label} className="text-left text-xs text-white/40 font-medium px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-white/5">{data.posts.map(post => <tr key={post.id} className="hover:bg-white/2 transition-colors"><td className="px-4 py-3 text-sm text-white capitalize">{platformIcon(post.platform)} {LABEL[post.platform] || post.platform}</td><td className="px-4 py-3 text-sm text-white/60">{formatViews(post.views || 0)}</td><td className="px-4 py-3 text-sm text-white/60">{formatViews(post.likes || 0)}</td><td className="px-4 py-3 text-xs text-white/60">{post.status}{post.error_message ? ` · ${post.error_message}` : ''}</td><td className="px-4 py-3 text-xs text-white/40">{post.posted_at ? new Date(post.posted_at).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div>}</div>

      <div className="mt-5 rounded-xl border border-white/10 bg-surface p-4 text-xs text-white/40">Campaign earnings are managed by each rewards marketplace. <a href="/rewards" className="text-mint hover:text-white">Browse creator rewards</a> or open the <a href="/earnings" className="text-mint hover:text-white">earnings goal planner</a>.</div>
    </div>
  )
}
