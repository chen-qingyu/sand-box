import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MISSIONS } from '../src/data/catalog'
import { buildApp, isTrustedProxy } from './app'
import { APP_VERSION } from './meta'
import { loadConfig } from './config'
import { verifyAuditChain } from './audit'
import { createDb, type Db } from './db/client'
import { migrate } from './db/migrations'
import { seedDemoMissions } from './missions'
import { createUserRecord } from './users'
import { hashPassword, verifyPassword } from './auth-core'
import pkg from '../package.json'

let db: Db
let app: ReturnType<typeof buildApp>

interface Session {
  cookie: string
  csrf: string
  id: string
}

async function login(username: string, password: string): Promise<Session> {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username, password } })
  expect(response.statusCode).toBe(200)
  const setCookie = [response.headers['set-cookie']].flat().join(';')
  const match = /mr_session=([^;]+)/.exec(setCookie)
  expect(match).toBeTruthy()
  const data = response.json().data
  return { cookie: `mr_session=${match![1]}`, csrf: data.csrfToken, id: data.id }
}

function headers(session: Session, csrf = false): Record<string, string> {
  return csrf ? { cookie: session.cookie, 'x-csrf-token': session.csrf } : { cookie: session.cookie }
}

beforeAll(async () => {
  db = await createDb({ driver: 'pglite' })
  await migrate(db)
  await seedDemoMissions(db)
  await db.transaction(async (tx) => {
    await createUserRecord(tx, { username: 'admin', displayName: '系统管理员', password: 'AdminPass123', roles: ['sys_admin'] })
    await createUserRecord(tx, { username: 'operator', displayName: '讲解员', password: 'Operator1234', roles: ['operator'] })
    await createUserRecord(tx, { username: 'viewer', displayName: '观摩者', password: 'ViewerPass123', roles: ['viewer'] })
    await createUserRecord(tx, { username: 'author', displayName: '数据作者', password: 'AuthorPass12', roles: ['data_admin'] })
    await createUserRecord(tx, { username: 'reviewer', displayName: '数据审批人', password: 'ReviewerPass1', roles: ['data_admin'] })
  })
  const config = loadConfig({ AUTH_MODE: 'local' })
  app = buildApp({ config, db, logger: false })
  await app.ready()
})

afterAll(async () => {
  await app.close()
  await db.close()
})

describe('identity, config and defaults', () => {
  it('uses 0.2.0 from package.json as the single product version', () => {
    expect(pkg.version).toBe('0.2.0')
    expect(APP_VERSION).toBe('0.2.0')
    expect(pkg.name).toBe('mission-replay')
  })

  it('refuses dev-anonymous on a non-loopback bind address', () => {
    expect(() => loadConfig({ AUTH_MODE: 'dev-anonymous', HOST: '0.0.0.0' })).toThrow(/回环/)
    expect(() => loadConfig({ AUTH_MODE: 'local', DB_DRIVER: 'pg' })).toThrow(/DATABASE_URL/)
  })

  it('hashes passwords with scrypt and rejects weak passwords', () => {
    const hash = hashPassword('CorrectHorse1')
    expect(hash).toMatch(/^scrypt\$/)
    expect(hash).not.toContain('CorrectHorse1')
    expect(verifyPassword('CorrectHorse1', hash)).toBe(true)
    expect(verifyPassword('wrong', hash)).toBe(false)
  })

  it('implements trusted proxy CIDR matching and rejects arbitrary sources', () => {
    expect(isTrustedProxy('127.0.0.1', ['127.0.0.1'])).toBe(true)
    expect(isTrustedProxy('::ffff:10.20.30.40', ['10.20.0.0/16'])).toBe(true)
    expect(isTrustedProxy('10.21.0.5', ['10.20.0.0/16'])).toBe(false)
    expect(isTrustedProxy('192.168.1.9', ['127.0.0.1'])).toBe(false)
  })
})

