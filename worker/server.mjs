import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createClient } from '@supabase/supabase-js'

const port = Number(process.env.PORT || 8788)
const workerToken = process.env.WORKER_TOKEN
const supabaseUrl = process.env.SUPABASE_URL
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY
const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg'
const maxSourceBytes = 524_288_000
const maxRenderedBytes = 300_000_000
const platforms = new Set(['tiktok', 'instagram', 'youtube_shorts', 'facebook'])

if (!workerToken || workerToken.length < 32) throw new Error('WORKER_TOKEN must contain at least 32 characters.')
if (!supabaseUrl || !supabaseAnonKey) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required.')

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

function authorized(request) {
  const supplied = request.headers.authorization || ''
  const expected = `Bearer ${workerToken}`
  if (supplied.length !== expected.length) return false
  let mismatch = 0
  for (let index = 0; index < expected.length; index++) mismatch |= supplied.charCodeAt(index) ^ expected.charCodeAt(index)
  return mismatch === 0
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 64 * 1024) throw new Error('Request is too large.')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new Error('Request body must be valid JSON.') }
}

function validateSignedUrl(value, bucket) {
  let url
  try { url = new URL(value) } catch { throw new Error('The signed media URL is invalid.') }
  const configured = new URL(supabaseUrl)
  if (url.protocol !== 'https:' || url.origin !== configured.origin || !url.pathname.startsWith(`/storage/v1/object/sign/${bucket}/`)) {
    throw new Error('The signed media URL does not point to the expected private Supabase bucket.')
  }
  return url
}

async function downloadSignedMedia(value, bucket, targetPath) {
  const url = validateSignedUrl(value, bucket)
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok || !response.body) throw new Error(`Could not download authorized source media (HTTP ${response.status}).`)
  const length = Number(response.headers.get('content-length') || 0)
  if (length > maxSourceBytes) throw new Error('Source video is larger than 500 MB.')
  await pipeline(Readable.fromWeb(response.body), createWriteStream(targetPath, { flags: 'wx' }))
  const details = await stat(targetPath)
  if (details.size > maxSourceBytes) throw new Error('Source video is larger than 500 MB.')
  return details.size
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const process = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let errorTail = ''
    process.stderr.on('data', chunk => { errorTail = `${errorTail}${chunk}`.slice(-6000) })
    process.once('error', reject)
    process.once('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg exited with code ${code}: ${errorTail.slice(-1200)}`)))
  })
}

function validStoragePath(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{2,128}\/[A-Fa-f0-9-]{16,64}\.mp4$/.test(value) && !value.includes('..')
}

