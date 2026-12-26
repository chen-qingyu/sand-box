import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import {
  globeStageOpacity,
  markerOpacityForDistance,
  nearStageOpacity,
  STAGE_CROSSFADE_START_M,
  usesSpaceEnvironment,
} from './adaptiveCamera'
import { launchLocalDirection } from './launchFrame'
import { ChaseCameraRig, GlobeFollowCameraRig } from './CameraRig'
import { Earth, StarField } from './Earth'
import { LaunchPadStage } from './LaunchSiteScene'
import { Rocket } from './Rocket'
import { RocketBeacon } from './RocketBeacon'
import { StationBeams, StationMarkers, RiskMarkers } from './Stations'
import { TrajectoryLines } from './Trajectory'

function StageEffects({ strength }: { strength: number }) {
  return (
    <EffectComposer multisampling={4}>
      <Bloom
        mipmapBlur
        intensity={strength}
        luminanceThreshold={0.58}
        luminanceSmoothing={0.28}
        radius={0.72}
      />
      <Vignette offset={0.22} darkness={0.52} eskil={false} />
    </EffectComposer>
  )
}

/**
 * Floating-origin close-up for the high-altitude part of the near LOD. The
 * vehicle stays at the origin using its real flight attitude; only stars and
 * the vehicle itself are local, so no fake Earth-scale rocket is introduced.
 */
function SpaceChaseStage({ model }: { model: MissionModel }) {
  const sun = useMemo(
    () => launchLocalDirection(model.sunDir.x, model.sunDir.y, model.sunDir.z),
    [model],
  )
  return (
    <>
      <ambientLight intensity={0.42} color="#c7d6f4" />
      <hemisphereLight args={['#7daeef', '#0a0c14', 0.4]} />
      <directionalLight position={[sun.x * 500, sun.y * 500, sun.z * 500]} intensity={3.3} color="#fff1dc" />
      <directionalLight position={[-sun.x * 300, -sun.y * 200, -sun.z * 300]} intensity={0.75} color="#7fb3ff" />
      <StarField radius={2_000_000} size={1833} />
      <Rocket model={model} stage="chase" />
      <ChaseCameraRig model={model} />
      <StageEffects strength={0.64} />
    </>
  )
}

function NearStageContent({ model }: { model: MissionModel }) {
  // Only re-render at the altitude boundary, not on every clock tick.
  const inSpace = useSimulationStore((state) => usesSpaceEnvironment(model, state.t))
  return inSpace ? <SpaceChaseStage model={model} /> : <LaunchPadStage model={model} />
}

function GlobeStageContent({ model }: { model: MissionModel }) {
  const sunDir = useMemo(
    () => new THREE.Vector3(model.sunDir.x, model.sunDir.y, model.sunDir.z).normalize(),
    [model],
  )
  return (
    <>
      <ambientLight intensity={0.62} color="#dfe9ff" />
      <directionalLight position={sunDir.clone().multiplyScalar(12).toArray()} intensity={3.0} color="#fff1dc" />
      <hemisphereLight args={['#79adff', '#111018', 0.38]} />
      <Earth sunDir={sunDir} />
      <StarField />
      <TrajectoryLines model={model} variant="replay" />
      <StationMarkers variant="replay" />
      <StationBeams model={model} variant="replay" />
      <RiskMarkers model={model} variant="replay" />
      <RocketBeacon model={model} />
      <GlobeFollowCameraRig model={model} />
      <StageEffects strength={0.64} />
    </>
  )
}

function StageCanvas({ children, active, label }: { children: ReactNode; active: boolean; label?: string }) {
  return (
    <Canvas
      shadows
      frameloop={active ? 'always' : 'never'}
      dpr={[1, 2]}
      camera={{ fov: 36, near: 0.3, far: 20_000_000, position: [70, 40, 90] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.04
        gl.outputColorSpace = THREE.SRGBColorSpace
      }}
      aria-label={label}
    >
      <Suspense fallback={null}>{children}</Suspense>
    </Canvas>
  )
}

/**
 * Replay's single adaptive camera: both render levels are driven by the same
 * zoom distance. The canvas layers only cross-dissolve for visual continuity.
 */
export function ReplayAdaptiveScene({ model }: { model: MissionModel }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const zoomDistanceM = useSimulationStore((state) => state.zoomDistanceM)
  const nearOpacity = nearStageOpacity(zoomDistanceM)
  const globeOpacity = globeStageOpacity(zoomDistanceM)
  const markerOpacity = markerOpacityForDistance(zoomDistanceM) * nearOpacity
  const [globeMounted, setGlobeMounted] = useState(zoomDistanceM > STAGE_CROSSFADE_START_M)

  useEffect(() => {
    if (zoomDistanceM > STAGE_CROSSFADE_START_M) setGlobeMounted(true)
  }, [zoomDistanceM])

  useEffect(() => {
    const element = rootRef.current
    if (!element) return
    let dragging = false
    let pointerId = -1
    let lastX = 0
    let lastY = 0

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1
      // One classic wheel notch (~100px) is about a 1.12x step; trackpads send
      // many small deltas and therefore glide through the zoom range.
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
      element.setPointerCapture(event.pointerId)
      element.classList.add('is-orbiting')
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
      element.classList.remove('is-orbiting')
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', endDrag)
    element.addEventListener('pointercancel', endDrag)
    return () => {
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', endDrag)
      element.removeEventListener('pointercancel', endDrag)
      element.classList.remove('is-orbiting')
    }
  }, [])

  return (
    <div ref={rootRef} className="globe-canvas globe-canvas--replay adaptive-stage" data-zoom={Math.round(zoomDistanceM)}>
      {/* The near canvas stays mounted after its first frame so zooming back
          from the globe never has to reload the launch-complex GLB/textures. */}
      <div className="adaptive-layer adaptive-layer--near" style={{ opacity: nearOpacity }} aria-hidden={nearOpacity === 0}>
        <StageCanvas active={nearOpacity > 0}>
          <NearStageContent model={model} />
        </StageCanvas>
      </div>
      {globeMounted && (
        <div className="adaptive-layer adaptive-layer--globe" style={{ opacity: globeOpacity }} aria-hidden={globeOpacity === 0}>
          <StageCanvas active={globeOpacity > 0} label="三维场景：火箭自适应跟随与地球轨道图">
            <GlobeStageContent model={model} />
          </StageCanvas>
        </div>
      )}
      <div
        className="rocket-screen-marker"
        style={{ opacity: markerOpacity }}
        aria-hidden="true"
      >
        <span className="rocket-screen-marker__ring" />
        <span className="rocket-screen-marker__core" />
      </div>
    </div>
  )
}
