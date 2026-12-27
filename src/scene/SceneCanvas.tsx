import { Compass, MapPin, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Cartesian2,
  Cartesian3,
  CesiumWidget,
  Color,
  JulianDate,
  Math as CesiumMath,
  PerspectiveFrustum,
  SceneTransforms,
} from 'cesium'
import { LAUNCH_SITES } from '../data/catalog'
import { getMissionModel } from '../store/missionData'
import { useSimulationStore } from '../store/simulation'
import { createCesiumStage, type CesiumStageRuntime, type StageVariant } from './cesiumStage'
import { addOfflineImagery } from './imagery'
import { createOfflineTerrainProvider } from './terrain'
import './scene.css'

function supportsWebGL2(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const canvas = document.createElement('canvas')
    return !!window.WebGL2RenderingContext && !!canvas.getContext('webgl2')
  } catch {
    return false
  }
}

interface DevStageBridge {
  variant: StageVariant
  widget: CesiumWidget
  runtime: CesiumStageRuntime
  screenPointOfSite: (siteId: string) => { x: number; y: number } | null
  screenPointOfStation: (stationId: string) => { x: number; y: number } | null
  getSnapshot: () => Record<string, unknown>
}

type SandboxWindow = { __sandbox?: Record<string, unknown> }

function publishDevBridge(bridge: DevStageBridge): void {
  const sandbox = (window as unknown as SandboxWindow).__sandbox
  if (sandbox) sandbox.cesium = bridge
}

function withdrawDevBridge(runtime: CesiumStageRuntime): void {
  const sandbox = (window as unknown as SandboxWindow).__sandbox
  const bridge = sandbox?.cesium as DevStageBridge | undefined
  if (bridge?.runtime === runtime) sandbox!.cesium = undefined
}

function projectSite(widget: CesiumWidget, siteId: string): { x: number; y: number } | null {
  const site = LAUNCH_SITES.find((item) => item.id === siteId)
  if (!site) return null
  const position = Cartesian3.fromDegrees(site.lonDeg, site.latDeg, site.heightM)
  const windowPoint = SceneTransforms.worldToWindowCoordinates(
    widget.scene,
    position,
    new Cartesian2(),
  )
  if (!windowPoint) return null
  const rect = widget.scene.canvas.getBoundingClientRect()
  return { x: rect.left + windowPoint.x, y: rect.top + windowPoint.y }
}

/**
 * CesiumJS stage for every 3D surface in the product (overview, replay,
 * analysis mini stage). One widget per mounted stage; no Three.js fallback and
 * no spherical convenience coordinates. Real WGS84 ellipsoid + self-hosted
 * DEM and imagery only.
 */
