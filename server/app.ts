import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import cookie from '@fastify/cookie'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { z } from 'zod'
import {
  PERMISSIONS,
  ROLES,
  hashPassword,
  hashToken,
  isRole,
  newToken,
  normalizeRoles,
  passwordPolicyError,
  permissionsForRoles,
  safeEqual,
  verifyPassword,
  type Principal,
  type Role,
} from './auth-core'
import { recordAudit, verifyAuditChain } from './audit'
import type { AppConfig } from './config'
import type { Db } from './db/client'
import { pendingMigrations, MIGRATIONS } from './db/migrations'
import { HttpError } from './errors'
import { API_CONTRACT, APP_NAME, APP_VERSION, BUILD_COMMIT, BUILD_TIME, MODEL_VERSION, appInfo } from './meta'
import {
  approveMissionRevision,
  getMissionModelDocument,
  importMissionRevision,
  listAdminRevisions,
  listPublishedMissions,
  publishMissionRevision,
  retireMissionRevision,
  type Actor,
} from './missions'
import { createReport, getReport, listReports } from './reports'
import { serveStatic } from './static'
import { createUserRecord, listUsers, updateUserRecord } from './users'

declare module 'fastify' {
  interface FastifyRequest {
    principal: Principal | null
    principalResolved: boolean
  }
}

const SESSION_COOKIE = 'mr_session'
const DEFAULT_STATIC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const startedAt = Date.now()

export interface BuildAppOptions {
  config: AppConfig
  db: Db
  logger?: boolean | { level: string }
  staticRoot?: string
}

const LoginSchema = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(200) })
const CreateUserSchema = z.object({
  username: z.string().min(1),
  displayName: z.string().min(1).max(80),
  password: z.string().min(1).max(200),
  roles: z.array(z.string()),
})
const UpdateUserSchema = z
  .object({
    displayName: z.string().min(1).max(80).optional(),
    roles: z.array(z.string()).optional(),
    status: z.enum(['active', 'disabled']).optional(),
    password: z.string().min(1).max(200).optional(),
  })
  .strict()

interface ThrottleEntry {
  failures: number
  resetAt: number
}

function normalizeIp(ip: string | undefined): string {
  return (ip ?? '').replace(/^::ffff:/, '')
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
}