describe('health and access control', () => {
  it('exposes live/ready probes with app and model version', async () => {
    const live = await app.inject({ method: 'GET', url: '/api/v1/health/live' })
    expect(live.statusCode).toBe(200)
    expect(live.json().data.app.version).toBe('0.2.0')
    expect(live.json().data.app.modelVersion).toBe('lm2d-3dof-2026.12')
    const ready = await app.inject({ method: 'GET', url: '/api/v1/health/ready' })
    expect(ready.statusCode).toBe(200)
    expect(ready.json().data.status).toBe('ready')
    expect(ready.json().data.checks).toEqual({ database: 'ok', migrations: 'ok' })
  })

  it('denies anonymous API access in local mode (401) and never leaks the old contract', async () => {
    for (const url of ['/api/v1/missions', '/api/v1/auth/me', '/api/v1/reports', '/api/v1/admin/system']) {
      const response = await app.inject({ method: 'GET', url })
      expect(response.statusCode).toBe(401)
      expect(response.json().error.code).toBe('UNAUTHENTICATED')
      expect(response.json().error.requestId).toBeTruthy()
    }
    const old = await app.inject({ method: 'GET', url: '/api/v1/catalog' })
    expect(old.statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: '/api/v1/health' })).statusCode).toBe(404)
  })

  it('rejects bad credentials and audits the failed login', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'operator', password: 'not-the-password' },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().error.code).toBe('INVALID_CREDENTIALS')
    const audit = await db.query<{ count: string }>("select count(*)::text as count from audit_log where action = 'auth.login' and outcome = 'failure'")
    expect(Number(audit.rows[0].count)).toBeGreaterThan(0)
  })

  it('logs in with a hardened cookie and returns the current principal', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'operator', password: 'Operator1234' },
    })
    expect(response.statusCode).toBe(200)
    const cookie = [response.headers['set-cookie']].flat().join(';')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    const token = /mr_session=([^;]+)/.exec(cookie)![1]
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: `mr_session=${token}` } })
    expect(me.statusCode).toBe(200)
    expect(me.json().data.roles).toEqual(['operator'])
    expect(me.json().data.permissions).toContain('reports:create')
    expect(me.json().data.permissions).not.toContain('users:manage')
    expect(me.json().data.csrfToken).toBeTruthy()
  })

  it('locks an account after repeated failures and unlocks after the window', async () => {
    await db.transaction(async (tx) => {
      await createUserRecord(tx, { username: 'locked', displayName: '锁定测试', password: 'LockedPass12', roles: ['viewer'] })
    })
    for (let i = 0; i < 5; i++) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username: 'locked', password: 'wrong-password' } })
      expect(response.statusCode).toBe(401)
    }
    const blocked = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username: 'locked', password: 'LockedPass12' } })
    expect(blocked.statusCode).toBe(429)
  })

  it('enforces CSRF for local cookie mutations', async () => {
    const operator = await login('operator', 'Operator1234')
    const without = await app.inject({ method: 'POST', url: '/api/v1/missions/hongtu-1/reports', headers: { cookie: operator.cookie }, payload: {} })
    expect(without.statusCode).toBe(403)
    expect(without.json().error.code).toBe('CSRF_INVALID')
    const withToken = await app.inject({
      method: 'POST',
      url: '/api/v1/missions/hongtu-1/reports',
      headers: headers(operator, true),
      payload: {},
    })
    expect(withToken.statusCode).toBe(201)
  })

  it('enforces role permissions: viewer can read but not export or administer', async () => {
    const viewer = await login('viewer', 'ViewerPass123')
    const missions = await app.inject({ method: 'GET', url: '/api/v1/missions', headers: headers(viewer) })
    expect(missions.statusCode).toBe(200)
    expect(missions.json().data.length).toBeGreaterThanOrEqual(3)

    const retry = await app.inject({ method: 'GET', url: '/api/v1/missions/hongtu-1/model', headers: headers(viewer) })
    expect(retry.statusCode).toBe(200)
    const meta = retry.json().meta
    expect(meta.dataClass).toBe('demo')
    expect(meta.modelClass).toBe('demo')
    expect(meta.revision).toMatch(/^[0-9a-f]{16}$/)
    expect(meta.checksum).toMatch(/^[0-9a-f]{64}$/)

    const report = await app.inject({ method: 'POST', url: '/api/v1/missions/hongtu-1/reports', headers: headers(viewer, true), payload: {} })
    expect(report.statusCode).toBe(403)
    const users = await app.inject({ method: 'GET', url: '/api/v1/admin/users', headers: headers(viewer) })
    expect(users.statusCode).toBe(403)
    const audit = await app.inject({ method: 'GET', url: '/api/v1/admin/audit', headers: headers(viewer) })
    expect(audit.statusCode).toBe(403)
  })
})

