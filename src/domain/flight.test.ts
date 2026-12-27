import { describe, expect, it } from 'vitest'
import {
  T_END,
  T_MIN,
  buildReferenceAscent,
  integrateAscent,
  sampleTrajectory,
  type TrajectorySample,
} from './flight'
import { WGS84_MEAN_RADIUS_KM, WGS84_MU_KM3_S2, ecefToGeodetic, geodeticToEcef, len } from './geodesy'

function freshPrimary() {
  return integrateAscent(
  buildReferenceAscent(530, 97.44, { latDeg: 38.863128, lonDeg: 111.589567, heightM: 1400 }),
    530,
  )
}

describe('3-DOF reference ascent', () => {
  const ascent = freshPrimary()
  const samples = ascent.samples

  it('emits a complete 1 Hz timeline including the countdown', () => {
    expect(samples).toHaveLength(T_END - T_MIN + 1)
    expect(samples[0].t).toBe(T_MIN)
    expect(samples[samples.length - 1].t).toBe(T_END)
    for (let i = 1; i < samples.length; i++) expect(samples[i].t).toBe(samples[i - 1].t + 1)
    expect(samples.every((s) => Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v)))).toBe(true)
  })

  it('parks on the launch pad through countdown and lifts off at T+0', () => {
    const before = samples.filter((s) => s.t < 0)
    expect(before.every((s) => s.speedKmS === 0)).toBe(true)
    expect(before.every((s) => s.altKm === samples[0].altKm)).toBe(true)
    const liftoff = samples.find((s) => s.t === 0) as TrajectorySample
    expect(liftoff.altKm).toBeCloseTo(1.4, 2)
    expect(liftoff.latDeg).toBeCloseTo(38.863128, 3)
    expect(liftoff.lonDeg).toBeCloseTo(111.589567, 3)
    expect(samples.find((s) => s.t === 1)!.speedKmS).toBeGreaterThan(0)
  })

  it('climbs out of the atmosphere and never dips below the launch altitude in flight', () => {
    const flight = samples.filter((s) => s.t >= 0)
    expect(Math.min(...flight.map((s) => s.altKm))).toBeGreaterThanOrEqual(1.39)
    expect(samples.find((s) => s.t === 322)!.altKm).toBeGreaterThan(200)
    expect(samples.find((s) => s.t === 779)!.altKm).toBeGreaterThan(500)
    expect(samples.find((s) => s.t === 779)!.speedKmS).toBeGreaterThan(7.2)
  })

  it('lands in the target sun-synchronous orbit within the calibration tolerances', () => {
    expect(Math.abs(ascent.stats.altitudeErrorKm)).toBeLessThan(1)
    expect(Math.abs(ascent.stats.speedErrorKmS)).toBeLessThan(0.08)
    expect(Math.abs(ascent.stats.finalFpaDeg)).toBeLessThan(1.5)
    expect(ascent.stats.targetSpeedKmS).toBeCloseTo(
      Math.sqrt(WGS84_MU_KM3_S2 / (WGS84_MEAN_RADIUS_KM + 530)),
      6,
    )
  })

  it('hits the public LM-2D staging times as mass/thrust discontinuities', () => {
    const beforeStageSep = samples.find((s) => s.t === 156)!
    const afterStageSep = samples.find((s) => s.t === 157)!
    expect(beforeStageSep.stage).toBe('stage1')
    expect(afterStageSep.stage).toBe('stage2')
    expect(afterStageSep.massKg).toBeLessThan(beforeStageSep.massKg - 10000)
    expect(beforeStageSep.thrustKN).toBeCloseTo(2961.6, 1)
    expect(afterStageSep.thrustKN).toBeCloseTo(775, 1)

    const beforeFairing = samples.find((s) => s.t === 195)!
    const afterFairing = samples.find((s) => s.t === 196)!
    expect(beforeFairing.massKg - afterFairing.massKg).toBeGreaterThan(2000) // burn + fairing jettison

    const meco = samples.find((s) => s.t === 323)!
    expect(meco.thrustKN).toBeGreaterThan(0)
    expect(meco.thrustKN).toBeLessThan(300) // vernier stage

    const cutoff = samples.find((s) => s.t === 748)!
    expect(cutoff.thrustKN).toBe(0)
    expect(cutoff.stage).toBe('stage2')
    const afterRelease = samples.find((s) => s.t === 780)!
    expect(afterRelease.stage).toBe('payload')
    expect(afterRelease.massKg).toBeCloseTo(1500, 0)
    expect(afterRelease.thrustKN).toBe(0)
  })

  it('reports plausible Max-Q and g-load envelopes', () => {
    expect(ascent.stats.maxQPa).toBeGreaterThan(8000)
    expect(ascent.stats.maxQPa).toBeLessThan(40000)
    expect(ascent.stats.maxQTime).toBeGreaterThan(40)
    expect(ascent.stats.maxQTime).toBeLessThan(120)
    expect(ascent.stats.maxG).toBeGreaterThan(4)
    expect(ascent.stats.maxG).toBeLessThan(8)
    expect(ascent.stats.maxGTime).toBeGreaterThan(250)
  })

  it('interpolates between one-second samples for the rocket and camera', () => {
    const at = sampleTrajectory(samples, 156.659)
    expect(at.t).toBeCloseTo(156.659, 6)
    expect(at.stage).toBe('stage1')
    const half = sampleTrajectory(samples, 100.5)
    expect(half.altKm).toBeGreaterThan(samples.find((s) => s.t === 100)!.altKm)
    expect(half.altKm).toBeLessThan(samples.find((s) => s.t === 101)!.altKm)
    expect(sampleTrajectory(samples, -99).t).toBe(T_MIN)
    expect(sampleTrajectory(samples, 9999).t).toBe(T_END)
  })

  it('keeps samples on the WGS84 ellipsoid geodetic conversion', () => {
    for (const sample of [samples[0], samples[200], samples[500], samples[samples.length - 1]]) {
      const p = geodeticToEcef(sample.latDeg, sample.lonDeg, sample.altKm * 1000)
      expect(p.x).toBeCloseTo(sample.xKm, 7)
      expect(p.y).toBeCloseTo(sample.yKm, 7)
      expect(p.z).toBeCloseTo(sample.zKm, 7)
      const back = ecefToGeodetic({ x: sample.xKm, y: sample.yKm, z: sample.zKm })
      expect(back.latDeg).toBeCloseTo(sample.latDeg, 9)
      expect(back.heightM / 1000).toBeCloseTo(sample.altKm, 7)
    }
  })

  it('follows a southward sun-synchronous ground track from Taiyuan', () => {
    const end = samples.find((s) => s.t === 779)!
    const r0 = samples.find((s) => s.t === 0)!
    expect(r0.lonDeg).toBeCloseTo(111.61, 1)
    expect(end.lonDeg).toBeLessThan(112)
    expect(end.lonDeg).toBeGreaterThan(100)
    expect(end.latDeg).toBeLessThan(20)
    expect(end.downrangeKm).toBeGreaterThan(2500)
    // Geodetic height must not be recovered with a spherical radius.
    expect(len({ x: end.xKm, y: end.yKm, z: end.zKm })).not.toBeCloseTo(WGS84_MEAN_RADIUS_KM + end.altKm, 1)
  })
})
