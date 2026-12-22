import { DEG, latLonToVec, type Vec3 } from './geodesy'

/**
 * Low-precision solar geometry (declination + subsolar longitude) derived from
 * the public liftoff timestamp. Adequate for choosing the day/night terminator
 * in a visualisation; not an ephemeris.
 */
export function sunDirectionAt(utcIso: string): { declinationDeg: number; subsolarLonDeg: number; dir: Vec3 } {
  const date = new Date(utcIso)
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1)
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86400000) + 1
  const declinationDeg = 23.44 * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365)
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  const subsolarLonDeg = -15 * (utcHours - 12)
  return {
    declinationDeg,
    subsolarLonDeg,
    dir: latLonToVec(declinationDeg, subsolarLonDeg, 1) as Vec3,
  }
}

export function solarAltitudeDeg(latDeg: number, lonDeg: number, sunDir: Vec3): number {
  const lat = latDeg * DEG
  const lon = lonDeg * DEG
  const up = {
    x: Math.cos(lat) * Math.cos(lon),
    y: Math.sin(lat),
    z: -Math.cos(lat) * Math.sin(lon),
  }
  return (Math.asin(Math.max(-1, Math.min(1, up.x * sunDir.x + up.y * sunDir.y + up.z * sunDir.z))) * 180) / Math.PI
}

/**
 * Display sun direction. If the true sun is below the horizon at the launch
 * site (e.g. a dusk launch), the terminator is shifted just enough to bring the
 * site into late-afternoon light. This is an art-direction choice for
 * legibility on a big screen and is surfaced in the method drawer; it is not
 * an astronomical ephemeris.
 */
export function sunDirectionForDisplay(utcIso: string, siteLatDeg: number, siteLonDeg: number): {
  dir: Vec3
  shiftDeg: number
  actualAltitudeDeg: number
  displayAltitudeDeg: number
} {
  const base = sunDirectionAt(utcIso)
  const actualAltitudeDeg = solarAltitudeDeg(siteLatDeg, siteLonDeg, base.dir)
  let shiftDeg = 0
  let dir = base.dir
  let displayAltitudeDeg = actualAltitudeDeg
  while (displayAltitudeDeg < 11 && shiftDeg < 40) {
    shiftDeg += 2
    dir = latLonToVec(base.declinationDeg, base.subsolarLonDeg + shiftDeg, 1) as Vec3
    displayAltitudeDeg = solarAltitudeDeg(siteLatDeg, siteLonDeg, dir)
  }
  return { dir, shiftDeg, actualAltitudeDeg, displayAltitudeDeg }
}
