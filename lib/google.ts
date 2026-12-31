export type GoogleTokenResponse = {
  access_token: string
  expires_in: number
  refresh_token?: string
  scope: string
  token_type: string
}

export type GoogleProfile = { sub: string; email: string; name?: string; picture?: string }
export const YOUTUBE_READ_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly'
export type OwnedYouTubeChannel = {
  id: string
  title: string
  handle: string | null
  thumbnailUrl: string | null
  uploadsPlaylistId: string
  subscriberCount: number | null
}

export async function exchangeGoogleCode(code: string, verifier: string): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirect_uri: process.env.GOOGLE_REDIRECT_URI || '',
    grant_type: 'authorization_code',
    code_verifier: verifier,
  })
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok || !result.access_token) throw new Error(result.error_description || result.error || 'Google authorization code exchange failed.')
  return result as GoogleTokenResponse
}

export async function getGoogleProfile(accessToken: string): Promise<GoogleProfile> {
  const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok || !result.sub || !result.email) throw new Error('Could not verify the Google account.')
  return result as GoogleProfile
}

export async function getOwnedYouTubeChannels(accessToken: string): Promise<OwnedYouTubeChannel[]> {
  const params = new URLSearchParams({ part: 'snippet,contentDetails,statistics', mine: 'true' })
  const response = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error?.message || 'Could not read the authorized YouTube channel.')
  const channels: OwnedYouTubeChannel[] = (result.items || []).map((channel: {
    id: string
    snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } }
    contentDetails?: { relatedPlaylists?: { uploads?: string } }
    statistics?: { subscriberCount?: string }
  }) => ({
    id: channel.id,
    title: channel.snippet?.title || 'YouTube channel',
    handle: channel.snippet?.customUrl || null,
    thumbnailUrl: channel.snippet?.thumbnails?.default?.url || null,
    uploadsPlaylistId: channel.contentDetails?.relatedPlaylists?.uploads || '',
    subscriberCount: channel.statistics?.subscriberCount ? Number(channel.statistics.subscriberCount) : null,
  })).filter((channel: OwnedYouTubeChannel) => channel.uploadsPlaylistId)
  if (!channels.length) throw new Error('This Google account does not have a YouTube channel available to connect.')
  return channels
}

export async function refreshGoogleToken(refreshToken: string): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  })
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok || !result.access_token) throw new Error(result.error_description || result.error || 'Google token refresh failed.')
  return result as GoogleTokenResponse
}
