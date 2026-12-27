import { createHash, randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { z } from 'zod'
import { MISSIONS } from '../src/data/catalog'
import { buildMissionModel, type MissionModel } from '../src/domain/model'
import type { Mission } from '../src/domain/types'
import { recordAudit } from './audit'
import type { Db, DbTx } from './db/client'
import { HttpError } from './errors'
import { APP_VERSION, MODEL_VERSION } from './meta'

export type DataClass = 'demo' | 'approved'
export type ModelClass = 'demo' | 'validated'
export type RevisionStatus = 'draft' | 'validated' | 'approved' | 'published' | 'retired'

export interface Actor {
  id: string | null
  displayName: string
}

export interface ApprovalInfo {
  ref: string
  scope: string
  validUntil: string
  approvedAt: string
  approvedByName: string | null
}

export interface MissionSummary {
  id: string
  name: string
  shortName: string
  code: string
  designation: string
  tagline: string
  liftoffUtc: string
  liftoffLocal: string
  payloadCount: number
  primary: boolean
  publicOrbit: Mission['publicOrbit']
  modelVersion: string
  dataClass: DataClass
  modelClass: ModelClass
  revision: string
  revisionId: string
  approval: ApprovalInfo | null
  appVersion: string
}

export interface AdminRevision extends MissionSummary {
  status: RevisionStatus
  title: string
  createdAt: string
  createdByName: string | null
  approvedAt: string | null
  publishedAt: string | null
  retiredAt: string | null
  retireReason: string | null
  isExpired: boolean
}

export interface ModelDocumentMeta {
  schemaVersion: 1
  appVersion: string
  modelVersion: string
  modelId: string
  revisionId: string
  revision: string
  dataClass: DataClass
  modelClass: ModelClass
  checksum: string
  inputChecksum: string
  computedAt: string
  computeMs: number
  approval: ApprovalInfo | null
}

export interface CachedMissionModel {
  model: MissionModel
  meta: ModelDocumentMeta
}

interface RevisionRow {
  id: string
  mission_id: string
  revision: string
  title: string
  data_class: DataClass
  model_class: ModelClass
  payload: Mission | string
  checksum: string
  status: RevisionStatus
  created_by: string | null
  created_at: Date | string
  validated_at: Date | string | null
  approved_by: string | null
  approved_at: Date | string | null
  approval_ref: string | null
  approval_scope: string | null
  valid_until: Date | string | null
  published_by: string | null
  published_at: Date | string | null
  retired_by: string | null
  retired_at: Date | string | null
  retire_reason: string | null
  created_by_name?: string | null
  approved_by_name?: string | null
}

const STR = z.string()

const MissionPayloadSchema = z
  .object({
    id: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9-]*$/, 'id 只允许小写字母、数字和连字符'),
    name: STR.min(1),
    shortName: STR.min(1),
    code: STR.min(1),
    designation: STR.min(1),
    tagline: STR.min(1),
    summary: STR.min(1),
    liftoffUtc: STR.min(1),
    liftoffLocal: STR.min(1),
    vehicleId: STR.min(1),
    siteId: STR.min(1),
    payloadCount: z.number().int().positive(),
    payloadHighlights: z.array(STR),
    facts: z.array(z.object({ label: STR, value: STR }).passthrough()),
    publicOrbit: z.object({ typeLabel: STR, altitudeLabel: STR, inclinationLabel: STR }).passthrough(),
    simulation: z
      .object({
        altitudeKm: z.number().positive(),
        inclinationDeg: z.number(),
        pitchSchedule: z.array(z.object({ t: z.number(), deg: z.number() })).optional(),
      })
      .passthrough(),
    sourceIds: z.array(STR.min(1)),
    seed: z.number(),
    primary: z.boolean().optional(),
  })
  .passthrough()

export const MissionPackageSchema = z
  .object({
    packageSchema: z.literal(1),
    missionId: STR.min(1).optional(),
    dataClass: z.enum(['demo', 'approved']),
    modelClass: z.literal('demo').optional(),
    payload: MissionPayloadSchema,
  })
  .passthrough()
  .superRefine((value, ctx) => {
    if (value.missionId && value.missionId !== value.payload.id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'missionId 与 payload.id 不一致', path: ['missionId'] })
    }
  })

export type MissionPackageInput = z.infer<typeof MissionPackageSchema>

const ApproveInputSchema = z.object({
  approvalRef: STR.trim().min(1).max(120),
  approvalScope: STR.trim().min(1).max(300),
  validUntil: STR.min(1),
})

const RetireInputSchema = z.object({ reason: STR.trim().max(300).optional() })

