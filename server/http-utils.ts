import { gzipSync } from 'node:zlib'
import type { IncomingMessage, ServerResponse } from 'node:http'

export interface ResponseExtras {
  contentType?: string
  etag?: string
  cacheControl?: string
  headers?: Record<string, string>
}

function acceptsGzip(request: IncomingMessage): boolean {
  return /\bgzip\b/i.test(request.headers['accept-encoding'] ?? '')
}

export function sendJsonValue(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  value: unknown,
  extras: ResponseExtras = {},
): void {
  sendJsonString(request, response, status, JSON.stringify(value), extras)
}

export function sendJsonString(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  json: string,
  extras: ResponseExtras = {},
): void {
  const headers: Record<string, string | number> = {
    'Content-Type': extras.contentType ?? 'application/json; charset=utf-8',
    'Cache-Control': extras.cacheControl ?? 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(extras.headers ?? {}),
  }
  if (extras.etag) headers.ETag = extras.etag

  let body: Buffer = Buffer.from(json, 'utf8')
  if (body.length > 1024 && acceptsGzip(request)) {
    headers['Content-Encoding'] = 'gzip'
    headers.Vary = 'Accept-Encoding, Authorization, Cookie'
    body = gzipSync(body, { level: 6 })
  } else if (body.length > 1024) {
    headers.Vary = 'Authorization, Cookie'
  }
  headers['Content-Length'] = body.length
  response.writeHead(status, headers)
  response.end(request.method === 'HEAD' ? undefined : body)
}

export function sendEmpty(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  headers: Record<string, string | number> = {},
): void {
  response.writeHead(status, headers)
  response.end(request.method === 'HEAD' ? undefined : undefined)
}

export function readRequestPath(request: IncomingMessage): URL {
  return new URL(request.url ?? '/', 'http://sandbox.internal')
}
