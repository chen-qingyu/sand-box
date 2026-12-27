/**
 * WGS84 ellipsoidal geodesy.
 *
 * ECEF is in kilometres, +X through (0°N, 0°E), +Y through (0°N, 90°E), +Z
 * through the north pole. Latitudes are geodetic (the ellipsoid normal), not
 * geocentric and not the old spherical latitude. Heights are metres above the
 * WGS84 ellipsoid unless a property explicitly says otherwise.
 *
 * The renderer (CesiumJS) consumes the same frame after a ×1000 conversion to
 * metres. Nothing in this module depends on a rendering library.
 */

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface GeodeticPoint {
  latDeg: number
  lonDeg: number
  /** Metres above the WGS84 ellipsoid. */
  heightM: number
}

export const DEG = Math.PI / 180

/** WGS84 defining constants, lengths in kilometres. */
export const WGS84_A_KM = 6378.137
export const WGS84_F = 1 / 298.257223563
export const WGS84_B_KM = WGS84_A_KM * (1 - WGS84_F)
export const WGS84_E2 = WGS84_F * (2 - WGS84_F)
/** Mean radius = (2a + b) / 3, used for circular-orbit speed references. */
export const WGS84_MEAN_RADIUS_KM = (2 * WGS84_A_KM + WGS84_B_KM) / 3

/** WGS84 earth gravity / rotation parameters. */
export const WGS84_MU_KM3_S2 = 398600.4418
export const WGS84_J2 = 1.08262668e-3
export const WGS84_OMEGA_RAD_S = 7.292115e-5

export const G0_M_S2 = 9.80665

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z })
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })
export const neg = (a: Vec3): Vec3 => ({ x: -a.x, y: -a.y, z: -a.z })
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

/** Prime vertical radius of curvature at a geodetic latitude. */
export function primeVerticalRadiusKm(latDeg: number): number {
  const sinLat = Math.sin(latDeg * DEG)
  return WGS84_A_KM / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
}

/** Geodetic (lat, lon, ellipsoidal height) → ECEF km. */
export function geodeticToEcef(latDeg: number, lonDeg: number, heightM: number): Vec3 {
  const lat = latDeg * DEG
  const lon = lonDeg * DEG
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const n = WGS84_A_KM / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
  const hKm = heightM / 1000
  return {
    x: (n + hKm) * cosLat * Math.cos(lon),
    y: (n + hKm) * cosLat * Math.sin(lon),
    z: (n * (1 - WGS84_E2) + hKm) * sinLat,
  }
}

/** ECEF km → geodetic (lat, lon, ellipsoidal height in metres). */
export function ecefToGeodetic(p: Vec3): GeodeticPoint {
  const { x, y, z } = p
  const pxy = Math.hypot(x, y)
  const lonRad = Math.atan2(y, x)
  if (pxy < 1e-9) {
    return {
      latDeg: z >= 0 ? 90 : -90,
      lonDeg: pxy === 0 ? 0 : lonRad / DEG,
      heightM: (Math.abs(z) - WGS84_B_KM) * 1000,
    }
  }

  // Fixed-point iteration on the geodetic latitude. Starting from the
  // geocentric latitude converges quickly for every point near the surface.
  let lat = Math.atan2(z, pxy * (1 - WGS84_E2))
  for (let i = 0; i < 12; i++) {
    const sinLat = Math.sin(lat)
    const n = WGS84_A_KM / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
    const h = pxy / Math.cos(lat) - n
    const next = Math.atan2(z, pxy * (1 - (WGS84_E2 * n) / (n + h)))
    if (Math.abs(next - lat) < 1e-15) {
      lat = next
      break
    }
    lat = next
  }
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const n = WGS84_A_KM / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
  const heightM = (pxy / cosLat - n) * 1000
  return { latDeg: lat / DEG, lonDeg: lonRad / DEG, heightM }
}

/** Local geodetic east / north / up basis at a point on the ellipsoid. */
export function localBasis(latDeg: number, lonDeg: number): { up: Vec3; north: Vec3; east: Vec3 } {
  const lat = latDeg * DEG
  const lon = lonDeg * DEG
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const sinLon = Math.sin(lon)
  const cosLon = Math.cos(lon)
  return {
    up: vec(cosLat * cosLon, cosLat * sinLon, sinLat),
    north: vec(-sinLat * cosLon, -sinLat * sinLon, cosLat),
    east: vec(-sinLon, cosLon, 0),
  }
}

/** Convert an ECEF vector (same units as the basis) into local east/north/up. */
export function ecefToEnu(v: Vec3, latDeg: number, lonDeg: number): Vec3 {
  const { up, north, east } = localBasis(latDeg, lonDeg)
  return vec(dot(v, east), dot(v, north), dot(v, up))
}

/** Convert a local east/north/up vector into ECEF. */
export function enuToEcef(east: number, north: number, up: number, latDeg: number, lonDeg: number): Vec3 {
  const basis = localBasis(latDeg, lonDeg)
  return add(add(scale(basis.east, east), scale(basis.north, north)), scale(basis.up, up))
}

/**
 * Vincenty inverse on the WGS84 ellipsoid. Returns the ellipsoidal surface
 * distance in kilometres. Falls back to an auxiliary-sphere approximation for
 * nearly antipodal points where Vincenty does not converge.
 */
