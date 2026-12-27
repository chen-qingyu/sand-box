import {
  DEG,
  G0_M_S2,
  WGS84_A_KM,
  WGS84_J2,
  WGS84_MEAN_RADIUS_KM,
  WGS84_MU_KM3_S2,
  WGS84_OMEGA_RAD_S,
  type Vec3,
  add,
  dot,
  ecefToGeodetic,
  geodeticToEcef,
  launchAzimuthDeg,
  len,
  localBasis,
  normalize,
  scale,
  surfaceDistanceKm,
  vec,
} from './geodesy'

export interface PitchNode {
  t: number
  deg: number
}

/**
 * Parameters for the 3-DOF ascent.
 *
 * Nothing in here is flight data. Where a value is not published (propellant
 * split, drag area, pitch schedule) it is a transparent modelling assumption.
 * The numbers are tuned so that the published LM-2D event times and the target
 * sun-synchronous orbit are both plausible for a classroom-grade replay.
 */
export interface AscentParams {
  launchLatDeg: number
  launchLonDeg: number
  /** Geodetic height above the WGS84 ellipsoid, metres. */
  launchHeightM: number
  azimuthDeg: number

  liftOffMassKg: number
  stage1DryKg: number
  stage2DryKg: number
  fairingKg: number
  payloadKg: number

  thrust1N: number
  exhaustVelocity1: number
  thrust2MainN: number
  exhaustVelocity2Main: number
  exhaustVelocity2Vernier: number
  dragCdA: number

  stage1SepT: number
  fairingT: number
  mecoT: number
  vernierCutoffT: number
  payloadSepT: number
  endT: number
  pitchSchedule: PitchNode[]
}

/** Launch-site origin in WGS84 geodetic coordinates. */
export interface LaunchOrigin {
  latDeg: number
  lonDeg: number
  /** Metres above the WGS84 ellipsoid. */
  heightM: number
}

export type VehicleStage = 'countdown' | 'stage1' | 'stage2' | 'payload'

export interface TrajectorySample {
  t: number
  /** ECEF position, km, WGS84. */
  xKm: number
  yKm: number
  zKm: number
  /** Geodetic latitude, degrees, WGS84. */
  latDeg: number
  /** Longitude, degrees east, WGS84. */
  lonDeg: number
  /** Ellipsoidal height above the WGS84 ellipsoid, km. */
  altKm: number
  speedKmS: number
  verticalSpeedKmS: number
  /** Ground-track distance from the launch site along the WGS84 ellipsoid, km. */
  downrangeKm: number
  fpaDeg: number
  gLoad: number
  qPa: number
  massKg: number
  thrustKN: number
  stage: VehicleStage
}

export interface AscentStats {
  maxQPa: number
  maxQTime: number
  maxG: number
  maxGTime: number
  finalAltKm: number
  finalSpeedKmS: number
  finalFpaDeg: number
  targetAltKm: number
  targetSpeedKmS: number
  altitudeErrorKm: number
  speedErrorKmS: number
  propellantVernierKg: number
}

export const T_MIN = -10
export const T_END = 790
export const INTEGRATION_DT = 0.05

export const DEFAULT_PITCH_SCHEDULE: PitchNode[] = [
  { t: 0, deg: 90 },
  { t: 10, deg: 89 },
  { t: 30, deg: 89.5 },
  { t: 60, deg: 83 },
  { t: 100, deg: 81.5 },
  { t: 140, deg: 40 },
  { t: 156.659, deg: 30 },
  { t: 200, deg: 20 },
  { t: 250, deg: 20 },
  { t: 300, deg: 20 },
  { t: 322.59, deg: 16 },
  { t: 430, deg: 0 },
  { t: 600, deg: 0 },
  { t: 747.7, deg: 0 },
  { t: 790, deg: 0 },
]

export function buildReferenceAscent(
  targetAltKm: number,
  targetIncDeg: number,
  origin: LaunchOrigin,
): AscentParams {
  // t1..t4 are the six LM-2D events published by CGWIC on the VRSS-2 mission page.
  const stage1SepT = 156.659
  const fairingT = 195.659
  const mecoT = 322.59
  const vernierCutoffT = 747.7
  const payloadSepT = 779.7
  return {
    launchLatDeg: origin.latDeg,
    launchLonDeg: origin.lonDeg,
    launchHeightM: origin.heightM,
    azimuthDeg: launchAzimuthDeg(origin.latDeg, targetIncDeg, origin.lonDeg),
    liftOffMassKg: 249600,
    stage1DryKg: 12400,
    stage2DryKg: 4500,
    fairingKg: 2100,
    payloadKg: 1500,
    thrust1N: 2961600,
    exhaustVelocity1: 2600,
    thrust2MainN: 775000,
    exhaustVelocity2Main: 3000,
    // Re-fitted for the rotating WGS84 ellipsoid / J2 model. Like the other
    // unpublished mass, drag and propulsion assumptions, these are transparent
    // modelling parameters, not published vehicle data.
    exhaustVelocity2Vernier: 3335,
    dragCdA: 3.05,
    stage1SepT,
    fairingT,
    mecoT,
    vernierCutoffT,
    payloadSepT,
    endT: T_END,
    pitchSchedule: DEFAULT_PITCH_SCHEDULE,
  }
}

