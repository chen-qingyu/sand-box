import { describe, expect, it } from 'vitest'
import { LINK_MODEL, agcFromSnr, linkNoiseDb, marginFromSnr, predictSnrDb } from './link'

describe('synthetic link model', () => {
  it('predicts a bounded SNR that drops with range', () => {
    const near = predictSnrDb(40, 500)
    const far = predictSnrDb(40, 2000)
    expect(near).toBeCloseTo(LINK_MODEL.referenceSnrDb, 8)
    expect(far).toBeLessThan(near)
    expect(predictSnrDb(80, 10)).toBeLessThanOrEqual(36)
    expect(predictSnrDb(0, 100000)).toBeGreaterThanOrEqual(-5)
  })

  it('penalises low elevation more than high elevation at the same range', () => {
    expect(predictSnrDb(7, 1200)).toBeLessThan(predictSnrDb(30, 1200))
    expect(predictSnrDb(12, 1200)).toBeCloseTo(predictSnrDb(30, 1200), 8)
  })

  it('computes margin relative to the required SNR', () => {
    expect(marginFromSnr(12)).toBeCloseTo(12 - LINK_MODEL.requiredSnrDb, 8)
    expect(agcFromSnr(12)).toBeLessThan(agcFromSnr(20))
    expect(Number.isFinite(agcFromSnr(-3))).toBe(true)
  })

  it('keeps deterministic noise within ±0.9 dB and stable between calls', () => {
    for (let t = 0; t < 800; t += 17) {
      const v = linkNoiseDb(20230330, 1, t)
      expect(v).toBeGreaterThanOrEqual(-0.9)
      expect(v).toBeLessThanOrEqual(0.9)
      expect(linkNoiseDb(20230330, 1, t)).toBe(v)
    }
  })
})
