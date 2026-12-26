import { describe, expect, it } from 'vitest'
import { sampleTrajectory } from '../domain/flight'
import { getMissionModel } from '../domain/model'
import { launchLocalDirection, PAD_DECK_HEIGHT_M, rocketLocalPose } from './launchFrame'
import { ROCKET_HEIGHT_M } from './scales'
import {
  DEFAULT_FOLLOW_DISTANCE_M,
  EARTH_RADIUS_M,
  globeStageOpacity,
  globeStageLens,
  MAX_FOLLOW_DISTANCE_M,
  MIN_FOLLOW_DISTANCE_M,
  nearStageOpacity,
  STAGE_CROSSFADE_END_M,
  STAGE_CROSSFADE_START_M,
  radialOrbitBlend,
  markerOpacityForDistance as markerAt,
  adaptiveCameraDirectionLocal,
} from './adaptiveCamera'

describe('launch-site scale contract', () => {
  const models = ['hongtu-1', 'yijian-14', 'yijian-41'].map(getMissionModel)

  it('keeps the vehicle at its real 41.056 m height in the metre-scale pad world', () => {
    expect(ROCKET_HEIGHT_M).toBe(41.056)
    // Rocket.tsx stores its geometry in 0.028-unit modelling coordinates; the
    // scene boundary converts the whole root once, with no readability boost.
    expect(ROCKET_HEIGHT_M / 0.028).toBeCloseTo(1466.2857, 2)
  })

  it('starts every rocket on the pad datum with the local vertical', () => {
    for (const model of models) {
      const pose = rocketLocalPose(model, 0)
      expect(Math.abs(pose.position.x)).toBeLessThan(0.01)
      expect(Math.abs(pose.position.z)).toBeLessThan(0.01)
      expect(pose.position.y).toBeCloseTo(PAD_DECK_HEIGHT_M, 2)
      expect(pose.tangent.y).toBeGreaterThan(0.999)
      expect(pose.quaternion.angleTo(pose.quaternion.clone().identity())).toBeLessThan(0.01)
      expect(pose.center.y).toBeCloseTo(PAD_DECK_HEIGHT_M + ROCKET_HEIGHT_M / 2, 1)
    }
  })

  it('follows the earth-centred trajectory without rescaling it', () => {
    for (const model of models) {
      for (const t of [0, 2, 4, 8, 10]) {
        const pose = rocketLocalPose(model, t)
        const s = sampleTrajectory(model.trajectory, t)
        const altitudeGainMetres = (s.altKm - 1.4) * 1000
        expect(pose.position.y - PAD_DECK_HEIGHT_M).toBeCloseTo(altitudeGainMetres, 0)
      }
    }
  })

  it('has one distance-driven adaptive camera with no time-based domain switch', () => {
    expect(MIN_FOLLOW_DISTANCE_M).toBeLessThan(DEFAULT_FOLLOW_DISTANCE_M)
    expect(DEFAULT_FOLLOW_DISTANCE_M).toBeLessThan(STAGE_CROSSFADE_START_M)
    expect(STAGE_CROSSFADE_START_M).toBeLessThan(STAGE_CROSSFADE_END_M)
    expect(STAGE_CROSSFADE_END_M).toBeLessThan(MAX_FOLLOW_DISTANCE_M)
    expect(nearStageOpacity(DEFAULT_FOLLOW_DISTANCE_M)).toBe(1)
    expect(globeStageOpacity(DEFAULT_FOLLOW_DISTANCE_M)).toBe(0)
    expect(nearStageOpacity(STAGE_CROSSFADE_START_M)).toBe(1)
    expect(globeStageOpacity(STAGE_CROSSFADE_START_M)).toBe(0)
    expect(nearStageOpacity(STAGE_CROSSFADE_END_M)).toBe(0)
    expect(globeStageOpacity(STAGE_CROSSFADE_END_M)).toBe(1)
    const mid = (STAGE_CROSSFADE_START_M + STAGE_CROSSFADE_END_M) / 2
    expect(nearStageOpacity(mid) + globeStageOpacity(mid)).toBeCloseTo(1, 6)
    expect(markerAt(500)).toBe(0)
    expect(markerAt(3000)).toBeGreaterThan(0)
    expect(markerAt(5000)).toBe(1)
    expect(radialOrbitBlend(MAX_FOLLOW_DISTANCE_M)).toBe(1)
    expect(radialOrbitBlend(DEFAULT_FOLLOW_DISTANCE_M)).toBe(0)
  })

  it('converts the mission sun direction to the local east/up/south frame', () => {
    for (const model of models) {
      const local = launchLocalDirection(model.sunDir.x, model.sunDir.y, model.sunDir.z)
      expect(local.length()).toBeCloseTo(1, 5)
      expect(local.y).toBeCloseTo(Math.sin((model.sunAltitudeAtSiteDeg * Math.PI) / 180), 3)
    }
  })

  it('keeps the globe depth range tight enough to prevent shell z-fighting', () => {
    const altitudeR = MAX_FOLLOW_DISTANCE_M / EARTH_RADIUS_M
    const lens = globeStageLens(MAX_FOLLOW_DISTANCE_M, altitudeR)
    // Worst-case 16-bit depth buffer, with camera-to-surface distance ~= z.
    // Four depth steps must stay below the 0.0045 R gap to the cloud shell.
    const depthStep = (altitudeR * altitudeR) / (lens.near * 65_535)
    expect(depthStep * 4).toBeLessThan(0.0045)
    expect(lens.near).toBeGreaterThan(0.5)
    expect(globeStageLens(300_000, 0.05).near).toBeGreaterThan(0.01)
  })

  it('produces a finite auto and manually orbited direction at every flight stage', () => {
    for (const model of models) {
      for (const t of [-10, 0, 10, 120, 300, 600, 780]) {
        for (const [yaw, pitch] of [[0, 0], [0.6, 0.2], [-1.7, -0.4]]) {
          const dir = adaptiveCameraDirectionLocal(model, t, 132, yaw, pitch)
          expect(Number.isFinite(dir.x + dir.y + dir.z)).toBe(true)
          expect(dir.length()).toBeCloseTo(1, 5)
        }
      }
    }
  })
})
