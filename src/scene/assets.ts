import * as THREE from 'three'
import { EARTH_RADIUS_KM, latLonToVec } from '../domain/geodesy'
import type { MissionModel } from '../domain/model'
import { sampleTrajectory } from '../domain/flight'
import { ROCKET_HEIGHT_M } from './scales'

export const assetUrl = (file: string) => `${import.meta.env.BASE_URL}textures/${file}`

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
  const side = new THREE.Vector3().crossVectors(tangent, radial)
  if (side.lengthSq() < 1e-12) {
    side.set(1, 0, 0).addScaledVector(radial, -radial.x)
    if (side.lengthSq() < 1e-10) side.set(0, 0, 1).addScaledVector(radial, -radial.z)
  }
  side.normalize()
  // The global view never draws the vehicle mesh. Keep the frame physical so
  // the camera can look at the marker from behind without reintroducing the
  // old ~7000x illustration scale.
  const center = base
    .clone()
    .addScaledVector(tangent, ROCKET_HEIGHT_M / 2 / (EARTH_RADIUS_KM * 1000))
  return { base, center, tangent, radial, side, sample }
}

export function sceneTrajectoryPoints(model: MissionModel, tMin = 0, tMax = 1e9): Array<[number, number, number]> {
  return model.trajectory
    .filter((s) => s.t >= tMin && s.t <= tMax)
    .map((s) => fromKm(s.xKm, s.yKm, s.zKm))
}
