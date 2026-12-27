import { DEG, ecefToEnu, geodeticToEcef, localBasis, normalize, type Vec3 } from './geodesy'

/**
 * Low-precision solar geometry (declination + subsolar longitude) in ECEF from
 * the public liftoff timestamp. Adequate for lighting/terminator reasoning;
 * it is not a precision ephemeris. CesiumJS computes its own scene sun from the
 * mission UTC time when rendering.
 */
export function sunDirectionAt(utcIso: string): { declinationDeg: number; subsolarLonDeg: number; dir: Vec3 } {
  const date = new Date(utcIso)
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1)
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86400000) + 1
  const declinationDeg = 23.44 * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365)
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  const subsolarLonDeg = -15 * (utcHours - 12)
  const dec = declinationDeg * DEG
  const lon = subsolarLonDeg * DEG
  return {
    declinationDeg,
    subsolarLonDeg,
    dir: normalize({ x: Math.cos(dec) * Math.cos(lon), y: Math.cos(dec) * Math.sin(lon), z: Math.sin(dec) }),
  }
}

/** Solar altitude above the geodetic horizon at a WGS84 site, degrees. */
export function solarAltitudeDeg(latDeg: number, lonDeg: number, sunDir: Vec3): number {
  const { up } = localBasis(latDeg, lonDeg)
  const dotUp = up.x * sunDir.x + up.y * sunDir.y + up.z * sunDir.z
  return (Math.asin(Math.max(-1, Math.min(1, dotUp))) * 180) / Math.PI
}

/**
 * Actual (unadjusted) sun direction and site altitude for the mission epoch.
 * The earlier display-only terminator shift was intentionally removed: the
 * geospatial twin must show the real solar geometry of the launch time.
 */
export function sunAtMissionTime(utcIso: string, latDeg: number, lonDeg: number): {
  dir: Vec3
  altitudeDeg: number
} {
  const sun = sunDirectionAt(utcIso)
  return { dir: sun.dir, altitudeDeg: solarAltitudeDeg(latDeg, lonDeg, sun.dir) }
}

/** Sun direction expressed in the site's local east/north/up frame. */
export function sunDirectionEnu(utcIso: string, latDeg: number, lonDeg: number): Vec3 {
  return ecefToEnu(sunAtMissionTime(utcIso, latDeg, lonDeg).dir, latDeg, lonDeg)
}

/** ECEF position of a geodetic site, exposed for tests of sun geometry. */
export function siteEcefAtEllipsoid(latDeg: number, lonDeg: number): Vec3 {
  return geodeticToEcef(latDeg, lonDeg, 0)
}
