import { randomBytes } from 'node:crypto'
import { SOURCES } from '../src/data/sources'
import { recordAudit } from './audit'
import type { Db } from './db/client'
import { HttpError } from './errors'
import { APP_NAME, APP_VERSION, BUILD_COMMIT, MODEL_VERSION } from './meta'
import { checksumOf, getMissionModelDocument, type CachedMissionModel, type MissionSummary } from './missions'

export const REPORT_DISCLAIMER =
  '本报告由任务推演评估系统按生成时刻的数据修订、模型版本与计算结果存档；模型假设与适用范围见下方限制。'

export const REPORT_LIMITATIONS = [
  '弹道采用 WGS84 椭球、地固旋转参考系（含 J2、离心与科里奥利项）、指数大气、分段推力 / 质量流的 3-DOF 质心模型；未包含风、升力、高阶重力场、闭环制导、发动机瞬态与分离扰动。',
  '遥测、AGC / SNR、测控任务段、风险与综合评分由当前模型版本按确定性规则计算。',
  '发射场 / 测控站坐标与离线 DEM、影像为公开近似数据，不是控制点或测绘成果；椭球高与 DEM 高程基准尚需实测校正。',
  '发射场与箭体为可视化模型，不是测绘级复原；倾斜摄影 / 点云 / 3D Tiles 接入尚未实现。',
]

export interface ReportSnapshot {
  schema: 1
  reportId: string
  generatedAt: string
  generatedBy: { id: string | null; displayName: string }
  app: { name: string; version: string; commit: string }
  modelVersion: string
  modelChecksum: string
  inputChecksum: string
  modelComputedAt: string
  mission: {
    id: string
    name: string
    shortName: string
    code: string
    designation: string
    tagline: string
    liftoffLocal: string
    liftoffUtc: string
    payloadCount: number
    payloadSummary?: string
    publicOrbit: MissionSummary['publicOrbit']
    revision: string
    revisionId: string
    approval: MissionSummary['approval']
  }
  ascentStats: CachedMissionModel['model']['ascentStats']
  evaluation: CachedMissionModel['model']['evaluation']
  risks: CachedMissionModel['model']['risks']
  events: CachedMissionModel['model']['events']
  coverage: CachedMissionModel['model']['coverage']
  linkStats: CachedMissionModel['model']['linkStats']
  launchAzimuthDeg: number
  insertionTimeSec: number
  sources: typeof SOURCES
  disclaimer: string
  limitations: string[]
}

export interface ReportRecord {
  id: string
  missionId: string
  revisionId: string
  modelVersion: string
  sha256: string
  createdBy: string | null
  createdByName: string
  createdAt: string
  snapshot: ReportSnapshot
}

export interface ReportListItem {
  id: string
  missionId: string
  revisionId: string
  modelVersion: string
  sha256: string
  createdByName: string
  createdAt: string
}

function makeReportId(now: Date): string {
  const compact = now.toISOString().replace(/[-:T]/g, '').slice(0, 14)
  return `rpt-${compact}-${randomBytes(3).toString('hex')}`
}

function buildSnapshot(reportId: string, generatedAt: string, actor: { id: string | null; displayName: string }, doc: CachedMissionModel): ReportSnapshot {
  const model = doc.model
  const meta = doc.meta
  const mission = model.mission
  const sourceIds = new Set(mission.sourceIds)
  for (const fact of mission.facts) if (fact.sourceId) sourceIds.add(fact.sourceId)
  return {
    schema: 1,
    reportId,
    generatedAt,
    generatedBy: { id: actor.id, displayName: actor.displayName },
    app: { name: APP_NAME, version: APP_VERSION, commit: BUILD_COMMIT },
    modelVersion: meta.modelVersion,
    modelChecksum: meta.checksum,
    inputChecksum: meta.inputChecksum,
    modelComputedAt: meta.computedAt,
    mission: {
      id: mission.id,
      name: mission.name,
      shortName: mission.shortName,
      code: mission.code,
      designation: mission.designation,
      tagline: mission.tagline,
      liftoffLocal: mission.liftoffLocal,
      liftoffUtc: mission.liftoffUtc,
      payloadCount: mission.payloadCount,
      payloadSummary: mission.payloadSummary,
      publicOrbit: mission.publicOrbit,
      revision: meta.revision,
      revisionId: meta.revisionId,
      approval: meta.approval,
    },
    ascentStats: model.ascentStats,
    evaluation: model.evaluation,
    risks: model.risks,
    events: model.events,
    coverage: model.coverage,
    linkStats: model.linkStats,
    launchAzimuthDeg: model.launchAzimuthDeg,
    insertionTimeSec: model.insertionTimeSec,
    sources: SOURCES.filter((source) => sourceIds.has(source.id)),
    disclaimer: REPORT_DISCLAIMER,
    limitations: REPORT_LIMITATIONS,
  }
}

function normalizeSnapshot(value: ReportSnapshot | string): ReportSnapshot {
  return typeof value === 'string' ? (JSON.parse(value) as ReportSnapshot) : value
}

export async function createReport(
  db: Db,
  actor: { id: string; displayName: string },
  missionId: string,
  requestId: string,
): Promise<ReportRecord> {
  const doc = await getMissionModelDocument(db, missionId)
  if (!doc) throw new HttpError(404, 'MISSION_NOT_FOUND', `未找到已发布任务：${missionId}`)
  const now = new Date()
  const id = makeReportId(now)
  const snapshot = buildSnapshot(id, now.toISOString(), actor, doc)
  const sha256 = checksumOf(snapshot)
  return db.transaction(async (tx) => {
    await tx.query(
      `insert into reports (id, mission_id, revision_id, model_version, snapshot, sha256, created_by, created_by_name, created_at)
       values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)`,
      [id, missionId, doc.meta.revisionId, MODEL_VERSION, JSON.stringify(snapshot), sha256, actor.id, actor.displayName, now.toISOString()],
    )
    await recordAudit(tx, {
      actorId: actor.id,
      actorName: actor.displayName,
      action: 'report.create',
      targetType: 'report',
      targetId: id,
      requestId,
      details: { missionId, revisionId: doc.meta.revisionId, sha256 },
    })
    return {
      id,
      missionId,
      revisionId: doc.meta.revisionId,
      modelVersion: MODEL_VERSION,
      sha256,
      createdBy: actor.id,
      createdByName: actor.displayName,
      createdAt: now.toISOString(),
      snapshot,
    }
  })
}

interface ReportRow {
  id: string
  mission_id: string
  revision_id: string
  model_version: string
  snapshot: ReportSnapshot | string
  sha256: string
  created_by: string | null
  created_by_name: string
  created_at: Date | string
}

function toRecord(row: ReportRow): ReportRecord {
  return {
    id: row.id,
    missionId: row.mission_id,
    revisionId: row.revision_id,
    modelVersion: row.model_version,
    sha256: row.sha256,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    snapshot: normalizeSnapshot(row.snapshot),
  }
}

export async function getReport(db: Db, id: string): Promise<ReportRecord | null> {
  const result = await db.query<ReportRow>('select * from reports where id = $1', [id])
  return result.rows[0] ? toRecord(result.rows[0]) : null
}

export async function listReports(db: Db, limit = 50): Promise<ReportListItem[]> {
  const result = await db.query<ReportRow>('select * from reports order by created_at desc limit $1', [limit])
  return result.rows.map((row) => ({
    id: row.id,
    missionId: row.mission_id,
    revisionId: row.revision_id,
    modelVersion: row.model_version,
    sha256: row.sha256,
    createdByName: row.created_by_name,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
  }))
}
