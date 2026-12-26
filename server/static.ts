import { createReadStream, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { gzipSync } from 'node:zlib'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.hdr': 'application/octet-stream',
  '.bin': 'application/octet-stream',
}

const GZIP_TYPES = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt'])
const gzipCache = new Map<string, { mtimeMs: number; body: Buffer }>()

function cacheHeaders(pathname: string, filePath: string): Record<string, string | number> {
  const ext = extname(filePath).toLowerCase()
  if (pathname.startsWith('/assets/')) return { 'Cache-Control': 'public, max-age=31536000, immutable' }
  if (ext === '.html') return { 'Cache-Control': 'no-cache' }
  return { 'Cache-Control': 'public, max-age=3600' }
}

/**
 * Zero-dependency static host for the built SPA. API routes are handled before
 * this function is called. Unknown extension-less paths fall back to index.html.
 */
export async function serveStatic(
  request: IncomingMessage,
  response: ServerResponse,
  pathname: string,
  root: string,
): Promise<void> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Method not allowed')
    return
  }

  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Bad request')
    return
  }
  if (decoded.includes('\0')) {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Bad request')
    return
  }

  const relative = decoded === '/' ? '/index.html' : decoded
  const candidate = resolve(root, `.${relative}`)
  if (candidate !== root && !candidate.startsWith(root + sep)) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Forbidden')
    return
  }

  let filePath = candidate
  try {
    if (statSync(filePath).isDirectory()) filePath = resolve(filePath, 'index.html')
  } catch {
    // handled by the existsSync checks below
  }
  if (!existsSync(filePath)) {
    const wantsAsset = extname(relative) !== ''
    const fallback = resolve(root, 'index.html')
    if (wantsAsset || !existsSync(fallback)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Not found')
      return
    }
    filePath = fallback
  }

  let info: ReturnType<typeof statSync>
  try {
    info = statSync(filePath)
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not found')
    return
  }
  if (!info.isFile()) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not found')
    return
  }

  const ext = extname(filePath).toLowerCase()
  const headers: Record<string, string | number> = {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    ...cacheHeaders(decoded, filePath),
    'X-Content-Type-Options': 'nosniff',
  }
  const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`
  headers.ETag = etag
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304, headers)
    response.end()
    return
  }

  const wantsGzip = acceptsGzip(request) && GZIP_TYPES.has(ext) && info.size < 16 * 1024 * 1024
  if (wantsGzip) {
    let cached = gzipCache.get(filePath)
    if (!cached || cached.mtimeMs !== info.mtimeMs) {
      cached = { mtimeMs: info.mtimeMs, body: gzipSync(await readFile(filePath), { level: 6 }) }
      gzipCache.set(filePath, cached)
    }
    headers['Content-Encoding'] = 'gzip'
    headers.Vary = 'Accept-Encoding'
    headers['Content-Length'] = cached.body.length
    response.writeHead(200, headers)
    response.end(request.method === 'HEAD' ? undefined : cached.body)
    return
  }

  headers['Content-Length'] = info.size
  response.writeHead(200, headers)
  if (request.method === 'HEAD') {
    response.end()
    return
  }
  await new Promise<void>((resolveStream, rejectStream) => {
    const stream = createReadStream(filePath)
    stream.on('error', rejectStream)
    stream.on('end', () => resolveStream())
    stream.pipe(response)
  })
}

function acceptsGzip(request: IncomingMessage): boolean {
  return /\bgzip\b/i.test(request.headers['accept-encoding'] ?? '')
}
