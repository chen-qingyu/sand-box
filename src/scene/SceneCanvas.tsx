import { Component, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import { getMissionModel } from '../domain/model'
import type { MissionModel } from '../domain/model'
import { resolveViewDomain, useSimulationStore, type ViewDomain } from '../store/simulation'
import { GlobalCameraRig } from './CameraRig'
import { Earth, StarField } from './Earth'
import { LaunchSiteStage } from './LaunchSiteScene'
import { RocketBeacon } from './RocketBeacon'
import { LaunchMarker, RiskMarkers, StationBeams, StationMarkers } from './Stations'
import { TrajectoryLines } from './Trajectory'
import './scene.css'

type SceneVariant = 'overview' | 'replay' | 'mini'

function supportsWebGL2(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const canvas = document.createElement('canvas')
    return !!window.WebGL2RenderingContext && !!canvas.getContext('webgl2')
  } catch {
    return false
  }
}

class GlobeErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.warn('Globe stage disabled after an error.', error)
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="globe-fallback" role="alert">
          <span className="eyebrow">WEBGL STAGE UNAVAILABLE</span>
          <p>三维地球暂时无法渲染（WebGL 初始化失败）。其余面板、曲线与数据仍可使用。</p>
        </div>
      )
    }
    return this.props.children
  }
}

function SceneContent({
  variant,
  model,
  domain,
}: {
  variant: SceneVariant
  model: MissionModel
  domain: ViewDomain
}) {
  const sunDir = useMemo(
    () => new THREE.Vector3(model.sunDir.x, model.sunDir.y, model.sunDir.z).normalize(),
    [model],
  )
  const sunLight = useMemo(() => sunDir.clone().multiplyScalar(12), [sunDir])

  const postFx =
    variant !== 'mini' ? (
      <EffectComposer multisampling={0}>
        <Bloom
          mipmapBlur
          intensity={variant === 'overview' ? 0.52 : 0.64}
          luminanceThreshold={0.58}
          luminanceSmoothing={0.28}
          radius={0.72}
        />
        <Vignette offset={0.22} darkness={0.52} eskil={false} />
      </EffectComposer>
    ) : null

  if (domain !== 'orbit') {
    return (
      <>
        <LaunchSiteStage model={model} domain={domain} />
        {postFx}
        <ContextWatcher />
      </>
    )
  }

  return (
    <>
      <ambientLight intensity={0.62} color="#dfe9ff" />
      <directionalLight position={sunLight.toArray()} intensity={3.0} color="#fff1dc" />
      <hemisphereLight args={['#79adff', '#111018', 0.38]} />

      <Earth sunDir={sunDir} />
      <StarField />

      <TrajectoryLines model={model} variant={variant} />
      {variant === 'overview' && <LaunchMarker variant={variant} />}
      {variant !== 'overview' && (
        <>
          {variant === 'replay' && <StationMarkers variant={variant} />}
          <StationBeams model={model} variant={variant} />
          {variant === 'replay' && <RiskMarkers model={model} variant={variant} />}
          <RocketBeacon model={model} />
        </>
      )}

      <GlobalCameraRig variant={variant} model={model} />
      {postFx}
      <ContextWatcher />
    </>
  )
}

function ContextWatcher() {
  const gl = useThree((state) => state.gl)
  const [lost, setLost] = useState(false)
  useEffect(() => {
    const el = gl.domElement
    const onLost = (event: Event) => {
      event.preventDefault()
      setLost(true)
    }
    el.addEventListener('webglcontextlost', onLost)
    return () => el.removeEventListener('webglcontextlost', onLost)
  }, [gl])
  void lost
  return null
}

export function SceneCanvas({ variant }: { variant: SceneVariant }) {
  const missionId = useSimulationStore((s) => s.missionId)
  const model = getMissionModel(missionId)
  const [webglOk] = useState(supportsWebGL2)
  const domain: ViewDomain = useSimulationStore((s) =>
    variant === 'replay' ? resolveViewDomain(s.cameraPreset, s.t, s.viewDomain) : 'orbit',
  )

  if (!webglOk) {
    return (
      <div className="globe-fallback" role="alert">
        <span className="eyebrow">WEBGL 2 REQUIRED</span>
        <p>当前浏览器未启用 WebGL 2，三维地球无法显示。请换用较新的 Chrome / Edge，其余面板仍可使用。</p>
      </div>
    )
  }

  return (
    <div className={`globe-canvas globe-canvas--${variant}`}>
      <GlobeErrorBoundary>
        <Canvas
          shadows
          dpr={variant === 'mini' ? [1, 1.3] : [1, 2]}
          camera={{ fov: 35, near: 0.008, far: 240, position: [2.1, 1.35, 2.85] }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping
            gl.toneMappingExposure = 1.04
            gl.outputColorSpace = THREE.SRGBColorSpace
          }}
          aria-label="三维场景：太原 LC-9 发射场、长征二号丁与轨道图"
        >
          <Suspense fallback={null}>
            <SceneContent variant={variant} model={model} domain={domain} />
          </Suspense>
        </Canvas>
      </GlobeErrorBoundary>
    </div>
  )
}
