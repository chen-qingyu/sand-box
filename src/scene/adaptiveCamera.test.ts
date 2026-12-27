import { describe, expect, it } from 'vitest'
import { getMissionModel } from '../domain/model'
import { dot, ecefToGeodetic, len, normalize, sub } from '../domain/geodesy'
import {
  DEFAULT_FOLLOW_DISTANCE_M,
  followCameraPose,
  rocketFrame,
  usesSpaceEnvironment,
} from './adaptiveCamera'
import { ROCKET_HEIGHT_M } from './scales'

const primary = getMissionModel('cz2d-y90')

describe('WGS84 adaptive follow camera', () => {
  it('keeps the requested range from the vehicle across the full zoom span', () => {
    for (const distanceM of [70, 132, 3000, 650_000, 23_000_000]) {
      const pose = followCameraPose(primary, 300, distanceM, 0.2, -0.15)
      const targetToCameraM = 1000 * len(sub(pose.position, pose.target))
      expect(targetToCameraM).toBeCloseTo(distanceM, 3)
      expect(len(pose.direction)).toBeCloseTo(1, 12)
      expect(len(pose.up)).toBeCloseTo(1, 12)
      expect(dot(pose.direction, pose.up)).toBeCloseTo(0, 10)
      expect(dot(pose.direction, normalize(sub(pose.target, pose.position)))).toBeCloseTo(1, 10)
      expect(pose.nearM).toBeGreaterThan(0)
      expect(pose.farM).toBeGreaterThan(distanceM)
      expect(ecefToGeodetic(pose.position).heightM).toBeGreaterThan(-1000)
    }
  })

  it('starts with the true 41.056 m vehicle above the LC-9 ellipsoid height', () => {
    const frame = rocketFrame(primary, -10)
    const pose = followCameraPose(primary, -10, DEFAULT_FOLLOW_DISTANCE_M, 0, 0)
    const camera = ecefToGeodetic(pose.position)
    expect(camera.heightM).toBeGreaterThan(primary.launchSite.heightM)
    // The camera is 132 m from the vehicle, hence ~0.0008° of geodetic
    // latitude away from the pad itself.
    expect(camera.latDeg).toBeCloseTo(primary.launchSite.latDeg, 2)
    expect(camera.lonDeg).toBeCloseTo(primary.launchSite.lonDeg, 2)
    expect(1000 * dot(sub(frame.center, frame.base), frame.tangent)).toBeGreaterThan(ROCKET_HEIGHT_M / 2)
    expect(usesSpaceEnvironment(primary, 300)).toBe(true)
    expect(usesSpaceEnvironment(primary, 10)).toBe(false)
  })

  it('reaches the orbital scale in WGS84 ECEF and keeps yaw / pitch as camera-only offsets', () => {
    const auto = followCameraPose(primary, 300, 20_000_000, 0, 0)
    const yawed = followCameraPose(primary, 300, 20_000_000, 0.4, 0)
    const pitched = followCameraPose(primary, 300, 20_000_000, 0.4, 0.2)
    expect(len(sub(auto.position, yawed.position))).toBeGreaterThan(1)
    expect(len(sub(yawed.position, pitched.position))).toBeGreaterThan(0)
    expect(dot(pitched.direction, pitched.up)).toBeCloseTo(0, 10)
    const geo = ecefToGeodetic(auto.position)
    expect(geo.heightM).toBeGreaterThan(10_000_000)
    expect(primary.launchSite.latDeg).toBeCloseTo(38.863128, 6)
  })
})
