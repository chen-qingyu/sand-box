import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { MISSIONS, PRIMARY_MISSION, STATIONS } from '../src/data/catalog'
import { ACCESSED_AT, SOURCES } from '../src/data/sources'
import { buildMissionModel, type MissionModel } from '../src/domain/model'
import type { Mission } from '../src/domain/types'

export const API_SCHEMA_VERSION = 1
/** Bump when the numerical model or serialized shape changes. */
export const MODEL_VERSION = 'lm2d-3dof-2026.12'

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
}

export interface ModelDocumentMeta {
  schemaVersion: number
  modelVersion: string
  modelId: string
  checksum: string
  computedAt: string
  computeMs: number
}

export interface CachedMissionModel {
  data: MissionModel
  meta: ModelDocumentMeta
  /** Stable serialized JSON, reused for every response. */
  json: string
  etag: string
  gzip?: Buffer
}

export interface CatalogDocument {
  missions: MissionSummary[]
  stations: typeof STATIONS
  sources: typeof SOURCES
  accessedAt: string
  primaryMissionId: string
  modelVersion: string
}

function toSummary(mission: Mission): MissionSummary {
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
  }
}

/**
 * Server-owned computation and cache. The HTTP layer only speaks JSON, so the
 * builder can later move to a worker thread, a job queue or another service
 * without changing the public contract.
 */
export class MissionService {
  private readonly cache = new Map<string, CachedMissionModel>()
  private readonly missionIndex = new Map(MISSIONS.map((mission) => [mission.id, mission]))

  constructor(
    private readonly build: (mission: Mission) => MissionModel = buildMissionModel,
  ) {}

  listMissions(): MissionSummary[] {
    return MISSIONS.map(toSummary)
  }

  getCatalog(): CatalogDocument {
    return {
      missions: this.listMissions(),
      stations: STATIONS,
      sources: SOURCES,
      accessedAt: ACCESSED_AT,
      primaryMissionId: PRIMARY_MISSION.id,
      modelVersion: MODEL_VERSION,
    }
  }

  getModel(missionId: string): CachedMissionModel | null {
    if (!this.missionIndex.has(missionId)) return null
    const cached = this.cache.get(missionId)
    if (cached) return cached

    const mission = this.missionIndex.get(missionId)!
    const startedAt = performance.now()
    const data = this.build(mission)
    const computeMs = Math.round((performance.now() - startedAt) * 10) / 10
    const payload = JSON.stringify({ data })
    const checksum = createHash('sha256').update(payload).digest('hex').slice(0, 16)
    const meta: ModelDocumentMeta = {
      schemaVersion: API_SCHEMA_VERSION,
      modelVersion: MODEL_VERSION,
      modelId: missionId,
      checksum,
      computedAt: new Date().toISOString(),
      computeMs,
    }
    const json = JSON.stringify({ data, meta })
    const entry: CachedMissionModel = {
      data,
      meta,
      json,
      etag: `"${missionId}-${MODEL_VERSION}-${checksum}"`,
    }
    this.cache.set(missionId, entry)
    return entry
  }

  /** Warm the cache so the first browser request does not pay model cost. */
  warmAll(): void {
    for (const mission of MISSIONS) this.getModel(mission.id)
  }

  stats(): { cached: number; total: number } {
    return { cached: this.cache.size, total: this.missionIndex.size }
  }
}
