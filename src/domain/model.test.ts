import { describe, expect, it } from 'vitest'
import { MISSIONS, STATIONS } from '../data/catalog'
import { getMissionModel } from './model'
import { LINK_MODEL } from './link'
import { formatMissionTime } from './format'
import { sampleTrajectory } from './flight'

const primary = getMissionModel('cz2d-y90')

describe('mission model', () => {
  it('caches one deterministic model per mission', () => {
    expect(getMissionModel('cz2d-y90')).toBe(primary)
    expect(getMissionModel('missing-falls-back-to-primary')).toBe(primary)
  })

  it('keeps the six published LM-2D baseline events and the derived events in order', () => {
    const publicEvents = primary.events.filter((e) => e.origin === 'public')
    expect(publicEvents.map((e) => e.tSec)).toEqual([0, 156.659, 195.659, 322.59, 747.7, 779.7])
    for (let i = 1; i < primary.events.length; i++) {
      expect(primary.events[i].tSec).toBeGreaterThanOrEqual(primary.events[i - 1].tSec)
    }
    expect(primary.events.find((e) => e.id === 'max-q')!.origin).toBe('derived')
  })

  it('derives station task segments from visibility windows', () => {
    expect(primary.stations).toHaveLength(STATIONS.length)
    expect(new Set(primary.taskSegments.map((s) => s.stationId))).toEqual(
      new Set(['taiyuan', 'chengdu', 'sanya', 'qingdao', 'kunming']),
    )
    for (const segment of primary.taskSegments) {
      expect(segment.startSec).toBeGreaterThanOrEqual(0)
      expect(segment.endSec).toBeLessThanOrEqual(790)
      expect(segment.endSec).toBeGreaterThan(segment.startSec)
      expect(segment.origin).toBe('derived')
    }
    // Visible arcs overlap with each other, giving continuous coverage after the
    // realistic early gap (Taiyuan clears the 7° mask around T+90 s).
    expect(primary.coverage.gaps).toHaveLength(1)
    expect(primary.coverage.gaps[0].startSec).toBe(0)
    expect(primary.coverage.coverageRatio).toBeGreaterThan(0.8)
  })

  it('only populates synthetic equipment telemetry inside a task segment', () => {
    for (const station of primary.stations) {
      const samples = primary.links[station.id]
      expect(samples).toHaveLength(primary.trajectory.length)
      for (const sample of samples) {
        if (sample.active) {
          expect(sample.elevationDeg!).toBeGreaterThanOrEqual(station.maskDeg)
          expect(sample.snrPredDb).not.toBeNull()
          expect(sample.marginDb).toBeCloseTo(sample.snrPredDb! - LINK_MODEL.requiredSnrDb, 6)
          expect(sample.agcDbm).not.toBeNull()
        } else {
          expect(sample.marginDb).toBeNull()
          expect(sample.snrPredDb).toBeNull()
        }
      }
    }
  })

  it('produces explainable risk findings, including a link margin warning', () => {
    expect(primary.risks.length).toBeGreaterThanOrEqual(2)
    expect(primary.risks.some((r) => r.title.includes('测控覆盖空窗'))).toBe(true)
    const marginRisks = primary.risks.filter((r) => r.stationId)
    expect(marginRisks.length).toBeGreaterThanOrEqual(1)
    expect(marginRisks.some((r) => r.severity === 'warning' || r.severity === 'critical')).toBe(true)
    for (const risk of primary.risks) {
      expect(risk.startSec).toBeLessThanOrEqual(risk.focusSec)
      expect(risk.focusSec).toBeLessThanOrEqual(risk.endSec)
      expect(risk.evidence.length).toBeGreaterThan(0)
      expect(risk.recommendation.length).toBeGreaterThan(0)
    }
    expect(primary.linkStats.minMarginDb).toBeLessThan(LINK_MODEL.warningMarginDb)
    expect(primary.linkStats.minMarginDb).toBeGreaterThan(-5)
    expect(formatMissionTime(primary.linkStats.minMarginTime)).toMatch(/^T\+\d\d:\d\d$/)
  })

  it('evaluates four weighted dimensions transparently', () => {
    const ev = primary.evaluation
    expect(ev.dimensions.map((d) => d.key)).toEqual(['orbit', 'coverage', 'link', 'completeness'])
    expect(ev.dimensions.reduce((sum, d) => sum + d.weight, 0)).toBeCloseTo(1, 8)
    expect(ev.total).toBeGreaterThan(70)
    expect(ev.total).toBeLessThanOrEqual(100)
    expect(['A', 'B', 'C']).toContain(ev.grade)
    expect(ev.dimensions.find((d) => d.key === 'completeness')!.score).toBe(100)
    for (const dimension of ev.dimensions) {
      expect(dimension.score).toBeGreaterThanOrEqual(0)
      expect(dimension.score).toBeLessThanOrEqual(100)
      expect(dimension.evidence.length).toBeGreaterThan(0)
    }
  })

  it('builds all three launch-task models with the same consistent schema', () => {
    for (const mission of MISSIONS) {
      expect(mission.id).toMatch(/^cz2d-y\d+$/)
      expect(mission.name).toMatch(/^长征二号丁 遥/)
      expect(mission.payloadSummary?.length).toBeGreaterThan(0)
      const model = getMissionModel(mission.id)
      expect(model.mission.id).toBe(mission.id)
      expect(model.trajectory).toHaveLength(801)
      expect(model.taskSegments.length).toBeGreaterThanOrEqual(3)
      expect(model.evaluation.dimensions).toHaveLength(4)
      expect(model.risks.length).toBeGreaterThanOrEqual(2)
      expect(Number.isFinite(model.sunDir.x)).toBe(true)
      expect(Math.abs(model.sunAltitudeAtSiteDeg)).toBeLessThanOrEqual(90)
    }
    // Lighting is the real solar geometry of each launch epoch: the primary
    // mission lifts off just after local sunset, the other two in daylight.
    expect(primary.sunAltitudeAtSiteDeg).toBeLessThan(0)
    expect(getMissionModel('cz2d-y71').sunAltitudeAtSiteDeg).toBeGreaterThan(10)
    expect(primary.launchSite.latDeg).toBeCloseTo(38.863128, 6)
    expect(primary.launchSite.heightM).toBe(1461)
  })

  it('builds an orbit ring that begins at the insertion point', () => {
    const ring = primary.orbitRing
    expect(ring.length).toBeGreaterThan(100)
    const at = sampleTrajectory(primary.trajectory, primary.insertionTimeSec)
    const r = Math.hypot(at.xKm, at.yKm, at.zKm)
    const first = ring[0]
    expect(Math.hypot(first.x, first.y, first.z)).toBeCloseTo(r, 3)
  })
})
