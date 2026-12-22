import * as THREE from 'three'
import { EARTH_RADIUS_KM, latLonToVec } from '../domain/geodesy'
import type { MissionModel } from '../domain/model'
import { sampleTrajectory } from '../domain/flight'

export const assetUrl = (file: string) => `${import.meta.env.BASE_URL}textures/${file}`

/** Exaggerated visual scale of the rocket model relative to the earth. */
export const ROCKET_SCALE = 1.6

/** Convert a domain vector in kilometres into three.js world units (earth radius = 1). */
export function fromKm(xKm: number, yKm: number, zKm: number): [number, number, number] {
  return [xKm / EARTH_RADIUS_KM, yKm / EARTH_RADIUS_KM, zKm / EARTH_RADIUS_KM]
}

export function fromKmVec(v: { x: number; y: number; z: number }): [number, number, number] {
  return fromKm(v.x, v.y, v.z)
}

export function unitGeo(latDeg: number, lonDeg: number, radius = 1): THREE.Vector3 {
  const v = latLonToVec(latDeg, lonDeg, radius)
  return new THREE.Vector3(v.x, v.y, v.z)
}

export interface RocketFrame {
  base: THREE.Vector3
  center: THREE.Vector3
  tangent: THREE.Vector3
  radial: THREE.Vector3
  side: THREE.Vector3
  sample: ReturnType<typeof sampleTrajectory>
}

/** Position and attitude of the launch vehicle at time t (earth radius = 1). */
export function rocketFrame(model: MissionModel, t: number): RocketFrame {
  const tt = Math.max(-0.01, t)
  const sample = sampleTrajectory(model.trajectory, tt)
  const a = sampleTrajectory(model.trajectory, Math.max(0, tt - 0.5))
  const b = sampleTrajectory(model.trajectory, Math.min(790, tt + 0.5))
  const base = new THREE.Vector3().fromArray(fromKm(sample.xKm, sample.yKm, sample.zKm))
  const radial = base.clone().normalize()
  const pa = new THREE.Vector3().fromArray(fromKm(a.xKm, a.yKm, a.zKm))
  const pb = new THREE.Vector3().fromArray(fromKm(b.xKm, b.yKm, b.zKm))
  const tangent = pb.sub(pa)
  if (tangent.lengthSq() < 1e-12) tangent.copy(radial)
  tangent.normalize()
  const side = new THREE.Vector3().crossVectors(tangent, radial).normalize()
  // Exaggerated cutaway scale: the vehicle is intentionally not to scale against the earth.
  const center = base.clone().addScaledVector(tangent, 0.014 * ROCKET_SCALE)
  return { base, center, tangent, radial, side, sample }
}

export function sceneTrajectoryPoints(model: MissionModel, tMin = 0, tMax = 1e9): Array<[number, number, number]> {
  return model.trajectory
    .filter((s) => s.t >= tMin && s.t <= tMax)
    .map((s) => fromKm(s.xKm, s.yKm, s.zKm))
}
