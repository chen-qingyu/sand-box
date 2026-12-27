import {
  ArcType,
  CallbackPositionProperty,
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ConstantPositionProperty,
  ConstantProperty,
  DirectionalLight,
  DistanceDisplayCondition,
  HeadingPitchRoll,
  HeightReference,
  HorizontalOrigin,
  LabelStyle,
  Matrix3,
  Matrix4,
  PerspectiveFrustum,
  PolylineDashMaterialProperty,
  Quaternion,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  ShadowMode,
  Transforms,
  VerticalOrigin,
  type CesiumWidget,
  type Entity,
  type ImageryLayer,
} from 'cesium'
import { LAUNCH_SITES } from '../data/catalog'
import { T_MIN, sampleTrajectory } from '../domain/flight'
import type { MissionModel } from '../domain/model'
import { clamp, dot, type Vec3 } from '../domain/geodesy'
import type { GroundStation, RiskFinding } from '../domain/types'
import { useSimulationStore, type Layers } from '../store/simulation'
import {
  EARTH_OVERLAYS_MIN_DISTANCE_M,
  MARKER_FADE_END_M,
  MARKER_FADE_START_M,
  MINI_FOLLOW_DISTANCE_M,
  followCameraPose,
  clampFollowDistance,
  rocketFrame,
} from './adaptiveCamera'
import { ROCKET_HEIGHT_M } from './scales'

export type StageVariant = 'overview' | 'replay' | 'mini'

const FONT = '12px "Noto Sans SC", "Microsoft YaHei", sans-serif'
const LABEL_FILL = Color.fromCssColorString('#cfefff')
const LABEL_ACCENT = Color.fromCssColorString('#ffc188')

function toCartesian(v: Vec3): Cartesian3 {
  return new Cartesian3(v.x * 1000, v.y * 1000, v.z * 1000)
}

function assetUrl(path: string): string {
  return new URL(path, document.baseURI).href
}