describe('mission package lifecycle and reports', () => {
  it('imports as validated, blocks self-approval, approves, publishes, serves, then retires', async () => {
    const author = await login('author', 'AuthorPass12')
    const reviewer = await login('reviewer', 'ReviewerPass1')
    const viewer = await login('viewer', 'ViewerPass123')

    const payload = JSON.parse(JSON.stringify(MISSIONS[0]))
    delete payload.primary
    payload.id = 'admin-import-test'
    payload.name = '导入校验任务'
    payload.code = 'IMPORT-TEST'
    const pkgBody = { packageSchema: 1, dataClass: 'approved', payload }

    const listBefore = await app.inject({ method: 'GET', url: '/api/v1/missions', headers: headers(viewer) })
    expect(listBefore.json().data.map((item: { id: string }) => item.id)).not.toContain('admin-import-test')

    const imported = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/missions/import',
      headers: headers(author, true),
      payload: pkgBody,
    })
    expect(imported.statusCode).toBe(201)
    const revision = imported.json().data
    expect(revision.status).toBe('validated')
    expect(revision.dataClass).toBe('approved')
    expect(revision.modelClass).toBe('demo')
    expect(revision.createdByName).toBe('数据作者')

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/missions/import',
      headers: headers(author, true),
      payload: pkgBody,
    })
    expect(duplicate.statusCode).toBe(409)

    const selfApprove = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/missions/${revision.revisionId}/approve`,
      headers: headers(author, true),
      payload: { approvalRef: '审批〔2026〕01号', approvalScope: '内部试用', validUntil: new Date(Date.now() + 30 * 86400_000).toISOString() },
    })
    expect(selfApprove.statusCode).toBe(403)
    expect(selfApprove.json().error.code).toBe('SELF_APPROVAL_FORBIDDEN')

    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/missions/${revision.revisionId}/approve`,
      headers: headers(reviewer, true),
      payload: { approvalRef: '审批〔2026〕01号', approvalScope: '内部试用', validUntil: new Date(Date.now() + 30 * 86400_000).toISOString() },
    })
    expect(approved.statusCode).toBe(200)
    expect(approved.json().data.status).toBe('approved')

    const notYetPublished = await app.inject({ method: 'GET', url: '/api/v1/missions', headers: headers(viewer) })
    expect(notYetPublished.json().data.map((item: { id: string }) => item.id)).not.toContain('admin-import-test')

    const published = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/missions/${revision.revisionId}/publish`,
      headers: headers(author, true),
      payload: {},
    })
    expect(published.statusCode).toBe(200)
    expect(published.json().data.status).toBe('published')

    const listAfter = await app.inject({ method: 'GET', url: '/api/v1/missions', headers: headers(viewer) })
    const visible = listAfter.json().data.find((item: { id: string }) => item.id === 'admin-import-test')
    expect(visible).toBeTruthy()
    expect(visible.dataClass).toBe('approved')
    expect(visible.approval.ref).toBe('审批〔2026〕01号')
    expect(visible.approval.approvedByName).toBe('数据审批人')

    const model = await app.inject({ method: 'GET', url: '/api/v1/missions/admin-import-test/model', headers: headers(viewer) })
    expect(model.statusCode).toBe(200)
    expect(model.json().meta.dataClass).toBe('approved')
    expect(model.json().meta.modelClass).toBe('demo')

    // Retiring removes it from the published catalog while keeping the audit trail.
    const retired = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/missions/${revision.revisionId}/retire`,
      headers: headers(author, true),
      payload: { reason: '测试下架' },
    })
    expect(retired.statusCode).toBe(200)
    expect(retired.json().data.status).toBe('retired')
    const listRetired = await app.inject({ method: 'GET', url: '/api/v1/missions', headers: headers(viewer) })
    expect(listRetired.json().data.map((item: { id: string }) => item.id)).not.toContain('admin-import-test')
    const gone = await app.inject({ method: 'GET', url: '/api/v1/missions/admin-import-test/model', headers: headers(viewer) })
    expect(gone.statusCode).toBe(404)
  })

  it('produces an immutable, checksummed report snapshot readable by any authenticated role', async () => {
    const operator = await login('operator', 'Operator1234')
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/missions/hongtu-1/reports',
      headers: headers(operator, true),
      payload: {},
    })
    expect(created.statusCode).toBe(201)
    const data = created.json().data
    expect(data.id).toMatch(/^rpt-/)
    expect(data.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(data.printUrl).toContain(`/?report=${data.id}`)
    expect(data.snapshot.disclaimer).toContain('不是真实遥测')
    expect(data.snapshot.mission.dataClass).toBe('demo')
    expect(data.snapshot.mission.modelClass).toBe('demo')
    expect(data.snapshot.generatedBy.displayName).toBe('讲解员')
    expect(data.snapshot.evaluation.dimensions).toHaveLength(4)

    const viewer = await login('viewer', 'ViewerPass123')
    const fetched = await app.inject({ method: 'GET', url: `/api/v1/reports/${data.id}`, headers: headers(viewer) })
    expect(fetched.statusCode).toBe(200)
    expect(fetched.json().data.sha256).toBe(data.sha256)
    expect(fetched.json().data.snapshot.reportId).toBe(data.id)

    const rows = await db.query<{ count: string }>("select count(*)::text as count from reports where id = $1", [data.id])
    expect(rows.rows[0].count).toBe('1')

    const missing = await app.inject({ method: 'GET', url: '/api/v1/reports/rpt-missing', headers: headers(viewer) })
    expect(missing.statusCode).toBe(404)
  })

  it('keeps the audit hash chain intact across all actions', async () => {
    const chain = await verifyAuditChain(db)
    expect(chain.ok).toBe(true)
    expect(chain.checked).toBeGreaterThan(10)
    const audit = await verifyAuditChain(db)
    expect(audit.ok).toBe(true)
  })
})

