import * as THREE from 'three'
import { EARTH_RADIUS_KM } from '../domain/geodesy'
import type { MissionModel } from '../domain/model'
import { sampleTrajectory } from '../domain/flight'
import { rocketFrame, type RocketFrame } from './assets'
import { launchLocalDirection } from './launchFrame'

/**
 * Single adaptive follow camera contract.
 *
 * There are no camera modes or time-based cuts. One scalar — the distance from
 * the rocket — drives both the camera position and the rendering level of
 * detail. Near the vehicle the LOD is a 1:1 metre-scale chase stage; far away
 * the same distance is expressed in Earth radii and a marker takes over.
 */
export const EARTH_RADIUS_M = EARTH_RADIUS_KM * 1000
export const FOLLOW_FOV = 36
export const MIN_FOLLOW_DISTANCE_M = 70
export const DEFAULT_FOLLOW_DISTANCE_M = 132
export const MAX_FOLLOW_DISTANCE_M = EARTH_RADIUS_M * 3.7
export const FOLLOW_MAX_PITCH = 1.05

/** Cross-dissolve window between the metre-scale chase renderer and the globe. */
export const STAGE_CROSSFADE_START_M = 180_000
export const STAGE_CROSSFADE_END_M = 650_000

/** Range at which the lit, 41.056 m vehicle shrinks below a few pixels. */
export const MARKER_FADE_START_M = 1_200
export const MARKER_FADE_END_M = 4_000
/** Ground-station symbols/labels appear only once the view is genuinely wide. */
export const EARTH_OVERLAYS_MIN_DISTANCE_M = 1_800_000

/** Above this altitude the local launch-pad environment gives way to space. */
export const SPACE_ENVIRONMENT_ALT_KM = 30

const LOG_NEAR_BLEND = Math.log10(600)
const LOG_FAR_BLEND = Math.log10(MAX_FOLLOW_DISTANCE_M)

function smoothstep(value: number, edge0: number, edge1: number): number {
  if (edge0 === edge1) return value < edge0 ? 0 : 1
  const x = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return x * x * (3 - 2 * x)
}

export function clampFollowDistance(distanceM: number): number {
  return THREE.MathUtils.clamp(
    Number.isFinite(distanceM) ? distanceM : DEFAULT_FOLLOW_DISTANCE_M,
    MIN_FOLLOW_DISTANCE_M,
    MAX_FOLLOW_DISTANCE_M,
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

/** Compute the orbit direction in ECEF Earth units. */
export function adaptiveCameraDirection(
  frame: RocketFrame,
  distanceM: number,
  yaw: number,
  pitch: number,
): THREE.Vector3 {
  const radial = frame.radial.clone().normalize()
  let side = frame.side.clone()
  if (side.lengthSq() < 1e-12) {
    // At T-0 the flight tangent is exactly radial, so define a stable fallback
    // lateral axis for the framing instead of collapsing it to zero.
    side = new THREE.Vector3(1, 0, 0).addScaledVector(radial, -radial.x)
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1).addScaledVector(radial, -radial.z)
    side.normalize()
  }
  const tangent = frame.tangent.clone().normalize()
  // Hero chase framing: to the east/south-east of the pad at T-0 (the
  // unobstructed side of LC-9), swinging behind the velocity vector in flight.
  // "minus side" is the open side of the launch complex; the horizontal axis
  // rotates with the flight frame so the view stays a 3/4 rear chase.
  const lateral = new THREE.Vector3().crossVectors(radial, side).normalize()
  const horizontal = side.clone().multiplyScalar(-0.72).addScaledVector(lateral, 0.69).normalize()
  const closeDir = horizontal.multiplyScalar(0.99).addScaledVector(radial, 0.2).addScaledVector(tangent, -0.28).normalize()
  const baseDir = closeDir.lerp(radial, radialOrbitBlend(distanceM)).normalize()

  if (yaw === 0 && pitch === 0) return baseDir

  // Build a right-handed orbit basis around the current auto direction. The
  // flight tangent is a stable screen-up reference even when the camera is
  // looking straight down the Earth radius in the far view.
  let referenceUp = tangent
  if (Math.abs(baseDir.dot(referenceUp)) > 0.94) referenceUp = new THREE.Vector3(0, 1, 0)
  const right = new THREE.Vector3().crossVectors(baseDir, referenceUp)
  if (right.lengthSq() < 1e-10) right.crossVectors(baseDir, new THREE.Vector3(0, 0, 1))
  right.normalize()
  const orbitUp = new THREE.Vector3().crossVectors(right, baseDir).normalize()
  const yawed = baseDir.clone().applyAxisAngle(orbitUp, -yaw)
  const pitchAxis = new THREE.Vector3().crossVectors(yawed, orbitUp).normalize()
  return yawed.applyAxisAngle(pitchAxis, pitch).normalize()
}

/** Same camera direction expressed in the launch-local (east, up, south) frame. */
export function adaptiveCameraDirectionLocal(
  model: MissionModel,
  t: number,
  distanceM: number,
  yaw: number,
  pitch: number,
): THREE.Vector3 {
  const frame = rocketFrame(model, t)
  const direction = adaptiveCameraDirection(frame, distanceM, yaw, pitch)
  return launchLocalDirection(direction.x, direction.y, direction.z)
}

export interface FollowLens {
  near: number
  far: number
  fov: number
}

export function nearStageLens(distanceM: number): FollowLens {
  return {
    near: THREE.MathUtils.clamp(distanceM * 0.008, 0.3, 120),
    far: Math.max(20_000_000, distanceM * 12),
    fov: FOLLOW_FOV,
  }
}

export function globeStageLens(distanceM: number, cameraAltitudeR?: number): FollowLens {
  // Keep the depth range tight enough for the cloud and atmosphere shells.
  // An old near=0.008 at a 3.7-Earth-radius camera left only a few depth-buffer
  // steps between the surface and cloud shell on 16-bit implementations, which
  // made those shells z-fight (visible as a shimmer/flicker).
  const altitudeR =
    cameraAltitudeR ?? Math.max(0.0002, distanceM / EARTH_RADIUS_M)
  return {
    near: THREE.MathUtils.clamp(altitudeR * 0.25, 0.00005, 0.9),
    far: 240,
    fov: FOLLOW_FOV,
  }
}

export function formatFollowDistance(distanceM: number): string {
  if (distanceM < 1000) return `${Math.round(distanceM)} m`
  if (distanceM < 100_000) return `${(distanceM / 1000).toFixed(1)} km`
  return `${Math.round(distanceM / 1000).toLocaleString('en-US')} km`
}