/** Deterministic JSON for checksums (object keys sorted recursively). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function checksumOf(value: unknown): string {
  return sha256(canonicalJson(value))
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function parsePayload(row: RevisionRow): Mission {
  return typeof row.payload === 'string' ? (JSON.parse(row.payload) as Mission) : row.payload
}

function approvalOf(row: RevisionRow): ApprovalInfo | null {
  if (!row.approval_ref || !row.approval_scope || !row.valid_until || !row.approved_at) return null
  return {
    ref: row.approval_ref,
    scope: row.approval_scope,
    validUntil: toIso(row.valid_until)!,
    approvedAt: toIso(row.approved_at)!,
    approvedByName: row.approved_by_name ?? null,
  }
}

function toSummary(row: RevisionRow): MissionSummary {
  const mission = parsePayload(row)
  return {
    id: mission.id,
    name: mission.name,
    shortName: mission.shortName,
    code: mission.code,
    designation: mission.designation,
    tagline: mission.tagline,
    liftoffUtc: mission.liftoffUtc,
    liftoffLocal: mission.liftoffLocal,
    payloadCount: mission.payloadCount,
    primary: Boolean(mission.primary),
    publicOrbit: mission.publicOrbit,
    modelVersion: MODEL_VERSION,
    dataClass: row.data_class,
    modelClass: row.model_class,
    revision: row.revision,
    revisionId: row.id,
    approval: approvalOf(row),
    appVersion: APP_VERSION,
  }
}

function toAdminRevision(row: RevisionRow): AdminRevision {
  const base = toSummary(row)
  const validUntil = toIso(row.valid_until)
  return {
    ...base,
    status: row.status,
    title: row.title,
    createdAt: toIso(row.created_at)!,
    createdByName: row.created_by_name ?? null,
    approvedAt: toIso(row.approved_at),
    publishedAt: toIso(row.published_at),
    retiredAt: toIso(row.retired_at),
    retireReason: row.retire_reason ?? null,
    isExpired: Boolean(validUntil && new Date(validUntil).getTime() <= Date.now()),
  }
}

const REVISION_SELECT = 'select r.* from mission_revisions r'

export async function listPublishedMissions(db: Db): Promise<MissionSummary[]> {
  const result = await db.query<RevisionRow>(
    `${REVISION_SELECT}
     where r.status = 'published' and (r.valid_until is null or r.valid_until > now())
     order by (r.payload->>'primary')::boolean desc nulls last, r.created_at asc`,
  )
  return result.rows.map(toSummary)
}

export async function listAdminRevisions(db: Db): Promise<AdminRevision[]> {
  const result = await db.query<RevisionRow>(`${REVISION_SELECT} order by r.created_at desc, r.id`)
  return result.rows.map(toAdminRevision)
}

export async function getPublishedRevision(db: Db, missionId: string): Promise<RevisionRow | null> {
  const result = await db.query<RevisionRow>(
    `${REVISION_SELECT}
     where r.mission_id = $1 and r.status = 'published'
       and (r.valid_until is null or r.valid_until > now())
     limit 1`,
    [missionId],
  )
  return result.rows[0] ?? null
}

async function getRevisionForUpdate(db: DbTx, revisionId: string): Promise<RevisionRow> {
  const result = await db.query<RevisionRow>(`${REVISION_SELECT} where r.id = $1 for update`, [revisionId])
  const row = result.rows[0]
  if (!row) throw new HttpError(404, 'REVISION_NOT_FOUND', '未找到该任务数据修订')
  return row
}

export async function importMissionRevision(
  db: Db,
  actor: Actor,
  input: unknown,
  requestId: string,
): Promise<AdminRevision> {
  const parsed = MissionPackageSchema.safeParse(input)
  if (!parsed.success) {
    throw new HttpError(400, 'INVALID_MISSION_PACKAGE', `任务数据包校验失败：${parsed.error.issues[0]?.message ?? '格式错误'}`)
  }
  const pkg = parsed.data
  const mission = pkg.payload as unknown as Mission
  if (Number.isNaN(Date.parse(mission.liftoffUtc))) {
    throw new HttpError(400, 'INVALID_MISSION_PACKAGE', 'liftoffUtc 不是合法时间')
  }
  // A full model build is the strongest validation we can perform before accepting a package.
  try {
    buildMissionModel(mission)
  } catch (error) {
    throw new HttpError(400, 'MODEL_VALIDATION_FAILED', `任务数据无法通过模型校验：${(error as Error).message}`)
  }
  const checksum = checksumOf(mission)
  const revision = checksum.slice(0, 16)
  const id = randomUUID()
  return db.transaction(async (tx) => {
    const dupe = await tx.query('select 1 from mission_revisions where mission_id = $1 and revision = $2', [mission.id, revision])
    if (dupe.rows.length) throw new HttpError(409, 'DUPLICATE_REVISION', '相同修订已存在')
    const inserted = await tx.query<RevisionRow>(
      `insert into mission_revisions
        (id, mission_id, revision, title, data_class, model_class, payload, checksum, status,
         created_by, created_by_name, validated_at)
       values ($1,$2,$3,$4,$5,'demo',$6::jsonb,$7,'validated',$8,$9,now())
       returning *`,
      [id, mission.id, revision, mission.name, pkg.dataClass, JSON.stringify(mission), checksum, actor.id, actor.displayName],
    )
    await recordAudit(tx, {
      actorId: actor.id,
      actorName: actor.displayName,
      action: 'mission.import',
      targetType: 'mission_revision',
      targetId: id,
      requestId,
      details: { missionId: mission.id, revision, dataClass: pkg.dataClass, checksum },
    })
    const enriched = await tx.query<RevisionRow>(
      `${REVISION_SELECT} where r.id = $1`,
      [id],
    )
    void inserted
    return toAdminRevision(enriched.rows[0])
  })
}

export async function approveMissionRevision(
  db: Db,
  actor: { id: string; displayName: string },
  revisionId: string,
  input: unknown,
  requestId: string,
): Promise<AdminRevision> {
  const parsed = ApproveInputSchema.safeParse(input)
  if (!parsed.success) {
    throw new HttpError(400, 'INVALID_APPROVAL', `审批信息不完整：${parsed.error.issues[0]?.message ?? ''}`)
  }
  const validUntilMs = Date.parse(parsed.data.validUntil)
  if (Number.isNaN(validUntilMs) || validUntilMs <= Date.now()) {
    throw new HttpError(400, 'INVALID_VALID_UNTIL', '有效期必须晚于当前时间')
  }
  return db.transaction(async (tx) => {
    const row = await getRevisionForUpdate(tx, revisionId)
    if (row.status !== 'validated') {
      throw new HttpError(409, 'INVALID_STATUS', `当前状态 ${row.status} 不能审批`)
    }
    if (row.created_by && row.created_by === actor.id) {
      throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN', '审批人不能是数据包作者')
    }
    await tx.query(
      `update mission_revisions
       set status = 'approved', approved_by = $2, approved_by_name = $3, approved_at = now(),
           approval_ref = $4, approval_scope = $5, valid_until = $6
       where id = $1`,
      [
        revisionId,
        actor.id,
        actor.displayName,
        parsed.data.approvalRef,
        parsed.data.approvalScope,
        new Date(validUntilMs).toISOString(),
      ],
    )
    await recordAudit(tx, {
      actorId: actor.id,
      actorName: actor.displayName,
      action: 'mission.approve',
      targetType: 'mission_revision',
      targetId: revisionId,
      requestId,
      details: { approvalRef: parsed.data.approvalRef, approvalScope: parsed.data.approvalScope, validUntil: new Date(validUntilMs).toISOString() },
    })
    const updated = await tx.query<RevisionRow>(`${REVISION_SELECT} where r.id = $1`, [revisionId])
    return toAdminRevision(updated.rows[0])
  })
}

export async function publishMissionRevision(
  db: Db,
  actor: { id: string; displayName: string },
  revisionId: string,
  requestId: string,
): Promise<AdminRevision> {
  return db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(91726355)')
    const row = await getRevisionForUpdate(tx, revisionId)
    if (row.status !== 'approved') throw new HttpError(409, 'INVALID_STATUS', `当前状态 ${row.status} 不能发布`)
    if (row.valid_until && new Date(toIso(row.valid_until)!).getTime() <= Date.now()) {
      throw new HttpError(409, 'APPROVAL_EXPIRED', '审批已过期，不能发布')
    }
    const existing = await tx.query<{ id: string; title: string }>(
      "select id, title from mission_revisions where mission_id = $1 and status = 'published' and id <> $2",
      [row.mission_id, revisionId],
    )
    if (existing.rows.length) {
      throw new HttpError(409, 'ANOTHER_REVISION_PUBLISHED', `该任务已有发布中的修订：${existing.rows[0].title}`)
    }
    await tx.query(
      "update mission_revisions set status = 'published', published_by = $2, published_at = now() where id = $1",
      [revisionId, actor.id],
    )
    await recordAudit(tx, {
      actorId: actor.id,
      actorName: actor.displayName,
      action: 'mission.publish',
      targetType: 'mission_revision',
      targetId: revisionId,
      requestId,
      details: { missionId: row.mission_id, revision: row.revision },
    })
    const updated = await tx.query<RevisionRow>(`${REVISION_SELECT} where r.id = $1`, [revisionId])
    return toAdminRevision(updated.rows[0])
  })
}

export async function retireMissionRevision(
  db: Db,
  actor: { id: string; displayName: string },
  revisionId: string,
  input: unknown,
  requestId: string,
): Promise<AdminRevision> {
  const parsed = RetireInputSchema.safeParse(input ?? {})
  const reason = parsed.success ? parsed.data.reason ?? null : null
  return db.transaction(async (tx) => {
    const row = await getRevisionForUpdate(tx, revisionId)
    if (!['published', 'approved', 'validated'].includes(row.status)) {
      throw new HttpError(409, 'INVALID_STATUS', `当前状态 ${row.status} 不能下架`)
    }
    await tx.query(
      "update mission_revisions set status = 'retired', retired_by = $2, retired_at = now(), retire_reason = $3 where id = $1",
      [revisionId, actor.id, reason],
    )
    await recordAudit(tx, {
      actorId: actor.id,
      actorName: actor.displayName,
      action: 'mission.retire',
      targetType: 'mission_revision',
      targetId: revisionId,
      requestId,
      details: { missionId: row.mission_id, revision: row.revision, reason },
    })
    const updated = await tx.query<RevisionRow>(`${REVISION_SELECT} where r.id = $1`, [revisionId])
    return toAdminRevision(updated.rows[0])
  })
}

/** Get the published model for a mission, computing and caching it on first use. */
export async function getMissionModelDocument(db: Db, missionId: string): Promise<CachedMissionModel | null> {
  const row = await getPublishedRevision(db, missionId)
  if (!row) return null
  const cached = await db.query<{ checksum: string; payload: MissionModel | string; computed_at: Date | string; compute_ms: number }>(
    'select checksum, payload, computed_at, compute_ms from model_artifacts where revision_id = $1 and model_version = $2',
    [row.id, MODEL_VERSION],
  )
  const artifact = cached.rows[0]
  if (artifact) {
    const model = typeof artifact.payload === 'string' ? (JSON.parse(artifact.payload) as MissionModel) : artifact.payload
    return { model, meta: metaFor(row, artifact.checksum, toIso(artifact.computed_at)!, artifact.compute_ms, false) }
  }

  const started = performance.now()
  const model = buildMissionModel(parsePayload(row))
  const computeMs = Math.round((performance.now() - started) * 10) / 10
  const serialized = JSON.stringify(model)
  const checksum = sha256(serialized)
  const computedAt = new Date().toISOString()
  await db.query(
    `insert into model_artifacts (revision_id, model_version, checksum, payload, computed_at, compute_ms)
     values ($1,$2,$3,$4::jsonb,$5,$6)
     on conflict (revision_id, model_version) do nothing`,
    [row.id, MODEL_VERSION, checksum, serialized, computedAt, computeMs],
  )
  return { model, meta: metaFor(row, checksum, computedAt, computeMs, true) }
}

