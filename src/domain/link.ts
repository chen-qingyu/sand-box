import { clamp } from './geodesy'

/**
 * A deliberately small, transparent link model for the ground equipment
 * telemetry. All SNR / AGC values produced from it are synthetic.
 */
export const LINK_MODEL = {
  referenceRangeKm: 500,
  referenceSnrDb: 22,
  lowElevationStartDeg: 12,
  lowElevationPenaltyDb: 5.5,
  minimumRangeKm: 150,
  requiredSnrDb: 6,
  warningMarginDb: 3,
  criticalMarginDb: 0,
} as const

export function predictSnrDb(elevationDeg: number, rangeKm: number): number {
  const rangeLossDb = 20 * Math.log10(Math.max(rangeKm, LINK_MODEL.minimumRangeKm) / LINK_MODEL.referenceRangeKm)
  const lowElevationPenaltyDb =
    Math.max(0, (LINK_MODEL.lowElevationStartDeg - elevationDeg) / LINK_MODEL.lowElevationStartDeg) *
    LINK_MODEL.lowElevationPenaltyDb
  return clamp(LINK_MODEL.referenceSnrDb - rangeLossDb - lowElevationPenaltyDb, -5, 36)
}

/** Deterministic pseudo-noise, bounded to ±0.9 dB. */
export function linkNoiseDb(seed: number, stationIndex: number, t: number): number {
  const raw =
    Math.sin(seed * 0.137 + stationIndex * 23.71 + t * 0.913) * 0.55 +
    Math.sin(seed * 0.071 + stationIndex * 7.13 + t * 2.73) * 0.2
  return clamp(raw, -0.9, 0.9)
}

export function agcFromSnr(snrDb: number): number {
  return clamp(-98 + (snrDb - LINK_MODEL.requiredSnrDb) * 0.55, -112, -52)
}

export function marginFromSnr(snrDb: number): number {
  return snrDb - LINK_MODEL.requiredSnrDb
}
