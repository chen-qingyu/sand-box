import { CHANNEL_META, getMission, MISSIONS, MISSION_SITE, STATIONS, VEHICLE } from '../data/catalog'
import { BASE_TIMELINE } from '../data/timeline'
import { buildAccess, summariseLinks, type LinkStats } from './access'
import { evaluateMission } from './evaluation'
import {
  buildDemoAscent,
  integrateAscent,
  sampleTrajectory,
  type AscentStats,
  type TrajectorySample,
} from './flight'
import {
  type Vec3,
  cross,
  len,
  normalize,
  scale,
} from './geodesy'
import { computeCoverage, buildRisks, type CoverageSummary } from './risk'
import { sunDirectionForDisplay } from './solar'
import type {
  ChannelKey,
  Evaluation,
  LinkSample,
  Mission,
  RiskFinding,
  TaskSegment,
  TimelineEvent,
} from './types'

export interface MissionModel {
  mission: Mission
  trajectory: TrajectorySample[]
  events: TimelineEvent[]
  links: Record<string, LinkSample[]>
  taskSegments: TaskSegment[]
  risks: RiskFinding[]
  evaluation: Evaluation
  coverage: CoverageSummary
  linkStats: LinkStats
  ascentStats: AscentStats
  orbitRing: Vec3[]
  launchAzimuthDeg: number
  insertionTimeSec: number
  sunDir: Vec3
  sunAltitudeAtSiteDeg: number
  sunActualAltitudeAtSiteDeg: number
  sunShiftDeg: number
}

function deltaVec(samples: TrajectorySample[], t: number): Vec3 {
  const a = sampleTrajectory(samples, t - 1)
  const b = sampleTrajectory(samples, t + 1)
  // positions are kilometres, samples one second apart -> km/s
  return { x: b.xKm - a.xKm, y: b.yKm - a.yKm, z: b.zKm - a.zKm }
}

function buildOrbitRing(trajectory: TrajectorySample[], insertionSec: number): Vec3[] {
  const at = sampleTrajectory(trajectory, insertionSec)
  const r = { x: at.xKm, y: at.yKm, z: at.zKm }
  const v = deltaVec(trajectory, insertionSec)
  const normal = normalize(cross(r, v))
  const e1 = normalize(r)
  const e2 = normalize(cross(normal, e1))
  const radius = len(r)
  const points: Vec3[] = []
  const count = 240
  for (let i = 0; i <= count; i++) {
    const angle = (i / count) * Math.PI * 2
    const pt = {
      x: e1.x * Math.cos(angle) + e2.x * Math.sin(angle),
      y: e1.y * Math.cos(angle) + e2.y * Math.sin(angle),
      z: e1.z * Math.cos(angle) + e2.z * Math.sin(angle),
    }
    points.push(scale(pt, radius))
  }
  return points
}

export function buildMissionModel(mission: Mission): MissionModel {
  const params = buildDemoAscent(
    mission.simulation.altitudeKm,
    mission.simulation.inclinationDeg,
    MISSION_SITE,
  )
  if (mission.simulation.pitchSchedule) params.pitchSchedule = mission.simulation.pitchSchedule
  const ascent = integrateAscent(params, mission.simulation.altitudeKm)
  const trajectory = ascent.samples
  const { links, taskSegments } = buildAccess(trajectory, mission)
  const insertionSec = params.payloadSepT
  const endsAt = params.endT

  const maxQEvent: TimelineEvent = {
    id: 'max-q',
    tSec: Math.round(ascent.stats.maxQTime * 10) / 10,
    label: '最大动压 Max-Q',
    short: 'Max-Q',
    phase: 'ascent',
    description: `演示弹道积分的动压峰值约 ${(ascent.stats.maxQPa / 1000).toFixed(1)} kPa。该节点由模型派生，不是公开遥测。`,
    origin: 'derived',
  }
  const events = [...BASE_TIMELINE, maxQEvent].sort((a, b) => a.tSec - b.tSec)
  const coverage = computeCoverage(links, endsAt)
  const risks = buildRisks(mission, links, taskSegments, endsAt)
  const linkStats = summariseLinks(links)
  const evaluation = evaluateMission({
    ascentStats: ascent.stats,
    links,
    coverage,
    linkStats,
    risks,
    trajectorySampleCount: trajectory.length,
  })

  const sunDisplay = sunDirectionForDisplay(
    mission.liftoffUtc,
    MISSION_SITE.latDeg,
    MISSION_SITE.lonDeg,
  )

  return {
    mission,
    trajectory,
    events,
    links,
    taskSegments,
    risks,
    evaluation,
    coverage,
    linkStats,
    ascentStats: ascent.stats,
    orbitRing: buildOrbitRing(trajectory, insertionSec),
    launchAzimuthDeg: params.azimuthDeg,
    insertionTimeSec: insertionSec,
    sunDir: sunDisplay.dir,
    sunAltitudeAtSiteDeg: sunDisplay.displayAltitudeDeg,
    sunActualAltitudeAtSiteDeg: sunDisplay.actualAltitudeDeg,
    sunShiftDeg: sunDisplay.shiftDeg,
  }
}

const modelCache = new Map<string, MissionModel>()

export function getMissionModel(missionId: string): MissionModel {
  const mission = getMission(missionId)
  const cached = modelCache.get(mission.id)
  if (cached) return cached
  const built = buildMissionModel(mission)
  modelCache.set(mission.id, built)
  return built
}

export function getAllMissionModels(): MissionModel[] {
  return MISSIONS.map((mission) => getMissionModel(mission.id))
}

export function getPrimaryModel(): MissionModel {
  return getMissionModel(MISSIONS[0].id)
}

export function channelSeries(model: MissionModel, key: ChannelKey): Array<{ t: number; value: number | null }> {
  return model.trajectory.map((sample) => {
    switch (key) {
      case 'alt':
        return { t: sample.t, value: sample.t >= 0 ? sample.altKm : null }
      case 'speed':
        return { t: sample.t, value: sample.t >= 0 ? sample.speedKmS : null }
      case 'downrange':
        return { t: sample.t, value: sample.t >= 0 ? sample.downrangeKm : null }
      case 'vz':
        return { t: sample.t, value: sample.t >= 0 ? sample.verticalSpeedKmS : null }
      case 'fpa':
        return { t: sample.t, value: sample.t >= 0 ? sample.fpaDeg : null }
      case 'gLoad':
        return { t: sample.t, value: sample.t >= 0 ? sample.gLoad : null }
      case 'q':
        return { t: sample.t, value: sample.t >= 0 ? sample.qPa / 1000 : null }
      case 'mass':
        return { t: sample.t, value: sample.t >= 0 ? sample.massKg : null }
    }
  })
}

export function channelMetaList(): typeof CHANNEL_META {
  return CHANNEL_META
}

export { STATIONS, VEHICLE, MISSION_SITE, CHANNEL_META }
