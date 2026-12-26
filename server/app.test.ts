import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createSandboxServer, type SandboxServerOptions } from './app'
import type { AuthProvider, Principal } from './auth'
import { MissionService, MODEL_VERSION } from './mission-service'
import { buildMissionModel } from '../src/domain/model'

const openServers: Server[] = []

async function start(options: SandboxServerOptions = {}): Promise<{ baseUrl: string; server: Server }> {
  const server = createSandboxServer({ logger: { info: () => undefined, error: () => undefined }, ...options })
  openServers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  return { server, baseUrl: `http://127.0.0.1:${address.port}` }
}

afterEach(async () => {
  await Promise.all(
    openServers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve())
        }),
    ),
  )
})

function makeStaticRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'sandbox-static-'))
  mkdirSync(join(root, 'assets'), { recursive: true })
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>SandBox test</title>', 'utf8')
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log("sandbox")', 'utf8')
  return root
}

describe('intranet API server', () => {
  it('exposes health, catalog and mission summaries without external services', async () => {
    const service = new MissionService()
    const { baseUrl } = await start({ missionService: service })

    const health = await fetch(`${baseUrl}/api/v1/health`).then((response) => response.json())
    expect(health.data.status).toBe('ok')
    expect(health.data.total).toBe(3)
    expect(health.data.schemaVersion).toBe(1)

    const catalog = await fetch(`${baseUrl}/api/v1/catalog`).then((response) => response.json())
    expect(catalog.data.missions).toHaveLength(3)
    expect(catalog.data.stations).toHaveLength(3)
    expect(catalog.data.sources).toHaveLength(15)
    expect(catalog.data.primaryMissionId).toBe('hongtu-1')
    expect(catalog.data.modelVersion).toBeTruthy()

    const missions = await fetch(`${baseUrl}/api/v1/missions`).then((response) => response.json())
    expect(missions.data.map((mission: { id: string }) => mission.id)).toEqual([
      'hongtu-1',
      'yijian-14',
      'yijian-41',
    ])
  })

  it('computes a mission model once on the server and serves it with ETag caching', async () => {
    let calls = 0
    const service = new MissionService((mission) => {
      calls += 1
      return buildMissionModel(mission)
    })
    const { baseUrl } = await start({ missionService: service })

    const response = await fetch(`${baseUrl}/api/v1/missions/hongtu-1/model`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.headers.get('x-model-version')).toBeTruthy()
    const etag = response.headers.get('etag')
    expect(etag).toMatch(/^"hongtu-1-/)
    const body = await response.json()
    expect(body.data.trajectory).toHaveLength(801)
    expect(body.data.mission.id).toBe('hongtu-1')
    expect(body.data.risks).toHaveLength(3)
    expect(body.meta.modelVersion).toBe(MODEL_VERSION)
    expect(body.meta.checksum).toHaveLength(16)
    expect(body.meta.computeMs).toBeGreaterThan(0)
    expect(calls).toBe(1)

    const cached = await fetch(`${baseUrl}/api/v1/missions/hongtu-1/model`).then((res) => res.json())
    expect(calls).toBe(1)
    expect(cached.meta.checksum).toBe(body.meta.checksum)

    const unchanged = await fetch(`${baseUrl}/api/v1/missions/hongtu-1/model`, {
      headers: { 'If-None-Match': etag! },
    })
    expect(unchanged.status).toBe(304)
    expect(await unchanged.text()).toBe('')
    expect(service.stats()).toEqual({ cached: 1, total: 3 })
  })

  it('returns structured errors for unknown missions, routes and methods', async () => {
    const { baseUrl } = await start({ missionService: new MissionService(), staticRoot: makeStaticRoot() })

    const missing = await fetch(`${baseUrl}/api/v1/missions/not-a-mission/model`)
    expect(missing.status).toBe(404)
    expect(await missing.json()).toMatchObject({ error: { code: 'MISSION_NOT_FOUND' } })

    const unknown = await fetch(`${baseUrl}/api/v1/nope`)
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toMatchObject({ error: { code: 'NOT_FOUND' } })

    const method = await fetch(`${baseUrl}/api/v1/missions`, { method: 'POST' })
    expect(method.status).toBe(405)
    expect(method.headers.get('allow')).toBe('GET, HEAD')
  })

  it('keeps a pluggable authentication and permission boundary', async () => {
    const deny: AuthProvider = { authenticate: () => null }
    const limited: AuthProvider = {
      authenticate: () => ({ id: 'viewer', displayName: '受限访客', permissions: [] }),
    }
    const allowedPrincipal: Principal = {
      id: 'operator',
      displayName: '值班员',
      permissions: ['missions:read'],
    }
    const allowed: AuthProvider = { authenticate: () => allowedPrincipal }

    const denied = await start({ authProvider: deny })
    expect((await fetch(`${denied.baseUrl}/api/v1/health`)).status).toBe(200)
    const unauthenticated = await fetch(`${denied.baseUrl}/api/v1/missions`)
    expect(unauthenticated.status).toBe(401)
    expect(await unauthenticated.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })

    const forbiddenServer = await start({ authProvider: limited })
    const forbidden = await fetch(`${forbiddenServer.baseUrl}/api/v1/catalog`)
    expect(forbidden.status).toBe(403)
    expect(await forbidden.json()).toMatchObject({ error: { code: 'FORBIDDEN' } })

    const permitted = await start({ authProvider: allowed })
    const me = await fetch(`${permitted.baseUrl}/api/v1/me`).then((response) => response.json())
    expect(me.data).toEqual({ id: 'operator', displayName: '值班员', permissions: ['missions:read'] })

    const broken: AuthProvider = {
      authenticate: () => {
        throw new Error('identity provider offline')
      },
    }
    const unavailable = await start({ authProvider: broken })
    const authDown = await fetch(`${unavailable.baseUrl}/api/v1/missions`)
    expect(authDown.status).toBe(503)
    expect(await authDown.json()).toMatchObject({ error: { code: 'AUTH_UNAVAILABLE' } })
  })

  it('serves the built SPA with cache headers, gzip and path traversal protection', async () => {
    const root = makeStaticRoot()
    try {
      const { baseUrl } = await start({ missionService: new MissionService(), staticRoot: root })
      const home = await fetch(`${baseUrl}/`)
      expect(home.status).toBe(200)
      expect(home.headers.get('content-type')).toContain('text/html')
      expect(home.headers.get('cache-control')).toBe('no-cache')
      expect(await home.text()).toContain('SandBox test')

      const asset = await fetch(`${baseUrl}/assets/app-abc123.js`)
      expect(asset.status).toBe(200)
      expect(asset.headers.get('cache-control')).toContain('immutable')

      const fallback = await fetch(`${baseUrl}/workspace/replay`)
      expect(fallback.status).toBe(200)
      expect(await fallback.text()).toContain('SandBox test')

      const missingAsset = await fetch(`${baseUrl}/assets/missing.js`)
      expect(missingAsset.status).toBe(404)

      const traversal = await fetch(`${baseUrl}/..%2fpackage.json`)
      expect([403, 404]).toContain(traversal.status)
      expect(await traversal.text()).not.toContain('"sandbox-v2"')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
