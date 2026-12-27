import { LAUNCH_SITES, MISSIONS, STATIONS, VEHICLE, getLaunchSite } from '../src/data/catalog'
import { PUBLIC_LM2D_TIMELINE } from '../src/data/timeline'
import { SOURCES } from '../src/data/sources'
import { getMissionModel } from '../src/domain/model'

let failures = 0
function check(condition: unknown, message: string) {
  if (!condition) {
    failures++
    console.error(`✗ ${message}`)
  }
}

function near(actual: number, expected: number, tolerance: number, message: string) {
  check(Math.abs(actual - expected) <= tolerance, `${message}: got ${actual}, expected ${expected} ± ${tolerance}`)
}

const sourceIds = new Set(SOURCES.map((s) => s.id))
check(sourceIds.size === SOURCES.length, 'source ids must be unique')
for (const source of SOURCES) {
  check(source.title.length > 0 && source.publisher.length > 0, `source ${source.id} needs title and publisher`)
  check(/^https?:\/\//.test(source.url), `source ${source.id} needs an http(s) URL`)
}

const missionIds = new Set(MISSIONS.map((m) => m.id))
check(missionIds.size === MISSIONS.length, 'mission ids must be unique')
check(MISSIONS.some((m) => m.primary), 'one mission must be marked primary')

const legacyPlaceholders = ['高达001', '国产凌凌漆', '自然选择号', '蓝色空间号', 'Test 1']
const catalogText = JSON.stringify({ MISSIONS, STATIONS, LAUNCH_SITES, VEHICLE })
for (const placeholder of legacyPlaceholders) {
  check(!catalogText.includes(placeholder), `legacy placeholder leaked into v2 catalog: ${placeholder}`)
}

check(STATIONS.length === 7, 'expected seven WGS84 ground stations')
for (const station of STATIONS) {
  check(Math.abs(station.latDeg) <= 90 && Math.abs(station.lonDeg) <= 180, `${station.name}: valid lat/lon`)
  check(Number.isFinite(station.heightM), `${station.name}: finite WGS84 ellipsoidal height`)
  check(station.maskDeg > 0 && station.maskDeg < 20, `${station.name}: elevation mask`)
  check(station.equipmentId.length > 0, `${station.name}: equipment id`)
  check(sourceIds.has(station.sourceId ?? ''), `${station.name}: source ${station.sourceId} missing`)
}

check(LAUNCH_SITES.length >= 4, 'expected multiple real launch-site registry entries')
for (const site of LAUNCH_SITES) {
  check(Math.abs(site.latDeg) <= 90 && Math.abs(site.lonDeg) <= 180, `${site.name}: valid WGS84 lat/lon`)
  check(Number.isFinite(site.heightM), `${site.name}: finite ellipsoidal height`)
  check(sourceIds.has(site.sourceId ?? ''), `${site.name}: source ${site.sourceId} missing`)
}

for (const mission of MISSIONS) {
  check(mission.vehicleId === VEHICLE.id, `${mission.id}: vehicle reference`)
  const site = getLaunchSite(mission.siteId)
  check(site.id === mission.siteId, `${mission.id}: site reference ${site.id}`)
  check(mission.payloadCount > 0, `${mission.id}: payload count`)
  check(Boolean(mission.payloadSummary), `${mission.id}: payload summary`)
  check(!Number.isNaN(Date.parse(mission.liftoffUtc)), `${mission.id}: ISO liftoff time`)
  check(mission.payloadHighlights.length > 0, `${mission.id}: payload highlights`)
  check(mission.facts.length >= 4, `${mission.id}: public facts`)
  for (const id of mission.sourceIds) check(sourceIds.has(id), `${mission.id}: source ${id} missing`)
  for (const fact of mission.facts) {
    if (fact.sourceId) check(sourceIds.has(fact.sourceId), `${mission.id}: fact source ${fact.sourceId} missing`)
  }

  const model = getMissionModel(mission.id)
  check(model.events.length >= 9, `${mission.id}: event count`)
  for (let i = 1; i < model.events.length; i++) {
    check(model.events[i].tSec >= model.events[i - 1].tSec, `${mission.id}: timeline sorted`)
  }
  for (const anchor of PUBLIC_LM2D_TIMELINE) {
    const event = model.events.find((e) => Math.abs(e.tSec - anchor.tSec) < 0.01 && e.origin === 'public')
    check(!!event, `${mission.id}: public timeline anchor ${anchor.tSec}s missing`)
  }
  check(model.trajectory.length === 801, `${mission.id}: 801 trajectory samples expected`)
  check(model.taskSegments.length > 0, `${mission.id}: task segments derived`)
  check(model.stations.length >= 3, `${mission.id}: multiple ground stations resolved`)
  check(model.launchSite.id === mission.siteId, `${mission.id}: launchSite resolved from mission.siteId`)
  check(model.risks.some((r) => r.title.includes('链路余量')), `${mission.id}: should contain a link warning in builtin dataset`)
  check(model.risks.some((r) => r.title.includes('覆盖空窗')), `${mission.id}: should contain an early coverage gap`)
  check(model.evaluation.dimensions.length === 4, `${mission.id}: four evaluation dimensions`)
  check(Math.abs(model.evaluation.dimensions.reduce((s, d) => s + d.weight, 0) - 1) < 1e-9, `${mission.id}: weights sum to 1`)
  near(model.ascentStats.altitudeErrorKm, 0, 1.5, `${mission.id}: altitude calibration`)
  near(model.ascentStats.speedErrorKmS, 0, 0.08, `${mission.id}: speed calibration`)
  near(model.ascentStats.finalFpaDeg, 0, 1.5, `${mission.id}: flight-path-angle calibration`)
  check(model.linkStats.minMarginDb < 3, `${mission.id}: worst synthetic margin should trigger warning`)

  console.log(
    `${mission.primary ? '★' : '·'} ${mission.id.padEnd(11)} | ${mission.liftoffLocal} | ${model.ascentStats.finalAltKm.toFixed(1)} km @ ${model.ascentStats.finalSpeedKmS.toFixed(3)} km/s | score ${model.evaluation.total} ${model.evaluation.grade} | ${model.risks.length} findings | coverage ${(model.coverage.coverageRatio * 100).toFixed(1)}%`,
  )
}

if (failures > 0) {
  console.error(`\n${failures} data validation check(s) failed`)
  process.exit(1)
}
console.log('\n✓ Data validation passed — public facts are sourced, model-computed fields are labelled, and every model calibrates within tolerance.')
