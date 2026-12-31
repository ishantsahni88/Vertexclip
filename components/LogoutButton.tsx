'use client'

import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { useState } from 'react'

export default function LogoutButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const logout = async () => {
    setBusy(true)
    await fetch('/api/auth/session', { method: 'DELETE' })
    router.replace('/login')
    router.refresh()
  }
  return <button onClick={logout} disabled={busy} className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white disabled:opacity-50"><LogOut size={15} />{busy ? 'Signing out…' : 'Sign out'}</button>
}
