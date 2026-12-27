import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'

export type AuthMode = 'local' | 'proxy' | 'dev-anonymous'

export interface AppConfig {
  host: string
  port: number
  staticRoot?: string
  db:
    | { driver: 'pg'; url: string }
    | { driver: 'pglite'; dir?: string }
  auth: {
    mode: AuthMode
    sessionIdleMinutes: number
    sessionHours: number
    secureCookies: boolean
    trustedProxies: string[]
    proxyUserHeader: string
    proxyNameHeader: string
    proxyGroupsHeader: string
    groupRoles: Record<string, string[]>
  }
  logLevel: string
  seedBuiltinOnBoot: boolean
}

const RawFileConfig = z
  .object({
    host: z.string().optional(),
    port: z.number().int().min(0).max(65535).optional(),
    staticRoot: z.string().optional(),
    databaseUrl: z.string().optional(),
    dbDriver: z.enum(['pg', 'pglite']).optional(),
    pgliteDir: z.string().optional(),
    auth: z
      .object({
        mode: z.enum(['local', 'proxy', 'dev-anonymous']).optional(),
        sessionIdleMinutes: z.number().int().positive().optional(),
        sessionHours: z.number().int().positive().optional(),
        secureCookies: z.boolean().optional(),
        trustedProxies: z.array(z.string()).optional(),
        proxyUserHeader: z.string().optional(),
        proxyNameHeader: z.string().optional(),
        proxyGroupsHeader: z.string().optional(),
        groupRoles: z.record(z.string(), z.array(z.string())).optional(),
      })
      .optional(),
    logLevel: z.string().optional(),
    seedBuiltinOnBoot: z.boolean().optional(),
  })
  .passthrough()

type RawFileConfig = z.infer<typeof RawFileConfig>

function readJson(path: string): RawFileConfig {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`无法读取配置文件 ${path}: ${(error as Error).message}`, { cause: error })
  }
  return RawFileConfig.parse(parsed)
}

function envBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase())
}

function envInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isInteger(n)) throw new Error(`期望整数，收到: ${value}`)
  return n
}

function isLoopbackHost(host: string): boolean {
  return ['127.0.0.1', '::1', 'localhost'].includes(host.trim().toLowerCase())
}

/**
 * Configuration precedence: explicit overrides > environment variables > JSON file > defaults.
 * Environment: APP_CONFIG, HOST, PORT, DATABASE_URL, DB_DRIVER, PGLITE_DIR, AUTH_MODE,
 * SESSION_IDLE_MINUTES, SESSION_HOURS, SECURE_COOKIES, TRUSTED_PROXIES, LOG_LEVEL, SEED_BUILTIN.
 */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  overrides: { host?: string; port?: number } = {},
): AppConfig {
  const file: RawFileConfig = env.APP_CONFIG ? readJson(resolve(env.APP_CONFIG)) : {}
  const host = overrides.host ?? env.HOST ?? file.host ?? '127.0.0.1'
  const port = overrides.port ?? envInt(env.PORT, file.port ?? 8787)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`端口无效: ${port}`)

  const databaseUrl = env.DATABASE_URL ?? file.databaseUrl
  const driver = env.DB_DRIVER ?? file.dbDriver ?? (databaseUrl ? 'pg' : 'pglite')
  if (driver === 'pg' && !databaseUrl) {
    throw new Error('DB_DRIVER=pg 时必须提供 DATABASE_URL（或配置文件 databaseUrl）')
  }
  const db: AppConfig['db'] =
    driver === 'pg'
      ? { driver: 'pg', url: databaseUrl! }
      : { driver: 'pglite', dir: env.PGLITE_DIR ?? file.pgliteDir }

  const authFile = file.auth ?? {}
  const mode = (env.AUTH_MODE ?? authFile.mode ?? 'local') as AuthMode
  if (!['local', 'proxy', 'dev-anonymous'].includes(mode)) {
    throw new Error(`未知鉴权模式: ${mode}`)
  }
  if (mode === 'dev-anonymous' && !isLoopbackHost(host)) {
    throw new Error('dev-anonymous 只允许绑定回环地址；生产环境请使用 local 或 proxy')
  }

  const trustedProxies = (env.TRUSTED_PROXIES?.split(',').map((s) => s.trim()).filter(Boolean)) ??
    authFile.trustedProxies ?? ['127.0.0.1', '::1']

  return {
    host,
    port,
    staticRoot: env.STATIC_ROOT ?? file.staticRoot,
    db,
    auth: {
      mode,
      sessionIdleMinutes: envInt(env.SESSION_IDLE_MINUTES, authFile.sessionIdleMinutes ?? 30),
      sessionHours: envInt(env.SESSION_HOURS, authFile.sessionHours ?? 8),
      secureCookies: envBool(env.SECURE_COOKIES, authFile.secureCookies ?? false),
      trustedProxies,
      proxyUserHeader: authFile.proxyUserHeader ?? 'x-remote-user',
      proxyNameHeader: authFile.proxyNameHeader ?? 'x-remote-name',
      proxyGroupsHeader: authFile.proxyGroupsHeader ?? 'x-remote-groups',
      groupRoles: authFile.groupRoles ?? {},
    },
    logLevel: env.LOG_LEVEL ?? file.logLevel ?? 'info',
    seedBuiltinOnBoot: envBool(env.SEED_BUILTIN, file.seedBuiltinOnBoot ?? mode === 'dev-anonymous'),
  }
}

export function describeConfig(config: AppConfig): string {
  return JSON.stringify({
    host: config.host,
    port: config.port,
    db: config.db.driver === 'pg' ? 'postgresql' : `pglite:${config.db.dir ?? 'memory'}`,
    auth: config.auth.mode,
    seedBuiltinOnBoot: config.seedBuiltinOnBoot,
  })
}