interface MassProgram {
  flow1: number
  flowMain: number
  flowVernier: number
  thrustVernierN: number
  massAtStage1Sep: number
  massAtMeco: number
  massAtVernierCutoff: number
  propellantVernier: number
}

function buildMassProgram(p: AscentParams): MassProgram {
  const flow1 = p.thrust1N / p.exhaustVelocity1
  const flowMain = p.thrust2MainN / p.exhaustVelocity2Main
  const massBeforeStaging = p.liftOffMassKg - flow1 * p.stage1SepT
  const massAtStage1Sep = massBeforeStaging - p.stage1DryKg
  const afterFairing = massAtStage1Sep - p.fairingKg
  const massAtMeco = afterFairing - flowMain * (p.mecoT - p.stage1SepT)
  const propellantVernier = massAtMeco - (p.stage2DryKg + p.payloadKg)
  const flowVernier = propellantVernier / (p.vernierCutoffT - p.mecoT)
  return {
    flow1,
    flowMain,
    flowVernier,
    thrustVernierN: flowVernier * p.exhaustVelocity2Vernier,
    massAtStage1Sep,
    massAtMeco,
    massAtVernierCutoff: p.stage2DryKg + p.payloadKg,
    propellantVernier,
  }
}

function interpolatePitch(nodes: PitchNode[], t: number): number {
  if (t <= nodes[0].t) return nodes[0].deg
  for (let i = 1; i < nodes.length; i++) {
    if (t <= nodes[i].t) {
      const a = nodes[i - 1]
      const b = nodes[i]
      const k = (t - a.t) / (b.t - a.t || 1)
      return a.deg + (b.deg - a.deg) * k
    }
  }
  return nodes[nodes.length - 1].deg
}

function atmosphereDensity(altKm: number): number {
  if (altKm > 120) return 0
  const h = Math.max(0, altKm)
  // Piecewise exponential fit keeps the lower atmosphere and the mesosphere plausible for mission replay.
  const rho0 = 1.225
  const scaleHeightKm = h < 25 ? 7.8 : 6.8
  return rho0 * Math.exp(-h / scaleHeightKm)
}

function phaseState(t: number, p: AscentParams, m: MassProgram): { mass: number; thrustN: number; stage: VehicleStage } {
  const mainEnd = p.mecoT
  if (t < 0) return { mass: p.liftOffMassKg, thrustN: 0, stage: 'countdown' }
  if (t < p.stage1SepT) {
    return { mass: p.liftOffMassKg - m.flow1 * t, thrustN: p.thrust1N, stage: 'stage1' }
  }
  if (t < p.fairingT) {
    return {
      mass: m.massAtStage1Sep - m.flowMain * (t - p.stage1SepT),
      thrustN: p.thrust2MainN,
      stage: 'stage2',
    }
  }
  if (t < mainEnd) {
    return {
      mass: m.massAtStage1Sep - p.fairingKg - m.flowMain * (t - p.stage1SepT),
      thrustN: p.thrust2MainN,
      stage: 'stage2',
    }
  }
  if (t < p.vernierCutoffT) {
    return {
      mass: m.massAtMeco - m.flowVernier * (t - mainEnd),
      thrustN: m.thrustVernierN,
      stage: 'stage2',
    }
  }
  if (t < p.payloadSepT) {
    return { mass: p.stage2DryKg + p.payloadKg, thrustN: 0, stage: 'stage2' }
  }
  return { mass: p.payloadKg, thrustN: 0, stage: 'payload' }
}

interface Vec6 {
  r: Vec3
  v: Vec3
}

/**
 * ECEF (earth-fixed, rotating) 3-DOF acceleration:
 *  - WGS84 point-mass gravity plus the J2 zonal harmonic;
 *  - centrifugal and Coriolis terms for the rotating frame;
 *  - thrust along the geodetic local launch azimuth / pitch programme;
 *  - drag against the co-rotating atmosphere using the ECEF-relative velocity.
 *
 * This is an oblate, rotating WGS84 earth. It is still a point-mass model:
 * no winds, lift, guidance feedback, engine transients or higher harmonics.
 */
