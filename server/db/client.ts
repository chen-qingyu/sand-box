import { mkdirSync } from 'node:fs'
import type { Pool as PgPool, PoolClient } from 'pg'

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[]
  rowCount: number
}

export interface DbTx {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>
  exec(sql: string): Promise<void>
}

export interface Db extends DbTx {
  readonly driver: 'pg' | 'pglite'
  transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T>
  close(): Promise<void>
}

export interface CreateDbOptions {
  driver: 'pg'
  url: string
}

export interface CreatePgliteOptions {
  driver: 'pglite'
  dir?: string
}

function pgTx(client: PoolClient): DbTx {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await client.query(sql, params)
      return { rows: result.rows as T[], rowCount: result.rowCount ?? result.rows.length }
    },
    async exec(sql: string) {
      await client.query(sql)
    },
  }
}

export async function createDb(options: CreateDbOptions | CreatePgliteOptions): Promise<Db> {
  if (options.driver === 'pg') {
    const pg = await import('pg')
    const pool: PgPool = new pg.default.Pool({ connectionString: options.url, max: 10 })
    const db: Db = {
      driver: 'pg',
      async query<T>(sql: string, params: unknown[] = []) {
        const result = await pool.query(sql, params)
        return { rows: result.rows as T[], rowCount: result.rowCount ?? result.rows.length }
      },
      async exec(sql: string) {
        await pool.query(sql)
      },
      async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          const value = await fn(pgTx(client))
          await client.query('COMMIT')
          return value
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined)
          throw error
        } finally {
          client.release()
        }
      },
      async close() {
        await pool.end()
      },
    }
    return db
  }

  if (options.dir) mkdirSync(options.dir, { recursive: true })
  const { PGlite } = await import('@electric-sql/pglite')
  const pglite = options.dir ? new PGlite(options.dir) : new PGlite()
  await pglite.waitReady

  const base: DbTx = {
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await pglite.query<T>(sql, params)
      const rowCount = (result as unknown as { affectedRows?: number }).affectedRows ?? result.rows.length
      return { rows: result.rows, rowCount }
    },
    async exec(sql: string) {
      await pglite.exec(sql)
    },
  }

  let queue: Promise<unknown> = Promise.resolve()
  const db: Db = {
    driver: 'pglite',
    query: base.query,
    exec: base.exec,
    transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      const run = async (): Promise<T> => {
        await pglite.exec('BEGIN')
        try {
          const value = await fn(base)
          await pglite.exec('COMMIT')
          return value
        } catch (error) {
          await pglite.exec('ROLLBACK').catch(() => undefined)
          throw error
        }
      }
      const next = queue.then(run, run)
      queue = next.catch(() => undefined)
      return next
    },
    async close() {
      await queue
      await pglite.close()
    },
  }
  return db
}