export function geodesicDistanceKm(lat1Deg: number, lon1Deg: number, lat2Deg: number, lon2Deg: number): number {
  const a = WGS84_A_KM
  const b = WGS84_B_KM
  const f = WGS84_F
  const phi1 = lat1Deg * DEG
  const phi2 = lat2Deg * DEG
  let l = (lon2Deg - lon1Deg) * DEG
  l = Math.atan2(Math.sin(l), Math.cos(l))
  if (Math.abs(l) < 1e-15 && Math.abs(phi1 - phi2) < 1e-15) return 0

  const u1 = Math.atan((1 - f) * Math.tan(phi1))
  const u2 = Math.atan((1 - f) * Math.tan(phi2))
  const sinU1 = Math.sin(u1)
  const cosU1 = Math.cos(u1)
  const sinU2 = Math.sin(u2)
  const cosU2 = Math.cos(u2)
  let lambda = l
  let sinSigma = 0
  let cosSigma = 0
  let sigma = 0
  let cosSqAlpha = 0
  let cos2SigmaM = 0
  let converged = false

  for (let iter = 0; iter < 200; iter++) {
    const sinLambda = Math.sin(lambda)
    const cosLambda = Math.cos(lambda)
    const t1 = cosU2 * sinLambda
    const t2 = cosU1 * sinU2 - sinU1 * cosU2 * cosLambda
    sinSigma = Math.hypot(t1, t2)
    if (sinSigma === 0) return 0
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda
    sigma = Math.atan2(sinSigma, cosSigma)
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma
    cosSqAlpha = Math.max(0, 1 - sinAlpha * sinAlpha)
    cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha
    const c = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha))
    const prev = lambda
    lambda = l + (1 - c) * f * sinAlpha * (sigma + c * sinSigma * (cos2SigmaM + c * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)))
    if (Math.abs(lambda - prev) < 1e-13) {
      converged = true
      break
    }
  }

  if (!converged) {
    // Near-antipodal fallback: great-circle on the auxiliary sphere using the
    // mean ellipsoid radius. The error is metres at mission scales.
    const a1 = lat1Deg * DEG
    const a2 = lat2Deg * DEG
    const h = Math.sin((a2 - a1) / 2) ** 2 + Math.cos(a1) * Math.cos(a2) * Math.sin(l / 2) ** 2
    return 2 * WGS84_MEAN_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
  }

  const uSq = cosSqAlpha * ((a * a - b * b) / (b * b))
  const aa = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)))
  const bb = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)))
  const deltaSigma =
    bb *
    sinSigma *
    (cos2SigmaM +
      (bb / 4) *
        (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
          (bb / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)))
  return b * aa * (sigma - deltaSigma)
}

/** Initial great-circle bearing on the ellipsoid, degrees clockwise from north. */
export function initialBearingDeg(lat1Deg: number, lon1Deg: number, lat2Deg: number, lon2Deg: number): number {
  const phi1 = lat1Deg * DEG
  const phi2 = lat2Deg * DEG
  const dl = (lon2Deg - lon1Deg) * DEG
  const y = Math.sin(dl) * Math.cos(phi2)
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dl)
  return ((Math.atan2(y, x) / DEG) % 360 + 360) % 360
}

/** Inclination of the orbital plane produced by a horizontal launch in the given azimuth. */
export function inclinationForLaunchAzimuthDeg(latDeg: number, lonDeg: number, azimuthDeg: number): number {
  const r = geodeticToEcef(latDeg, lonDeg, 0)
  const { north, east } = localBasis(latDeg, lonDeg)
  const az = azimuthDeg * DEG
  const dir = add(scale(north, Math.cos(az)), scale(east, Math.sin(az)))
  const h = cross(r, dir)
  return Math.acos(clamp(h.z / len(h), -1, 1)) / DEG
}

/**
 * Azimuth (clockwise from north) that places the launch into an orbit of the
 * requested inclination. Uses the actual WGS84 geodetic normal and solves the
 * ellipsoidal geometry numerically; the old spherical formula is not exact at
 * an oblate launch site. Among the two possible branches, the one with a
 * southward heading is chosen for retrograde (sun-synchronous) orbits.
 */
export function launchAzimuthDeg(latDeg: number, inclinationDeg: number, lonDeg = 0): number {
  const f = (az: number) => inclinationForLaunchAzimuthDeg(latDeg, lonDeg, az) - inclinationDeg
  const candidates: number[] = []
  const step = 0.25
  for (let az = 0; az < 360; az += step) {
    const a = f(az)
    const b = f(az + step)
    if (a === 0) candidates.push(az)
    else if (a * b < 0) candidates.push(az + step * (Math.abs(a) / (Math.abs(a) + Math.abs(b))))
  }
  if (!candidates.length) {
    let bestAz = 0
    let best = Infinity
    for (let az = 0; az < 360; az += step) {
      const err = Math.abs(f(az))
      if (err < best) {
        best = err
        bestAz = az
      }
    }
    return bestAz
  }
  // Southward branch for retrograde missions; prograde missions use the
  // northward root. This mirrors the physical launch corridor of Chinese SSO
  // launches while remaining valid for other inclinations.
  const southward = candidates.find((az) => az > 90 && az < 270)
  if (inclinationDeg > 90) return southward ?? candidates[0]
  return candidates.find((az) => az < 90 || az > 270) ?? candidates[0]
}

export interface LookAngles {
  azimuthDeg: number
  elevationDeg: number
  rangeKm: number
}

/** Topocentric look angles from a geodetic observer to an ECEF target. */
export function lookAngles(observer: Vec3, target: Vec3): LookAngles {
  const { latDeg, lonDeg } = ecefToGeodetic(observer)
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

/** Ellipsoidal surface distance between two ECEF points via their geodetic sub-points. */
export function surfaceDistanceKm(a: Vec3, b: Vec3): number {
  const ga = ecefToGeodetic(a)
  const gb = ecefToGeodetic(b)
  return geodesicDistanceKm(ga.latDeg, ga.lonDeg, gb.latDeg, gb.lonDeg)
}