function svgIcon(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const STATION_ICON = svgIcon(
  '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">' +
    '<circle cx="18" cy="18" r="12" fill="none" stroke="#77e0ff" stroke-width="2"/>' +
    '<circle cx="18" cy="18" r="4.5" fill="#bff4ff"/>' +
    '<path d="M18 2v6M18 28v6M2 18h6M28 18h6" stroke="#77e0ff" stroke-width="1.5" opacity=".8"/>' +
    '</svg>',
)
const LAUNCH_ICON = svgIcon(
  '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">' +
    '<path d="M18 2 34 18 18 34 2 18Z" fill="#ff9e58" fill-opacity=".25" stroke="#ffb16b" stroke-width="2"/>' +
    '<circle cx="18" cy="18" r="4" fill="#ffd9b0"/>' +
    '</svg>',
)
const VEHICLE_ICON = svgIcon(
  '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">' +
    '<circle cx="22" cy="22" r="15" fill="#ff8a3d" fill-opacity=".14"/>' +
    '<circle cx="22" cy="22" r="11" fill="none" stroke="#ffb46e" stroke-width="2"/>' +
    '<circle cx="22" cy="22" r="4.5" fill="#fff1d8"/>' +
    '</svg>',
)
const RISK_ICON = svgIcon(
  '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">' +
    '<path d="M22 5 41 37H3Z" fill="#ff9c31" fill-opacity=".2" stroke="#ffbd55" stroke-width="2"/>' +
    '<path d="M22 17v10" stroke="#ffe7b5" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="22" cy="32" r="1.8" fill="#ffe7b5"/>' +
    '</svg>',
)

interface RiskMarker {
  entity: Entity
  risk: RiskFinding
}

interface BeamMarker {
  entity: Entity
  station: GroundStation
}

interface RocketPart {
  entity: Entity
  /** Distance of the part centre from the vehicle base along +tangent, metres. */
  offsetM: number
  position: Cartesian3
  orientation: Quaternion
}

export interface CesiumStageRuntime {
  destroy: () => void
  /** For dev/E2E diagnostics only. */
  getSnapshot: () => Record<string, unknown>
}

/**
 * The Cesium stage is a pure WGS84 adapter: domain lat/lon/height are geodetic
 * on the same ellipsoid Cesium uses. Everything below converts domain ECEF km
 * to Cesium Cartesian3 metres and never changes coordinates back to a sphere.
 */
export function createCesiumStage(
  widget: CesiumWidget,
  model: MissionModel,
  variant: StageVariant,
  options: { nightLayer?: ImageryLayer } = {},
): CesiumStageRuntime {
  const scene = widget.scene
  const entities = widget.entities
  const camera = widget.camera
  const store = useSimulationStore
  const layerState = () => store.getState().layers
  const sunLight = scene.light
  const headlight = new DirectionalLight({
    direction: new Cartesian3(0, -1, 0),
    color: Color.fromCssColorString('#fff3e2'),
    intensity: 2.2,
  })
  let inspectLighting: boolean | null = null

  // -------------------------------------------------------------------------
  // Static geospatial entities
  // -------------------------------------------------------------------------
  const stationEntities = new Map<string, Entity>()
  for (const station of model.stations) {
    const e = entities.add({
      id: `station:${station.id}`,
      name: station.name,
      position: Cartesian3.fromDegrees(station.lonDeg, station.latDeg, station.heightM),
      billboard: {
        image: STATION_ICON,
        width: 30,
        height: 30,
        verticalOrigin: VerticalOrigin.CENTER,
        horizontalOrigin: HorizontalOrigin.CENTER,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: 0,
      },
      label: {
        text: `${station.code} · ${station.shortName}`,
        font: FONT,
        fillColor: LABEL_FILL,
        outlineColor: Color.fromCssColorString('#04101a'),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        // The Taiyuan ground station sits close to LC-9 on screen; put its
        // label below the symbol so it never collides with the launch-site
        // label above the active site.
        pixelOffset: new Cartesian2(0, station.id === 'taiyuan' ? 24 : -24),
        verticalOrigin: station.id === 'taiyuan' ? VerticalOrigin.TOP : VerticalOrigin.BOTTOM,
        horizontalOrigin: HorizontalOrigin.CENTER,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        distanceDisplayCondition: new DistanceDisplayCondition(0, 18_000_000),
      },
    })
    stationEntities.set(station.id, e)
  }

  const launchEntities = new Map<string, Entity>()
  for (const site of LAUNCH_SITES) {
    const current = site.id === model.launchSite.id
    const e = entities.add({
      id: `launch:${site.id}`,
      name: site.name,
      position: Cartesian3.fromDegrees(site.lonDeg, site.latDeg, site.heightM),
      billboard: {
        image: LAUNCH_ICON,
        width: current ? 34 : 24,
        height: current ? 34 : 24,
        verticalOrigin: VerticalOrigin.CENTER,
        horizontalOrigin: HorizontalOrigin.CENTER,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        color: current ? Color.WHITE : Color.fromAlpha(Color.fromCssColorString('#d8e7f4'), 0.72),
      },
      label: {
        text: current ? `${site.shortName} · 当前任务场址` : site.shortName,
        font: FONT,
        fillColor: current ? LABEL_ACCENT : LABEL_FILL,
        outlineColor: Color.fromCssColorString('#100b05'),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cartesian2(0, -24),
        verticalOrigin: VerticalOrigin.BOTTOM,
        horizontalOrigin: HorizontalOrigin.CENTER,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        distanceDisplayCondition: new DistanceDisplayCondition(0, 24_000_000),
      },
    })
    launchEntities.set(site.id, e)
  }

  // Trajectory and target orbit (real WGS84 ECEF positions in metres).
  const fullPositions = model.trajectory
    .filter((sample) => sample.t >= 0)
    .map((sample) => new Cartesian3(sample.xKm * 1000, sample.yKm * 1000, sample.zKm * 1000))
  const orbitPositions = model.orbitRing.map(toCartesian)

  const trajectoryEntity = entities.add({
    id: 'trajectory:full',
    name: '弹道（模型）',
    polyline: {
      positions: fullPositions,
      width: 1.7,
      arcType: ArcType.NONE,
      material: Color.fromCssColorString('#ff9d5c').withAlpha(0.38),
      depthFailMaterial: Color.fromCssColorString('#ff9d5c').withAlpha(0.25),
    },
  })
  const progressEntity = entities.add({
    id: 'trajectory:progress',
    name: '已飞弹道',
    show: false,
    polyline: {
      positions: [],
      width: 3.0,
      arcType: ArcType.NONE,
      material: Color.fromCssColorString('#ffd2a3'),
    },
  })
  const orbitEntity = entities.add({
    id: 'orbit:target',
    name: '目标轨道（瞬时）',
    polyline: {
      positions: orbitPositions,
      width: 1.4,
      arcType: ArcType.NONE,
      material: new PolylineDashMaterialProperty({
        color: Color.fromCssColorString('#75dcff').withAlpha(0.6),
        dashLength: 14,
        gapColor: Color.TRANSPARENT,
      }),
    },
  })

  // Active link beams from ground stations to the vehicle (updated per frame).
  const beamEntities: BeamMarker[] = model.stations.map((station) => ({
    station,
    entity: entities.add({
      id: `beam:${station.id}`,
      show: false,
      polyline: {
        positions: [] as Cartesian3[],
        width: 1.2,
        arcType: ArcType.NONE,
        material: Color.fromCssColorString('#5cdcff').withAlpha(0.42),
      },
    }),
  }))

  const riskMarkers: RiskMarker[] = model.risks.map((risk) => {
    const sample = sampleTrajectory(model.trajectory, Math.max(0, risk.focusSec))
    const position = new Cartesian3(sample.xKm * 1000, sample.yKm * 1000, sample.zKm * 1000)
    const entity = entities.add({
      id: `risk:${risk.id}`,
      name: risk.title,
      position,
      billboard: {
        image: RISK_ICON,
        width: 22,
        height: 22,
        verticalOrigin: VerticalOrigin.BOTTOM,
        horizontalOrigin: HorizontalOrigin.CENTER,
      },
      label: {
        text: risk.stationId ? '链路风险' : '覆盖空窗',
        font: FONT,
        fillColor: Color.fromCssColorString('#ffb765'),
        outlineColor: Color.fromCssColorString('#130b03'),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cartesian2(0, -20),
        verticalOrigin: VerticalOrigin.BOTTOM,
        horizontalOrigin: HorizontalOrigin.CENTER,
      },
    })
    return { entity, risk }
  })

  // -------------------------------------------------------------------------
  // Vehicle: distant marker plus a true-scale WGS84 local cylinder assembly
  // -------------------------------------------------------------------------
  const hasVehicle = variant !== 'overview'
  const vehicleBillboard = hasVehicle
    ? entities.add({
        id: 'vehicle',
        name: '飞行器',
        position: new Cartesian3(0, 0, 0),
        billboard: {
          image: VEHICLE_ICON,
          width: 38,
          height: 38,
          verticalOrigin: VerticalOrigin.CENTER,
          horizontalOrigin: HorizontalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      })
    : undefined

  const parts: RocketPart[] = []
  let plumeEntity: Entity | undefined
  let plumeSlot: { position: Cartesian3; orientation: Quaternion } | undefined
  let launchComplexEntity: Entity | undefined
  let upperStageBaseM = 0

  if (variant === 'replay') {
    const s = ROCKET_HEIGHT_M / 0.028
    const bodyR = 0.00115 * s
    const fairingR = 0.00142 * s
    const stage1Len = 0.0155 * s
    const interLen = 0.00175 * s
    const stage2Len = 0.005 * s
    const fairingCylLen = 0.00205 * s
    const stage2Base = stage1Len + interLen
    const fairingBase = stage2Base + stage2Len
    upperStageBaseM = stage2Base

    const addPart = (
      suffix: string,
      from: number,
      to: number,
      bottomRadius: number,
      topRadius: number,
      color: Color,
    ): Entity => {
      const slot = {
        entity: undefined as unknown as Entity,
        offsetM: (from + to) / 2,
        position: new Cartesian3(0, 0, 0),
        orientation: new Quaternion(0, 0, 0, 1),
      } satisfies RocketPart
      const entity = entities.add({
        id: `vehicle:${suffix}`,
        show: false,
        // CallbackProperty makes Cesium treat the geometry as dynamic from
        // the start. It then builds the six cylinders once and moves them
        // each frame, instead of endlessly re-batching static geometry.
        position: new CallbackPositionProperty(() => slot.position, false),
        orientation: new CallbackProperty(() => slot.orientation, false),
        cylinder: {
          length: to - from,
          topRadius,
          bottomRadius,
          material: color,
          fill: true,
          outline: false,
        },
      })
      slot.entity = entity
      parts.push(slot)
      return entity
    }

    addPart('stage1', 0, stage1Len, bodyR, bodyR, Color.fromCssColorString('#e9edf0'))
    addPart('stage1-band', stage1Len - 5.6, stage1Len - 4.2, bodyR + 0.03, bodyR + 0.03, Color.fromCssColorString('#253e6d'))
    addPart('interstage', stage1Len, stage2Base, bodyR, bodyR, Color.fromCssColorString('#2b3a4c'))
    addPart('stage2', stage2Base, fairingBase, bodyR, bodyR, Color.fromCssColorString('#bcc8d2'))
    addPart('fairing', fairingBase, fairingBase + fairingCylLen, fairingR, fairingR, Color.fromCssColorString('#eef1f2'))
    addPart('nose', fairingBase + fairingCylLen, 0.028 * s, fairingR, 0.03, Color.fromCssColorString('#f4f6f5'))

    plumeSlot = { position: new Cartesian3(0, 0, 0), orientation: new Quaternion(0, 0, 0, 1) }
    plumeEntity = entities.add({
      id: 'vehicle:plume',
      show: false,
      position: new CallbackPositionProperty(() => plumeSlot!.position, false),
      orientation: new CallbackProperty(() => plumeSlot!.orientation, false),
      cylinder: {
        length: 22,
        topRadius: 0.55,
        bottomRadius: 2.7,
        material: Color.fromCssColorString('#ff9f46').withAlpha(0.32),
        fill: true,
        outline: false,
      },
    })

    const modelUrl = model.launchSite.modelUrl
    if (modelUrl) {
      launchComplexEntity = entities.add({
        id: 'launch-complex:model',
        name: `${model.launchSite.name} · 1:1 模型`,
        position: Cartesian3.fromDegrees(
          model.launchSite.lonDeg,
          model.launchSite.latDeg,
          model.launchSite.heightM,
        ),
        // Blender local frame (X east, Y up, Z south) → Cesium ENU. The model
        // was authored facing the east-side chase camera; turn the complex so
        // the same open approach direction is preserved on the ellipsoid.
        orientation: Transforms.headingPitchRollQuaternion(
          Cartesian3.fromDegrees(
            model.launchSite.lonDeg,
            model.launchSite.latDeg,
            model.launchSite.heightM,
          ),
          new HeadingPitchRoll(Math.PI, 0, 0),
        ),
        model: {
          uri: assetUrl(modelUrl),
          scale: 1,
          minimumPixelSize: 0,
          maximumScale: 1,
          shadows: ShadowMode.DISABLED,
          lightColor: new Color(1.25, 1.25, 1.25, 1),
        },
      })
    }
  }

  // -------------------------------------------------------------------------
  // Per-frame update
  // -------------------------------------------------------------------------
  let lastProgressT = Number.NaN
  let lastCameraKey = ''
  let destroyed = false

  function updateVisibility(state: ReturnType<typeof store.getState>, layers: Layers): void {
    const wide = variant !== 'replay' || state.zoomDistanceM >= EARTH_OVERLAYS_MIN_DISTANCE_M
    const nearEnoughForStation = variant !== 'replay' || state.zoomDistanceM >= EARTH_OVERLAYS_MIN_DISTANCE_M
    const showText = variant !== 'mini' && layers.labels

    for (const entity of stationEntities.values()) {
      entity.show = nearEnoughForStation
      if (entity.label) entity.label.show = new ConstantProperty(showText)
      if (entity.billboard) entity.billboard.show = new ConstantProperty(true)
    }
    for (const entity of launchEntities.values()) {
      entity.show = wide
      if (entity.label) entity.label.show = new ConstantProperty(showText)
    }
    trajectoryEntity.show = layers.trajectory
    progressEntity.show = layers.trajectory
    orbitEntity.show = layers.orbit

    for (const marker of riskMarkers) {
      marker.entity.show = variant !== 'overview' && layers.risks && wide
      // Icons are clickable and open their evidence; repeated text labels
      // would collide along the ground track, so keep them off.
      if (marker.entity.label) marker.entity.label.show = new ConstantProperty(false)
    }
  }

  function updateDynamic(t: number, state: ReturnType<typeof store.getState>): void {
    const distanceM = state.zoomDistanceM
    const frame = rocketFrame(model, t)
    const sepT = model.events.find((event) => event.id === 'stage-sep')?.tSec ?? 156.659
    const fairingT = model.events.find((event) => event.id === 'fairing')?.tSec ?? 195.659
    const fuelEnd = Math.max(0, t)
    const sample = sampleTrajectory(model.trajectory, fuelEnd)

    // Progress polyline follows the simulated wall clock (whole seconds only).
    const tq = Math.floor(t)
    if (tq !== lastProgressT) {
      lastProgressT = tq
      const pts: Cartesian3[] = []
      if (tq >= 0) {
        for (const item of model.trajectory) {
          if (item.t < 0) continue
          if (item.t > tq) break
          pts.push(new Cartesian3(item.xKm * 1000, item.yKm * 1000, item.zKm * 1000))
        }
      }
      if (pts.length > 1) {
        progressEntity.polyline!.positions = new ConstantProperty(pts)
        progressEntity.show = state.layers.trajectory
      } else {
        progressEntity.show = false
      }
    }

    // Active ground-to-vehicle links.
    const index = Math.round(t) - T_MIN
    for (const beam of beamEntities) {
      const samples = model.links[beam.station.id]
      const link = index >= 0 && index < samples.length ? samples[index] : undefined
      const active = Boolean(link?.active) && state.layers.links && (variant !== 'replay' || distanceM >= EARTH_OVERLAYS_MIN_DISTANCE_M)
      beam.entity.show = active
      if (active) {
        const observer = Cartesian3.fromDegrees(beam.station.lonDeg, beam.station.latDeg, beam.station.heightM)
        const target = new Cartesian3(sample.xKm * 1000, sample.yKm * 1000, sample.zKm * 1000)
        beam.entity.polyline!.positions = new ConstantProperty([observer, target])
      }
    }

    if (!vehicleBillboard) return

    const vehiclePos = toCartesian(frame.center)
    vehicleBillboard.position = new ConstantPositionProperty(vehiclePos)
    const near = distanceM < MARKER_FADE_END_M

    if (variant === 'mini') {
      vehicleBillboard.show = true
      if (vehicleBillboard.billboard) {
        vehicleBillboard.billboard.width = new ConstantProperty(32)
        vehicleBillboard.billboard.height = new ConstantProperty(32)
      }
    } else {
      const markerVisible = distanceM >= MARKER_FADE_START_M
      vehicleBillboard.show = markerVisible
      if (vehicleBillboard.billboard) {
        const fade = clamp((distanceM - MARKER_FADE_START_M) / (MARKER_FADE_END_M - MARKER_FADE_START_M), 0, 1)
        vehicleBillboard.billboard.width = new ConstantProperty(18 + 20 * fade)
        vehicleBillboard.billboard.height = new ConstantProperty(18 + 20 * fade)
        vehicleBillboard.billboard.color = new ConstantProperty(
          Color.fromAlpha(Color.WHITE, 0.35 + 0.65 * fade),
        )
      }
    }

    if (variant !== 'replay' || !parts.length) return

    // True-scale vehicle assembly anchored to the WGS84 ECEF trajectory frame.
    const { east, north, upGeodetic } = frame
    const tangentEnu = new Cartesian3(
      dot(frame.tangent, east),
      dot(frame.tangent, north),
      dot(frame.tangent, upGeodetic),
    )
    Cartesian3.normalize(tangentEnu, tangentEnu)
    const enuQuat = Quaternion.fromRotationMatrix(
      Matrix4.getMatrix3(Transforms.eastNorthUpToFixedFrame(vehiclePos), new Matrix3()),
    )
    const axis = Cartesian3.cross(Cartesian3.UNIT_Z, tangentEnu, new Cartesian3())
    const angle = Math.acos(clamp(tangentEnu.z, -1, 1))
    let localQuat = Quaternion.IDENTITY
    if (Cartesian3.magnitude(axis) > 1e-8) {
      Cartesian3.normalize(axis, axis)
      localQuat = Quaternion.fromAxisAngle(axis, angle)
    } else if (tangentEnu.z < 0) {
      localQuat = Quaternion.fromAxisAngle(Cartesian3.UNIT_X, Math.PI)
    }
    const orientation = Quaternion.multiply(enuQuat, localQuat, new Quaternion())
    const visible = near

    const setPart = (part: RocketPart | undefined, show: boolean): void => {
      if (!part) return
      const { entity, offsetM } = part
      entity.show = visible && show
      part.orientation = orientation
      part.position = new Cartesian3(
        (frame.baseVisual.x + frame.tangent.x * (offsetM / 1000)) * 1000,
        (frame.baseVisual.y + frame.tangent.y * (offsetM / 1000)) * 1000,
        (frame.baseVisual.z + frame.tangent.z * (offsetM / 1000)) * 1000,
      )
    }

    // The cylinder assembly was created in a fixed order; look parts up by id
    // so the visibility rules below stay readable and explicit.
    const part = (suffix: string) => parts.find((item) => item.entity.id === `vehicle:${suffix}`)
    const inFlight = t >= -2.4
    const active = inFlight && sample.thrustKN > 0
    setPart(part('stage1'), t < sepT)
    setPart(part('stage1-band'), t < sepT)
    setPart(part('interstage'), t < sepT)
    setPart(part('stage2'), true)
    setPart(part('fairing'), t < fairingT)
    setPart(part('nose'), t < fairingT)

    if (plumeEntity && plumeSlot) {
      plumeEntity.show = visible && active && t < 780
      if (plumeEntity.show) {
        // First-stage engines sit at the vehicle base; after staging the
        // active engines belong to stage 2, 28.7 m further up the stack.
        const plumeOffset = (t >= sepT ? upperStageBaseM : 0) - 11
        plumeSlot.position = new Cartesian3(
          (frame.baseVisual.x + frame.tangent.x * (plumeOffset / 1000)) * 1000,
          (frame.baseVisual.y + frame.tangent.y * (plumeOffset / 1000)) * 1000,
          (frame.baseVisual.z + frame.tangent.z * (plumeOffset / 1000)) * 1000,
        )
        plumeSlot.orientation = orientation
      }
    }

    if (launchComplexEntity) {
      launchComplexEntity.show = distanceM < 600_000 && t < 120
    }
  }

  function applyCamera(state: ReturnType<typeof store.getState>): void {
    const distanceM = variant === 'mini' ? MINI_FOLLOW_DISTANCE_M : clampFollowDistance(state.zoomDistanceM)
    const yaw = variant === 'mini' ? 0 : state.cameraYaw
    const pitch = variant === 'mini' ? 0 : state.cameraPitch
    const pose = followCameraPose(model, state.t, distanceM, yaw, pitch)
    const key = `${pose.position.x.toFixed(9)}:${pose.position.y.toFixed(9)}:${pose.position.z.toFixed(9)}:${pose.up.x.toFixed(9)}:${pose.up.y.toFixed(9)}:${pose.up.z.toFixed(9)}`
    if (key === lastCameraKey) return
    lastCameraKey = key
    camera.setView({
      destination: toCartesian(pose.position),
      orientation: {
        direction: new Cartesian3(pose.direction.x, pose.direction.y, pose.direction.z),
        up: new Cartesian3(pose.up.x, pose.up.y, pose.up.z),
      },
    })
    const frustum = camera.frustum
    if (frustum instanceof PerspectiveFrustum) {
      frustum.fov = pose.fovRad
      frustum.near = pose.nearM
      frustum.far = pose.farM
    }
  }

  function onPreRender(): void {
    if (destroyed) return
    const state = store.getState()
    if (variant === 'replay' || variant === 'mini') applyCamera(state)
    if (variant === 'replay') {
      const inspect = state.zoomDistanceM < 700_000
      if (inspect !== inspectLighting) {
        inspectLighting = inspect
        scene.light = inspect ? headlight : sunLight
        scene.globe.enableLighting = !inspect
        if (options.nightLayer) options.nightLayer.show = !inspect
      }
      if (inspect) {
        const d = camera.direction
        headlight.direction = new Cartesian3(d.x, d.y, d.z)
      }
    }
    updateVisibility(state, layerState())
    updateDynamic(state.t, state)
  }

  const removePreRender = scene.preRender.addEventListener(onPreRender)

  // -------------------------------------------------------------------------
  // Interaction: picking stations / launch sites / risks on the globe
  // -------------------------------------------------------------------------
  const handler = new ScreenSpaceEventHandler(scene.canvas)
  handler.setInputAction((movement: { position: Cartesian2 }) => {
    // A trajectory / link line may sit directly over a site label. Drill
    // through the stack and act on the first meaningful entity instead of
    // requiring the billboard to be the topmost pick.
    const picks = scene.drillPick(movement.position, 12)
    let id: string | undefined
    for (const picked of picks) {
      const pickedId = picked?.id as { id?: unknown } | undefined
      const candidate = typeof pickedId?.id === 'string' ? pickedId.id : undefined
      if (
        candidate &&
        (candidate.startsWith('station:') ||
          candidate.startsWith('launch:') ||
          candidate.startsWith('risk:') ||
          candidate === 'vehicle')
      ) {
        id = candidate
        break
      }
    }
    if (!id) return
    const state = store.getState()
    if (id.startsWith('station:')) {
      const stationId = id.slice('station:'.length)
      if (model.stations.some((station) => station.id === stationId)) {
        state.selectStation(stationId)
        if (variant === 'overview') state.setShowStations(true)
      }
    } else if (id.startsWith('launch:')) {
      state.setSelectedSiteId(id.slice('launch:'.length))
    } else if (id.startsWith('risk:')) {
      const riskId = id.slice('risk:'.length)
      const risk = model.risks.find((item) => item.id === riskId)
      if (risk) {
        state.selectRisk(riskId)
        state.setAnalysisTab(risk.stationId ? 'link' : 'risk')
        state.setWorkspace('analysis')
      }
    } else if (id === 'vehicle' && variant === 'overview') {
      state.startReplay()
    }
  }, ScreenSpaceEventType.LEFT_CLICK)

  handler.setInputAction((movement: { endPosition: Cartesian2 }) => {
    const picked = scene.pick(movement.endPosition)
    scene.canvas.style.cursor = picked ? 'pointer' : ''
  }, ScreenSpaceEventType.MOUSE_MOVE)

  return {
    destroy() {
      destroyed = true
      removePreRender()
      handler.destroy()
    },
    getSnapshot() {
      return {
        variant,
        stations: stationEntities.size,
        launchSites: launchEntities.size,
        riskMarkers: riskMarkers.length,
        hasVehicleModel: parts.length > 0,
        vehicleMarkerShown: vehicleBillboard?.show === true,
        vehiclePartsShown: parts.filter((part) => part.entity.show === true).length,
        plumeShown: plumeEntity?.show === true,
        inspectionLighting: inspectLighting === true,
        nightLayerVisible: options.nightLayer?.show === true,
      }
    },
  }
}
