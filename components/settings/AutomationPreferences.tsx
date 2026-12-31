'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, Check, Loader2, Save } from 'lucide-react'

type Preferences = {
  clipCount: number
  minVideoDurationSeconds: number
  topics: string[]
  targetPlatforms: string[]
  captionStyle: string
  postingTimes: string[]
  timezone: string
}

const defaults: Preferences = {
  clipCount: 5,
  minVideoDurationSeconds: 180,
  topics: [],
  targetPlatforms: ['youtube_shorts'],
  captionStyle: 'clean',
  postingTimes: ['09:00', '12:00', '17:00'],
  timezone: 'UTC',
}
const platformOptions = [
  { id: 'youtube_shorts', label: 'YouTube Shorts' },
]

export default function AutomationPreferences() {
  const [preferences, setPreferences] = useState<Preferences>(defaults)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [topicsText, setTopicsText] = useState('')
  const [timesText, setTimesText] = useState(defaults.postingTimes.join(', '))
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    fetch('/api/settings/preferences', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load preferences.')
        const value: Preferences = data.preferences || defaults
        setPreferences(value)
        setTopicsText((value.topics || []).join(', '))
        setTimesText((value.postingTimes || []).join(', '))
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Could not load preferences.'))
      .finally(() => setLoading(false))
  }, [])

  const togglePlatform = (platform: string) => {
    setPreferences(current => ({
      ...current,
      targetPlatforms: current.targetPlatforms.includes(platform)
        ? current.targetPlatforms.filter(item => item !== platform)
        : [...current.targetPlatforms, platform],
    }))
    setSaved(false)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    const next = {
      ...preferences,
      topics: topicsText.split(',').map(value => value.trim()).filter(Boolean),
      postingTimes: timesText.split(',').map(value => value.trim()).filter(Boolean),
    }
    try {
      const response = await fetch('/api/settings/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not save preferences.')
      setPreferences(data.preferences)
      setTopicsText((data.preferences.topics || []).join(', '))
      setTimesText((data.preferences.postingTimes || []).join(', '))
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="bg-surface border border-white/10 rounded-2xl p-5 mb-5">
      <div className="mb-5"><h2 className="text-sm font-semibold text-white">Clip preferences</h2><p className="text-xs text-white/35 mt-1">Saved to your account and passed to the clip renderer.</p></div>
      {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-rose-300/20 bg-rose-300/5 p-3 text-xs text-rose-200"><AlertCircle size={14} className="shrink-0 mt-0.5" />{error}</div>}
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="text-xs text-white/50">Clips per source video
          <input type="number" min={3} max={10} value={preferences.clipCount} onChange={event => { setPreferences({ ...preferences, clipCount: Number(event.target.value) }); setSaved(false) }} className="mt-2 w-full rounded-lg bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white" />
        </label>
        <label className="text-xs text-white/50">Minimum source length
          <select value={preferences.minVideoDurationSeconds} onChange={event => { setPreferences({ ...preferences, minVideoDurationSeconds: Number(event.target.value) }); setSaved(false) }} className="mt-2 w-full rounded-lg bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white">
            <option value={180}>3 minutes</option><option value={300}>5 minutes</option><option value={600}>10 minutes</option><option value={1200}>20 minutes</option>
          </select>
        </label>
        <label className="text-xs text-white/50">Preferred topics <span className="text-white/25">(comma separated)</span>
          <input value={topicsText} onChange={event => { setTopicsText(event.target.value); setSaved(false) }} placeholder="Gaming, interviews, tutorials" className="mt-2 w-full rounded-lg bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white placeholder-white/25" />
        </label>
        <label className="text-xs text-white/50">Preferred publishing times <span className="text-white/25">(reference)</span>
          <input value={timesText} onChange={event => { setTimesText(event.target.value); setSaved(false) }} placeholder="09:00, 12:00, 17:00" className="mt-2 w-full rounded-lg bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white placeholder-white/25" />
        </label>
        <label className="text-xs text-white/50">Timezone
          <input value={preferences.timezone} onChange={event => { setPreferences({ ...preferences, timezone: event.target.value }); setSaved(false) }} placeholder="America/Toronto" className="mt-2 w-full rounded-lg bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white placeholder-white/25" />
        </label>
        <label className="text-xs text-white/50">Caption style
          <select value={preferences.captionStyle} onChange={event => { setPreferences({ ...preferences, captionStyle: event.target.value }); setSaved(false) }} className="mt-2 w-full rounded-lg bg-surface2 border border-white/10 px-3 py-2.5 text-sm text-white">
            <option value="pop">Large pop</option><option value="clean">Clean subtitle</option><option value="highlight">Bold highlight</option>
          </select>
        </label>
      </div>
      <fieldset className="mt-4"><legend className="text-xs text-white/50 mb-2">Default destination for new clips</legend><div className="flex flex-wrap gap-2">{platformOptions.map(platform => <label key={platform.id} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/65"><input type="checkbox" checked={preferences.targetPlatforms.includes(platform.id)} disabled />{platform.label}</label>)}</div></fieldset>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-4"><p className="text-[11px] text-white/30">Choose an exact publish date in Queue. Scheduled clips publish automatically when the upload check runs.</p><button disabled={loading || saving} className="inline-flex items-center gap-2 rounded-lg bg-mint px-3 py-2 text-xs font-semibold text-bg disabled:opacity-50">{saving ? <Loader2 size={13} className="animate-spin" /> : saved ? <Check size={13} /> : <Save size={13} />}{saving ? 'Saving…' : saved ? 'Saved' : 'Save preferences'}</button></div>
    </form>
  )
}