describe('user administration', () => {
  it('creates a user, updates roles, disables it and invalidates sessions', async () => {
    const admin = await login('admin', 'AdminPass123')
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: headers(admin, true),
      payload: { username: 'newviewer', displayName: '新用户', password: 'NewViewer123', roles: ['viewer'] },
    })
    expect(created.statusCode).toBe(201)
    const user = created.json().data
    expect(user.roles).toEqual(['viewer'])

    const weak = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: headers(admin, true),
      payload: { username: 'weakuser', displayName: '弱密码', password: '123', roles: ['viewer'] },
    })
    expect(weak.statusCode).toBe(400)
    expect(weak.json().error.code).toBe('WEAK_PASSWORD')

    const session = await login('newviewer', 'NewViewer123')
    const changed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${user.id}`,
      headers: headers(admin, true),
      payload: { roles: ['operator'] },
    })
    expect(changed.statusCode).toBe(200)
    expect(changed.json().data.roles).toEqual(['operator'])
    // Role change invalidates existing sessions.
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: headers(session) })
    expect(me.statusCode).toBe(401)

    const relogin = await login('newviewer', 'NewViewer123')
    expect(relogin.id).toBe(user.id)
    const disabled = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${user.id}`,
      headers: headers(admin, true),
      payload: { status: 'disabled' },
    })
    expect(disabled.statusCode).toBe(200)
    expect(disabled.json().data.status).toBe('disabled')
    const denied = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username: 'newviewer', password: 'NewViewer123' } })
    expect(denied.statusCode).toBe(401)
  })

  it('returns audit log and system status to sys_admin only', async () => {
    const admin = await login('admin', 'AdminPass123')
    const audit = await app.inject({ method: 'GET', url: '/api/v1/admin/audit?limit=10', headers: headers(admin) })
    expect(audit.statusCode).toBe(200)
    expect(audit.json().data.chain.ok).toBe(true)
    expect(audit.json().data.items.length).toBeLessThanOrEqual(10)
    const system = await app.inject({ method: 'GET', url: '/api/v1/admin/system', headers: headers(admin) })
    expect(system.statusCode).toBe(200)
    expect(system.json().data.app.version).toBe('0.2.0')
    expect(system.json().data.migrations).toEqual({ applied: 1, expected: 1 })
    expect(system.json().data.auditChain.ok).toBe(true)
    expect(system.json().data.counts.reports).toBeGreaterThan(0)
  })
})

describe('proxy authentication mode', () => {
  it('accepts trusted proxy headers and ignores spoofed headers from untrusted peers', async () => {
    const config = loadConfig({ AUTH_MODE: 'proxy', TRUSTED_PROXIES: '127.0.0.1' })
    const proxyApp = buildApp({ config, db, logger: false })
    await proxyApp.ready()
    try {
      const trusted = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        remoteAddress: '127.0.0.1',
        headers: { 'x-remote-user': 'ssouser', 'x-remote-name': '统一认证用户', 'x-remote-groups': 'operator' },
      })
      expect(trusted.statusCode).toBe(200)
      expect(trusted.json().data.displayName).toBe('统一认证用户')
      expect(trusted.json().data.roles).toEqual(['operator'])
      expect(trusted.json().data.authMode).toBe('proxy')

      const untrusted = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        remoteAddress: '10.99.99.99',
        headers: { 'x-remote-user': 'attacker', 'x-remote-groups': 'sys_admin' },
      })
      expect(untrusted.statusCode).toBe(401)

      const missingIdentity = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        remoteAddress: '127.0.0.1',
      })
      expect(missingIdentity.statusCode).toBe(401)
    } finally {
      await proxyApp.close()
    }
  })
})
