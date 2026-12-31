-- VertexClip — Supabase Schema
-- Run this in your Supabase SQL editor

-- Google OAuth tokens are AES-256-GCM encrypted by the application server.
create table if not exists connected_channels (
  id uuid primary key default gen_random_uuid(),
  owner_google_sub text not null,
  owner_email text not null,
  channel_id text not null,
  channel_name text not null,
  channel_handle text,
  thumbnail_url text,
  uploads_playlist_id text not null,
  subscriber_count bigint,
  auth_method text not null default 'url' check (auth_method in ('oauth', 'url')),
  access_token_ciphertext text,
  refresh_token_ciphertext text,
  nango_connection_id text,
  nango_integration_id text,
  token_expires_at timestamptz,
  last_checked_at timestamptz,
  last_video_id text,
  websub_secret_ciphertext text,
  websub_verify_token_ciphertext text,
  websub_expires_at timestamptz,
  websub_last_attempt_at timestamptz,
  poll_failure_count int not null default 0,
  next_poll_at timestamptz not null default now(),
  connected_at timestamptz not null default now(),
  unique (owner_google_sub, channel_id)
);

alter table connected_channels add column if not exists websub_secret_ciphertext text;
alter table connected_channels add column if not exists websub_verify_token_ciphertext text;
alter table connected_channels add column if not exists websub_expires_at timestamptz;
alter table connected_channels add column if not exists websub_last_attempt_at timestamptz;
alter table connected_channels add column if not exists poll_failure_count int not null default 0;
alter table connected_channels add column if not exists next_poll_at timestamptz not null default now();

create table if not exists processing_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_google_sub text not null,
  channel_id text not null,
  youtube_video_id text not null,
  job_type text not null default 'auto_clip',
  status text not null default 'queued' check (status in ('queued', 'processing', 'completed', 'failed')),
  attempts int not null default 0,
  max_attempts int not null default 3,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  error_message text,
  result jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_google_sub, channel_id, youtube_video_id, job_type)
);

create table if not exists creator_preferences (
  owner_google_sub text primary key,
  clip_count int not null default 5 check (clip_count between 3 and 10),
  min_video_duration_seconds int not null default 180 check (min_video_duration_seconds between 180 and 86400),
  topics text[] not null default '{}',
  target_platforms text[] not null default array['youtube_shorts']::text[],
  caption_style text not null default 'clean' check (caption_style in ('pop', 'clean', 'highlight')),
  posting_times text[] not null default array['09:00', '12:00', '17:00']::text[],
  timezone text not null default 'UTC',
  updated_at timestamptz not null default now()
);

alter table creator_preferences alter column target_platforms set default array['youtube_shorts']::text[];

alter table processing_jobs drop constraint if exists processing_jobs_channel_id_youtube_video_id_job_type_key;
alter table processing_jobs drop constraint if exists processing_jobs_owner_google_sub_channel_id_youtube_video_id_job_type_key;
alter table processing_jobs drop constraint if exists processing_jobs_owner_channel_video_job_unique;
alter table processing_jobs add constraint processing_jobs_owner_channel_video_job_unique unique (owner_google_sub, channel_id, youtube_video_id, job_type);

create table if not exists videos (
  id uuid primary key default gen_random_uuid(),
  youtube_id text unique not null,
  owner_google_sub text,
  title text not null,
  channel_name text not null,
  channel_id text not null,
  view_count bigint not null default 0,
  like_count bigint,
  duration_seconds int,
  thumbnail_url text,
  license text default 'standard',
  cc_license_type text,
  category text,
  virality_score int,
  published_at timestamptz,
  fetched_at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists clip_queue (
  id uuid primary key default gen_random_uuid(),
  video_id uuid references videos(id) on delete set null,
  owner_google_sub text,
  youtube_video_id text not null,
  start_time_seconds int not null default 0,
  end_time_seconds int not null default 60,
  title text,
  caption text,
  attribution text,
  status text default 'pending',
  platforms text[] default '{}',
  source_storage_path text,
  rights_confirmed_at timestamptz,
  clip_storage_path text,
  error_message text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  owner_google_sub text,
  platform text not null,
  account_name text,
  access_token text,
  refresh_token text,
  access_token_ciphertext text,
  refresh_token_ciphertext text,
  nango_connection_id text,
  nango_integration_id text,
  token_expires_at timestamptz,
  connected_at timestamptz default now()
);

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  owner_google_sub text,
  clip_queue_id uuid references clip_queue(id) on delete cascade,
  platform text not null,
  platform_post_id text,
  post_url text,
  status text default 'pending',
    scheduled_at timestamptz,
  posted_at timestamptz,
  views bigint default 0,
  likes bigint default 0,
  error_message text,
  updated_at timestamptz not null default now()
);

