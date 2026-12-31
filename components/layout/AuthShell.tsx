'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Sidebar from './Sidebar'
import { Loader2 } from 'lucide-react'

export default function AuthShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const isPublicPage = pathname === '/login' || pathname === '/privacy' || pathname === '/terms'
  const [ready, setReady] = useState(isPublicPage)

  useEffect(() => {
    if (isPublicPage) return
    let active = true
    setReady(false)
    fetch('/api/auth/session', { cache: 'no-store' })
      .then(response => response.json())
      .then(data => {
        if (!active) return
        if (!data.authenticated) router.replace('/login')
        else setReady(true)
      })
      .catch(() => { if (active) router.replace('/login') })
    return () => { active = false }
  }, [isPublicPage, router])

  if (isPublicPage) return <>{children}</>
  if (!ready) return <div className="app-loading flex items-center justify-center bg-bg text-white/45"><Loader2 size={22} className="animate-spin" /><span className="ml-2 text-sm">Loading your workspace…</span></div>
  return <><Sidebar /><main className="app-main md:ml-56">{children}</main></>
}
