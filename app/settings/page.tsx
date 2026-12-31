import Link from 'next/link'
import { ArrowRight, Check, CircleDashed, KeyRound, Music2, Play, RefreshCw, Sparkles } from 'lucide-react'
import LogoutButton from '@/components/LogoutButton'
import AutomationPreferences from '@/components/settings/AutomationPreferences'
import AccountDataControls from '@/components/settings/AccountDataControls'
import SocialAccounts from '@/components/settings/SocialAccounts'

const setup = [
  { name: 'Google OAuth', detail: 'Owner verification and offline YouTube access', env: 'GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET', configured: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI), icon: Play, tint: 'text-red-400 bg-red-500/10' },
  { name: 'YouTube Data API', detail: 'Public channel URL lookup', env: 'YOUTUBE_API_KEY', configured: !!process.env.YOUTUBE_API_KEY, icon: Play, tint: 'text-red-400 bg-red-500/10' },
  { name: 'Background upload monitor', detail: 'YouTube WebSub push and scheduled polling fallback', env: 'HTTPS APP_URL + CRON_SECRET', configured: !!(process.env.APP_URL?.startsWith('https://') && process.env.CRON_SECRET), icon: RefreshCw, tint: 'text-mint bg-mint/10' },
  { name: 'Supabase', detail: 'Encrypted channel tokens, queue, and analytics', env: 'NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY', configured: !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY), icon: KeyRound, tint: 'text-white/70 bg-white/5' },
  { name: 'AI captions', detail: 'Drafts captions for selected destinations', env: 'ANTHROPIC_API_KEY', configured: !!process.env.ANTHROPIC_API_KEY, icon: Sparkles, tint: 'text-violet bg-violet/10' },
  { name: 'Clip rendering worker', detail: 'Creates downloadable MP4 clips from your uploaded source file', env: 'CLIP_WORKER_URL + CLIP_WORKER_TOKEN', configured: !!(process.env.CLIP_WORKER_URL && process.env.CLIP_WORKER_TOKEN), icon: Music2, tint: 'text-mint bg-mint/10' },
  { name: 'Support contact', detail: 'Privacy requests and user support', env: 'SUPPORT_EMAIL', configured: !!process.env.SUPPORT_EMAIL, icon: KeyRound, tint: 'text-white/70 bg-white/5' },
]

export const dynamic = 'force-dynamic'

export default function SettingsPage() {
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="mb-7"><h1 className="font-display font-extrabold text-2xl text-white">Settings</h1><p className="text-white/40 text-sm mt-1">Connect the services that power your video workflow.</p></div>
      <div className="bg-surface border border-white/10 rounded-2xl p-5 mb-5">
        <div className="flex items-center gap-3 mb-4"><div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center"><KeyRound size={17} className="text-white/60" /></div><div><h2 className="text-sm font-semibold text-white">Server integrations</h2><p className="text-xs text-white/35 mt-0.5">Keep API keys in .env.local. They stay on the server.</p></div></div>
        <div className="divide-y divide-white/5">
          {setup.map(({ name, detail, env, configured, icon: Icon, tint }) => <div key={name} className="py-3.5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className={`w-8 h-8 rounded-lg flex items-center justify-center ${tint}`}><Icon size={15} /></div><div><p className="text-sm text-white/80">{name}</p><p className="text-xs text-white/35 mt-0.5">{detail}</p></div></div><div className="flex items-center gap-2"><code className="hidden sm:inline text-[10px] text-white/30 bg-black/20 rounded px-2 py-1">{env}</code><span className={`inline-flex items-center gap-1.5 text-[11px] ${configured ? 'text-mint' : 'text-white/35'}`}>{configured ? <Check size={13} /> : <CircleDashed size={13} />}{configured ? 'Configured' : 'Not configured'}</span></div></div>)}
        </div>
        <p className="text-[11px] leading-relaxed text-white/35 mt-3 border-t border-white/5 pt-3">Copy .env.example to .env.local and add the keys you have. Restart the dev server after changing environment variables.</p>
      </div>
      <AutomationPreferences />
      <div className="mt-5"><SocialAccounts /></div>
      <div className="mt-5"><AccountDataControls /></div>
      <div className="bg-surface border border-white/10 rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-white mb-1">Channel and monetization</h2><p className="text-xs text-white/35 mb-4">Google channel access, Nango publishing connections, queue results, and encrypted YouTube tokens are managed server-side. Publish actions run only after you select Publish on a rendered clip.</p>
        <Link href="/automation" className="inline-flex items-center gap-2 text-sm text-mint hover:text-white transition-colors">Open automation setup <ArrowRight size={15} /></Link>
        <div className="mt-4 flex gap-4 text-xs"><Link href="/privacy" className="text-white/45 hover:text-white">Privacy Policy</Link><Link href="/terms" className="text-white/45 hover:text-white">Terms of Use</Link></div>
      </div>
      <div className="mt-5 flex justify-end"><LogoutButton /></div>
    </div>
  )
}