-- Agent memory table (agent-memory skill)
create table if not exists agent_memory (
  id uuid primary key default gen_random_uuid(),
  owner_google_sub text,
  memory_key text unique not null,
  memory_data jsonb not null default '{}',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Captions table (stores AI-generated captions per clip per platform)
create table if not exists clip_captions (
  id uuid primary key default gen_random_uuid(),
  owner_google_sub text,
  clip_queue_id uuid references clip_queue(id) on delete cascade,
  platform text not null,
  caption text not null,
  hashtags text[] default '{}',
  cta text,
  attribution text,
  created_at timestamptz default now()
);

-- Virality predictions (agentic-eval skill — track prediction accuracy)
create table if not exists virality_predictions (
  id uuid primary key default gen_random_uuid(),
  owner_google_sub text,
  video_id uuid references videos(id) on delete cascade,
  pre_clip_score int not null,
  memory_adjusted_score int not null,
  predicted_engagement_rate float,
  confidence_level text,
  reasoning jsonb default '[]',
  risk_flags jsonb default '[]',
  created_at timestamptz default now()
);

create table if not exists user_consents (
  owner_google_sub text primary key,
  privacy_policy_version text not null,
  terms_version text not null,
  accepted_at timestamptz not null
);

-- Indexes
create index if not exists idx_videos_license on videos(license);
create index if not exists idx_videos_virality on videos(virality_score desc);
create index if not exists idx_videos_views on videos(view_count desc);
create index if not exists idx_clip_queue_status on clip_queue(status);
create index if not exists idx_posts_clip on posts(clip_queue_id);
create unique index if not exists idx_posts_owner_clip_platform on posts(owner_google_sub, clip_queue_id, platform);
create index if not exists idx_processing_jobs_ready on processing_jobs(status, available_at, created_at);
create index if not exists idx_processing_jobs_owner on processing_jobs(owner_google_sub, created_at desc);
create index if not exists idx_connected_channels_owner on connected_channels(owner_google_sub, connected_at desc);
create index if not exists idx_clip_queue_owner on clip_queue(owner_google_sub, created_at desc);

alter table videos add column if not exists owner_google_sub text;
alter table clip_queue add column if not exists owner_google_sub text;
alter table clip_queue add column if not exists source_storage_path text;
alter table clip_queue add column if not exists rights_confirmed_at timestamptz;
alter table posts add column if not exists owner_google_sub text;
alter table posts add column if not exists post_url text;
alter table posts add column if not exists scheduled_at timestamptz;
alter table posts add column if not exists updated_at timestamptz not null default now();
create index if not exists idx_posts_due_schedule on posts(scheduled_at) where status = 'scheduled';
alter table agent_memory add column if not exists owner_google_sub text;
alter table clip_captions add column if not exists owner_google_sub text;
alter table virality_predictions add column if not exists owner_google_sub text;
alter table social_accounts add column if not exists access_token_ciphertext text;
alter table social_accounts add column if not exists refresh_token_ciphertext text;
alter table social_accounts add column if not exists owner_google_sub text;
alter table social_accounts add column if not exists nango_connection_id text;
alter table social_accounts add column if not exists nango_integration_id text;
create unique index if not exists idx_social_accounts_owner_nango_connection on social_accounts(owner_google_sub, nango_connection_id);
alter table social_accounts add column if not exists nango_connection_id text;
alter table social_accounts add column if not exists nango_integration_id text;
create unique index if not exists idx_social_accounts_owner_nango_connection on social_accounts(owner_google_sub, nango_connection_id);

alter table agent_memory drop constraint if exists agent_memory_memory_key_key;
alter table agent_memory drop constraint if exists agent_memory_owner_memory_key_unique;
alter table agent_memory add constraint agent_memory_owner_memory_key_unique unique (owner_google_sub, memory_key);

-- RLS
alter table videos enable row level security;
alter table clip_queue enable row level security;
alter table social_accounts enable row level security;
alter table posts enable row level security;
alter table connected_channels enable row level security;
alter table processing_jobs enable row level security;
alter table creator_preferences enable row level security;
alter table agent_memory enable row level security;
alter table clip_captions enable row level security;
alter table virality_predictions enable row level security;
alter table user_consents enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('source-media', 'source-media', false, 524288000, array['video/mp4', 'video/quicktime', 'video/webm']::text[])
on conflict (id) do update set public = false, file_size_limit = 524288000, allowed_mime_types = array['video/mp4', 'video/quicktime', 'video/webm']::text[];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rendered-clips', 'rendered-clips', false, 524288000, array['video/mp4']::text[])
on conflict (id) do update set public = false, file_size_limit = 524288000, allowed_mime_types = array['video/mp4']::text[];

-- Public read on videos
drop policy if exists "Videos are publicly readable" on videos;
drop policy if exists "Service role can insert videos" on videos;
drop policy if exists "Service role can update videos" on videos;
create policy "Videos are publicly readable" on videos for select using (true);
revoke select on videos from anon, authenticated;
grant select (id, youtube_id, title, channel_name, channel_id, view_count, like_count, duration_seconds, thumbnail_url, license, cc_license_type, category, published_at, fetched_at, created_at) on videos to anon, authenticated;
revoke insert, update, delete on videos from anon, authenticated;

-- User data and credentials are server-only; routes scope every query to owner_google_sub.
drop policy if exists "Clip queue readable" on clip_queue;
drop policy if exists "Clip queue insertable" on clip_queue;
drop policy if exists "Clip queue updatable" on clip_queue;
drop policy if exists "Clip queue deletable" on clip_queue;
drop policy if exists "Agent memory readable" on agent_memory;
drop policy if exists "Agent memory writable" on agent_memory;
drop policy if exists "Captions readable" on clip_captions;
drop policy if exists "Captions insertable" on clip_captions;
drop policy if exists "Predictions readable" on virality_predictions;
drop policy if exists "Predictions insertable" on virality_predictions;
drop policy if exists "Posts readable" on posts;
drop policy if exists "Posts insertable" on posts;
drop policy if exists "Posts updatable" on posts;

revoke all on connected_channels, processing_jobs, creator_preferences, clip_queue, social_accounts, posts, agent_memory, clip_captions, virality_predictions, user_consents from anon, authenticated;
grant all on connected_channels, processing_jobs, creator_preferences, clip_queue, social_accounts, posts, agent_memory, clip_captions, virality_predictions, user_consents to service_role;
