async function dispatchUploadCheck(env, cron) {
  if (!env.APP_URL || !env.CRON_SECRET) throw new Error('APP_URL and CRON_SECRET must be configured on vertexclip-scheduler.')

  const appUrl = new URL(env.APP_URL)
  if (appUrl.protocol !== 'https:' && appUrl.hostname !== 'localhost' && appUrl.hostname !== '127.0.0.1') {
    throw new Error('APP_URL must use HTTPS outside local development.')
  }

  const endpoint = new URL('/api/cron/detect-uploads', appUrl)
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500)
    throw new Error(`Upload cron returned HTTP ${response.status}: ${detail}`)
  }

  const result = await response.json()
  console.log(JSON.stringify({
    cron,
    checked: result.checked ?? 0,
    detected: result.detected ?? 0,
    scheduled: result.scheduled ?? 0,
    scheduleErrors: result.scheduleErrors ?? 0,
  }))
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(dispatchUploadCheck(env, controller.cron).catch(error => {
      console.error('VertexClip scheduled upload check failed:', error instanceof Error ? error.message : 'unknown error')
    }))
  },
}
