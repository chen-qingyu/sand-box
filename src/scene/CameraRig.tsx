import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { rocketFrame, unitGeo } from './assets'
import { rocketLocalPose } from './launchFrame'
import { ROCKET_HEIGHT_M } from './scales'

type SceneVariant = 'overview' | 'replay' | 'mini'

const GLOBAL_DISTANCE = 3.7
const UP = new THREE.Vector3(0, 1, 0)
const ORBIT_NEAR = 0.008
const ORBIT_FAR = 240
const ORBIT_FOV = 35
const PAD_NEAR = 0.4
const PAD_FAR = 30000
const PAD_FOV = 38
const INSPECT_NEAR = 0.3
const INSPECT_FAR = 1200
const INSPECT_FOV = 32

function useReducedMotion(): boolean {
  return useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  )
}

function setLens(camera: THREE.Camera, near: number, far: number, fov: number) {
  if (!(camera instanceof THREE.PerspectiveCamera)) return
  camera.up.copy(UP)
  camera.near = near
  camera.far = far
  camera.fov = fov
  camera.updateProjectionMatrix()
}

/**
 * Earth/orbit camera. It never tries to chase the vehicle mesh; the global
 * domain only has a screen-constant flight marker. The chase-like framing is
 * kept as a slowly moving direction aimed at the marker's limb of the globe.
 */
export function GlobalCameraRig({ variant, model }: { variant: SceneVariant; model: MissionModel }) {
  const camera = useThree((state) => state.camera)
  const controlsRef = useRef<any>(null)
  const initialized = useRef(false)
  const targetVec = useRef(new THREE.Vector3())
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    setLens(camera, ORBIT_NEAR, ORBIT_FAR, ORBIT_FOV)
    initialized.current = false
  }, [camera])

  useFrame((state, delta) => {
    const store = useSimulationStore.getState()
    const controls = controlsRef.current
    if (variant === 'replay' && store.cameraPreset === 'free') {
      controls?.update()
      return
    }

    const t = store.t
    const dt = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime
    const goalPosition = new THREE.Vector3()
    const goalTarget = new THREE.Vector3(0, 0, 0)
    const response = variant === 'overview' ? 2.0 : 1.6
    let centerOnRocket = false

    if (variant === 'overview') {
      centerOnRocket = false
    } else if (variant === 'mini') {
      centerOnRocket = t >= 0
    } else if (store.cameraPreset === 'auto') {
      centerOnRocket = t < 742
    }

    if (centerOnRocket) {
      const frame = rocketFrame(model, t)
      const dir = frame.center.clone().normalize()
      dir.addScaledVector(frame.side, 0.12).normalize()
      goalPosition.copy(dir).multiplyScalar(GLOBAL_DISTANCE)
    } else {
      const driftLon = reducedMotion ? 118 : 116 + Math.sin(elapsed * 0.035) * 5
      const direction = unitGeo(20, driftLon, 1)
      goalPosition.copy(direction).multiplyScalar(GLOBAL_DISTANCE)
    }

    if (!initialized.current) {
      camera.position.copy(goalPosition)
      targetVec.current.copy(goalTarget)
      initialized.current = true
      if (controls) {
        controls.target.copy(goalTarget)
        controls.update()
      }
    }

    const k = reducedMotion ? 1 : 1 - Math.exp(-response * dt)
    camera.position.lerp(goalPosition, k)
    targetVec.current.lerp(goalTarget, k)

    if (controls) {
      controls.target.copy(targetVec.current)
      controls.update()
    } else {
      camera.lookAt(targetVec.current)
    }
  })

  if (variant !== 'replay') return null

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableZoom
      enableRotate
      minDistance={0.06}
      maxDistance={9}
      dampingFactor={0.08}
      rotateSpeed={0.55}
      zoomSpeed={0.7}
      onStart={() => useSimulationStore.getState().enterFreeView('orbit')}
    />
  )
}

/**
 * Local metre-scale launch-pad camera. At T−10 the vehicle is 41 m tall and
 * the tower is about 80 m tall; the wide camera is ~175 m from the pad. At
 * T+0 it holds a low ground vantage and tilts up with the vehicle.
 */
