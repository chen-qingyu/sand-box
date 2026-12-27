import { sampleTrajectory } from '../domain/flight'
import type { MissionModel } from '../domain/model'
import {
  DEG,
  WGS84_A_KM,
  WGS84_MEAN_RADIUS_KM,
  type Vec3,
  add,
  cross,
  dot,
  len,
  localBasis,
  normalize,
  scale,
  sub,
} from '../domain/geodesy'
import { PAD_DECK_HEIGHT_M, ROCKET_HEIGHT_M } from './scales'

/**
 * WGS84 follow-camera contract (pure math, renderer-independent).
 *
 * One scalar — distance from the vehicle in metres — drives the camera from a
 * metre-scale close-up all the way out to a 3.7-Earth-radius orbital view.
 * There are no camera cut points. The returned pose is in WGS84 ECEF km and is
 * converted to Cesium Cartesian3 (metres) only at the scene adapter boundary.
 */
export const WGS84_MEAN_RADIUS_M = WGS84_MEAN_RADIUS_KM * 1000
export const FOLLOW_FOV = 36
export const MIN_FOLLOW_DISTANCE_M = 70
export const DEFAULT_FOLLOW_DISTANCE_M = 132
export const MAX_FOLLOW_DISTANCE_M = WGS84_MEAN_RADIUS_M * 3.7
export const FOLLOW_MAX_PITCH = 1.05

/** Cross-dissolve window kept as a semantic scale band (near stage → orbital). */
export const STAGE_CROSSFADE_START_M = 180_000
export const STAGE_CROSSFADE_END_M = 650_000
/** Range at which the lit 41.056 m vehicle shrinks below a few pixels. */
export const MARKER_FADE_START_M = 1_200
export const MARKER_FADE_END_M = 4_000
export const EARTH_OVERLAYS_MIN_DISTANCE_M = 1_800_000
/** Above this ellipsoidal altitude the local launch-pad environment gives way to space. */
export const SPACE_ENVIRONMENT_ALT_KM = 30
/** Distance used by the analysis mini globe to frame the moving vehicle. */
export const MINI_FOLLOW_DISTANCE_M = WGS84_MEAN_RADIUS_M * 3.1

const LOG_NEAR_BLEND = Math.log10(600)
const LOG_FAR_BLEND = Math.log10(MAX_FOLLOW_DISTANCE_M)

function smoothstep(value: number, edge0: number, edge1: number): number {
  if (edge0 === edge1) return value < edge0 ? 0 : 1
  const x = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return x * x * (3 - 2 * x)
}

export function clampFollowDistance(distanceM: number): number {
  return Math.min(
    MAX_FOLLOW_DISTANCE_M,
    Math.max(MIN_FOLLOW_DISTANCE_M, Number.isFinite(distanceM) ? distanceM : DEFAULT_FOLLOW_DISTANCE_M),
  )
}

export function nearStageOpacity(distanceM: number): number {
  return 1 - smoothstep(distanceM, STAGE_CROSSFADE_START_M, STAGE_CROSSFADE_END_M)
}

export function globeStageOpacity(distanceM: number): number {
  return smoothstep(distanceM, STAGE_CROSSFADE_START_M, STAGE_CROSSFADE_END_M)
}

export function markerOpacityForDistance(distanceM: number): number {
  return smoothstep(distanceM, MARKER_FADE_START_M, MARKER_FADE_END_M)
}

/** 0 = intimate chase framing, 1 = looking back along the Earth radius. */
export function radialOrbitBlend(distanceM: number): number {
  return smoothstep(Math.log10(distanceM), LOG_NEAR_BLEND, LOG_FAR_BLEND)
}

export function usesSpaceEnvironment(model: MissionModel, t: number): boolean {
  return sampleTrajectory(model.trajectory, Math.max(0, t)).altKm >= SPACE_ENVIRONMENT_ALT_KM
}

export function formatFollowDistance(distanceM: number): string {
  if (distanceM < 1000) return `${Math.round(distanceM)} m`
  if (distanceM < 100_000) return `${(distanceM / 1000).toFixed(1)} km`
  return `${Math.round(distanceM / 1000).toLocaleString('en-US')} km`
}

export interface RocketFrame {
  /** Physical trajectory position (ECEF km, WGS84). */
  base: Vec3
  /** Vehicle base on the 2.4 m pad deck (ECEF km). */
  baseVisual: Vec3
  /** Visual vehicle centre including pad-deck offset and half body length. */
  center: Vec3
  tangent: Vec3
  radial: Vec3
  side: Vec3
  upGeodetic: Vec3
  east: Vec3
  north: Vec3
  sample: ReturnType<typeof sampleTrajectory>
}

function axisRotation(v: Vec3, axisUnit: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return add(
    add(scale(v, c), scale(cross(axisUnit, v), s)),
    scale(axisUnit, dot(axisUnit, v) * (1 - c)),
  )
}

