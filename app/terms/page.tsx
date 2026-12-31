import Link from 'next/link'

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-bg px-5 py-10 text-white">
      <article className="mx-auto max-w-3xl rounded-3xl border border-white/10 bg-surface p-6 md:p-10">
        <Link href="/login" className="text-sm text-mint hover:text-white">VertexClip</Link>
        <h1 className="mt-6 font-display text-3xl font-extrabold">Terms of Use</h1>
        <p className="mt-2 text-xs text-white/40">Version 2026-12-27 · Effective December 27, 2026</p>
        <div className="mt-7 space-y-6 text-sm leading-relaxed text-white/65">
          <section><h2 className="font-semibold text-white">Your account and authorization</h2><p className="mt-2">Use your own Google account. You authorize VertexClip to use only the scopes shown in Google’s consent screen for the channel connection and upload monitoring features. You can disconnect a channel in Settings or revoke access through Google security settings.</p></section>
          <section><h2 className="font-semibold text-white">Content rights and responsibility</h2><p className="mt-2">Only queue, process, or publish content that you own or have permission to use. For Creative Commons material, check the original license and meet its attribution and other conditions; a YouTube license label alone does not establish that every element in a video, including music, is cleared for your intended use. You are responsible for captions, edits, destination accounts, audience settings, and compliance with the source and destination platforms’ rules.</p></section>
          <section><h2 className="font-semibold text-white">Actions on your behalf</h2><p className="mt-2">VertexClip only begins processing or publishing when you choose the corresponding action. You must upload the source file yourself and confirm that you have permission to use its video and audio. When you choose Publish or schedule a clip, VertexClip sends the rendered clip and temporary provider access credentials to its configured publishing worker, which posts to the destinations you selected. A scheduled post is sent at the time you choose while the configured cron service is running. Connected providers may apply their own limits, review requirements, privacy settings, and publishing rules. Do not use VertexClip to bypass platform restrictions or to download YouTube audiovisual content through YouTube API Services.</p></section>
          <section><h2 className="font-semibold text-white">Third-party services</h2><p className="mt-2">Google, YouTube, Supabase, AI providers, media workers, social platforms, and reward marketplaces are governed by their own terms and privacy policies. Their availability and eligibility decisions are outside VertexClip’s control.</p></section>
          <section><h2 className="font-semibold text-white">Estimates and earnings</h2><p className="mt-2">The earnings planner is a mathematical estimate based on values you enter. It is not a forecast, offer, or guarantee of views, campaign acceptance, or payment. Only the applicable marketplace or platform can confirm eligible views and payouts.</p></section>
          <section><h2 className="font-semibold text-white">YouTube terms</h2><p className="mt-2">By using VertexClip’s YouTube API features, you also agree to be bound by <a className="text-mint underline underline-offset-2" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube’s Terms of Service</a> and the <a className="text-mint underline underline-offset-2" href="https://developers.google.com/youtube/terms/api-services-terms-of-service" target="_blank" rel="noreferrer">YouTube API Services Terms of Service</a>.</p></section>
          <section><h2 className="font-semibold text-white">Contact</h2><p className="mt-2">For support or questions about these terms, use the contact address listed in the <Link href="/privacy" className="text-mint underline underline-offset-2">Privacy Policy</Link>.</p></section>
        </div>
        <div className="mt-8 border-t border-white/10 pt-5 text-xs"><Link href="/privacy" className="text-white/50 hover:text-white">Privacy Policy</Link></div>
      </article>
    </main>
  )
}
