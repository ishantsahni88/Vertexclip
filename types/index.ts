export type License = 'cc' | 'standard'

export interface Video {
  id: string
  youtube_id: string
  title: string
  channel_name: string
  channel_id: string
  view_count: number
  like_count: number | null
  duration_seconds: number | null
  thumbnail_url: string | null
  license: License
  cc_license_type: string | null
  category: string | null
  published_at: string | null
  fetched_at: string
  created_at: string
}

export type ClipStatus = 'pending' | 'processing' | 'ready' | 'posted' | 'failed'
export type Platform = 'tiktok' | 'instagram' | 'youtube_shorts' | 'facebook'

export interface ClipQueueItem {
  id: string
  video_id: string | null
  youtube_video_id: string
  start_time_seconds: number
  end_time_seconds: number
  title: string | null
  caption: string | null
  attribution: string | null
  status: ClipStatus
  platforms: Platform[]
  source_storage_path: string | null
  rights_confirmed_at: string | null
  clip_storage_path: string | null
  error_message: string | null
  post_url?: string | null
  created_at: string
  updated_at: string
  video?: Video
  posts?: Post[]
}

export interface Post {
  id: string
  clip_queue_id: string
  platform: Platform
  platform_post_id: string | null
  status: 'pending' | 'scheduled' | 'posted' | 'failed' | 'cancelled'
  scheduled_at?: string | null
  posted_at: string | null
  views: number
  likes: number
  error_message: string | null
  post_url?: string | null
}

export interface ViralityTag {
  label: string
  color: string
}