export function isTrustedProxy(remoteAddress: string | undefined, trusted: readonly string[]): boolean {
  const remote = normalizeIp(remoteAddress)
  if (!remote) return false
  for (const rawEntry of trusted) {
    const entry = normalizeIp(rawEntry.trim())
    if (!entry) continue
    if (entry.includes('/')) {
      const [network, bitsText] = entry.split('/')
      const bits = Number(bitsText)
      const base = ipv4ToInt(network)
      const candidate = ipv4ToInt(remote)
      if (base === null || candidate === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
      if ((base & mask) === (candidate & mask)) return true
    } else if (entry === remote) {
      return true
    }
  }
  return false
}

function headerValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function principalView(principal: Principal) {
  return {
    id: principal.id,
    username: principal.username,
    displayName: principal.displayName,
    roles: principal.roles,
    permissions: principal.permissions,
    authMode: principal.authMode,
    csrfToken: principal.authMode === 'local' ? principal.csrfToken ?? null : null,
  }
}

export function securityHeaders(isProduction: boolean): Record<string, string> {
  // CesiumJS instantiates small WASM helpers (e.g. its geometry / compression
  // paths). 'wasm-unsafe-eval' allows WebAssembly only; it does not enable JS eval.
  const scriptSrc = isProduction
    ? "'self' 'wasm-unsafe-eval'"
    : "'self' 'unsafe-inline' 'wasm-unsafe-eval'"
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self' ws: wss:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  }
}

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const { config, db } = options
  // Only the explicit loopback dev mode gets the relaxed inline-script CSP used by Vite HMR.
  // Local and proxy authentication modes always receive the strict production policy.
  const isProduction = config.auth.mode !== 'dev-anonymous'
  const staticRoot = resolve(options.staticRoot ?? config.staticRoot ?? DEFAULT_STATIC_ROOT)
  const app = Fastify({
    logger: options.logger ?? { level: config.logLevel },
    genReqId: (request) => {
      const fromHeader = headerValue(request.headers['x-request-id'])
      return fromHeader ? fromHeader.slice(0, 64) : randomUUID().slice(0, 8)
    },
    bodyLimit: 5 * 1024 * 1024,
    trustProxy: false,
  })

  app.register(cookie)

  app.decorateRequest('principal', null)
  app.decorateRequest('principalResolved', false)

  app.addHook('onRequest', async (request, reply) => {
    const headers = securityHeaders(isProduction)
    for (const [key, value] of Object.entries(headers)) reply.raw.setHeader(key, value)
    reply.raw.setHeader('X-Request-Id', request.id)
  })

  // ---------------------------------------------------------------------------
  // Authentication
  // ---------------------------------------------------------------------------
  const throttle = new Map<string, ThrottleEntry>()
  const throttleLimit = 5
  const throttleWindowMs = 15 * 60 * 1000

  function throttleBlocked(key: string): boolean {
    const entry = throttle.get(key)
    if (!entry) return false
    if (Date.now() > entry.resetAt) {
      throttle.delete(key)
      return false
    }
    return entry.failures >= throttleLimit
  }

  function throttleFail(key: string): void {
    const entry = throttle.get(key)
    if (!entry || Date.now() > entry.resetAt) {
      throttle.set(key, { failures: 1, resetAt: Date.now() + throttleWindowMs })
    } else {
      entry.failures += 1
    }
  }

  async function rolesForUser(userId: string): Promise<Role[]> {
    const rows = await db.query<{ role: string }>('select role from user_roles where user_id = $1', [userId])
    return normalizeRoles(rows.rows.map((row) => row.role))
  }

  async function authenticate(request: FastifyRequest): Promise<Principal | null> {
    if (request.principalResolved) return request.principal

    if (config.auth.mode === 'dev-anonymous') {
      const roles: Role[] = [...ROLES]
      request.principal = {
        id: 'dev-anonymous',
        username: 'dev',
        displayName: '开发访客',
        roles,
        permissions: permissionsForRoles(roles),
        authMode: 'dev-anonymous',
      }
    } else if (config.auth.mode === 'proxy') {
      const remote = request.socket.remoteAddress
      if (isTrustedProxy(remote, config.auth.trustedProxies)) {
        const username = headerValue(request.headers[config.auth.proxyUserHeader.toLowerCase()])?.trim()
        if (username) {
          const displayName =
            headerValue(request.headers[config.auth.proxyNameHeader.toLowerCase()])?.trim() || username
          const groups = (headerValue(request.headers[config.auth.proxyGroupsHeader.toLowerCase()]) ?? '')
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean)
          const roleSet = new Set<Role>()
          for (const group of groups) {
            const mapped = config.auth.groupRoles[group]
            if (mapped) for (const role of normalizeRoles(mapped)) roleSet.add(role)
            else if (isRole(group)) roleSet.add(group)
          }
          const roles = roleSet.size ? [...roleSet] : (['viewer'] as Role[])
          request.principal = {
            id: `proxy:${username}`,
            username,
            displayName,
            roles,
            permissions: permissionsForRoles(roles),
            authMode: 'proxy',
          }
        }
      }
    } else {
      const token = request.cookies[SESSION_COOKIE]
      if (token) {
        const tokenHash = hashToken(token)
        const result = await db.query<{
          user_id: string
          csrf_token: string
          username: string
          display_name: string
          status: string
          expires_at: Date | string
          last_seen_at: Date | string
        }>(
          `select s.user_id, s.csrf_token, u.username, u.display_name, u.status, s.expires_at, s.last_seen_at
           from sessions s join users u on u.id = s.user_id
           where s.token_hash = $1`,
          [tokenHash],
        )
        const session = result.rows[0]
        if (session) {
          const now = Date.now()
          const expiresAt = new Date(session.expires_at).getTime()
          const lastSeen = new Date(session.last_seen_at).getTime()
          const idleMs = config.auth.sessionIdleMinutes * 60_000
          if (session.status === 'active' && expiresAt > now && lastSeen + idleMs > now) {
            await db.query('update sessions set last_seen_at = now() where token_hash = $1', [tokenHash])
            const roles = await rolesForUser(session.user_id)
            request.principal = {
              id: session.user_id,
              username: session.username,
              displayName: session.display_name,
              roles,
              permissions: permissionsForRoles(roles),
              authMode: 'local',
              csrfToken: session.csrf_token,
              sessionToken: token,
            }
          } else {
            await db.query('delete from sessions where token_hash = $1', [tokenHash])
          }
        }
      }
    }

    request.principalResolved = true
    return request.principal
  }

  function assertCsrf(request: FastifyRequest, reply: FastifyReply, principal: Principal): void {
    if (principal.authMode !== 'local') return
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return
    const sent = headerValue(request.headers['x-csrf-token'])
    if (!sent || !principal.csrfToken || !safeEqual(sent, principal.csrfToken)) {
      throw new HttpError(403, 'CSRF_INVALID', 'CSRF 校验失败，请刷新页面后重试')
    }
    void reply
  }

  async function requirePermission(request: FastifyRequest, reply: FastifyReply, permission?: string): Promise<Principal> {
    const principal = await authenticate(request)
    if (!principal) throw new HttpError(401, 'UNAUTHENTICATED', '需要登录后访问')
    if (permission && !principal.permissions.includes(permission)) {
      throw new HttpError(403, 'FORBIDDEN', '当前账号没有执行该操作的权限')
    }
    assertCsrf(request, reply, principal)
    return principal
  }

  async function requireAnyPermission(request: FastifyRequest, reply: FastifyReply, permissions: string[]): Promise<Principal> {
    const principal = await authenticate(request)
    if (!principal) throw new HttpError(401, 'UNAUTHENTICATED', '需要登录后访问')
    if (!permissions.some((permission) => principal.permissions.includes(permission))) {
      throw new HttpError(403, 'FORBIDDEN', '当前账号没有执行该操作的权限')
    }
    assertCsrf(request, reply, principal)
    return principal
  }

  function actorOf(principal: Principal): Actor {
    return { id: principal.id, displayName: principal.displayName }
  }

  // ---------------------------------------------------------------------------
  // Health (public, no secrets)
  // ---------------------------------------------------------------------------
  app.get('/api/v1/health/live', async () => ({
    data: {
      status: 'ok',
      app: appInfo(),
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    },
  }))

  app.get('/api/v1/health/ready', async (request, reply) => {
    const checks: Record<string, 'ok' | 'error'> = { database: 'ok', migrations: 'ok' }
    let ready = true
    try {
      await db.query('select 1')
    } catch {
      checks.database = 'error'
      ready = false
    }
    try {
      const pending = await pendingMigrations(db)
      if (pending.length) {
        checks.migrations = 'error'
        ready = false
      }
    } catch {
      checks.migrations = 'error'
      ready = false
    }
    const body = {
      data: { status: ready ? 'ready' : 'not_ready', checks, app: appInfo() },
      requestId: request.id,
    }
    if (!ready) return reply.code(503).send(body)
    return body
  })

  // ---------------------------------------------------------------------------
  // Auth endpoints
  // ---------------------------------------------------------------------------
  app.post('/api/v1/auth/login', async (request, reply) => {
    if (config.auth.mode !== 'local') throw new HttpError(404, 'NOT_FOUND', '接口不存在')
    const parsed = LoginSchema.safeParse(request.body)
    if (!parsed.success) throw new HttpError(400, 'INVALID_LOGIN', '请输入用户名和密码')
    const username = parsed.data.username.trim().toLowerCase()
    const throttleKey = `${normalizeIp(request.socket.remoteAddress)}:${username}`
    if (throttleBlocked(throttleKey)) throw new HttpError(429, 'TOO_MANY_ATTEMPTS', '登录失败次数过多，请稍后再试')

    const userResult = await db.query<{
      id: string
      username: string
      display_name: string
      password_hash: string
      status: string
    }>('select id, username, display_name, password_hash, status from users where username = $1', [username])
    const user = userResult.rows[0]
    const ok = Boolean(user && user.status === 'active' && verifyPassword(parsed.data.password, user.password_hash))
    if (!ok || !user) {
      throttleFail(throttleKey)
      await db.transaction(async (tx) => {
        await recordAudit(tx, {
          actorId: user?.id ?? null,
          actorName: username || 'unknown',
          action: 'auth.login',
          outcome: 'failure',
          requestId: request.id,
          details: { reason: user ? 'invalid_credentials_or_disabled' : 'unknown_user' },
        })
      })
      throw new HttpError(401, 'INVALID_CREDENTIALS', '用户名或密码错误')
    }
    throttle.delete(throttleKey)
    const roles = await rolesForUser(user.id)
    const token = newToken()
    const csrfToken = newToken()
    const expiresAt = new Date(Date.now() + config.auth.sessionHours * 3600_000).toISOString()
    const principal: Principal = {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      roles,
      permissions: permissionsForRoles(roles),
      authMode: 'local',
      csrfToken,
      sessionToken: token,
    }
    await db.transaction(async (tx) => {
      await tx.query('delete from sessions where expires_at <= now()')
      await tx.query(
        `insert into sessions (token_hash, user_id, csrf_token, expires_at, ip, user_agent)
         values ($1,$2,$3,$4,$5,$6)`,
        [
          hashToken(token),
          user.id,
          csrfToken,
          expiresAt,
          normalizeIp(request.socket.remoteAddress) || null,
          (request.headers['user-agent'] ?? '').slice(0, 300) || null,
        ],
      )
      await tx.query('update users set last_login_at = now(), updated_at = now() where id = $1', [user.id])
      await recordAudit(tx, {
        actorId: user.id,
        actorName: user.display_name,
        action: 'auth.login',
        requestId: request.id,
        details: { username: user.username },
      })
    })
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: config.auth.secureCookies,
      maxAge: config.auth.sessionHours * 3600,
    })
    return { data: principalView(principal), requestId: request.id }
  })

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const principal = await requirePermission(request, reply)
    if (principal.authMode === 'local' && principal.sessionToken) {
      await db.transaction(async (tx) => {
        await tx.query('delete from sessions where token_hash = $1', [hashToken(principal.sessionToken!)])
        await recordAudit(tx, {
          actorId: principal.id,
          actorName: principal.displayName,
          action: 'auth.logout',
          requestId: request.id,
        })
      })
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' })
    return { data: { ok: true }, requestId: request.id }
  })

  app.get('/api/v1/auth/me', async (request) => {
    const principal = await authenticate(request)
    if (!principal) throw new HttpError(401, 'UNAUTHENTICATED', '需要登录后访问')
    return { data: principalView(principal), requestId: request.id }
  })

  // ---------------------------------------------------------------------------
  // Mission reading
  // ---------------------------------------------------------------------------
  app.get('/api/v1/missions', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.missionsRead)
    return {
      data: await listPublishedMissions(db),
      meta: { app: appInfo(), modelVersion: MODEL_VERSION },
      requestId: request.id,
    }
  })

  app.get('/api/v1/missions/:id/model', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.missionsRead)
    const { id } = request.params as { id: string }
    if (!id || id.length > 100) throw new HttpError(400, 'BAD_MISSION_ID', '任务 ID 无效')
    let doc
    try {
      doc = await getMissionModelDocument(db, id)
    } catch (error) {
      request.log.error(error)
      throw new HttpError(500, 'MODEL_BUILD_FAILED', '任务模型生成失败')
    }
    if (!doc) throw new HttpError(404, 'MISSION_NOT_FOUND', `未找到已发布任务或审批已过期：${id}`)
    return { data: doc.model, meta: doc.meta, requestId: request.id }
  })

  // ---------------------------------------------------------------------------
  // Reports
  // ---------------------------------------------------------------------------
  app.post('/api/v1/missions/:id/reports', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.reportsCreate)
    const { id } = request.params as { id: string }
    const record = await createReport(db, actorOf(principal) as { id: string; displayName: string }, id, request.id)
    return reply.code(201).send({
      data: {
        id: record.id,
        sha256: record.sha256,
        createdAt: record.createdAt,
        printUrl: `/?report=${encodeURIComponent(record.id)}`,
        snapshot: record.snapshot,
      },
      requestId: request.id,
    })
  })

  app.get('/api/v1/reports', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.reportsRead)
    return { data: await listReports(db), requestId: request.id }
  })

  app.get('/api/v1/reports/:id', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.reportsRead)
    const { id } = request.params as { id: string }
    const record = await getReport(db, id)
    if (!record) throw new HttpError(404, 'REPORT_NOT_FOUND', '未找到该汇报摘要')
    return { data: record, requestId: request.id }
  })

  // ---------------------------------------------------------------------------
  // Admin: mission data packages
  // ---------------------------------------------------------------------------
  const dataAdminAny = [
    PERMISSIONS.missionsDraft,
    PERMISSIONS.missionsApprove,
    PERMISSIONS.missionsPublish,
    PERMISSIONS.missionsRetire,
  ]

  app.get('/api/v1/admin/missions', async (request, reply) => {
    await requireAnyPermission(request, reply, [...dataAdminAny, PERMISSIONS.systemManage])
    return { data: await listAdminRevisions(db), requestId: request.id }
  })

  app.post('/api/v1/admin/missions/import', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.missionsDraft)
    const created = await importMissionRevision(db, actorOf(principal), request.body, request.id)
    return reply.code(201).send({ data: created, requestId: request.id })
  })

  app.post('/api/v1/admin/missions/:revisionId/approve', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.missionsApprove)
    const { revisionId } = request.params as { revisionId: string }
    const item = await approveMissionRevision(
      db,
      { id: principal.id, displayName: principal.displayName },
      revisionId,
      request.body,
      request.id,
    )
    return { data: item, requestId: request.id }
  })

  app.post('/api/v1/admin/missions/:revisionId/publish', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.missionsPublish)
    const { revisionId } = request.params as { revisionId: string }
    const item = await publishMissionRevision(
      db,
      { id: principal.id, displayName: principal.displayName },
      revisionId,
      request.id,
    )
    return { data: item, requestId: request.id }
  })

  app.post('/api/v1/admin/missions/:revisionId/retire', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.missionsRetire)
    const { revisionId } = request.params as { revisionId: string }
    const item = await retireMissionRevision(
      db,
      { id: principal.id, displayName: principal.displayName },
      revisionId,
      request.body,
      request.id,
    )
    return { data: item, requestId: request.id }
  })

  // ---------------------------------------------------------------------------
  // Admin: users, audit, system
  // ---------------------------------------------------------------------------
  app.get('/api/v1/admin/users', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.usersManage)
    return { data: await listUsers(db), requestId: request.id }
  })

  app.post('/api/v1/admin/users', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.usersManage)
    const parsed = CreateUserSchema.safeParse(request.body)
    if (!parsed.success) throw new HttpError(400, 'INVALID_USER', parsed.error.issues[0]?.message ?? '用户信息无效')
    const created = await db.transaction(async (tx) => {
      const user = await createUserRecord(tx, parsed.data)
      await recordAudit(tx, {
        actorId: principal.id,
        actorName: principal.displayName,
        action: 'user.create',
        targetType: 'user',
        targetId: user.id,
        requestId: request.id,
        details: { username: user.username, roles: user.roles },
      })
      return user
    })
    return reply.code(201).send({ data: created, requestId: request.id })
  })

  app.patch('/api/v1/admin/users/:id', async (request, reply) => {
    const principal = await requirePermission(request, reply, PERMISSIONS.usersManage)
    const { id } = request.params as { id: string }
    const parsed = UpdateUserSchema.safeParse(request.body)
    if (!parsed.success) throw new HttpError(400, 'INVALID_USER', parsed.error.issues[0]?.message ?? '用户信息无效')
    const updated = await db.transaction(async (tx) => {
      const user = await updateUserRecord(tx, id, parsed.data)
      await recordAudit(tx, {
        actorId: principal.id,
        actorName: principal.displayName,
        action: 'user.update',
        targetType: 'user',
        targetId: id,
        requestId: request.id,
        details: {
          fields: Object.keys(parsed.data),
          ...(parsed.data.roles ? { roles: user.roles } : {}),
          ...(parsed.data.status ? { status: user.status } : {}),
        },
      })
      return user
    })
    return { data: updated, requestId: request.id }
  })

  app.get('/api/v1/admin/audit', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.auditRead)
    const query = request.query as { limit?: string; outcome?: string; action?: string }
    const limit = Math.max(1, Math.min(200, Number.parseInt(query.limit ?? '50', 10) || 50))
    const clauses: string[] = []
    const params: unknown[] = []
    if (query.outcome === 'success' || query.outcome === 'failure') {
      params.push(query.outcome)
      clauses.push(`outcome = $${params.length}`)
    }
    if (query.action) {
      params.push(query.action)
      clauses.push(`action = $${params.length}`)
    }
    params.push(limit)
    const rows = await db.query(
      `select id, ts, actor_id, actor_name, action, target_type, target_id, outcome,
              request_id, details, prev_hash, hash
       from audit_log ${clauses.length ? `where ${clauses.join(' and ')}` : ''}
       order by id desc limit $${params.length}`,
      params,
    )
    const chain = await verifyAuditChain(db)
    return { data: { items: rows.rows, chain, count: rows.rows.length }, requestId: request.id }
  })

  app.get('/api/v1/admin/system', async (request, reply) => {
    await requirePermission(request, reply, PERMISSIONS.systemManage)
    const [missions, users, reports, audits, chain] = await Promise.all([
      db.query<{ count: string }>('select count(*)::text as count from mission_revisions'),
      db.query<{ count: string }>('select count(*)::text as count from users'),
      db.query<{ count: string }>('select count(*)::text as count from reports'),
      db.query<{ count: string }>('select count(*)::text as count from audit_log'),
      verifyAuditChain(db),
    ])
    return {
      data: {
        app: appInfo(),
        apiContract: API_CONTRACT,
        migrations: { applied: MIGRATIONS.length - (await pendingMigrations(db)).length, expected: MIGRATIONS.length },
        dbDriver: db.driver,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        counts: {
          missionRevisions: Number(missions.rows[0]?.count ?? 0),
          users: Number(users.rows[0]?.count ?? 0),
          reports: Number(reports.rows[0]?.count ?? 0),
          audit: Number(audits.rows[0]?.count ?? 0),
        },
        auditChain: chain,
        build: { commit: BUILD_COMMIT, time: BUILD_TIME },
      },
      requestId: request.id,
    }
  })

  // ---------------------------------------------------------------------------
  // Static SPA fallback (non-API routes)
  // ---------------------------------------------------------------------------
  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({
        error: { code: 'NOT_FOUND', message: '接口不存在', requestId: request.id },
      })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return reply.code(405).send({ error: { code: 'METHOD_NOT_ALLOWED', message: '仅支持 GET', requestId: request.id } })
    }
    let pathname: string
    try {
      pathname = new URL(request.url, 'http://localhost').pathname
    } catch {
      pathname = '/'
    }
    reply.hijack()
    try {
      await serveStatic(request.raw, reply.raw, pathname, staticRoot)
    } catch (error) {
      request.log.error(error)
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
        reply.raw.end('Internal error')
      } else {
        reply.raw.destroy()
      }
    }
  })

  // ---------------------------------------------------------------------------
  // Error formatting
  // ---------------------------------------------------------------------------
  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.status).send({
        error: { code: error.code, message: error.message, requestId: request.id },
      })
    }
    const statusCode = (error as { statusCode?: number })?.statusCode
    if (statusCode === 400) {
      return reply.code(400).send({
        error: { code: 'BAD_REQUEST', message: '请求格式无效', requestId: request.id },
      })
    }
    request.log.error(error)
    return reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: '服务端处理请求时发生错误', requestId: request.id },
    })
  })

  return app
}

export { APP_NAME, APP_VERSION, MODEL_VERSION, hashPassword, passwordPolicyError }