function acceleration(state: Vec6, t: number, p: AscentParams, m: MassProgram): Vec3 {
  const { r, v } = state
  const rMag = len(r)
  const vMs = scale(v, 1000)
  const speed = len(vMs)
  const geodetic = ecefToGeodetic(r)
  const heightKm = geodetic.heightM / 1000
  const rho = atmosphereDensity(heightKm)
  const dragAccelMs2 = speed > 0 ? -(0.5 * rho * speed * speed * p.dragCdA) / Math.max(1, phaseState(t, p, m).mass) : 0
  const drag = speed > 0 ? scale(vMs, dragAccelMs2 / speed) : vec(0, 0, 0)

  const ph = phaseState(t, p, m)
  let thrustAccel = vec(0, 0, 0)
  if (ph.thrustN > 0) {
    const { up, north, east } = localBasis(geodetic.latDeg, geodetic.lonDeg)
    const az = p.azimuthDeg * DEG
    const horizontal = normalize(add(scale(north, Math.cos(az)), scale(east, Math.sin(az))))
    const pitch = interpolatePitch(p.pitchSchedule, t) * DEG
    const thrustDirection = normalize(add(scale(up, Math.sin(pitch)), scale(horizontal, Math.cos(pitch))))
    thrustAccel = scale(thrustDirection, ph.thrustN / Math.max(1, ph.mass))
  }

  // WGS84 gravity: central term + J2 zonal harmonic, in km/s².
  const r2 = rMag * rMag
  const z2 = r.z * r.z
  const z2r2 = z2 / r2
  const j2Factor = 1.5 * WGS84_J2 * (WGS84_A_KM * WGS84_A_KM) / r2
  const muR3 = WGS84_MU_KM3_S2 / (r2 * rMag)
  const gravity = vec(
    -muR3 * r.x * (1 + j2Factor * (1 - 5 * z2r2)),
    -muR3 * r.y * (1 + j2Factor * (1 - 5 * z2r2)),
    -muR3 * r.z * (1 + j2Factor * (3 - 5 * z2r2)),
  )
  // Rotating-frame terms, km/s². Ω = (0, 0, ω).
  const omega = WGS84_OMEGA_RAD_S
  const centrifugal = vec(omega * omega * r.x, omega * omega * r.y, 0)
  const coriolis = vec(2 * omega * v.y, -2 * omega * v.x, 0)
  const gravityFrame = add(add(gravity, centrifugal), coriolis)
  const thrustKmS2 = scale(thrustAccel, 0.001)
  const dragKmS2 = scale(drag, 0.001)
  return add(add(thrustKmS2, dragKmS2), gravityFrame)
}

function rk4(state: Vec6, t: number, h: number, p: AscentParams, m: MassProgram): Vec6 {
  const derive = (s: Vec6, tt: number): Vec6 => {
    return { r: s.v, v: acceleration(s, tt, p, m) } // km/s, km/s²
  }
  const k1 = derive(state, t)
  const s2: Vec6 = { r: add(state.r, scale(k1.r, h / 2)), v: add(state.v, scale(k1.v, h / 2)) }
  const k2 = derive(s2, t + h / 2)
  const s3: Vec6 = { r: add(state.r, scale(k2.r, h / 2)), v: add(state.v, scale(k2.v, h / 2)) }
  const k3 = derive(s3, t + h / 2)
  const s4: Vec6 = { r: add(state.r, scale(k3.r, h)), v: add(state.v, scale(k3.v, h)) }
  const k4 = derive(s4, t + h)
  return {
    r: add(state.r, scale(add(add(k1.r, scale(k2.r, 2)), add(scale(k3.r, 2), k4.r)), h / 6)),
    v: add(state.v, scale(add(add(k1.v, scale(k2.v, 2)), add(scale(k3.v, 2), k4.v)), h / 6)),
  }
}

function makeSample(t: number, state: Vec6, p: AscentParams, m: MassProgram, r0: Vec3): TrajectorySample {
  const geodetic = ecefToGeodetic(state.r)
  const { latDeg, lonDeg, heightM } = geodetic
  const up = localBasis(latDeg, lonDeg).up
  const speed = len(state.v)
  const vertical = dot(state.v, up)
  const ph = phaseState(t, p, m)
  const rho = atmosphereDensity(heightM / 1000)
  const speedMs = speed * 1000
  return {
    t,
    xKm: state.r.x,
    yKm: state.r.y,
    zKm: state.r.z,
    latDeg,
    lonDeg,
    altKm: heightM / 1000,
    speedKmS: speed,
    verticalSpeedKmS: vertical,
    downrangeKm: surfaceDistanceKm(state.r, r0),
    fpaDeg: speed > 0 ? Math.asin(Math.max(-1, Math.min(1, vertical / speed))) / DEG : 0,
    gLoad: ph.thrustN > 0 ? ph.thrustN / ph.mass / G0_M_S2 : 0,
    qPa: 0.5 * rho * speedMs * speedMs,
    massKg: ph.mass,
    thrustKN: ph.thrustN / 1000,
    stage: ph.stage,
  }
}