function metaFor(
  row: RevisionRow,
  checksum: string,
  computedAt: string,
  computeMs: number,
  computedNow: boolean,
): ModelDocumentMeta {
  return {
    schemaVersion: 1,
    appVersion: APP_VERSION,
    modelVersion: MODEL_VERSION,
    modelId: row.mission_id,
    revisionId: row.id,
    revision: row.revision,
    dataClass: row.data_class,
    modelClass: row.model_class,
    checksum,
    inputChecksum: row.checksum,
    computedAt,
    computeMs: computedNow ? computeMs : 0,
    approval: approvalOf(row),
  }
}

/** Seed the three built-in demo missions. Idempotent; never overwrites newer published revisions silently. */
export async function seedDemoMissions(db: Db): Promise<{ inserted: number }> {
  let inserted = 0
  for (const mission of MISSIONS) {
    const payload = mission as unknown as Mission
    const checksum = checksumOf(payload)
    const revision = checksum.slice(0, 16)
    const existing = await db.query<{ id: string; status: string }>(
      'select id, status from mission_revisions where mission_id = $1 and revision = $2',
      [mission.id, revision],
    )
    if (existing.rows.length) {
      if (existing.rows[0].status !== 'published') {
        // A bundle that was retired intentionally must not be resurrected by a seed.
        continue
      }
      continue
    }
    await db.transaction(async (tx) => {
      const published = await tx.query<{ id: string }>(
        "select id from mission_revisions where mission_id = $1 and status = 'published'",
        [mission.id],
      )
      if (published.rows.length) {
        // Newer content exists (e.g. a hand-published admin revision): do not overwrite it.
        return
      }
      const id = randomUUID()
      await tx.query(
        `insert into mission_revisions
          (id, mission_id, revision, title, data_class, model_class, payload, checksum, status,
           validated_at, published_at)
         values ($1,$2,$3,$4,'demo','demo',$5::jsonb,$6,'published',now(),now())`,
        [id, mission.id, revision, mission.name, JSON.stringify(payload), checksum],
      )
      await recordAudit(tx, {
        actorName: 'system',
        action: 'mission.seed',
        targetType: 'mission_revision',
        targetId: id,
        details: { missionId: mission.id, revision, dataClass: 'demo' },
      })
      inserted += 1
    })
  }
  return { inserted }
}

export { MissionPayloadSchema }
