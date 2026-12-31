'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, CircleDashed, Loader2, Plus, Unplug } from 'lucide-react'
import type { Platform } from '@/types'

type SocialAccount = { id: string; platform: Platform; account_name: string | null; connected_at: string }
type PlatformStatus = { platform: Platform; configured: boolean }

const platformLabels: Record<Platform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  youtube_shorts: 'YouTube Shorts',
  facebook: 'Facebook Reels',
}

export default function SocialAccounts() {
  const [accounts, setAccounts] = useState<SocialAccount[]>([])
  const [platforms, setPlatforms] = useState<PlatformStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [activeAccount, setActiveAccount] = useState<string | null>(null)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/social/accounts', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load publishing accounts.')
      setAccounts((result.accounts || []).filter((account: SocialAccount) => account.platform === 'youtube_shorts'))
      setPlatforms((result.platforms || []).filter((item: PlatformStatus) => item.platform === 'youtube_shorts'))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load publishing accounts.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const connect = async (platform: Platform) => {
    setActiveAccount(platform)
    setError('')
    try {
      const response = await fetch('/api/social/connect-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform }),
      })
      const result = await response.json()
      if (!response.ok || typeof result.sessionToken !== 'string') throw new Error(result.error || 'Could not start platform authorization.')

      const { default: Nango } = await import('@nangohq/frontend')
      const nango = new Nango()
      const connectUI = nango.openConnectUI({
        themeOverride: 'dark',
        onEvent: event => {
          if (event.type === 'close') setActiveAccount(null)
          if (event.type === 'error') {
            setError(event.payload.errorMessage || 'The platform authorization failed.')
            setActiveAccount(null)
          }
          if (event.type === 'connect') {
            void (async () => {
              try {
                const saveResponse = await fetch('/api/social/accounts', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ platform, connectionId: event.payload.connectionId, providerConfigKey: event.payload.providerConfigKey }),
                })
                const saveResult = await saveResponse.json()
                if (!saveResponse.ok) throw new Error(saveResult.error || 'Could not save the connected account.')
                setAccounts(current => [saveResult.account, ...current.filter(account => account.id !== saveResult.account.id)])
                setError('')
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Could not save the connected account.')
              } finally {
                setActiveAccount(null)
                connectUI.close()
              }
            })()
          }
        },
      })
      connectUI.setSessionToken(result.sessionToken)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not connect this platform.')
      setActiveAccount(null)
    }
  }

  const disconnect = async (account: SocialAccount) => {
    setActiveAccount(account.id)
    setError('')
    try {
      const response = await fetch(`/api/social/accounts?accountId=${encodeURIComponent(account.id)}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not disconnect the account.')
      setAccounts(current => current.filter(item => item.id !== account.id))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disconnect the account.')
    } finally {
      setActiveAccount(null)
    }
  }

  return (
    <section className="bg-surface border border-white/10 rounded-2xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Publishing accounts</h2>
          <p className="mt-1 text-xs text-white/40">Connect YouTube before publishing or scheduling Shorts.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-white/45"><CircleDashed size={11} /> OAuth connections</span>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-rose-300/20 bg-rose-300/5 p-3 text-xs text-rose-200">{error}</p>}
      {loading ? <div className="mt-5 flex items-center gap-2 text-xs text-white/35"><Loader2 size={14} className="animate-spin" /> Loading accounts</div> : <>
        <div className="mt-4 space-y-2">
          {accounts.map(account => <div key={account.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white/80">{account.account_name || platformLabels[account.platform]}</p>
              <p className="mt-0.5 text-[10px] text-white/35">{platformLabels[account.platform]}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-[10px] text-mint"><Check size={11} /> Connected</span>
              <button type="button" onClick={() => void disconnect(account)} disabled={activeAccount === account.id} className="inline-flex items-center gap-1 text-[10px] text-white/35 hover:text-rose-200 disabled:opacity-50" aria-label={`Disconnect ${platformLabels[account.platform]}`}>
                {activeAccount === account.id ? <Loader2 size={12} className="animate-spin" /> : <Unplug size={12} />} Disconnect
              </button>
            </div>
          </div>)}
          {!accounts.length && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-white/30">No publishing accounts connected yet.</p>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {platforms.map(({ platform, configured }) => <button key={platform} type="button" onClick={() => void connect(platform)} disabled={!configured || activeAccount !== null} title={configured ? `Connect ${platformLabels[platform]}` : `Configure NANGO_${platform.toUpperCase()}_INTEGRATION_ID first`} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/65 hover:border-mint/30 hover:text-mint disabled:cursor-not-allowed disabled:opacity-40">
            {activeAccount === platform ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
            {platformLabels[platform]}
          </button>)}
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-white/30">Nango stores and refreshes provider credentials. VertexClip saves only the connection reference. Set up each provider integration in Nango before connecting it here.</p>
      </>}
    </section>
  )
}
