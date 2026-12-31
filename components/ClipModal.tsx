'use client'

import { useEffect, useState } from 'react'
import { Video, Platform } from '@/types'
import { AlertCircle, X, Send, Sparkles } from 'lucide-react'
import { getSupabase } from '@/lib/supabase'

const PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'youtube_shorts', label: 'YouTube Shorts' },
]

export default function ClipModal({ video, open, onClose, canClip = video.license === 'cc' }: { video: Video; open: boolean; onClose: () => void; canClip?: boolean }) {
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(60)
  const [caption, setCaption] = useState('')
  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [rightsConfirmed, setRightsConfirmed] = useState(false)
  const [platforms, setPlatforms] = useState<Platform[]>(['youtube_shorts'])
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    let active = true
    fetch('/api/settings/preferences', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json()
        if (!active || !response.ok) return
        const preferred = Array.isArray(result.preferences?.targetPlatforms)
          ? result.preferences.targetPlatforms.filter((value: string): value is Platform => PLATFORMS.some(platform => platform.id === value))
          : []
        setPlatforms(preferred)
      })
      .catch(() => {})
    return () => { active = false }
  }, [open, video.id])

  if (!open) return null

  const attribution = video.license === 'cc'
    ? `Video by ${video.channel_name} licensed under ${video.cc_license_type || 'Creative Commons'} via YouTube`
    : null

  const togglePlatform = (platform: Platform) => {
    setPlatforms(current => current.includes(platform) ? current.filter(value => value !== platform) : [...current, platform])
  }

  const handleQueue = async () => {
    if (!sourceFile) { setError('Choose an authorized source video file first.'); return }
    if (!rightsConfirmed) { setError('Confirm that you have the rights to use this source video and its audio.'); return }
    setLoading(true)
    setError('')
    let uploadedPath = ''
    try {
      const uploadResponse = await fetch('/api/uploads/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: sourceFile.name, contentType: sourceFile.type, size: sourceFile.size }),
      })
      const upload = await uploadResponse.json()
      if (!uploadResponse.ok) throw new Error(upload.error || 'Could not prepare the source upload.')
      uploadedPath = upload.path
      const { error: storageError } = await getSupabase().storage.from('source-media').uploadToSignedUrl(upload.path, upload.token, sourceFile, { contentType: sourceFile.type, upsert: false })
      if (storageError) throw new Error(storageError.message || 'Could not upload the source video.')
      const response = await fetch('/api/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: video.id, sourceStoragePath: uploadedPath, rightsConfirmed, startSeconds: start, endSeconds: end, caption, platforms }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not add this clip.')
      uploadedPath = ''
      setSuccess(true)
      window.setTimeout(() => { setSuccess(false); onClose() }, 1200)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add this clip.')
    } finally {
      if (uploadedPath) fetch('/api/uploads/source', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: uploadedPath }) }).catch(() => {})
      setLoading(false)
    }
  }

  const generateCaption = async () => {
    setGenerating(true)
    setError('')
    try {
      const response = await fetch('/api/ai-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: video.youtube_id,
          title: video.title,
          channelName: video.channel_name,
          channelId: video.channel_id,
          category: video.category,
          durationSeconds: video.duration_seconds,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not generate a caption.')
      const generated = result.captionPreviews?.[platforms[0]] || Object.values(result.captionPreviews || {})[0]
      if (typeof generated !== 'string' || !generated.trim()) {
        throw new Error(result.hasAnthropicKey ? 'The caption service did not return a caption. Try again.' : 'Add ANTHROPIC_API_KEY in Settings to generate AI captions.')
      }
      setCaption(generated.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate a caption.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="relative bg-surface border border-white/10 rounded-2xl w-full max-w-lg shadow-2xl" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-white/8">
          <h2 className="font-display font-bold text-white">Add to Clip Queue</h2>
          <button onClick={onClose} className="text-white/40 hover:text-white" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4">
          {!canClip && <div className="bg-amber/10 border border-amber/30 rounded-lg p-3 text-sm text-amber">This source is not marked Creative Commons. Connect and verify ownership of its YouTube channel in Automation before clipping it.</div>}
          {error && <div role="alert" className="bg-rose-300/5 border border-rose-300/20 rounded-lg p-3 flex gap-2 text-xs text-rose-200"><AlertCircle size={14} className="shrink-0 mt-0.5" />{error}</div>}
          <div className="bg-surface2 rounded-lg p-3">
            <p className="text-xs text-white/40 mb-1">Video</p>
            <p className="text-sm text-white font-medium line-clamp-1">{video.title}</p>
            <p className="text-xs text-white/50">{video.channel_name}</p>
          </div>

          {canClip && <>
            <div className="rounded-lg border border-white/10 bg-surface2 p-3 space-y-2">
              <label htmlFor="source-video" className="block text-xs font-medium text-white/70">Source video file</label>
              <input id="source-video" type="file" accept="video/mp4,video/quicktime,video/webm" onChange={event => { setSourceFile(event.target.files?.[0] || null); setRightsConfirmed(false) }} className="block w-full text-xs text-white/55 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
              <p className="text-[11px] leading-relaxed text-white/35">Upload the original file you own or are licensed to use. VertexClip does not download video from YouTube. Maximum 500 MB.</p>
              {sourceFile && <p className="text-[11px] text-mint">Selected: {sourceFile.name} · {(sourceFile.size / 1024 / 1024).toFixed(1)} MB</p>}
              <label className="flex items-start gap-2 text-[11px] leading-relaxed text-white/50"><input type="checkbox" checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)} className="mt-0.5 accent-[#14b8a6]" /><span>I own this file or have permission to use it, including its video and audio, for the selected platforms.</span></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-white/50">Start (seconds)<input type="number" min={0} value={start} onChange={event => setStart(Number(event.target.value))} className="mt-1 w-full bg-surface2 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-mint/50" /></label>
              <label className="text-xs text-white/50">End (seconds)<input type="number" min={1} max={90} value={end} onChange={event => setEnd(Number(event.target.value))} className="mt-1 w-full bg-surface2 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-mint/50" /></label>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1"><label htmlFor="clip-caption" className="text-xs text-white/50">Caption</label><button type="button" onClick={generateCaption} disabled={generating} className="inline-flex items-center gap-1 text-[11px] text-violet hover:text-white disabled:opacity-50"><Sparkles size={12} />{generating ? 'Writing…' : 'Write with AI'}</button></div>
              <textarea id="clip-caption" value={caption} onChange={event => setCaption(event.target.value)} placeholder={video.title.slice(0, 90)} rows={2} className="w-full bg-surface2 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-mint/50 resize-none" />
            </div>
            <div>
              <p className="text-xs text-white/50 mb-2">Platforms</p>
              <div className="flex flex-wrap gap-2">{PLATFORMS.map(platform => <button key={platform.id} type="button" aria-pressed={platforms.includes(platform.id)} disabled={platforms.length === 1 && platforms.includes(platform.id)} onClick={() => togglePlatform(platform.id)} className={`text-xs px-3 py-1.5 rounded-full border transition-all font-medium disabled:cursor-default ${platforms.includes(platform.id) ? 'bg-mint/15 text-mint border-mint/40' : 'bg-white/5 text-white/40 border-white/10'}`}>{platform.label}</button>)}</div>
            </div>
            <div className="bg-mint/5 border border-mint/20 rounded-lg p-3"><p className="text-xs text-mint/80 font-medium mb-1">Attribution</p><p className="text-xs text-white/60">{attribution}</p></div>
          </>}
        </div>

          {canClip && <div className="p-5 pt-0"><button onClick={handleQueue} disabled={loading || success || platforms.length === 0 || !sourceFile || !rightsConfirmed} className="w-full flex items-center justify-center gap-2 bg-mint text-bg font-bold py-3 rounded-xl hover:bg-mint/90 transition-all disabled:opacity-50">{success ? 'Added to Queue' : loading ? 'Uploading…' : <><Send size={14} /> Add to Queue</>}</button></div>}
      </div>
    </div>
  )
}
