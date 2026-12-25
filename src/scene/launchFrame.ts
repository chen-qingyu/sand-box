import * as THREE from 'three'
import { MISSION_SITE } from '../data/catalog'
import { sampleTrajectory } from '../domain/flight'
import { EARTH_RADIUS_KM, geodeticToEcef, localBasis } from '../domain/geodesy'
import type { MissionModel } from '../domain/model'
import { ROCKET_HEIGHT_M } from './scales'

const METRES_PER_KM = 1000
const UP = new THREE.Vector3(0, 1, 0)

const SITE_ORIGIN = geodeticToEcef(MISSION_SITE.latDeg, MISSION_SITE.lonDeg, MISSION_SITE.altKm)
const SITE_BASIS = localBasis(MISSION_SITE.latDeg, MISSION_SITE.lonDeg)

/**
 * Convert an earth-centred (km) position into the local launch tangent frame.
 * +X = east, +Y = up, +Z = south. This keeps the frame right-handed
 * (east × up = -north) and matches three.js' usual +Y-up camera.
 */
export function launchLocalPositionKm(xKm: number, yKm: number, zKm: number): THREE.Vector3 {
  const dx = xKm - SITE_ORIGIN.x
  const dy = yKm - SITE_ORIGIN.y
  const dz = zKm - SITE_ORIGIN.z
  return new THREE.Vector3(
    (dx * SITE_BASIS.east.x + dy * SITE_BASIS.east.y + dz * SITE_BASIS.east.z) * METRES_PER_KM,
    (dx * SITE_BASIS.up.x + dy * SITE_BASIS.up.y + dz * SITE_BASIS.up.z) * METRES_PER_KM,
    -(dx * SITE_BASIS.north.x + dy * SITE_BASIS.north.y + dz * SITE_BASIS.north.z) * METRES_PER_KM,
  )
}

/** Rotate an earth-frame direction into the local east/up/south tangent frame. */
export function launchLocalDirection(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(
    x * SITE_BASIS.east.x + y * SITE_BASIS.east.y + z * SITE_BASIS.east.z,
    x * SITE_BASIS.up.x + y * SITE_BASIS.up.y + z * SITE_BASIS.up.z,
    -(x * SITE_BASIS.north.x + y * SITE_BASIS.north.y + z * SITE_BASIS.north.z),
  ).normalize()
}

export interface LocalRocketPose {
  position: THREE.Vector3
  tangent: THREE.Vector3
  quaternion: THREE.Quaternion
  center: THREE.Vector3
}

/** Height of the hardened pad deck above the surrounding terrain (metres). */
export const PAD_DECK_HEIGHT_M = 2.4

/**
 * Rocket base position and attitude in the metre-scale launch world. The base
 * itself comes from the same 3-DOF trajectory as the global view; only the
 * coordinate frame changes. No visual enlargement is applied here.
 */
export function rocketLocalPose(model: MissionModel, t: number): LocalRocketPose {
  const tt = Math.max(0, t)
  const s = sampleTrajectory(model.trajectory, tt)
  const a = sampleTrajectory(model.trajectory, Math.max(0, tt - 0.5))
  const b = sampleTrajectory(model.trajectory, Math.min(790, tt + 0.5))
  const position = launchLocalPositionKm(s.xKm, s.yKm, s.zKm)
  const tangent = launchLocalPositionKm(b.xKm, b.yKm, b.zKm)
    .sub(launchLocalPositionKm(a.xKm, a.yKm, a.zKm))
  if (tangent.lengthSq() < 1e-10) tangent.copy(UP)
  tangent.normalize()
  position.y += PAD_DECK_HEIGHT_M
  const center = position.clone().addScaledVector(tangent, ROCKET_HEIGHT_M / 2)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, tangent)
  return { position, tangent, quaternion, center }
}

/** Unit vector pointing along the launch azimuth in the local tangent frame. */
export function launchDirectionLocal(azimuthDeg: number): THREE.Vector3 {
  const az = (azimuthDeg * Math.PI) / 180
  return new THREE.Vector3(Math.sin(az), 0, -Math.cos(az)).normalize()
}

export const EARTH_RADIUS_M = EARTH_RADIUS_KM * METRES_PER_KM
