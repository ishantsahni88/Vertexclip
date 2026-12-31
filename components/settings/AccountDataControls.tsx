'use client'

import { useState } from 'react'
import { Download, ShieldAlert, Trash2 } from 'lucide-react'

export default function AccountDataControls() {
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const deleteAccount = async () => {
    if (confirmation !== 'DELETE') return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Account deletion failed.')
      window.location.assign(`/login?deleted=1&googleRevoked=${result.googleRevoked ? '1' : '0'}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bg-surface border border-white/10 rounded-2xl p-5">
      <div className="flex items-center gap-3 mb-4"><div className="w-9 h-9 rounded-xl bg-mint/10 flex items-center justify-center"><Download size={16} className="text-mint" /></div><div><h2 className="text-sm font-semibold text-white">Your data</h2><p className="text-xs text-white/35 mt-0.5">Export or delete the data stored by VertexClip.</p></div></div>
      <a href="/api/account/export" className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/75 hover:text-white hover:border-white/20"><Download size={13} /> Download my data</a>
      <div className="mt-5 border-t border-white/8 pt-4">
        <div className="flex items-start gap-2 text-xs leading-relaxed text-amber/80"><ShieldAlert size={15} className="shrink-0 mt-0.5" /><p>Account deletion removes VertexClip records, uploaded source files, and rendered clips, and attempts to revoke Google access. It does not delete videos or posts already stored on YouTube or other social platforms.</p></div>
        <label htmlFor="delete-confirmation" className="mt-4 block text-xs text-white/50">Type DELETE to permanently remove your VertexClip account data</label>
        <div className="mt-1.5 flex flex-wrap gap-2"><input id="delete-confirmation" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface2 px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-300/40" /><button type="button" onClick={deleteAccount} disabled={busy || confirmation !== 'DELETE'} className="inline-flex items-center gap-2 rounded-lg border border-rose-300/20 bg-rose-300/5 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-300/10 disabled:opacity-40"><Trash2 size={13} />{busy ? 'Deleting…' : 'Delete account'}</button></div>
        {error && <p role="alert" className="mt-2 text-xs text-rose-200">{error}</p>}
      </div>
    </section>
  )
}
