-- MVP schedule support and YouTube Shorts default.
-- Run this focused migration for an existing VertexClip database.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_posts_due_schedule
  ON public.posts (scheduled_at)
  WHERE status = 'scheduled';

ALTER TABLE public.creator_preferences
  ALTER COLUMN target_platforms
  SET DEFAULT ARRAY['youtube_shorts']::text[];
