'use client'
import { useEffect, useState, useCallback } from 'react'
import { ClipQueueItem } from '@/types'
import { statusColor, platformIcon, formatDuration, cn } from '@/lib/utils'
import { CalendarClock, Download, Play, Send, Trash2, ListVideo, X } from 'lucide-react'

function localDateTimeValue(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export default function QueuePage() {
  const [items, setItems] = useState<ClipQueueItem[]>([])
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState<string | null>(null)
  const [publishing, setPublishing] = useState<string | null>(null)
  const [scheduling, setScheduling] = useState<string | null>(null)
  const [scheduleTimes, setScheduleTimes] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const fetchQueue = useCallback(async () => {
    try {
      const response = await fetch('/api/queue', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load the queue.')
      setItems((result.items as ClipQueueItem[]) || [])
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the queue.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchQueue() }, [fetchQueue])

  const handlePost = async (id: string) => {
    setProcessing(id)
    try {
      const response = await fetch('/api/process-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clipId: id }),
      })
      const result = await response.json()
      if (!response.ok) window.alert(result.error || 'The clip could not be processed.')
      await fetchQueue()
    } finally {
      setProcessing(null)
    }
  }

  const handlePublish = async (id: string) => {
    setPublishing(id)
    try {
      const response = await fetch('/api/publish-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clipId: id }),
      })
      const result = await response.json()
      if (!response.ok) window.alert(result.error || 'The clip could not be published.')
      else if (result.failed) window.alert(`${result.published} platform(s) published. ${result.failed} failed: ${result.results.filter((item: { status: string }) => item.status === 'failed').map((item: { platform: string; error?: string }) => `${item.platform}: ${item.error || 'Failed'}`).join('; ')}`)
      await fetchQueue()
    } finally {
      setPublishing(null)
    }
  }

  const handleDelete = async (id: string) => {
    const response = await fetch(`/api/queue/${encodeURIComponent(id)}`, { method: 'DELETE' })
    const result = await response.json()
    if (!response.ok) { window.alert(result.error || 'Could not delete this clip.'); return }
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const handleSchedule = async (id: string) => {
    const value = scheduleTimes[id]
    if (!value) { window.alert('Choose a publish date and time first.'); return }
    setScheduling(id)
    try {
      const response = await fetch('/api/schedule-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clipId: id, scheduledAt: new Date(value).toISOString() }),
      })
      const result = await response.json()
      if (!response.ok) window.alert(result.error || 'Could not schedule this clip.')
      else setScheduleTimes(current => ({ ...current, [id]: '' }))
      await fetchQueue()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Could not schedule this clip.')
    } finally { setScheduling(null) }
  }

  const handleCancelSchedule = async (id: string) => {
    const response = await fetch(`/api/schedule-clip?clipId=${encodeURIComponent(id)}`, { method: 'DELETE' })
    const result = await response.json()
    if (!response.ok) window.alert(result.error || 'Could not cancel this schedule.')
    await fetchQueue()
  }

  const renderAllPending = async () => {
    const pendingItems = items.filter(i => i.status === 'pending' || i.status === 'failed')
    for (const item of pendingItems) await handlePost(item.id)
  }

  const pendingCount = items.filter(i => i.status === 'pending' || i.status === 'failed').length

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-white flex items-center gap-2">
            <ListVideo size={22} className="text-violet" /> Clip Queue
          </h1>
          <p className="text-white/40 text-sm mt-0.5">{items.length} clips total · {pendingCount} ready to render</p>
        </div>
        {pendingCount > 0 && (
          <button
            onClick={renderAllPending}
            className="flex items-center gap-2 bg-violet text-white font-bold text-sm px-4 py-2 rounded-xl hover:bg-violet/80 transition-all"
          >
            <Play size={14} /> Render All ({pendingCount})
          </button>
        )}
      </div>

      <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/45">Render a clip, then publish it to the connected destination accounts selected for that clip.</div>
      {error && <div role="alert" className="mb-4 rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-sm text-rose-200">{error}</div>}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-surface border border-white/8 rounded-xl h-16 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-20 text-white/30">
          <ListVideo size={40} className="mx-auto mb-4 opacity-30" />
          <p className="font-display font-bold text-lg mb-2">Queue is empty</p>
          <p className="text-sm">Add a Creative Commons video or a video from your verified channel in Discover</p>
        </div>
      ) : (
        <div className="bg-surface border border-white/8 rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/8">
                {['Title', 'Duration', 'Platforms', 'Status', 'Created', 'Actions'].map(h => (
                  <th key={h} className="text-left text-xs text-white/40 font-medium px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {items.map(item => (
                <tr key={item.id} className="hover:bg-white/2 transition-colors">
                  <td className="px-4 py-3">
                    <p className="text-sm text-white font-medium line-clamp-1 max-w-xs">{item.title || item.video?.title || 'Untitled'}</p>
                    <p className="text-xs text-white/40">{item.video?.channel_name}</p>
                    {item.error_message && <p className="text-xs text-rose-300 mt-1">{item.error_message}</p>}
                    {item.posts?.map(post => <p key={post.id} className={`mt-1 text-[10px] ${post.status === 'posted' ? 'text-mint/70' : post.status === 'scheduled' ? 'text-amber-200/80' : post.status === 'cancelled' ? 'text-white/35' : 'text-rose-200/65'}`}>{post.post_url ? <a href={post.post_url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{post.platform}: {post.status}</a> : `${post.platform}: ${post.status}${post.scheduled_at ? ` · ${new Date(post.scheduled_at).toLocaleString()}` : ''}${post.error_message ? ` · ${post.error_message}` : ''}`}</p>)}
                  </td>
                  <td className="px-4 py-3 text-sm text-white/60">
                    {formatDuration(item.end_time_seconds - item.start_time_seconds)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {item.platforms.map(p => (
                        <span key={p} title={p} className="text-base">{platformIcon(p)}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-xs font-medium px-2 py-1 rounded-full capitalize', statusColor(item.status))}>
                      {item.status === 'processing' ? (
                        <span className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 bg-amber rounded-full animate-pulse" />
                          processing
                        </span>
                      ) : item.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-white/40">
                    {new Date(item.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {(item.status === 'pending' || item.status === 'failed') && (
                        <button
                          onClick={() => handlePost(item.id)}
                          disabled={processing === item.id}
                          className="flex items-center gap-1 text-xs bg-mint/10 text-mint hover:bg-mint/20 border border-mint/20 px-2.5 py-1 rounded-lg transition-all font-medium disabled:opacity-50"
                        >
                          <Play size={10} /> {processing === item.id ? 'Rendering…' : item.status === 'failed' ? 'Retry render' : 'Render clip'}
                        </button>
                      )}
                      {item.status === 'ready' && <a href={`/api/queue/${encodeURIComponent(item.id)}/download`} className="flex items-center gap-1 text-xs bg-mint/10 text-mint hover:bg-mint/20 border border-mint/20 px-2.5 py-1 rounded-lg transition-all font-medium"><Download size={10} /> Download</a>}
                      {item.status === 'ready' && item.platforms.includes('youtube_shorts') && item.posts?.some(post => post.status === 'scheduled') ? <button onClick={() => void handleCancelSchedule(item.id)} className="flex items-center gap-1 text-xs bg-amber-300/10 text-amber-200 hover:bg-amber-300/20 border border-amber-300/20 px-2.5 py-1 rounded-lg transition-all font-medium"><X size={10} /> Cancel schedule</button> : item.status === 'ready' && item.platforms.includes('youtube_shorts') && <><input aria-label={`Publish time for ${item.title || 'clip'}`} type="datetime-local" min={localDateTimeValue(new Date(Date.now() + 60_000))} value={scheduleTimes[item.id] || ''} onChange={event => setScheduleTimes(current => ({ ...current, [item.id]: event.target.value }))} className="w-[170px] rounded-lg border border-white/10 bg-surface2 px-2 py-1 text-[10px] text-white" /><button onClick={() => void handleSchedule(item.id)} disabled={scheduling === item.id || !scheduleTimes[item.id]} className="flex items-center gap-1 text-xs bg-amber-300/10 text-amber-200 hover:bg-amber-300/20 border border-amber-300/20 px-2.5 py-1 rounded-lg transition-all font-medium disabled:opacity-50"><CalendarClock size={10} /> {scheduling === item.id ? 'Saving…' : 'Schedule'}</button></>}
                      {item.status === 'ready' && item.platforms.includes('youtube_shorts') && !item.posts?.some(post => post.status === 'scheduled') && item.platforms.some(platform => !item.posts?.some(post => post.platform === platform && post.status === 'posted')) && <button onClick={() => void handlePublish(item.id)} disabled={publishing === item.id} className="flex items-center gap-1 text-xs bg-violet/15 text-violet hover:bg-violet/25 border border-violet/25 px-2.5 py-1 rounded-lg transition-all font-medium disabled:opacity-50"><Send size={10} /> {publishing === item.id ? 'Publishing…' : item.posts?.some(post => post.status === 'failed') ? 'Retry publish' : 'Publish'}</button>}
                      <button
                        onClick={() => handleDelete(item.id)}
                        className="text-white/30 hover:text-danger transition-colors p-1"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