export function PadCameraRig({ model }: { model: MissionModel }) {
  const camera = useThree((state) => state.camera)
  const controlsRef = useRef<any>(null)
  const initialized = useRef(false)
  const targetVec = useRef(new THREE.Vector3(0, 30, 0))
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    setLens(camera, PAD_NEAR, PAD_FAR, PAD_FOV)
    initialized.current = false
  }, [camera])

  useFrame((state, delta) => {
    const store = useSimulationStore.getState()
    const controls = controlsRef.current
    if (store.cameraPreset === 'free') {
      controls?.update()
      return
    }

    const t = store.t
    const pose = rocketLocalPose(model, t)
    const elapsed = state.clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    const goalTarget = new THREE.Vector3(
      pose.position.x,
      pose.center.y + 6,
      pose.position.z,
    )
    const drift = reducedMotion ? 0 : Math.sin(elapsed * 0.06) * 3.0
    const ascension = Math.max(0, Math.min(t, 10))
    const goalPosition = new THREE.Vector3(
      92 + drift,
      19 + ascension * 0.8,
      150 + drift * 0.35,
    )

    if (!initialized.current) {
      camera.position.copy(goalPosition)
      targetVec.current.copy(goalTarget)
      initialized.current = true
      if (controls) {
        controls.target.copy(goalTarget)
        controls.update()
      }
    }

    const response = t >= 0 ? 4.2 : 2.3
    const k = reducedMotion ? 1 : 1 - Math.exp(-response * dt)
    camera.position.lerp(goalPosition, k)
    targetVec.current.lerp(goalTarget, k)

    if (controls) {
      controls.target.copy(targetVec.current)
      controls.update()
    } else {
      camera.lookAt(targetVec.current)
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableZoom
      enableRotate
      minDistance={12}
      maxDistance={900}
      dampingFactor={0.08}
      rotateSpeed={0.5}
      zoomSpeed={0.7}
      onStart={() => useSimulationStore.getState().enterFreeView('pad')}
    />
  )
}

/**
 * Non-geographic vehicle inspection. The rocket keeps the same true 41.056 m
 * size as in the pad scene, but there is deliberately no Earth or launch site
 * behind it, so its scale can never be confused with a real aerial view.
 */
export function InspectCameraRig({ model: _model }: { model: MissionModel }) {
  const camera = useThree((state) => state.camera)
  const controlsRef = useRef<any>(null)
  const initialized = useRef(false)
  const targetVec = useRef(new THREE.Vector3(0, ROCKET_HEIGHT_M / 2, 0))
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    setLens(camera, INSPECT_NEAR, INSPECT_FAR, INSPECT_FOV)
    initialized.current = false
  }, [camera])

  useFrame((state, delta) => {
    const store = useSimulationStore.getState()
    const controls = controlsRef.current
    if (store.cameraPreset === 'free') {
      controls?.update()
      return
    }

    const dt = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime
    const angle = reducedMotion ? -0.58 : -0.58 + Math.sin(elapsed * 0.065) * 0.24
    const centerY = ROCKET_HEIGHT_M / 2 + 2
    const goalTarget = new THREE.Vector3(0, centerY, 0)
    const distance = 108
    const goalPosition = new THREE.Vector3(
      Math.sin(angle) * distance,
      centerY + 11,
      Math.cos(angle) * distance,
    )

    if (!initialized.current) {
      camera.position.copy(goalPosition)
      targetVec.current.copy(goalTarget)
      initialized.current = true
      if (controls) {
        controls.target.copy(goalTarget)
        controls.update()
      }
    }

    const k = reducedMotion ? 1 : 1 - Math.exp(-1.5 * dt)
    camera.position.lerp(goalPosition, k)
    targetVec.current.lerp(goalTarget, k)

    if (controls) {
      controls.target.copy(targetVec.current)
      controls.update()
    } else {
      camera.lookAt(targetVec.current)
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableZoom
      enableRotate
      minDistance={24}
      maxDistance={260}
      dampingFactor={0.08}
      rotateSpeed={0.55}
      zoomSpeed={0.7}
      onStart={() => useSimulationStore.getState().enterFreeView('inspect')}
    />
  )
}
