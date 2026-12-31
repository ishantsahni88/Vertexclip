import { randomBytes } from 'node:crypto'
import { decryptToken, encryptToken } from '@/lib/token-crypto'

export async function subscribeChannel(channelId: string, secret: string, verifyToken: string) {
  const appUrl = process.env.APP_URL
  if (!appUrl || !appUrl.startsWith('https://')) return false
  const response = await fetch('https://pubsubhubbub.appspot.com/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      'hub.callback': new URL('/api/webhooks/youtube', appUrl).toString(),
      'hub.mode': 'subscribe',
      'hub.topic': `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${channelId}`,
      'hub.verify': 'async',
      'hub.verify_token': verifyToken,
      'hub.secret': secret,
      'hub.lease_seconds': '604800',
    }),
    signal: AbortSignal.timeout(10000),
  })
  return response.ok
}

export function createWebSubCredentials() {
  return { secret: randomBytes(32).toString('base64url'), verifyToken: randomBytes(32).toString('base64url') }
}

export function encryptedWebSubCredentials(secret: string, verifyToken: string) {
  return { websub_secret_ciphertext: encryptToken(secret), websub_verify_token_ciphertext: encryptToken(verifyToken) }
}

export function decryptWebSubCredentials(secretCiphertext: string, verifyCiphertext: string) {
  return { secret: decryptToken(secretCiphertext), verifyToken: decryptToken(verifyCiphertext) }
}

