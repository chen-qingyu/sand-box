import { describe, expect, it } from 'vitest'
import {
  DEG,
  WGS84_A_KM,
  WGS84_B_KM,
  WGS84_E2,
  WGS84_MEAN_RADIUS_KM,
  clamp,
  cross,
  dot,
  ecefToGeodetic,
  geodeticToEcef,
  geodesicDistanceKm,
  launchAzimuthDeg,
  len,
  localBasis,
  lookAngles,
  normalize,
  primeVerticalRadiusKm,
} from './geodesy'

describe('WGS84 ellipsoidal geodesy', () => {
  it('uses the WGS84 ellipsoid rather than a sphere', () => {
    expect(WGS84_A_KM).toBe(6378.137)
    expect(WGS84_B_KM).toBeCloseTo(6356.752314245, 9)
    expect(WGS84_MEAN_RADIUS_KM).toBeCloseTo(6371.008771415, 6)
    expect(WGS84_A_KM - WGS84_B_KM).toBeGreaterThan(21)
    expect(WGS84_E2).toBeCloseTo(0.00669437999014, 12)
    expect(geodeticToEcef(0, 0, 0).x).toBeCloseTo(WGS84_A_KM, 10)
    expect(geodeticToEcef(90, 0, 0).z).toBeCloseTo(WGS84_B_KM, 10)
    expect(primeVerticalRadiusKm(0)).toBeCloseTo(WGS84_A_KM, 10)
  })

  it('round-trips geodetic latitude / longitude / ellipsoidal height through ECEF', () => {
    for (const [lat, lon, heightM] of [
      [38.863128, 111.589567, 1400],
      [0, 0, 0],
      [0, 90, 500],
      [-12.5, -77.3, 3250],
      [70.1, 179.9, 12000],
      [46.4936, 130.77, 350],
    ]) {
      const v = geodeticToEcef(lat, lon, heightM)
      const out = ecefToGeodetic(v)
      expect(out.latDeg).toBeCloseTo(lat, 10)
      expect(out.lonDeg).toBeCloseTo(lon, 10)
      expect(out.heightM).toBeCloseTo(heightM, 6)
    }
  })

  it('distinguishes geodetic latitude from geocentric direction at 45 degrees', () => {
    const p = geodeticToEcef(45, 0, 0)
    const geocentricLatDeg = (Math.atan2(p.z, Math.hypot(p.x, p.y)) * 180) / Math.PI
    expect(geocentricLatDeg).toBeLessThan(44.9)
    expect(45 - geocentricLatDeg).toBeGreaterThan(0.18)
    const { up } = localBasis(45, 0)
    expect(up.z).toBeCloseTo(Math.sin(45 * DEG), 12)
    expect(normalize(p).z).toBeLessThan(up.z)
  })

  it('keeps the local ENU basis orthonormal and right-handed', () => {
    const basis = localBasis(38.863128, 111.589567)
    expect(len(basis.up)).toBeCloseTo(1, 12)
    expect(len(basis.north)).toBeCloseTo(1, 12)
    expect(len(basis.east)).toBeCloseTo(1, 12)
    expect(dot(basis.up, basis.north)).toBeCloseTo(0, 12)
    expect(dot(basis.up, basis.east)).toBeCloseTo(0, 12)
    expect(dot(basis.north, basis.east)).toBeCloseTo(0, 12)
    expect(dot(cross(basis.up, basis.east), basis.north)).toBeCloseTo(1, 12)
    expect(basis.east.y).toBeCloseTo(Math.cos(111.589567 * DEG), 12)
    expect(basis.north.z).toBeGreaterThan(0)
  })

  it('returns 90 degrees elevation for a target straight overhead on the ellipsoid normal', () => {
    const observer = geodeticToEcef(0, 0, 0)
    const target = geodeticToEcef(0, 0, 100)
    const angles = lookAngles(observer, target)
    expect(angles.elevationDeg).toBeCloseTo(90, 8)
    expect(angles.rangeKm).toBeCloseTo(0.1, 8)
  })

  it('keeps a distant surface target below the local geodetic horizon', () => {
    const observer = geodeticToEcef(0, 0, 0)
    const target = geodeticToEcef(0, 30, 0)
    const angles = lookAngles(observer, target)
    expect(angles.elevationDeg).toBeLessThan(0)
    expect(angles.rangeKm).toBeGreaterThan(3000)
    expect(angles.rangeKm).toBeLessThan(3400)
  })

  it('computes ellipsoidal geodesic distances (not a spherical great circle)', () => {
    expect(geodesicDistanceKm(0, 0, 0, 1)).toBeCloseTo(111.3195, 3)
    expect(geodesicDistanceKm(0, 0, 0, 0)).toBe(0)
    const poleToEquator = geodesicDistanceKm(90, 0, 0, 0)
    expect(poleToEquator).toBeCloseTo(10001.9657, 2)
    expect(poleToEquator).toBeLessThan(WGS84_A_KM * (Math.PI / 2))
  })

  it('derives a southward launch azimuth consistent with the ellipsoid geometry', () => {
    const lat = 38.863128
    const lon = 111.589567
    const targetInc = 97.44
    const az = launchAzimuthDeg(lat, targetInc, lon)
    expect(az).toBeGreaterThan(180)
    expect(az).toBeLessThan(200)
    expect(az).toBeCloseTo(189.57, 0)

    // Check the inclination implied by the geodetic local horizontal vector.
    const r = geodeticToEcef(lat, lon, 0)
    const { north, east } = localBasis(lat, lon)
    const a = az * DEG
    const dir = {
      x: north.x * Math.cos(a) + east.x * Math.sin(a),
      y: north.y * Math.cos(a) + east.y * Math.sin(a),
      z: north.z * Math.cos(a) + east.z * Math.sin(a),
    }
    const h = cross(r, dir)
    const inc = (Math.acos(h.z / len(h)) * 180) / Math.PI
    expect(inc).toBeCloseTo(targetInc, 5)
  })

  it('clamps values into the requested interval', () => {
    expect(clamp(-1, 0, 1)).toBe(0)
    expect(clamp(2, 0, 1)).toBe(1)
    const n = normalize({ x: 3, y: 4, z: 0 })
    expect(n.x).toBeCloseTo(0.6, 12)
    expect(n.y).toBeCloseTo(0.8, 12)
    expect(n.z).toBe(0)
  })
})