export interface AscentResult {
  samples: TrajectorySample[]
  stats: AscentStats
  params: AscentParams
  massProgram: MassProgram
}

/**
 * Integrate a point-mass (3-DOF) ascent from rest on the launch pad to payload
 * separation using the WGS84 ellipsoid, its J2 gravity and the rotating
 * earth-fixed frame. Winds, lift, guidance feedback and engine transients
 * remain excluded and the model is not a certified flight-dynamics model.
 */
export function integrateAscent(p: AscentParams, targetAltKm: number): AscentResult {
  const m = buildMassProgram(p)
  const r0 = geodeticToEcef(p.launchLatDeg, p.launchLonDeg, p.launchHeightM)
  let state: Vec6 = { r: r0, v: vec(0, 0, 0) }
  const samples: TrajectorySample[] = []

  for (let t = T_MIN; t < 0; t++) samples.push(makeSample(t, state, p, m, r0))

  samples.push(makeSample(0, state, p, m, r0))
  let nextSample = 1

  let t = 0
  let maxQPa = 0
  let maxQTime = 0
  let maxG = 0
  let maxGTime = 0
  while (t < p.endT - 1e-9) {
    state = rk4(state, t, INTEGRATION_DT, p, m)
    t += INTEGRATION_DT
    const q = makeSample(t, state, p, m, r0).qPa
    if (q > maxQPa) {
      maxQPa = q
      maxQTime = t
    }
    const gLoad = phaseState(t, p, m).thrustN > 0 ? phaseState(t, p, m).thrustN / phaseState(t, p, m).mass / G0_M_S2 : 0
    if (gLoad > maxG) {
      maxG = gLoad
      maxGTime = t
    }
    if (t >= nextSample - 1e-6 && nextSample <= p.endT) {
      samples.push(makeSample(nextSample, state, p, m, r0))
      nextSample++
    }
  }

  const final = samples[samples.length - 1]
  const targetR = WGS84_MEAN_RADIUS_KM + targetAltKm
  const targetSpeed = Math.sqrt(WGS84_MU_KM3_S2 / targetR)
  const stats: AscentStats = {
    maxQPa,
    maxQTime,
    maxG,
    maxGTime,
    finalAltKm: final.altKm,
    finalSpeedKmS: final.speedKmS,
    finalFpaDeg: final.fpaDeg,
    targetAltKm,
    targetSpeedKmS: targetSpeed,
    altitudeErrorKm: final.altKm - targetAltKm,
    speedErrorKmS: final.speedKmS - targetSpeed,
    propellantVernierKg: m.propellantVernier,
  }

  return { samples, stats, params: p, massProgram: m }
}

/** Linear interpolation of a trajectory at an arbitrary mission time. */
export function sampleTrajectory(samples: TrajectorySample[], t: number): TrajectorySample {
  if (t <= samples[0].t) return samples[0]
  if (t >= samples[samples.length - 1].t) return samples[samples.length - 1]
  const exact = samples[Math.floor(t - samples[0].t)]
  const next = samples[Math.floor(t - samples[0].t) + 1]
  if (!next || next.t === exact.t) return exact
  const k = (t - exact.t) / (next.t - exact.t)
  const mix = (a: number, b: number) => a + (b - a) * k
  return {
    ...exact,
    t,
    xKm: mix(exact.xKm, next.xKm),
    yKm: mix(exact.yKm, next.yKm),
    zKm: mix(exact.zKm, next.zKm),
    latDeg: mix(exact.latDeg, next.latDeg),
    lonDeg: mix(exact.lonDeg, next.lonDeg),
    altKm: mix(exact.altKm, next.altKm),
    speedKmS: mix(exact.speedKmS, next.speedKmS),
    verticalSpeedKmS: mix(exact.verticalSpeedKmS, next.verticalSpeedKmS),
    downrangeKm: mix(exact.downrangeKm, next.downrangeKm),
    fpaDeg: mix(exact.fpaDeg, next.fpaDeg),
    gLoad: mix(exact.gLoad, next.gLoad),
    qPa: mix(exact.qPa, next.qPa),
    massKg: mix(exact.massKg, next.massKg),
    thrustKN: mix(exact.thrustKN, next.thrustKN),
  }
}

export function trajectoryVec(sample: TrajectorySample): Vec3 {
  return vec(sample.xKm, sample.yKm, sample.zKm)
}