export function SceneCanvas({ variant }: { variant: 'overview' | 'replay' | 'mini' }) {
  const missionId = useSimulationStore((s) => s.missionId)
  const selectedSiteId = useSimulationStore((s) => s.selectedSiteId)
  const setSelectedSiteId = useSimulationStore((s) => s.setSelectedSiteId)
  const startReplay = useSimulationStore((s) => s.startReplay)
  const model = getMissionModel(missionId)

  const rootRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const creditRef = useRef<HTMLDivElement>(null)
  const [webglOk] = useState(supportsWebGL2)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!webglOk) return
    const container = rootRef.current
    const host = hostRef.current
    if (!container || !host) return
    const rootEl: HTMLDivElement = container
    const hostEl: HTMLDivElement = host
    let cancelled = false
    let widget: CesiumWidget | undefined
    let runtime: CesiumStageRuntime | undefined
    const disposers: Array<() => void> = []

    setStatus('loading')
    setErrorMessage(null)

    async function start(): Promise<void> {
      try {
        const terrainProvider = await createOfflineTerrainProvider()
        if (cancelled) return
        widget = new CesiumWidget(hostEl, {
          baseLayer: false,
          terrainProvider,
          scene3DOnly: true,
          shouldAnimate: false,
          useBrowserRecommendedResolution: false,
          ...(creditRef.current ? { creditContainer: creditRef.current } : {}),
          showRenderLoopErrors: true,
        })
        if (cancelled) {
          widget.destroy()
          return
        }
        const scene = widget.scene
        scene.backgroundColor = Color.fromCssColorString('#02050b')
        scene.globe.baseColor = Color.fromCssColorString('#080f18')
        scene.globe.enableLighting = true
        scene.globe.dynamicAtmosphereLighting = true
        scene.globe.dynamicAtmosphereLightingFromSun = true
        scene.globe.maximumScreenSpaceError = 2.4
        scene.globe.tileCacheSize = 220
        scene.globe.depthTestAgainstTerrain = true
        scene.fog.enabled = true
        scene.msaaSamples = 4
        const nightLayer = addOfflineImagery(scene.globe)

        const controller = scene.screenSpaceCameraController
        if (variant === 'overview') {
          controller.enableInputs = true
          controller.minimumZoomDistance = 350
          controller.maximumZoomDistance = 65_000_000
          controller.enableCollisionDetection = true
        } else {
          controller.enableInputs = false
          // The follow camera owns its height precisely (down to 70 m from the
          // vehicle); Cesium's terrain collision pass would otherwise lift the
          // camera by ~50 m and break the 1:1 close-up framing.
          controller.enableCollisionDetection = false
        }

        const lift = JulianDate.fromIso8601(model.mission.liftoffUtc)
        widget.clock.currentTime = lift
        widget.clock.shouldAnimate = false

        if (variant === 'overview') {
          // Initial camera: East Asia, looking down from a slightly oblique
          // earth-fixed view. From here the user can drag / wheel / click.
          widget.camera.setView({
            destination: Cartesian3.fromDegrees(110.5, 27.5, 8_800_000),
            orientation: {
              heading: CesiumMath.toRadians(0),
              pitch: -CesiumMath.toRadians(88),
              roll: 0,
            },
          })
          if (widget.camera.frustum instanceof PerspectiveFrustum) {
            widget.camera.frustum.fov = CesiumMath.toRadians(44)
          }
        }

        runtime = createCesiumStage(widget, model, variant, { nightLayer })
        if (import.meta.env.DEV) {
          const bridge: DevStageBridge = {
            variant,
            widget,
            runtime,
            getSnapshot: () => {
              const state = useSimulationStore.getState()
              const snapshot = runtime?.getSnapshot() ?? {}
              const camera = widget?.camera.positionCartographic
              return {
                ...snapshot,
                missionId: model.mission.id,
                t: state.t,
                zoomDistanceM: state.zoomDistanceM,
                cameraHeightM: camera?.height ?? null,
                cameraLatDeg: camera ? CesiumMath.toDegrees(camera.latitude) : null,
                cameraLonDeg: camera ? CesiumMath.toDegrees(camera.longitude) : null,
                terrainProvider: widget?.scene.globe.terrainProvider?.constructor?.name ?? null,
                credits: widget?.scene.globe.terrainProvider?.credit?.html ?? null,
              }
            },
            screenPointOfSite: (siteId: string) => projectSite(widget!, siteId),
            screenPointOfStation: (stationId: string) => {
              const station = model.stations.find((item) => item.id === stationId)
              if (!station) return null
              const p = Cartesian3.fromDegrees(station.lonDeg, station.latDeg, station.heightM)
              const w = SceneTransforms.worldToWindowCoordinates(widget!.scene, p, new Cartesian2())
              if (!w) return null
              const rect = widget!.scene.canvas.getBoundingClientRect()
              return { x: rect.left + w.x, y: rect.top + w.y }
            },
          }
          publishDevBridge(bridge)
          disposeLater(() => withdrawDevBridge(runtime!))
        }

        if (variant === 'replay') {
          // Custom orbit / wheel controls write to the same store contract the
          // former stage used. Cesium's own camera controller is disabled so
          // there is only one camera authority.
          let dragging = false
          let pointerId = -1
          let lastX = 0
          let lastY = 0
          const onWheel = (event: WheelEvent) => {
            event.preventDefault()
            const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1
            useSimulationStore.getState().zoomBy(Math.exp(event.deltaY * line * 0.00115))
          }
          const onPointerDown = (event: PointerEvent) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return
            const target = event.target as HTMLElement | null
            if (target?.closest('button, a, input, [role="slider"]')) return
            dragging = true
            pointerId = event.pointerId
            lastX = event.clientX
            lastY = event.clientY
            rootEl.setPointerCapture(event.pointerId)
            rootEl.classList.add('is-orbiting')
          }
          const onPointerMove = (event: PointerEvent) => {
            if (!dragging || event.pointerId !== pointerId) return
            const dx = event.clientX - lastX
            const dy = event.clientY - lastY
            lastX = event.clientX
            lastY = event.clientY
            if (dx !== 0 || dy !== 0) useSimulationStore.getState().orbitBy(dx, dy)
          }
          const endDrag = (event: PointerEvent) => {
            if (event.pointerId !== pointerId) return
            dragging = false
            pointerId = -1
            rootEl.classList.remove('is-orbiting')
            if (rootEl.hasPointerCapture(event.pointerId)) rootEl.releasePointerCapture(event.pointerId)
          }
          rootEl.addEventListener('wheel', onWheel, { passive: false })
          rootEl.addEventListener('pointerdown', onPointerDown)
          rootEl.addEventListener('pointermove', onPointerMove)
          rootEl.addEventListener('pointerup', endDrag)
          rootEl.addEventListener('pointercancel', endDrag)
          disposers.push(() => {
            rootEl.removeEventListener('wheel', onWheel)
            rootEl.removeEventListener('pointerdown', onPointerDown)
            rootEl.removeEventListener('pointermove', onPointerMove)
            rootEl.removeEventListener('pointerup', endDrag)
            rootEl.removeEventListener('pointercancel', endDrag)
            rootEl.classList.remove('is-orbiting')
          })
        }

        if (!cancelled) {
          setStatus('ready')
        }
      } catch (error) {
        if (cancelled) return
        console.warn('Cesium stage failed to initialize', error)
        setErrorMessage(error instanceof Error ? error.message : '未知错误')
        setStatus('error')
      }
    }

    function disposeLater(fn: () => void): void {
      disposers.push(fn)
    }

    void start()

    return () => {
      cancelled = true
      for (const dispose of disposers.splice(0).reverse()) {
        try {
          dispose()
        } catch {
          // A destroyed widget can already have released its DOM listeners.
        }
      }
      runtime?.destroy()
      runtime = undefined
      try {
        widget?.destroy()
      } catch {
        // Ignore teardown races while a workspace is changing.
      }
      widget = undefined
    }
    // `model` is derived synchronously from missionId via the loaded API document.
  }, [missionId, variant, webglOk])

  const selectedSite = useMemo(
    () => (selectedSiteId ? LAUNCH_SITES.find((site) => site.id === selectedSiteId) : undefined),
    [selectedSiteId],
  )

  if (!webglOk) {
    return (
      <div className="globe-fallback" role="alert">
        <span className="eyebrow">WEBGL 2 REQUIRED</span>
        <p>当前浏览器未启用 WebGL 2，无法初始化 WGS84 三维地球。其余分析面板仍可使用。</p>
      </div>
    )
  }

  return (
    <div
      ref={rootRef}
      className={`globe-canvas globe-canvas--${variant} cesium-stage${variant === 'replay' ? ' adaptive-stage' : ''}`}
      data-testid="cesium-stage"
      data-variant={variant}
      data-stage-status={status}
      data-zoom={Math.round(useSimulationStore.getState().zoomDistanceM)}
    >
      <div ref={hostRef} className="cesium-host" />
      <div ref={creditRef} className="cesium-credits-sink" />

      {status === 'loading' && (
        <div className="geo-loading" role="status" aria-live="polite">
          <span className="eyebrow">WGS84 · CESIUM</span>
          <p>正在装配椭球地球、真实地形与站点…</p>
        </div>
      )}
      {status === 'error' && (
        <div className="globe-fallback" role="alert">
          <span className="eyebrow">GEOSPATIAL STAGE UNAVAILABLE</span>
          <p>WGS84 地球初始化失败：{errorMessage ?? '未知错误'}。其余面板仍可使用。</p>
        </div>
      )}

      {selectedSite && variant !== 'mini' && (
        <div className="geo-site-card" role="status" aria-live="polite">
          <div className="geo-site-card-head">
            <span className="eyebrow">WGS84 SITE · 场址</span>
            <button
              className="geo-site-card-close"
              aria-label="关闭场址卡片"
              onClick={() => setSelectedSiteId(null)}
            >
              <X size={14} />
            </button>
          </div>
          <strong className="geo-site-card-name">{selectedSite.name}</strong>
          <div className="geo-site-card-grid mono">
            <span>
              <MapPin size={11} /> {selectedSite.latDeg.toFixed(6)}°N
            </span>
            <span>{selectedSite.lonDeg.toFixed(6)}°E</span>
            <span>椭球高 {selectedSite.heightM} m</span>
            <span>{selectedSite.code}</span>
          </div>
          <p className="geo-site-card-note">{selectedSite.note}</p>
          <div className="geo-site-card-foot">
            <span className="mono">WGS84 · ECEF → ENU</span>
            {selectedSite.id === model.launchSite.id && variant === 'overview' && (
              <button
                className="btn btn--ghost btn--small"
                onClick={() => {
                  setSelectedSiteId(null)
                  startReplay()
                }}
              >
                <Compass size={12} /> 进入任务推演
              </button>
            )}
          </div>
        </div>
      )}

      {variant !== 'mini' && (
        <div className="geo-attribution mono">
          WGS84 · CesiumJS · DEM: AWS Terrain Tiles · Imagery: NASA GIBS / Solar System Scope
        </div>
      )}
    </div>
  )
}
