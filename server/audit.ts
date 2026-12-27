import { createHash } from 'node:crypto'
import type { Db, DbTx } from './db/client'

export interface AuditInput {
  actorId?: string | null
  actorName: string
  action: string
  targetType?: string | null
  targetId?: string | null
  outcome?: 'success' | 'failure'
  requestId?: string | null
  details?: unknown
}

export interface AuditRecord {
  id: number
  ts: string
  actor_id: string | null
  actor_name: string
  action: string
  target_type: string | null
  target_id: string | null
  outcome: 'success' | 'failure'
  request_id: string | null
  details: Record<string, unknown>
  prev_hash: string
  hash: string
}

export const AUDIT_GENESIS = 'GENESIS'

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** JSON with recursively sorted object keys — JSONB does not preserve key order. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`
}

/** Caller must already be inside a transaction. Serializes the chain with an advisory lock. */
export async function recordAudit(tx: DbTx, input: AuditInput): Promise<AuditRecord> {
  await tx.query('select pg_advisory_xact_lock(91726354)')
  const previous = await tx.query<{ hash: string }>('select hash from audit_log order by id desc limit 1')
  const prevHash = previous.rows[0]?.hash ?? AUDIT_GENESIS
  const ts = new Date().toISOString()
  const record = {
    ts,
    actorId: input.actorId ?? null,
    actorName: input.actorName,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    outcome: input.outcome ?? 'success',
    requestId: input.requestId ?? null,
    details: input.details ?? {},
  }
  const hash = sha256(`${prevHash}\n${stableStringify(record)}`)
  const inserted = await tx.query<AuditRecord>(
    `insert into audit_log
      (ts, actor_id, actor_name, action, target_type, target_id, outcome, request_id, details, prev_hash, hash)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11)
     returning id, ts, actor_id, actor_name, action, target_type, target_id, outcome,
               request_id, details, prev_hash, hash`,
    [
      ts,
      record.actorId,
      record.actorName,
      record.action,
      record.targetType,
      record.targetId,
      record.outcome,
      record.requestId,
      JSON.stringify(record.details),
      prevHash,
      hash,
    ],
  )
  return inserted.rows[0]
}

export async function verifyAuditChain(db: Db): Promise<{ ok: boolean; checked: number; brokenAt?: number }> {
  const rows = await db.query<AuditRecord>(
    `select id, ts, actor_id, actor_name, action, target_type, target_id, outcome,
            request_id, details, prev_hash, hash
     from audit_log order by id`,
  )
  let prev = AUDIT_GENESIS
  for (const row of rows.rows) {
    const details = typeof row.details === 'string' ? JSON.parse(row.details) : row.details
    const record = {
      ts: new Date(row.ts).toISOString(),
      actorId: row.actor_id,
      actorName: row.actor_name,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      outcome: row.outcome,
      requestId: row.request_id,
      details,
    }
    const expected = sha256(`${prev}\n${stableStringify(record)}`)
    if (row.prev_hash !== prev || row.hash !== expected) return { ok: false, checked: rows.rows.length, brokenAt: row.id }
    prev = row.hash
  }
  return { ok: true, checked: rows.rows.length }
}
