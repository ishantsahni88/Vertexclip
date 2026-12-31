import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { readSession } from '@/lib/server-auth'

export async function GET(request: NextRequest) {
  const session = readSession(request)
  if (!session) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'Database connection is not configured.' }, { status: 503 })
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  const since = new Date()
  since.setDate(since.getDate() - 29)
  since.setHours(0, 0, 0, 0)
  const { data: posts, error } = await db.from('posts')
    .select('id,platform,platform_post_id,status,posted_at,views,likes,error_message')
    .eq('owner_google_sub', session.sub)
    .order('posted_at', { ascending: false })
    .limit(500)
  if (error) return NextResponse.json({ error: 'Could not load analytics.' }, { status: 503 })

  const platformMap = new Map<string, { platform: string; clips: number; views: number }>()
  const dailyMap = new Map<string, Record<string, number>>()
  for (const post of posts || []) {
    const current = platformMap.get(post.platform) || { platform: post.platform, clips: 0, views: 0 }
    current.clips += 1
    current.views += Number(post.views || 0)
    platformMap.set(post.platform, current)
    if (post.posted_at && new Date(post.posted_at) >= since) {
      const day = new Date(post.posted_at).toISOString().slice(0, 10)
      const values = dailyMap.get(day) || { tiktok: 0, instagram: 0, youtube_shorts: 0, facebook: 0 }
      if (post.platform in values) values[post.platform] += Number(post.views || 0)
      dailyMap.set(day, values)
    }
  }

  const platformTotals = [...platformMap.values()].sort((a, b) => b.views - a.views)
  const totalViews = platformTotals.reduce((sum, item) => sum + item.views, 0)
  const totalPosted = (posts || []).filter(post => post.status === 'posted').length
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(since)
    date.setDate(since.getDate() + index)
    const key = date.toISOString().slice(0, 10)
    const values = dailyMap.get(key) || { tiktok: 0, instagram: 0, youtube_shorts: 0, facebook: 0 }
    return { day: key, ...values }
  })

  return NextResponse.json({
    summary: {
      totalPosted,
      totalViews,
      bestPlatform: platformTotals[0]?.platform || null,
      averageViews: totalPosted ? Math.round(totalViews / totalPosted) : 0,
    },
    platformTotals,
    daily: days,
    posts: posts || [],
    whopEarnings: null,
  })
}
