'use client'

import { useMemo, useState } from 'react'
import { Calculator, CircleDollarSign, Eye, Layers3 } from 'lucide-react'

function number(value: string) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

export default function EarningsPage() {
  const [goal, setGoal] = useState('10000')
  const [current, setCurrent] = useState('0')
  const [cpm, setCpm] = useState('4')
  const [viewsPerClip, setViewsPerClip] = useState('25000')

  const estimate = useMemo(() => {
    const remaining = Math.max(number(goal) - number(current), 0)
    const rate = number(cpm)
    const averageViews = number(viewsPerClip)
    const revenuePerClip = rate * averageViews / 1000
    const viewsNeeded = rate > 0 ? Math.ceil(remaining / rate * 1000) : 0
    const clipsNeeded = revenuePerClip > 0 ? Math.ceil(remaining / revenuePerClip) : 0
    return { remaining, revenuePerClip, viewsNeeded, clipsNeeded }
  }, [goal, current, cpm, viewsPerClip])

  const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)
  const count = (value: number) => new Intl.NumberFormat('en-US').format(value)

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-7">
        <h1 className="font-display font-extrabold text-2xl text-white flex items-center gap-2"><Calculator size={22} className="text-mint" /> Earnings goal planner</h1>
        <p className="text-white/40 text-sm mt-1">Estimate the reach and clip volume your target could require.</p>
      </div>

      <div className="grid lg:grid-cols-[1fr_1.1fr] gap-5">
        <section className="bg-surface border border-white/10 rounded-2xl p-5">
          <h2 className="text-white font-semibold mb-1">Your assumptions</h2>
          <p className="text-xs text-white/40 mb-5">Use your own campaign rate and typical views. Results are estimates, not guaranteed earnings.</p>
          <div className="space-y-4">
            <label className="block text-xs text-white/55">Income goal (USD)<input inputMode="decimal" type="number" min="0" step="100" value={goal} onChange={event => setGoal(event.target.value)} className="mt-1.5 w-full bg-surface2 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-mint/50" /></label>
            <label className="block text-xs text-white/55">Already earned (USD)<input inputMode="decimal" type="number" min="0" step="100" value={current} onChange={event => setCurrent(event.target.value)} className="mt-1.5 w-full bg-surface2 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-mint/50" /></label>
            <label className="block text-xs text-white/55">Estimated earnings per 1,000 views<input inputMode="decimal" type="number" min="0" step="0.25" value={cpm} onChange={event => setCpm(event.target.value)} className="mt-1.5 w-full bg-surface2 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-mint/50" /></label>
            <label className="block text-xs text-white/55">Average views per clip<input inputMode="numeric" type="number" min="0" step="1000" value={viewsPerClip} onChange={event => setViewsPerClip(event.target.value)} className="mt-1.5 w-full bg-surface2 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-mint/50" /></label>
          </div>
        </section>

        <section className="bg-gradient-to-br from-violet/15 via-surface to-mint/10 border border-white/10 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-5"><div><h2 className="text-white font-semibold">Your estimate</h2><p className="text-xs text-white/40 mt-1">Based on the values you entered</p></div><CircleDollarSign size={20} className="text-mint" /></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Metric icon={<Eye size={15} />} label="Views still needed" value={count(estimate.viewsNeeded)} />
            <Metric icon={<Layers3 size={15} />} label="Clips at this average" value={count(estimate.clipsNeeded)} />
            <Metric icon={<CircleDollarSign size={15} />} label="Estimated per clip" value={money(estimate.revenuePerClip)} />
            <Metric icon={<CircleDollarSign size={15} />} label="Remaining goal" value={money(estimate.remaining)} />
          </div>
          <div className="mt-4 rounded-xl border border-amber/20 bg-amber/5 p-3 text-[11px] leading-relaxed text-white/45">Actual payouts depend on campaign rules, eligible views, audience, and platform performance. VertexClip does not verify or guarantee these earnings.</div>
        </section>
      </div>
    </div>
  )
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-white/8 bg-black/15 p-4"><div className="flex items-center gap-2 text-mint text-xs">{icon}{label}</div><p className="mt-3 font-display font-extrabold text-2xl text-white">{value}</p></div>
}
