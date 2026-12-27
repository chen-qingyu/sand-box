import { geodeticToEcef, lookAngles } from './geodesy'
import { agcFromSnr, LINK_MODEL, linkNoiseDb, marginFromSnr, predictSnrDb } from './link'
import type { TrajectorySample } from './flight'
import type { GroundStation, LinkSample, Mission, TaskSegment } from './types'

export interface AccessResult {
  links: Record<string, LinkSample[]>
  taskSegments: TaskSegment[]
}

function sampleTarget(sample: TrajectorySample) {
  return { x: sample.xKm, y: sample.yKm, z: sample.zKm }
}

/**
 * Derive station visibility windows and synthetic equipment telemetry from
 * the shared trajectory using WGS84 geodetic observers. The station list is
 * resolved per mission; equipment names and the link model are illustrative
 * configuration, not a real TT&C network schedule.
 */
export function buildAccess(trajectory: TrajectorySample[], mission: Mission, stations: GroundStation[]): AccessResult {
  const links: Record<string, LinkSample[]> = {}
  const taskSegments: TaskSegment[] = []

  stations.forEach((station, stationIndex) => {
    const observer = geodeticToEcef(station.latDeg, station.lonDeg, station.heightM)
    const geometry = trajectory.map((sample) => {
      if (sample.t < 0) return { elevationDeg: null, azimuthDeg: null, rangeKm: null, visible: false }
      const angles = lookAngles(observer, sampleTarget(sample))
      return {
        elevationDeg: angles.elevationDeg,
        azimuthDeg: angles.azimuthDeg,
        rangeKm: angles.rangeKm,
        visible: angles.elevationDeg >= station.maskDeg,
      }
    })

    // Contiguous samples above the station elevation mask become one task segment.
    let windowStart: number | null = null
    for (let i = 0; i < trajectory.length; i++) {
      const sample = trajectory[i]
      if (sample.t < 0) continue
      const visible = geometry[i].visible
      if (visible && windowStart === null) windowStart = sample.t
      if (!visible && windowStart !== null) {
        const endSec = trajectory[i - 1].t
        taskSegments.push({
          id: `${mission.id}-${station.id}-${windowStart}`,
          stationId: station.id,
          equipmentId: station.equipmentId,
          startSec: windowStart,
          endSec,
          origin: 'derived',
        })
        windowStart = null
      }
    }
    if (windowStart !== null) {
      taskSegments.push({
        id: `${mission.id}-${station.id}-${windowStart}`,
        stationId: station.id,
        equipmentId: station.equipmentId,
        startSec: windowStart,
        endSec: trajectory[trajectory.length - 1].t,
        origin: 'derived',
      })
    }

    links[station.id] = trajectory.map((sample, i) => {
      const g = geometry[i]
      const active = g.visible && sample.t >= 0
      if (!active || g.elevationDeg === null || g.rangeKm === null) {
        return {
          t: sample.t,
          elevationDeg: g.elevationDeg,
          azimuthDeg: g.azimuthDeg,
          rangeKm: g.rangeKm,
          visible: g.visible,
          active: false,
          snrPredDb: null,
          snrMeasuredDb: null,
          agcDbm: null,
          marginDb: null,
        }
      }
      const snrPredDb = predictSnrDb(g.elevationDeg, g.rangeKm)
      const snrMeasuredDb = Math.max(-5, Math.min(36, snrPredDb + linkNoiseDb(mission.seed, stationIndex, sample.t)))
      return {
        t: sample.t,
        elevationDeg: g.elevationDeg,
        azimuthDeg: g.azimuthDeg,
        rangeKm: g.rangeKm,
        visible: true,
        active: true,
        snrPredDb,
        snrMeasuredDb,
        agcDbm: agcFromSnr(snrMeasuredDb),
        marginDb: marginFromSnr(snrPredDb),
      }
    })
  })

  taskSegments.sort((a, b) => a.startSec - b.startSec || a.stationId.localeCompare(b.stationId))
  return { links, taskSegments }
}

export function isTimeCovered(taskSegments: TaskSegment[], t: number): boolean {
  return taskSegments.some((segment) => t >= segment.startSec && t <= segment.endSec)
}

export function stationWindow(taskSegments: TaskSegment[], stationId: string): TaskSegment | undefined {
  return taskSegments.find((segment) => segment.stationId === stationId)
}

export interface LinkStats {
  minMarginDb: number
  minMarginTime: number
  minMarginStationId: string
  meanMarginDb: number
  activeSamples: number
  visibleStations: number
}

export function summariseLinks(links: Record<string, LinkSample[]>): LinkStats {
  let minMarginDb = Infinity
  let minMarginTime = 0
  let minMarginStationId = ''
  let sumMargin = 0
  let count = 0
  const activeStations = new Set<string>()
  for (const [stationId, samples] of Object.entries(links)) {
    for (const sample of samples) {
      if (sample.active && sample.marginDb !== null) {
        activeStations.add(stationId)
        sumMargin += sample.marginDb
        count++
        if (sample.marginDb < minMarginDb) {
          minMarginDb = sample.marginDb
          minMarginTime = sample.t
          minMarginStationId = stationId
        }
      }
    }
  }
  return {
    minMarginDb: Number.isFinite(minMarginDb) ? minMarginDb : -LINK_MODEL.criticalMarginDb,
    minMarginTime,
    minMarginStationId,
    meanMarginDb: count ? sumMargin / count : 0,
    activeSamples: count,
    visibleStations: activeStations.size,
  }
}
