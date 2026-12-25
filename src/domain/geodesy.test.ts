import { describe, expect, it } from 'vitest'
import {
  DEG,
  EARTH_RADIUS_KM,
  clamp,
  cross,
  dot,
  geodeticToEcef,
  launchAzimuthDeg,
  latLonToVec,
  len,
  localBasis,
  lookAngles,
  normalize,
  vecToLatLon,
} from './geodesy'

describe('geodesy', () => {
  it('round-trips latitude / longitude through the globe frame', () => {
    for (const [lat, lon] of [
      [38.863128, 111.589567],
      [0, 0],
      [-12.5, -77.3],
      [70.1, 179.9],
    ]) {
      const v = latLonToVec(lat, lon, 1234)
      const out = vecToLatLon(v)
      expect(out.latDeg).toBeCloseTo(lat, 8)
      expect(out.lonDeg).toBeCloseTo(lon, 8)
      expect(out.radiusKm).toBeCloseTo(1234, 8)
    }
  })

  it('keeps the local basis orthonormal and right-handed enough for look angles', () => {
    const basis = localBasis(38.863128, 111.589567)
    expect(len(basis.up)).toBeCloseTo(1, 10)
    expect(len(basis.north)).toBeCloseTo(1, 10)
    expect(len(basis.east)).toBeCloseTo(1, 10)
    expect(dot(basis.up, basis.north)).toBeCloseTo(0, 10)
    expect(dot(basis.up, basis.east)).toBeCloseTo(0, 10)
    expect(dot(cross(basis.up, basis.east), basis.north)).toBeCloseTo(1, 10)
  })

  it('returns 90 degrees elevation for a target straight overhead', () => {
    const observer = geodeticToEcef(0, 0, 0)
    const target = geodeticToEcef(0, 0, 100)
    const angles = lookAngles(observer, target)
    expect(angles.elevationDeg).toBeCloseTo(90, 6)
    expect(angles.rangeKm).toBeCloseTo(100, 1)
  })

  it('keeps the horizon around zero elevation for a distant low target', () => {
    const observer = geodeticToEcef(0, 0, 0)
    const target = latLonToVec(0, 30, EARTH_RADIUS_KM)
    const angles = lookAngles(observer, target)
    // The target is 30 degrees of arc away on a sphere at zero altitude: it is
    // below the local tangent plane by the curvature term.
    expect(angles.elevationDeg).toBeLessThan(0)
    expect(angles.rangeKm).toBeGreaterThan(3000)
  })

  it('derives a south-south-west launch azimuth for a 97.44° orbit from Taiyuan', () => {
    const az = launchAzimuthDeg(38.863128, 97.44)
    expect(az).toBeGreaterThan(180)
    expect(az).toBeLessThan(200)
    expect(az).toBeCloseTo(189.57, 1)
    expect(Math.cos(97.44 * DEG)).toBeCloseTo(
      Math.cos(38.863128 * DEG) * Math.sin(az * DEG),
      6,
    )
  })

  it('clamps values into the requested interval', () => {
    expect(clamp(-1, 0, 1)).toBe(0)
    expect(clamp(2, 0, 1)).toBe(1)
    const n = normalize({ x: 3, y: 4, z: 0 })
    expect(n.x).toBeCloseTo(0.6, 10)
    expect(n.y).toBeCloseTo(0.8, 10)
    expect(n.z).toBe(0)
  })
})