async function renderClip(body) {
  const start = Number(body.segment?.startSeconds)
  const end = Number(body.segment?.endSeconds)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end - start > 90) throw new Error('The requested clip range must be between 1 and 90 seconds.')
  const upload = body.renderedOutput
  if (upload?.bucket !== 'rendered-clips' || !validStoragePath(upload.path) || typeof upload.uploadToken !== 'string' || upload.uploadToken.length < 20) {
    throw new Error('The private rendered upload target is invalid.')
  }

  const directory = await mkdtemp(join(tmpdir(), 'vertexclip-render-'))
  const sourcePath = join(directory, 'source')
  const outputPath = join(directory, 'render.mp4')
  try {
    await downloadSignedMedia(body.source?.mediaUrl, 'source-media', sourcePath)
    await runFfmpeg([
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', String(start), '-i', sourcePath, '-t', String(end - start),
      '-map', '0:v:0', '-map', '0:a?',
      '-vf', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
      '-f', 'mp4', outputPath,
    ])
    const outputStat = await stat(outputPath)
    if (!outputStat.size || outputStat.size > maxRenderedBytes) throw new Error('Rendered MP4 is empty or larger than 300 MB.')
    const file = await readFile(outputPath)
    const { error } = await supabase.storage.from('rendered-clips').uploadToSignedUrl(upload.path, upload.uploadToken, file, {
      contentType: 'video/mp4',
      upsert: true,
    })
    if (error) throw new Error(`Could not write the rendered clip to private storage: ${error.message}`)
    return { status: 'ready', clipId: body.clipId }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function publishYouTubeShort(target, body, file) {
  const accessToken = target.credentials?.access_token
  if (typeof accessToken !== 'string' || !accessToken) throw new Error('YouTube access token is missing.')
  const title = String(body.title || 'Short clip').slice(0, 100)
  const description = [String(body.caption || '').trim(), String(body.attribution || '').trim()].filter(Boolean).join('\n\n').slice(0, 5000)
  const createResponse = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'video/mp4',
      'X-Upload-Content-Length': String(file.length),
    },
    body: JSON.stringify({
      snippet: { title, description, categoryId: '22' },
      status: { privacyStatus: process.env.YOUTUBE_PRIVACY || 'private', selfDeclaredMadeForKids: false },
    }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!createResponse.ok) throw new Error(`YouTube could not start the upload (HTTP ${createResponse.status}). Verify the integration has the youtube.upload scope.`)
  const uploadUrl = createResponse.headers.get('location')
  if (!uploadUrl || new URL(uploadUrl).protocol !== 'https:') throw new Error('YouTube did not return a secure resumable upload URL.')
  const uploadResponse = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(file.length) },
    body: file,
    signal: AbortSignal.timeout(120_000),
  })
  const result = await uploadResponse.json().catch(() => ({}))
  if (!uploadResponse.ok || typeof result.id !== 'string') throw new Error(`YouTube did not confirm the upload (HTTP ${uploadResponse.status}).`)
  return { platform: 'youtube_shorts', status: 'posted', postId: result.id, postUrl: `https://www.youtube.com/shorts/${result.id}` }
}

async function publishClip(body) {
  if (!Array.isArray(body.targets) || body.targets.length < 1 || body.targets.length > 4) throw new Error('Choose between one and four publishing destinations.')
  const directory = await mkdtemp(join(tmpdir(), 'vertexclip-publish-'))
  const mediaPath = join(directory, 'rendered.mp4')
  try {
    await downloadSignedMedia(body.mediaUrl, 'rendered-clips', mediaPath)
    const mediaStat = await stat(mediaPath)
    if (!mediaStat.size || mediaStat.size > maxRenderedBytes) throw new Error('Rendered MP4 is empty or larger than 300 MB.')
    const file = await readFile(mediaPath)
    const results = await Promise.all(body.targets.map(async target => {
      if (!target || !platforms.has(target.platform)) return { platform: target?.platform || 'unknown', status: 'failed', error: 'Unsupported publishing platform.' }
      if (target.platform !== 'youtube_shorts') return { platform: target.platform, status: 'failed', error: 'This worker currently supports YouTube Shorts uploads only.' }
      try { return await publishYouTubeShort(target, body, file) }
      catch (error) { return { platform: target.platform, status: 'failed', error: error instanceof Error ? error.message : 'YouTube upload failed.' } }
    }))
    return { results }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

const server = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/health') return send(response, 200, { ok: true })
  if (request.method !== 'POST') return send(response, 405, { error: 'Method not allowed.' })
  if (!authorized(request)) return send(response, 401, { error: 'Unauthorized.' })
  try {
    const body = await readJson(request)
    if (request.url === '/jobs/render-clip') return send(response, 200, await renderClip(body))
    if (request.url === '/jobs/publish-clip') return send(response, 200, await publishClip(body))
    if (request.url === '/jobs/delete-user-data') return send(response, 200, { deleted: true })
    return send(response, 404, { error: 'Worker endpoint not found.' })
  } catch (error) {
    return send(response, 400, { error: error instanceof Error ? error.message : 'Worker request failed.' })
  }
})

server.listen(port, '0.0.0.0', () => console.log(`VertexClip media worker listening on ${port}`))
