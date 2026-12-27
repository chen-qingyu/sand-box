import {
  CHANNEL_META,
  VEHICLE,
  getLaunchSite,
  getMission,
  getMissionStations,
  MISSIONS,
} from '../data/catalog'
import { BASE_TIMELINE } from '../data/timeline'
import { buildAccess, summariseLinks, type LinkStats } from './access'
import { evaluateMission } from './evaluation'
import {
  buildReferenceAscent,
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
import { sunAtMissionTime } from './solar'
import type {
  Evaluation,
  GroundStation,
  LaunchSite,
  LinkSample,
  Mission,
  RiskFinding,
  TaskSegment,
  TimelineEvent,
} from './types'

export interface MissionModel {
  mission: Mission
  /** WGS84 launch site resolved from mission.siteId. */
  launchSite: LaunchSite
  /** Ground stations used for access / link derivation for this mission. */
  stations: GroundStation[]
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
  const launchSite = getLaunchSite(mission.siteId)
  const stations = getMissionStations(mission)
  const params = buildReferenceAscent(
    mission.simulation.altitudeKm,
    mission.simulation.inclinationDeg,
    { latDeg: launchSite.latDeg, lonDeg: launchSite.lonDeg, heightM: launchSite.heightM },
  )
  if (mission.simulation.pitchSchedule) params.pitchSchedule = mission.simulation.pitchSchedule
  const ascent = integrateAscent(params, mission.simulation.altitudeKm)
  const trajectory = ascent.samples
  const { links, taskSegments } = buildAccess(trajectory, mission, stations)
  const insertionSec = params.payloadSepT
  const endsAt = params.endT

  const maxQEvent: TimelineEvent = {
    id: 'max-q',
    tSec: Math.round(ascent.stats.maxQTime * 10) / 10,
    label: '最大动压 Max-Q',
    short: 'Max-Q',
    phase: 'ascent',
    description: `弹道积分的动压峰值约 ${(ascent.stats.maxQPa / 1000).toFixed(1)} kPa。该节点由模型派生。`,
    origin: 'derived',
  }
  const events = [...BASE_TIMELINE, maxQEvent].sort((a, b) => a.tSec - b.tSec)
  const coverage = computeCoverage(links, endsAt)
  const risks = buildRisks(mission, links, taskSegments, endsAt, stations)
  const linkStats = summariseLinks(links)
  const evaluation = evaluateMission({
    ascentStats: ascent.stats,
    links,
    coverage,
    linkStats,
    risks,
    trajectorySampleCount: trajectory.length,
    stationCount: stations.length,
  })

  const sun = sunAtMissionTime(mission.liftoffUtc, launchSite.latDeg, launchSite.lonDeg)

  return {
    mission,
    launchSite,
    stations,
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
    sunDir: sun.dir,
    sunAltitudeAtSiteDeg: sun.altitudeDeg,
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

export { channelSeries } from './series'

export function channelMetaList(): typeof CHANNEL_META {
  return CHANNEL_META
}

export { VEHICLE, CHANNEL_META }
