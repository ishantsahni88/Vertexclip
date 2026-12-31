import Link from 'next/link'
import { ArrowUpRight, BadgeDollarSign, CheckCircle2, ExternalLink, Gift, ListVideo } from 'lucide-react'

export default function RewardsPage() {
  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-7"><h1 className="font-display font-extrabold text-2xl text-white flex items-center gap-2"><Gift size={22} className="text-mint" /> Creator rewards</h1><p className="text-white/40 text-sm mt-1">Find campaigns that pay creators for eligible clips and views.</p></div>
      <section className="relative overflow-hidden bg-surface border border-white/10 rounded-2xl p-6 md:p-8">
        <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-mint/10 blur-3xl" />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-mint/20 bg-mint/10 px-3 py-1 text-[11px] font-semibold text-mint"><BadgeDollarSign size={13} /> Campaign marketplace</span>
          <h2 className="mt-5 font-display font-extrabold text-3xl text-white">Make your clips campaign-ready</h2>
          <p className="mt-3 text-sm leading-relaxed text-white/50">Browse creator campaigns, check each campaign’s eligibility and payout terms, then submit your published clips through the marketplace.</p>
          <a href="https://contentrewards.com" target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-mint px-4 py-3 text-sm font-bold text-bg hover:bg-mint/90">Browse campaigns <ArrowUpRight size={15} /></a>
          <div className="mt-7 grid sm:grid-cols-3 gap-3">
            <Step icon={<ListVideo size={16} />} title="Create a clip" note="Build it from a source you can use." />
            <Step icon={<ExternalLink size={16} />} title="Check the rules" note="Each campaign sets its own terms." />
            <Step icon={<CheckCircle2 size={16} />} title="Submit and track" note="Payouts are managed by the campaign." />
          </div>
        </div>
      </section>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-surface px-4 py-3"><p className="text-xs text-white/45">Want to estimate a target before joining a campaign?</p><Link href="/earnings" className="inline-flex items-center gap-1.5 text-xs font-medium text-mint hover:text-white">Open earnings planner <ArrowUpRight size={13} /></Link></div>
      <p className="mt-4 text-[11px] leading-relaxed text-white/30">Campaign listings, view validation, rates, and payout status are owned by the external marketplace. VertexClip does not estimate or record campaign earnings.</p>
    </div>
  )
}

function Step({ icon, title, note }: { icon: React.ReactNode; title: string; note: string }) {
  return <div className="rounded-xl border border-white/8 bg-black/15 p-3"><div className="text-mint">{icon}</div><p className="mt-2 text-sm font-medium text-white">{title}</p><p className="mt-1 text-[11px] leading-relaxed text-white/40">{note}</p></div>
}
