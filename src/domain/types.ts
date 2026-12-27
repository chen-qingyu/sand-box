import type { PitchNode } from './flight'

export type Origin = 'public' | 'derived' | 'simulated' | 'assumed'

export type SourceKind = 'official' | 'media' | 'reference' | 'dataset'

export interface Source {
  id: string
  title: string
  publisher: string
  url: string
  date?: string
  kind: SourceKind
  note?: string
}

export interface MissionFact {
  label: string
  value: string
  sourceId?: string
}

export interface OrbitPublic {
  typeLabel: string
  altitudeLabel: string
  inclinationLabel: string
  sourceId?: string
  note?: string
}

export interface SimulationSpec {
  altitudeKm: number
  inclinationDeg: number
  pitchSchedule?: PitchNode[]
  sourceRef?: string
  note?: string
}

/** 一次火箭发射任务。任务以运载火箭和发射批次标识，载荷只是任务的组成部分。 */
export interface Mission {
  id: string
  name: string
  shortName: string
  code: string
  designation: string
  tagline: string
  summary: string
  liftoffUtc: string
  liftoffLocal: string
  vehicleId: string
  siteId: string
  /** Optional station subset for this mission; omitted means the full ground network. */
  stationIds?: string[]
  payloadCount: number
  /** 载荷 / 用途的简短说明；载荷不限于卫星。 */
  payloadSummary?: string
  payloadHighlights: string[]
  facts: MissionFact[]
  publicOrbit: OrbitPublic
  simulation: SimulationSpec
  sourceIds: string[]
  seed: number
  primary?: boolean
}

export interface VehicleFact {
  label: string
  value: string
  sourceId?: string
  note?: string
}

export interface VehicleSpec {
  id: string
  name: string
  code: string
  family: string
  manufacturer: string
  stages: number
  propellant: string
  heightM: number
  diameterM: number
  liftoffMassKg: number
  liftoffThrustKN: number
  sso700Kg: number
  sso700AltKm: number
  facts: VehicleFact[]
  sourceIds: string[]
  assumptionNotes: string[]
}

export interface SitePosition {
  id: string
  name: string
  shortName: string
  /** WGS84 geodetic latitude. */
  latDeg: number
  /** WGS84 longitude, east positive. */
  lonDeg: number
  /** Metres above the WGS84 ellipsoid. */
  heightM: number
  note: string
  sourceId?: string
  /** Optional local asset references for a fully data-driven scene. */
  modelUrl?: string
  tilesetUrl?: string
}

export interface LaunchSite extends SitePosition {
  kind: 'launch-site'
  code: string
}

export interface GroundStation extends SitePosition {
  kind: 'ttc-station'
  code: string
  maskDeg: number
  equipmentId: string
  equipmentName: string
}

export type RiskSeverity = 'info' | 'warning' | 'critical'

export interface RiskFinding {
  id: string
  severity: RiskSeverity
  startSec: number
  endSec: number
  focusSec: number
  stationId?: string
  title: string
  summary: string
  evidence: string[]
  recommendation: string
}

export interface EvaluationDimension {
  key: string
  label: string
  score: number
  weight: number
  summary: string
  evidence: string[]
}

export interface Evaluation {
  total: number
  grade: 'A' | 'B' | 'C'
  headline: string
  verdict: string
  dimensions: EvaluationDimension[]
}

export type ChannelKey =
  | 'alt'
  | 'speed'
  | 'downrange'
  | 'vz'
  | 'fpa'
  | 'gLoad'
  | 'q'
  | 'mass'

export interface ChannelMeta {
  key: ChannelKey
  label: string
  short: string
  unit: string
  color: string
  digits: number
}

export interface LinkSample {
  t: number
  elevationDeg: number | null
  azimuthDeg: number | null
  rangeKm: number | null
  visible: boolean
  active: boolean
  snrPredDb: number | null
  snrMeasuredDb: number | null
  agcDbm: number | null
  marginDb: number | null
}

export interface TaskSegment {
  id: string
  stationId: string
  equipmentId: string
  startSec: number
  endSec: number
  origin: Origin
}

export interface TimelineEvent {
  id: string
  tSec: number
  label: string
  short: string
  phase: 'terminal' | 'ascent' | 'staging' | 'upper' | 'insertion' | 'orbit'
  description: string
  origin: Origin
  sourceId?: string
}
