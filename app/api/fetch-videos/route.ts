import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { readSession, requireSameOrigin } from '@/lib/server-auth'

function getServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

export const runtime = 'nodejs'

interface YTSearchItem {
  id: { videoId: string }
  snippet: {
    title: string
    channelTitle: string
    channelId: string
    publishedAt: string
    thumbnails: { maxres?: { url: string }; high?: { url: string } }
  }
}

interface YTVideoItem {
  id: string
  statistics: { viewCount: string; likeCount?: string }
  contentDetails: { duration: string }
  status: { license: string }
}

function parseDuration(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!match) return 0
  return (parseInt(match[1] || '0') * 3600) +
    (parseInt(match[2] || '0') * 60) +
    parseInt(match[3] || '0')
}

export async function POST(request: NextRequest) {
  if (!readSession(request)) return NextResponse.json({ error: 'Sign in with Google to continue.' }, { status: 401 })
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: 'YOUTUBE_API_KEY not configured' }, { status: 400 })
  }

  const supabase = getServiceClient()
  let newCount = 0

  try {
    // Fetch CC-licensed viral videos
    const ccSearch = await fetch(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoDuration=medium&videoLicense=creativeCommon&order=viewCount&maxResults=25&key=${apiKey}`
    )
    const ccData = await ccSearch.json()

    // Fetch standard viral videos for inspiration board
    const stdSearch = await fetch(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoDuration=medium&order=viewCount&maxResults=10&key=${apiKey}`
    )
    const stdData = await stdSearch.json()

    const allItems: YTSearchItem[] = [
      ...(ccData.items || []),
      ...(stdData.items || []),
    ]

    if (!allItems.length) {
      return NextResponse.json({ message: 'No videos returned from YouTube', newCount: 0 })
    }

    // Get full video stats
    const ids = allItems.map((i: YTSearchItem) => i.id.videoId).join(',')
    const statsRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails,status&id=${ids}&key=${apiKey}`
    )
    const statsData = await statsRes.json()
    const statsMap: Record<string, YTVideoItem> = {}
    for (const item of (statsData.items || [])) {
      statsMap[item.id] = item
    }

    const videos = allItems.map((item: YTSearchItem) => {
      const stats = statsMap[item.id.videoId]
      const views = parseInt(stats?.statistics?.viewCount || '0')
      const likes = parseInt(stats?.statistics?.likeCount || '0')
      const isCC = stats?.status?.license === 'creativeCommon'

      return {
        youtube_id: item.id.videoId,
        title: item.snippet.title,
        channel_name: item.snippet.channelTitle,
        channel_id: item.snippet.channelId,
        view_count: views,
        like_count: likes,
        duration_seconds: stats ? parseDuration(stats.contentDetails.duration) : null,
        thumbnail_url: item.snippet.thumbnails.maxres?.url || item.snippet.thumbnails.high?.url || null,
        license: isCC ? 'cc' : 'standard',
        cc_license_type: isCC ? 'CC BY' : null,
        virality_score: null,
        published_at: item.snippet.publishedAt,
        fetched_at: new Date().toISOString(),
      }
    })

    const { data, error } = await supabase
      .from('videos')
      .upsert(videos, { onConflict: 'youtube_id' })
      .select()

    if (error) throw error
    const staleBefore = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const { error: cleanupError } = await supabase.from('videos')
      .delete()
      .is('owner_google_sub', null)
      .lt('fetched_at', staleBefore)
    if (cleanupError) throw cleanupError
    newCount = data?.length || 0
  } catch (err) {
    console.error('fetch-videos error:', err)
    return NextResponse.json({ error: 'Failed to fetch videos' }, { status: 500 })
  }

  return NextResponse.json({ message: 'Videos refreshed', newCount })
}
