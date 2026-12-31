# VertexClip deployment guide

## Database

Create a Supabase project and run `scripts/schema.sql` in its SQL editor. The schema keeps user channels, OAuth credentials, jobs, posts, and queues server-only. Public discovery videos remain readable to signed-in and anonymous clients.

## Environment

Copy `.env.example` to `.env.local` and configure:

- Supabase URL, anon key, and service role key
- Google OAuth client ID, secret, and callback URL (`/api/auth/google/callback`)
- A YouTube Data API key for public URL based channel lookup
- `AUTH_SECRET` (at least 32 characters) and a base64 encoded 32-byte `TOKEN_ENCRYPTION_KEY`
- `SUPPORT_EMAIL` for privacy and support requests (required before public launch)
- `CRON_SECRET` to secure scheduled upload detection
- Optional Anthropic API key and authorized clip worker URL/token
- Optional Nango environment API key and configured integration IDs for TikTok, Instagram, YouTube, and Facebook

Keep service role and signing/encryption keys server-side. Restart the development server after changing environment variables.

## Local development

```sh
npm install
npm run dev
```

The OAuth redirect URI must match the Google Cloud Console exactly. Google OAuth requests OpenID profile and YouTube read-only scopes. Keep scopes to features that are implemented and visible to users.

For an existing database, run the focused `scripts/migrations/2026-12-29-mvp-schedule.sql` migration in the Supabase SQL Editor before using scheduling. The full `scripts/schema.sql` also contains policy and constraint replacement statements and is intended for initial setup. Configure a Nango environment API key with `environment:connect_sessions:write`, `environment:connections:read_credentials`, and `environment:connections:delete`, then create a YouTube integration with the `youtube.upload` scope and set its integration ID in `.env.local` or the Cloudflare Worker secrets. Provider OAuth app approval is managed in Google's developer console.

The default development and production scripts use vinext and Vite: run `npm run dev` for local development, `npm run build` for a production Workers build, and `npm start` to preview that build locally. The equivalent explicit scripts are `npm run dev:vinext`, `npm run build:vinext`, and `npm run start:vinext`.

## Background upload detection

The Cloudflare scheduler Worker is defined in `worker/wrangler.cron.jsonc` with the five-minute expression `*/5 * * * *`. After deploying the app and setting its public `APP_URL`, configure both scheduler secrets and deploy it:

```sh
wrangler secret put APP_URL --config worker/wrangler.cron.jsonc
wrangler secret put CRON_SECRET --config worker/wrangler.cron.jsonc
npm run deploy:cron
```

For each prompt, paste the public app origin or the same cron secret configured on the app. The scheduler calls `/api/cron/detect-uploads` with that bearer token. A public HTTPS `APP_URL` also enables YouTube WebSub push notifications, with scheduled polling as a fallback and subscription renewal path. The Automation page checks the selected channel every two minutes while open.

The first background check establishes a baseline. It queues uploads that arrive after that baseline. Current video processing jobs remain queued until an authorized media/FFmpeg worker is configured. YouTube's public API does not provide source video files for clipping.

## Clip processing and publishing

Set `CLIP_WORKER_URL` and `CLIP_WORKER_TOKEN` only after the worker accepts user-provided source media. `POST /jobs/render-clip` must write the rendered MP4 to the provided private Supabase upload target and return a confirmed `ready` status. Settings can connect TikTok, Instagram, YouTube, and Facebook accounts through Nango. A user publish click calls `POST /jobs/publish-clip` with a short-lived private media URL and fresh access tokens; the worker must not retain tokens or media URLs. Return `results: [{ platform, status: "posted" | "failed", postId?, postUrl?, error? }]` and make requests idempotent by the supplied key. `POST /jobs/delete-user-data` must remove any worker-held data for an owner and confirm success. Never download or cache YouTube audiovisual content through YouTube API Services.

This repository includes a Docker worker in `worker/`. Build it with `docker build -t vertexclip-worker ./worker` and run it with `WORKER_TOKEN`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY`; set the same `WORKER_TOKEN` as the app's `CLIP_WORKER_TOKEN`. It renders user-provided source files into 720×1280 MP4 clips and publishes YouTube Shorts using a Nango connection with the `youtube.upload` scope. The MVP exposes YouTube Shorts as its publishing destination. TikTok, Instagram, and Facebook adapters are not included in this worker.

## Cloudflare Workers

The Cloudflare runtime is configured with vinext and the Cloudflare Vite plugin. The compatibility scan reports 95% compatibility with no blocking API findings. Run `npx vinext check` after framework or dependency changes, `npm run build:vinext` for a production Workers build, and `npm run start:vinext` to preview that build locally.

The build disables CDN/data caching and image optimization. Video thumbnails use their source image URLs; the project does not rely on Next.js image resizing. `cloudflare.config.ts` sets the Worker's compatibility date and asset routing. Cloudflare Node.js compatibility is enabled for the app's `node:crypto` use and Worker secrets exposed through `process.env`.

Before deployment, configure the variables and secrets listed above in the Cloudflare Worker environment, then complete authenticated staging checks for Google OAuth, Supabase, source uploads, queue processing, exports/deletion, cron detection, and WebSub. The render worker still needs to be configured separately. Deployment requires a Cloudflare account with the `cf` CLI authenticated; `npm run deploy:vinext` publishes the Worker.

## SIT/UAT status

Run `npm run build`, start the built app with `npm start`, then run `npm run test:sit` (set `SIT_BASE_URL` to another local or staging URL if needed). The smoke checks cover public pages and expected unauthenticated API denials. End-to-end sign-in, database/storage isolation, source upload, render-worker behavior, Google channel verification, data export/deletion, scheduled upload detection, and Cloudflare runtime behavior need configured staging services and credentials. Run those checks in staging before opening access to users. Set `SUPPORT_EMAIL`, deploy the privacy/terms pages, apply the schema, and verify the Google OAuth consent configuration before launch.

## Current integration status

Google sign-in requests only read scopes and verifies channel ownership. AI caption drafting can use the configured Anthropic API key. Media rendering requires a compliant worker. The Creator Rewards page links to an external campaign marketplace; campaign attribution and payouts are not imported into VertexClip. The earnings planner is an estimate only. Run the `scripts/schema.sql` migration before enabling login, and provide public Privacy and Terms URLs in the Google OAuth consent configuration.