/** Vehicle position and attitude at mission time t, WGS84 ECEF km. */
export function rocketFrame(model: MissionModel, t: number): RocketFrame {
  const tt = Math.max(-0.01, t)
  const sample = sampleTrajectory(model.trajectory, tt)
  const a = sampleTrajectory(model.trajectory, Math.max(0, tt - 0.5))
  const b = sampleTrajectory(model.trajectory, Math.min(790, tt + 0.5))
  const base = { x: sample.xKm, y: sample.yKm, z: sample.zKm }
  const radial = normalize(base)
  let tangent = sub({ x: b.xKm, y: b.yKm, z: b.zKm }, { x: a.xKm, y: a.yKm, z: a.zKm })
  if (len(tangent) < 1e-12) tangent = radial
  tangent = normalize(tangent)
  let side = cross(tangent, radial)
  if (len(side) < 1e-10) {
    side = sub({ x: 1, y: 0, z: 0 }, scale(radial, radial.x))
    if (len(side) < 1e-8) side = sub({ x: 0, y: 0, z: 1 }, scale(radial, radial.z))
  }
  side = normalize(side)
  const { up, east, north } = localBasis(sample.latDeg, sample.lonDeg)
  // The physical pad deck sits 2.4 m above the site height; the vehicle base is
  // placed on that deck and its centre is half the real 41.056 m body further.
  const baseVisual = add(base, scale(up, PAD_DECK_HEIGHT_M / 1000))
  const center = add(baseVisual, scale(tangent, ROCKET_HEIGHT_M / 2 / 1000))
  return { base, baseVisual, center, tangent, radial, side, upGeodetic: up, east, north, sample }
}

/** Camera offset direction from the target (unit, ECEF); ported to WGS84 vectors. */
export function adaptiveCameraDirection(
  frame: RocketFrame,
  distanceM: number,
  yaw: number,
  pitch: number,
): Vec3 {
  const radial = frame.radial
  const tangent = frame.tangent
  const side = frame.side
  const lateral = normalize(cross(radial, side))
  const horizontal = normalize(add(scale(side, -0.72), scale(lateral, 0.69)))
  const closeDir = normalize(
    add(add(scale(horizontal, 0.99), scale(radial, 0.2)), scale(tangent, -0.28)),
  )
  const baseDir = normalize(
    add(scale(closeDir, 1 - radialOrbitBlend(distanceM)), scale(radial, radialOrbitBlend(distanceM))),
  )
  if (yaw === 0 && pitch === 0) return baseDir

  // Orbit basis around the auto direction. Tangent is stable screen-up unless
  // it is almost collinear; geodetic up / east are the WGS84 fallbacks.
  let referenceUp = tangent
  if (Math.abs(dot(baseDir, referenceUp)) > 0.94) referenceUp = frame.upGeodetic
  let right = cross(baseDir, referenceUp)
  if (len(right) < 1e-6) right = cross(baseDir, frame.east)
  right = normalize(right)
  const orbitUp = normalize(cross(right, baseDir))
  const yawed = axisRotation(baseDir, orbitUp, -yaw)
  const pitchAxis = normalize(cross(yawed, orbitUp))
  return normalize(axisRotation(yawed, pitchAxis, pitch))
}

export interface FollowCameraPose {
  /** Camera position, ECEF km. */
  position: Vec3
  /** Look target (vehicle centre), ECEF km. */
  target: Vec3
  /** Camera forward vector (unit, ECEF). */
  direction: Vec3
  /** Camera screen-up vector (unit, ECEF, orthogonal to direction). */
  up: Vec3
  nearM: number
  farM: number
  fovRad: number
}

/**
 * Pose for the single replay camera or the analysis mini globe.
 * ECEF km in → Cesium metres out, with a stable WGS84-derived up vector.
 */
export function followCameraPose(
  model: MissionModel,
  t: number,
  distanceM: number,
  yaw: number,
  pitch: number,
): FollowCameraPose {
  const frame = rocketFrame(model, t)
  const dir = adaptiveCameraDirection(frame, distanceM, yaw, pitch)
  const position = add(frame.center, scale(dir, distanceM / 1000))
  const farSide = distanceM + 3 * WGS84_A_KM * 1000 + 20_000_000
  const nearM = Math.min(Math.max(distanceM * 0.008, 0.3), 200_000)
  // At orbital range, world +Z reads as map north; close up, the geodetic up is
  // the natural horizon. The blend keeps roll stable through the whole zoom.
  const orbit = radialOrbitBlend(distanceM)
  const upRef = normalize(
    add(scale(frame.upGeodetic, 1 - orbit), scale({ x: 0, y: 0, z: 1 }, orbit)),
  )
  let up = sub(upRef, scale(dir, dot(upRef, dir)))
  if (len(up) < 0.02) {
    up = sub(frame.north, scale(dir, dot(frame.north, dir)))
    if (len(up) < 1e-4) up = sub(frame.east, scale(dir, dot(frame.east, dir)))
  }
  return {
    position,
    target: frame.center,
    direction: scale(dir, -1),
    up: normalize(up),
    nearM,
    farM: farSide,
    fovRad: FOLLOW_FOV * DEG,
  }
}
