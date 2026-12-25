import { describe, expect, it } from 'vitest'
import { sampleTrajectory } from '../domain/flight'
import { getMissionModel } from '../domain/model'
import { resolveViewDomain } from '../store/simulation'
import { launchLocalDirection, PAD_DECK_HEIGHT_M, rocketLocalPose } from './launchFrame'
import { LAUNCH_CUT_SEC, ROCKET_HEIGHT_M } from './scales'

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
      for (const t of [0, 2, 4, 8, LAUNCH_CUT_SEC]) {
        const pose = rocketLocalPose(model, t)
        const s = sampleTrajectory(model.trajectory, t)
        const altitudeGainMetres = (s.altKm - 1.4) * 1000
        expect(pose.position.y - PAD_DECK_HEIGHT_M).toBeCloseTo(altitudeGainMetres, 0)
      }
    }
  })

  it('switches auto from the local pad to the orbital map at the approved cut', () => {
    expect(resolveViewDomain('auto', LAUNCH_CUT_SEC - 0.01, 'orbit')).toBe('pad')
    expect(resolveViewDomain('auto', LAUNCH_CUT_SEC, 'pad')).toBe('orbit')
    expect(resolveViewDomain('inspect', 300, 'pad')).toBe('inspect')
    expect(resolveViewDomain('launch', -6, 'orbit')).toBe('pad')
    expect(resolveViewDomain('free', 300, 'inspect')).toBe('inspect')
  })

  it('converts the mission sun direction to the local east/up/south frame', () => {
    for (const model of models) {
      const local = launchLocalDirection(model.sunDir.x, model.sunDir.y, model.sunDir.z)
      expect(local.length()).toBeCloseTo(1, 5)
      expect(local.y).toBeCloseTo(Math.sin((model.sunAltitudeAtSiteDeg * Math.PI) / 180), 3)
    }
  })
})
