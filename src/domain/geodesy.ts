export interface Vec3 {
  x: number
  y: number
  z: number
}

export const EARTH_RADIUS_KM = 6371.0088
export const MU_KM3_S2 = 398600.4418
export const G0_M_S2 = 9.80665
export const DEG = Math.PI / 180

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z })
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
export const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z)
export const normalize = (a: Vec3): Vec3 => {
  const l = len(a)
  return l > 0 ? scale(a, 1 / l) : vec(0, 0, 0)
}
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

/**
 * Globe frame used by both the physics model and the three.js earth mesh.
 * +Y is north, longitude 0 faces +X and east is toward -Z, matching the
 * equirectangular texture mapping of THREE.SphereGeometry.
 */
export function latLonToVec(latDeg: number, lonDeg: number, radiusKm: number): Vec3 {
  const lat = latDeg * DEG
  const lon = lonDeg * DEG
  const c = Math.cos(lat)
  return vec(radiusKm * c * Math.cos(lon), radiusKm * Math.sin(lat), -radiusKm * c * Math.sin(lon))
}

export function vecToLatLon(v: Vec3): { latDeg: number; lonDeg: number; radiusKm: number } {
  const r = len(v)
  const latDeg = Math.asin(clamp(v.y / r, -1, 1)) / DEG
  const lonDeg = Math.atan2(-v.z, v.x) / DEG
  return { latDeg, lonDeg, radiusKm: r }
}

/** Local north / east / up basis of a geodetic point on the spherical earth. */
export function localBasis(latDeg: number, lonDeg: number): { up: Vec3; north: Vec3; east: Vec3 } {
  const lat = latDeg * DEG
  const lon = lonDeg * DEG
  const up = vec(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
  const east = normalize(vec(-Math.sin(lon), 0, -Math.cos(lon)))
  const north = normalize(cross(up, east))
  return { up, north, east }
}

export function geodeticToEcef(latDeg: number, lonDeg: number, altKm: number): Vec3 {
  return latLonToVec(latDeg, lonDeg, EARTH_RADIUS_KM + altKm)
}

/**
 * Azimuth (clockwise from north) needed to reach a target inclination from a
 * given latitude without a dog-leg. Retrograde (sun-synchronous) launches
 * resolve to the southward branch.
 */
export function launchAzimuthDeg(latDeg: number, inclinationDeg: number): number {
  const ratio = Math.cos(inclinationDeg * DEG) / Math.cos(latDeg * DEG)
  const s = clamp(ratio, -1, 1)
  const a = Math.asin(s) / DEG
  return (s >= 0 ? a : 180 - a + 360) % 360
}

export interface LookAngles {
  azimuthDeg: number
  elevationDeg: number
  rangeKm: number
}

/** Topocentric look angles from an observer to a target, both in the globe frame. */
export function lookAngles(observer: Vec3, target: Vec3): LookAngles {
  const { latDeg, lonDeg } = vecToLatLon(observer)
  const { up, north, east } = localBasis(latDeg, lonDeg)
  const rel = sub(target, observer)
  const rangeKm = len(rel)
  const elevationRad = Math.asin(clamp(dot(rel, up) / rangeKm, -1, 1))
  const azimuthRad = Math.atan2(dot(rel, east), dot(rel, north))
  return {
    azimuthDeg: ((azimuthRad / DEG) % 360 + 360) % 360,
    elevationDeg: elevationRad / DEG,
    rangeKm,
  }
}

export function greatCircleKm(a: Vec3, b: Vec3): number {
  const ua = normalize(a)
  const ub = normalize(b)
  return Math.acos(clamp(dot(ua, ub), -1, 1)) * EARTH_RADIUS_KM
}
