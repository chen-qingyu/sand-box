import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Zero-dependency static server for the offline demo build.
// Usage: npm run offline   (or: node scripts/serve-dist.mjs --port 4173)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const argPort = process.argv.indexOf('--port')
const port = Number(argPort >= 0 ? process.argv[argPort + 1] : process.env.PORT || 4173)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    let pathname = decodeURIComponent(url.pathname)
    if (pathname === '/') pathname = '/index.html'
    const candidate = path.resolve(root, '.' + pathname)
    if (candidate !== root && !candidate.startsWith(root + path.sep)) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Forbidden')
      return
    }
    let file = candidate
    try {
      const info = await stat(file)
      if (info.isDirectory()) file = path.join(file, 'index.html')
    } catch {
      if (path.extname(pathname)) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        response.end('Not found')
        return
      }
      // Single-page app: unknown non-asset routes fall back to index.html.
      file = path.join(root, 'index.html')
    }
    const data = await readFile(file)
    response.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    response.end(data)
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(`SandBox static server error: ${String(error)}`)
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`\nSandBox v2 offline demo → http://127.0.0.1:${port}/\n`)
  console.log('Close this window or press Ctrl+C to stop the local server.\n')
})
