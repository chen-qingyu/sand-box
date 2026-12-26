import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { intranetAnonymousAuth, type AuthProvider, type Principal } from './auth'
import { HttpError } from './errors'
import {
  readRequestPath,
  sendEmpty,
  sendJsonString,
  sendJsonValue,
} from './http-utils'
import { API_SCHEMA_VERSION, MissionService, MODEL_VERSION } from './mission-service'
import { serveStatic } from './static'

export const PERMISSIONS = {
  missionsRead: 'missions:read',
} as const

export interface SandboxServerOptions {
  authProvider?: AuthProvider
  missionService?: MissionService
  /** Absolute path to the built SPA. Defaults to <project>/dist. */
  staticRoot?: string
  logger?: Pick<Console, 'info' | 'error'>
}

const DEFAULT_STATIC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const startedAt = Date.now()

interface RequestScope {
  request: IncomingMessage
  response: ServerResponse
  url: URL
  requestId: string
  service: MissionService
  authProvider: AuthProvider
  staticRoot: string
  log: Pick<Console, 'info' | 'error'>
}

function commonHeaders(requestId: string): Record<string, string> {
  return {
    'X-Request-Id': requestId,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  }
}

function sendError(
  scope: RequestScope,
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): void {
  sendJsonValue(scope.request, scope.response, status, {
    error: { code, message, requestId: scope.requestId },
  }, {
    headers: { ...commonHeaders(scope.requestId), ...headers },
    cacheControl: 'no-store',
  })
}

async function requirePrincipal(scope: RequestScope, permission?: string): Promise<Principal> {
  let principal: Principal | null
  try {
    principal = await scope.authProvider.authenticate(scope.request)
  } catch (error) {
    scope.log.error(`[auth] provider failed request=${scope.requestId}`, error)
    throw new HttpError(503, 'AUTH_UNAVAILABLE', '鉴权服务暂时不可用')
  }
  if (!principal) {
    throw new HttpError(401, 'UNAUTHENTICATED', '需要登录后访问')
  }
  if (permission && !principal.permissions.includes(permission)) {
    throw new HttpError(403, 'FORBIDDEN', '当前身份没有访问该资源的权限')
  }
  return principal
}

function isNotModified(request: IncomingMessage, etag: string): boolean {
  const ifNoneMatch = request.headers['if-none-match']
  if (!ifNoneMatch) return false
  return ifNoneMatch.split(',').some((candidate) => {
    const tag = candidate.trim()
    return tag === etag || tag === `W/${etag}` || tag === '*'
  })
}

async function handleApi(scope: RequestScope): Promise<void> {
  const { request, response, url } = scope
  const method = request.method ?? 'GET'
  const path = url.pathname

  if (path === '/api/v1/health') {
    if (method !== 'GET' && method !== 'HEAD') {
      sendError(scope, 405, 'METHOD_NOT_ALLOWED', '仅支持 GET', { Allow: 'GET, HEAD' })
      return
    }
    sendJsonValue(request, response, 200, {
      data: {
        status: 'ok',
        schemaVersion: API_SCHEMA_VERSION,
        modelVersion: MODEL_VERSION,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        ...scope.service.stats(),
      },
      requestId: scope.requestId,
    }, { headers: commonHeaders(scope.requestId) })
    return
  }

  if (!path.startsWith('/api/v1/')) {
    sendError(scope, 404, 'NOT_FOUND', '接口不存在')
    return
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendError(scope, 405, 'METHOD_NOT_ALLOWED', '仅支持 GET', { Allow: 'GET, HEAD' })
    return
  }

  const principal = await requirePrincipal(scope, PERMISSIONS.missionsRead)

  if (path === '/api/v1/me') {
    sendJsonValue(request, response, 200, {
      data: { id: principal.id, displayName: principal.displayName, permissions: principal.permissions },
      requestId: scope.requestId,
    }, { headers: commonHeaders(scope.requestId), cacheControl: 'private, no-store' })
    return
  }

  if (path === '/api/v1/catalog') {
    sendJsonValue(request, response, 200, {
      data: scope.service.getCatalog(),
      requestId: scope.requestId,
    }, {
      headers: { ...commonHeaders(scope.requestId), Vary: 'Authorization, Cookie' },
      cacheControl: 'private, no-cache',
    })
    return
  }

  if (path === '/api/v1/missions') {
    sendJsonValue(request, response, 200, {
      data: scope.service.listMissions(),
      requestId: scope.requestId,
    }, {
      headers: { ...commonHeaders(scope.requestId), Vary: 'Authorization, Cookie' },
      cacheControl: 'private, no-cache',
    })
    return
  }

  const modelMatch = /^\/api\/v1\/missions\/([^/]+)\/model$/.exec(path)
  if (modelMatch) {
    let missionId: string
    try {
      missionId = decodeURIComponent(modelMatch[1])
    } catch {
      throw new HttpError(400, 'BAD_MISSION_ID', '任务 ID 无法解析')
    }
    const entry = scope.service.getModel(missionId)
    if (!entry) {
      throw new HttpError(404, 'MISSION_NOT_FOUND', `未找到任务：${missionId}`)
    }
    const headers: Record<string, string> = {
      ...commonHeaders(scope.requestId),
      'X-Model-Version': MODEL_VERSION,
      Vary: 'Authorization, Cookie',
    }
    if (isNotModified(request, entry.etag)) {
      sendEmpty(request, response, 304, { ...headers, ETag: entry.etag, 'Cache-Control': 'private, no-cache' })
      return
    }
    sendJsonString(request, response, 200, entry.json, {
      etag: entry.etag,
      cacheControl: 'private, no-cache',
      headers,
    })
    return
  }

  throw new HttpError(404, 'NOT_FOUND', '接口不存在')
}

async function handleRequest(scope: RequestScope): Promise<void> {
  const { request, response, url } = scope
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    await handleApi(scope)
    return
  }
  await serveStatic(request, response, url.pathname, scope.staticRoot)
}

/**
 * Composition root: the HTTP server owns auth, API routing, model cache and
 * static hosting. It has no dependency on Vite or any internet service.
 */
export function createSandboxServer(options: SandboxServerOptions = {}): Server {
  const service = options.missionService ?? new MissionService()
  const authProvider = options.authProvider ?? intranetAnonymousAuth
  const staticRoot = resolve(options.staticRoot ?? DEFAULT_STATIC_ROOT)
  const log = options.logger ?? console

  return createServer((request, response) => {
    const requestId = randomUUID().slice(0, 8)
    const url = readRequestPath(request)
    const scope: RequestScope = {
      request,
      response,
      url,
      requestId,
      service,
      authProvider,
      staticRoot,
      log,
    }
    const started = Date.now()
    handleRequest(scope)
      .catch((error: unknown) => {
        if (response.headersSent) {
          response.destroy(error instanceof Error ? error : undefined)
          return
        }
        if (error instanceof HttpError) {
          sendError(scope, error.status, error.code, error.message)
          return
        }
        log.error(`[api] unhandled error request=${requestId}`, error)
        sendError(scope, 500, 'INTERNAL_ERROR', '服务端处理请求时发生错误')
      })
      .finally(() => {
        if (url.pathname.startsWith('/api/')) {
          log.info?.(`[api] ${request.method} ${url.pathname} ${response.statusCode} ${Date.now() - started}ms ${requestId}`)
        }
      })
  })
}
