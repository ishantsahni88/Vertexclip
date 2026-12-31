import type { Platform } from '@/types'

const integrationEnv: Record<Platform, string> = {
  tiktok: 'NANGO_TIKTOK_INTEGRATION_ID',
  instagram: 'NANGO_INSTAGRAM_INTEGRATION_ID',
  youtube_shorts: 'NANGO_YOUTUBE_INTEGRATION_ID',
  facebook: 'NANGO_FACEBOOK_INTEGRATION_ID',
}

export function platformIntegrationId(platform: string): string | null {
  if (platform !== 'youtube_shorts') return null
  return process.env[integrationEnv.youtube_shorts]?.trim() || null
}

export function configuredSocialPlatforms() {
  return (['youtube_shorts'] as Platform[]).map(platform => ({
    platform,
    configured: !!platformIntegrationId(platform),
  }))
}

export function nangoApiKey() {
  return process.env.NANGO_SECRET_KEY?.trim() || null
}

export async function nangoFetch(path: string, init: RequestInit = {}) {
  const apiKey = nangoApiKey()
  if (!apiKey) throw new Error('Nango is not configured. Add NANGO_SECRET_KEY in the server environment.')
  return fetch(`https://api.nango.dev${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    cache: 'no-store',
    signal: init.signal || AbortSignal.timeout(20000),
  })
}
