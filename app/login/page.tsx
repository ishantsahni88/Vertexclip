import { AlertCircle, ArrowRight, Play } from 'lucide-react'

const errorCopy: Record<string, string> = {
  'oauth-config': 'Google OAuth is not configured. Add the Google client, callback, and encryption secrets to .env.local.',
  'google-consent': 'Google sign-in was cancelled. Try again and approve the requested YouTube read access.',
  'policy-consent': 'Read and accept the Privacy Policy and Terms before connecting Google.',
  'oauth-state': 'The sign-in request expired or could not be verified. Start again.',
  'youtube-scope': 'Google did not grant VertexClip read-only YouTube access. Remove VertexClip or DropClip from your Google Account connections, then sign in again and allow “View your YouTube account.”',
  'oauth-failed': 'Google could not connect the channel. Check the OAuth setup and try again.',
}

export default function LoginPage({ searchParams }: { searchParams: { error?: string; deleted?: string; googleRevoked?: string } }) {
  const error = searchParams.error
  const deleted = searchParams.deleted === '1'
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-bg px-5 py-10">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-surface p-7 md:p-9 shadow-2xl shadow-black/40">
        <div className="text-mint font-display font-extrabold text-xl tracking-tight">VertexClip</div>
        <div className="mt-9 mb-7"><div className="w-12 h-12 rounded-2xl bg-red-500/10 flex items-center justify-center mb-5"><Play size={22} className="text-red-400" /></div><h1 className="font-display font-extrabold text-3xl text-white">Connect your channel</h1><p className="text-sm leading-relaxed text-white/45 mt-2">Sign in with Google to verify the YouTube channel you own and enable secure upload monitoring.</p></div>
        {error && <div role="alert" className="mb-5 rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 flex gap-2 text-xs leading-relaxed text-rose-200/80"><AlertCircle size={15} className="shrink-0 mt-0.5" />{errorCopy[error] || 'Sign-in failed. Try again.'}</div>}
        {deleted && <div role="status" className="mb-5 rounded-xl border border-mint/20 bg-mint/5 p-3 text-xs text-mint">Your VertexClip account data was deleted.{searchParams.googleRevoked !== '1' && <> Google access may still be active; revoke it in <a className="underline" href="https://security.google.com/settings/security/permissions" target="_blank" rel="noreferrer">Google security settings</a>.</>}</div>}
        <form action="/api/auth/google/start" method="post" className="space-y-4">
          <label className="flex items-start gap-2.5 text-xs leading-relaxed text-white/50"><input type="checkbox" required name="privacyAccepted" value="true" className="mt-0.5 accent-[#14b8a6]" /><span>I have read and accept the <a href="/privacy" className="text-mint underline underline-offset-2">Privacy Policy</a>.</span></label>
          <label className="flex items-start gap-2.5 text-xs leading-relaxed text-white/50"><input type="checkbox" required name="termsAccepted" value="true" className="mt-0.5 accent-[#14b8a6]" /><span>I accept the <a href="/terms" className="text-mint underline underline-offset-2">Terms</a>, including YouTube’s <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer" className="text-mint underline underline-offset-2">Terms of Service</a>.</span></label>
          <button type="submit" className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#171717] hover:bg-white/90 transition-colors">Continue with Google <ArrowRight size={15} /></button>
        </form>
        <p className="text-[11px] leading-relaxed text-white/30 mt-5">VertexClip uses YouTube API Services to read channel and upload metadata. It never asks for your Google password. You can disconnect in Settings or revoke access in <a href="https://security.google.com/settings/security/permissions" target="_blank" rel="noreferrer" className="text-white/50 underline underline-offset-2">Google security settings</a>.</p>
      </div>
    </div>
  )
}
