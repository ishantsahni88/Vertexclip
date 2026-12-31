'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Activity, AlertCircle, ArrowUpRight, Check, Circle, Clock3, Link2, Loader2, Play, Plus, RefreshCw, Settings2, Sparkles } from 'lucide-react'

type Channel = {
  id: string
  title: string
  handle: string | null
  thumbnailUrl: string | null
  uploadsPlaylistId: string
  subscriberCount: number | null
  authMethod: 'oauth' | 'url'
  pushEnabled?: boolean
  lastCheckedAt?: string | null
}

type Upload = { id: string; title: string; publishedAt: string | null; thumbnailUrl: string | null; url: string }
type ClipJob = { id: string; channel_id: string; youtube_video_id: string; status: string; error_message: string | null; result: { title?: string; stage?: string } | null; created_at: string }
const SEEN_KEY = 'vertexclip.last-seen-upload.v1'
const SELECTED_CHANNEL_KEY = 'vertexclip.selected-channel.v1'

function relativeTime(date: string | null) {
  if (!date) return 'Recently uploaded'
  const hours = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 3600000))
  if (hours < 1) return 'Less than an hour ago'
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export default function AutomationPage() {
  const [channels, setChannels] = useState<Channel[]>([])
  const [channel, setChannel] = useState<Channel | null>(null)
  const [showConnectForm, setShowConnectForm] = useState(false)
  const [url, setUrl] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [latest, setLatest] = useState<Upload[]>([])
  const [newUpload, setNewUpload] = useState<Upload | null>(null)
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  const [jobs, setJobs] = useState<ClipJob[]>([])

  useEffect(() => {
    let active = true
    fetch('/api/channels', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load your channels.')
        if (active) {
          const list: Channel[] = data.channels || []
          setChannels(list)
          const selectedId = localStorage.getItem(SELECTED_CHANNEL_KEY)
          const connected = list.find(item => item.id === selectedId) || list[0] || null
          setChannel(connected)
          if (connected) localStorage.setItem(SELECTED_CHANNEL_KEY, connected.id)
          if (new URLSearchParams(window.location.search).get('connected')) setMessage('YouTube channel connected with Google OAuth.')
        }
      })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Could not load your channels.') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const loadJobs = async () => {
      try {
        const [jobResponse, channelResponse] = await Promise.all([
          fetch('/api/automation/jobs', { cache: 'no-store' }),
          fetch('/api/channels', { cache: 'no-store' }),
        ])
        const [jobData, channelData] = await Promise.all([jobResponse.json(), channelResponse.json()])
        if (active && jobResponse.ok) setJobs(jobData.jobs || [])
        if (active && channelResponse.ok) {
          const list: Channel[] = channelData.channels || []
          setChannels(list)
          setChannel(current => {
            const fresh = current ? list.find(item => item.id === current.id) : null
            return fresh && current && fresh.pushEnabled !== current.pushEnabled ? { ...current, pushEnabled: fresh.pushEnabled } : current
          })
        }
      } catch { /* Keep the last loaded job list visible during a transient network error. */ }
    }
    loadJobs()
    const timer = window.setInterval(loadJobs, 60000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  const checkUploads = useCallback(async (current: Channel, quiet = false) => {
    if (!quiet) setChecking(true)
    try {
      const response = await fetch(`/api/channels/${encodeURIComponent(current.id)}/uploads`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Upload check failed.')
      const uploads: Upload[] = data.uploads || []
      setLatest(uploads)
      setCheckedAt(new Date().toISOString())
      setError('')
      if (uploads[0]) {
        const seenKey = `${SEEN_KEY}:${current.id}`
        const seen = localStorage.getItem(seenKey)
        if (seen && seen !== uploads[0].id) setNewUpload(uploads[0])
        localStorage.setItem(seenKey, uploads[0].id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload check failed.')
    } finally {
      if (!quiet) setChecking(false)
    }
  }, [])

  useEffect(() => {
    if (!channel) return
    checkUploads(channel, true)
    const timer = window.setInterval(() => checkUploads(channel, true), 120000)
    return () => window.clearInterval(timer)
  }, [channel, checkUploads])

  const connectChannel = async (event: FormEvent) => {
    event.preventDefault()
    setConnecting(true)
    setMessage('')
    setError('')
    try {
      const response = await fetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelUrl: url }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not connect that channel.')
      setNewUpload(null)
      setLatest([])
      setChannels(current => [data.channel, ...current.filter(item => item.id !== data.channel.id)])
      setChannel(data.channel)
      localStorage.setItem(SELECTED_CHANNEL_KEY, data.channel.id)
      setShowConnectForm(false)
      setUrl('')
      setMessage('Channel connected. The upload feed will be checked every two minutes while this page is open.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect that channel.')
    } finally {
      setConnecting(false)
    }
  }

  const disconnect = async () => {
    if (channel) {
      const response = await fetch(`/api/channels/${encodeURIComponent(channel.id)}`, { method: 'DELETE' })
      const data = await response.json()
      if (!response.ok) { setError(data.error || 'Could not disconnect this channel.'); return }
    }
    const remaining = channels.filter(item => item.id !== channel?.id)
    setChannels(remaining)
    setChannel(remaining[0] || null)
    if (remaining[0]) localStorage.setItem(SELECTED_CHANNEL_KEY, remaining[0].id)
    else localStorage.removeItem(SELECTED_CHANNEL_KEY)
    setLatest([])
    setNewUpload(null)
    setCheckedAt(null)
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <div className="text-mint text-xs font-bold uppercase tracking-[0.18em] mb-2">Creator workspace</div>
          <h1 className="font-display font-extrabold text-3xl text-white">Automation</h1>
          <p className="text-white/45 text-sm mt-2 max-w-xl">Connect a channel, catch new uploads, and manage the path from long-form video to short-form distribution.</p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white/55">
          <span className={`w-2 h-2 rounded-full ${channel ? 'bg-mint' : 'bg-white/25'}`} />
          {channel ? 'Channel monitor on' : 'Setup needed'}
        </div>
      </div>

      <div className="grid xl:grid-cols-[1.15fr_0.85fr] gap-5 mb-5">
        <section className="bg-surface border border-white/10 rounded-2xl p-5 md:p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center"><Play size={19} className="text-red-400" /></div>
              <div><h2 className="text-white font-semibold">YouTube channel</h2><p className="text-xs text-white/40 mt-0.5">Upload detection and source tracking</p></div>
            </div>
            {channel && <button onClick={() => checkUploads(channel)} disabled={checking} className="p-2 rounded-lg border border-white/10 text-white/50 hover:text-white disabled:opacity-40" aria-label="Check uploads now"><RefreshCw size={15} className={checking ? 'animate-spin' : ''} /></button>}
          </div>

          {channel ? (
            <>
              {channels.length > 1 && <label className="block mb-3 text-xs text-white/45">Monitoring channel<select value={channel.id} onChange={event => { const next = channels.find(item => item.id === event.target.value); if (next) { setChannel(next); localStorage.setItem(SELECTED_CHANNEL_KEY, next.id); setLatest([]); setNewUpload(null); setCheckedAt(null) } }} className="block w-full mt-2 rounded-xl bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white"><option value="" disabled>Select a channel</option>{channels.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface2 border border-white/5 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  {channel.thumbnailUrl ? <img src={channel.thumbnailUrl} alt="" className="w-10 h-10 rounded-full" /> : <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"><Play size={17} /></div>}
                  <div className="min-w-0"><p className="text-sm text-white font-medium truncate">{channel.title}</p><p className="text-xs text-white/40 truncate">{channel.handle || channel.id}{channel.subscriberCount !== null ? ` · ${channel.subscriberCount.toLocaleString()} subscribers` : ''}</p></div>
                </div>
                <button onClick={disconnect} className="text-xs text-white/45 hover:text-white">Disconnect</button>
              </div>
              {channel.authMethod === 'url' && <p className="text-[11px] text-amber mt-3">URL connected. Uploads are visible, but channel ownership is not verified for automated processing.</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-xs text-white/40">
                <span className="flex items-center gap-1.5"><Activity size={13} className="text-mint" />{channel.authMethod === 'oauth' ? channel.pushEnabled ? 'YouTube push enabled · scheduled polling fallback' : 'Scheduled polling fallback · push setup pending' : 'Checks every 2 minutes while Automation is open'}</span>
                <span>{checkedAt ? `Last check ${new Date(checkedAt).toLocaleTimeString()}` : 'Checking feed…'}</span>
              </div>
              <button onClick={() => setShowConnectForm(value => !value)} className="mt-3 text-xs text-mint hover:text-white">{showConnectForm ? 'Cancel adding a channel' : '＋ Connect another channel'}</button>
              {showConnectForm && <form onSubmit={connectChannel} className="mt-4 border-t border-white/5 pt-4"><label htmlFor="channel-url" className="block text-xs text-white/55 mb-2">Paste a channel URL or @handle</label><div className="flex flex-col sm:flex-row gap-2"><div className="relative flex-1"><Link2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input id="channel-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="youtube.com/@yourchannel" className="w-full bg-surface2 border border-white/10 rounded-xl pl-9 pr-3 py-3 text-sm text-white placeholder-white/25 focus:outline-none focus:border-mint/50" /></div><button disabled={!url.trim() || connecting} className="flex items-center justify-center gap-2 bg-mint text-bg font-bold text-sm px-4 py-3 rounded-xl disabled:opacity-50">{connecting ? 'Connecting…' : 'Connect channel'}</button></div></form>}
            </>
          ) : (
            <form onSubmit={connectChannel}>
              <label htmlFor="channel-url" className="block text-xs text-white/55 mb-2">Paste a channel URL or @handle</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1"><Link2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input id="channel-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="youtube.com/@yourchannel" className="w-full bg-surface2 border border-white/10 rounded-xl pl-9 pr-3 py-3 text-sm text-white placeholder-white/25 focus:outline-none focus:border-mint/50" /></div>
                <button disabled={!url.trim() || connecting} className="flex items-center justify-center gap-2 bg-mint text-bg font-bold text-sm px-4 py-3 rounded-xl hover:bg-mint/90 disabled:opacity-50">{connecting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}{connecting ? 'Connecting…' : 'Connect channel'}</button>
              </div>
              <p className="text-[11px] leading-relaxed text-white/30 mt-3">Google OAuth verifies ownership and enables background access. URL-only connections can show public uploads, but cannot run the owner-only processing workflow.</p>
              <a href="/api/auth/google/start" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/65 hover:text-white">Connect with Google OAuth <ArrowUpRight size={13} /></a>
            </form>
          )}
          {message && <p className="mt-3 flex items-center gap-2 text-xs text-mint"><Check size={14} />{message}</p>}
          {error && <p className="mt-3 flex items-center gap-2 text-xs text-rose-300"><AlertCircle size={14} />{error}</p>}
        </section>

        <section className="bg-surface border border-white/10 rounded-2xl p-5 md:p-6">
          <div className="flex items-center gap-3 mb-5"><div className="w-10 h-10 rounded-xl bg-violet/10 flex items-center justify-center"><Sparkles size={19} className="text-violet" /></div><div><h2 className="text-white font-semibold">Clip pipeline</h2><p className="text-xs text-white/40 mt-0.5">Detected uploads feed the authorized clip worker</p></div></div>
          <div className="space-y-0">
            {[
              { name: 'Detect new upload', note: channel?.authMethod === 'oauth' ? channel.pushEnabled ? 'YouTube push + scheduled polling fallback' : 'Polling ready; push subscription pending' : channel ? 'Browser polling only; verify ownership for background processing' : 'YouTube uploads feed', state: channel ? 'ready' : 'waiting' },
              { name: 'Find moments & captions', note: 'Needs transcript access and AI key', state: 'setup' },
              { name: 'Render vertical clips', note: 'Use the self-hosted FFmpeg worker or another authorized worker', state: 'setup' },
              { name: 'Publish to platforms', note: 'Connect an account in Settings; the worker must support that provider', state: 'setup' },
            ].map((step, index) => <div key={step.name} className="flex gap-3 relative pb-4 last:pb-0"><div className="flex flex-col items-center">{step.state === 'ready' ? <Check size={17} className="text-mint" /> : step.state === 'setup' ? <Settings2 size={16} className="text-amber" /> : <Circle size={16} className="text-white/25" />}{index < 3 && <span className="absolute top-5 bottom-0 w-px bg-white/10" />}</div><div className="-mt-0.5"><p className="text-sm text-white/80">{step.name}</p><p className="text-[11px] text-white/35 mt-0.5">{step.note}</p></div></div>)}
          </div>
          <div className="mt-4 rounded-xl border border-amber/20 bg-amber/5 px-3 py-2.5 text-[11px] leading-relaxed text-white/50">Upload detection is live. Rendering needs a configured worker. Publishing needs a connected destination account and a worker adapter for that provider.</div>
        </section>
      </div>

      {newUpload && <section className="mb-5 rounded-2xl border border-mint/25 bg-mint/[0.05] p-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-xl bg-mint/10 flex items-center justify-center"><Sparkles size={17} className="text-mint" /></div><div><p className="text-xs text-mint font-semibold">New upload detected</p><p className="text-sm text-white mt-0.5">{newUpload.title}</p></div></div><a href={newUpload.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-white/60 hover:text-white">Open video <ArrowUpRight size={13} /></a></section>}

      {jobs.length > 0 && <section className="mb-5 bg-surface border border-white/10 rounded-2xl overflow-hidden"><div className="flex items-center justify-between p-5 border-b border-white/5"><div><h2 className="text-white font-semibold">Automatic clip jobs</h2><p className="text-xs text-white/35 mt-1">Uploads detected by the background monitor</p></div><span className="text-xs text-white/40">{jobs.length} recent</span></div><div className="divide-y divide-white/5">{jobs.map(job => { const jobChannel = channels.find(item => item.id === job.channel_id); return <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0"><a href={`https://www.youtube.com/watch?v=${encodeURIComponent(job.youtube_video_id)}`} target="_blank" rel="noreferrer" className="text-sm text-white/85 hover:text-mint line-clamp-1">{job.result?.title || 'Detected YouTube upload'}</a><p className="text-xs text-white/35 mt-1">{jobChannel?.title || job.channel_id} · {new Date(job.created_at).toLocaleString()}</p>{job.error_message && <p className="text-xs text-rose-300 mt-1">{job.error_message}</p>}</div><span className={`text-[10px] uppercase tracking-wider rounded-full px-2.5 py-1 ${job.status === 'completed' ? 'text-mint bg-mint/10' : job.status === 'failed' ? 'text-rose-200 bg-rose-400/10' : 'text-amber bg-amber/10'}`}>{job.status === 'queued' ? 'Waiting for clip worker' : job.status}</span></div>})}</div></section>}

      <section className="bg-surface border border-white/10 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-white/5"><div><h2 className="text-white font-semibold">Recent uploads</h2><p className="text-xs text-white/35 mt-1">Latest items from the connected channel</p></div>{channel && <span className="text-xs text-white/40">{latest.length} videos</span>}</div>
        {!channel ? <div className="py-12 text-center text-white/35"><Play size={25} className="mx-auto mb-2 opacity-60" /><p className="text-sm">Connect a channel to watch for new uploads.</p></div> : error ? <div className="py-10 text-center text-rose-200/70"><AlertCircle size={21} className="mx-auto mb-2" /><p className="text-sm">{error}</p><button onClick={() => checkUploads(channel)} className="mt-3 text-xs text-white/60 underline underline-offset-4">Try again</button></div> : latest.length === 0 ? <div className="py-12 text-center text-white/35"><Loader2 size={21} className="mx-auto mb-2 animate-spin" /><p className="text-sm">Loading uploads…</p></div> : <div className="divide-y divide-white/5">{latest.map((upload, index) => <div key={upload.id} className="flex items-center gap-3 p-4"><span className="text-xs text-white/25 w-5 text-right">{index + 1}</span>{upload.thumbnailUrl ? <img src={upload.thumbnailUrl} alt="" className="w-24 aspect-video rounded-lg object-cover bg-white/5" /> : <div className="w-24 aspect-video rounded-lg bg-white/5" />}<div className="min-w-0 flex-1"><a href={upload.url} target="_blank" rel="noreferrer" className="text-sm text-white/85 hover:text-mint line-clamp-1">{upload.title}</a><p className="text-xs text-white/35 mt-1">{relativeTime(upload.publishedAt)}</p></div>{newUpload?.id === upload.id && <span className="text-[10px] uppercase tracking-wider text-mint bg-mint/10 rounded-full px-2.5 py-1">New</span>}<a href={upload.url} target="_blank" rel="noreferrer" className="text-white/30 hover:text-white p-1" aria-label="Open video"><Play size={14} /></a></div>)}</div>}
      </section>

      <section className="mt-5 bg-surface border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3"><div className="w-10 h-10 rounded-xl bg-amber/10 flex items-center justify-center text-amber font-display font-extrabold">$</div><div><h2 className="text-sm font-semibold text-white">Creator rewards</h2><p className="text-xs text-white/40 mt-1">Browse campaigns and track payouts through their marketplace.</p></div></div>
        <a href="/rewards" className="text-xs text-mint hover:text-white border border-mint/20 rounded-full px-3 py-1.5">Explore rewards</a>
      </section>

      <div className="mt-5 flex items-start gap-2 text-[11px] leading-relaxed text-white/30"><Clock3 size={13} className="shrink-0 mt-0.5" />This page checks the selected channel every two minutes while open. A server cron checks all OAuth connected channels once deployed. Channel metadata and OAuth tokens are stored server-side; only the selected channel ID is kept in this browser.</div>
    </div>
  )
}
