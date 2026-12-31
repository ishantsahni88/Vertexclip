'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Compass, Star, ListVideo, Lightbulb, BarChart2, Settings, Workflow, CircleDollarSign, Gift } from 'lucide-react'

const nav = [
  { href: '/discover', label: 'Discover', icon: Compass },
  { href: '/cc-licensed', label: 'CC Licensed', icon: Star },
  { href: '/queue', label: 'Clip Queue', icon: ListVideo },
  { href: '/automation', label: 'Automation', icon: Workflow },
  { href: '/inspiration', label: 'Inspiration', icon: Lightbulb },
  { href: '/analytics', label: 'Analytics', icon: BarChart2 },
  { href: '/earnings', label: 'Earnings goal', icon: CircleDollarSign },
  { href: '/rewards', label: 'Rewards', icon: Gift },
  { href: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar() {
  const path = usePathname()
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="desktop-sidebar hidden md:flex flex-col w-56 bg-surface border-r border-white/8 p-4 gap-1 fixed left-0 top-0">
        <div className="mb-6 px-2 pt-2">
          <span className="font-display font-extrabold text-xl text-mint tracking-tight">VertexClip</span>
          <span className="text-white/40 text-sm ml-1">Studio</span>
        </div>
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all',
              path === href
                ? 'bg-mint/10 text-mint'
                : 'text-white/60 hover:text-white hover:bg-white/5'
            )}
          >
            <Icon size={16} />
            {label}
          </Link>
        ))}
        <div className="mt-auto border-t border-white/8 pt-3 px-3 flex gap-3 text-[10px] text-white/35">
          <Link href="/privacy" className="hover:text-white">Privacy</Link>
          <Link href="/terms" className="hover:text-white">Terms</Link>
        </div>
      </aside>

      {/* Mobile bottom nav */}
      <nav aria-label="Main navigation" className="mobile-nav md:hidden fixed bottom-0 left-0 right-0 bg-surface border-t border-white/8 flex z-50 overflow-x-auto">
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              'min-w-[72px] min-h-14 flex-1 flex flex-col items-center justify-center gap-1 py-2 text-[10px] transition-all',
              path === href ? 'text-mint' : 'text-white/40'
            )}
          >
            <Icon size={18} />
            {label}
          </Link>
        ))}
      </nav>
    </>
  )
}
