import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { MISSION_SITE } from '../data/catalog'
import { localBasis } from '../domain/geodesy'
import type { MissionModel } from '../domain/model'
import type { CameraPreset } from '../store/simulation'
import { useSimulationStore } from '../store/simulation'
import { rocketFrame, unitGeo } from './assets'

type SceneVariant = 'overview' | 'replay' | 'mini'

type Shot =
  | { kind: 'global'; centerOnRocket?: boolean; distance: number }
  | { kind: 'follow'; scale: number }
  | { kind: 'launch' }

interface CameraGoal {
  position: THREE.Vector3
  target: THREE.Vector3
  response: number
}

const GLOBAL_DISTANCE = 3.7

function autoShot(t: number): Shot {
  if (t < 0) return { kind: 'launch' }
  if (t < 25) return { kind: 'follow', scale: 1.85 }
  if (t < 135) return { kind: 'follow', scale: 2.3 }
  if (t < 225) return { kind: 'follow', scale: 1.85 }
  if (t < 340) return { kind: 'follow', scale: 2.3 }
  if (t < 742) return { kind: 'global', centerOnRocket: true, distance: GLOBAL_DISTANCE }
  return { kind: 'global', centerOnRocket: false, distance: GLOBAL_DISTANCE }
}

function presetShot(preset: CameraPreset, t: number): Shot | null {
  switch (preset) {
    case 'auto':
      return autoShot(t)
    case 'overview':
      return { kind: 'global', centerOnRocket: false, distance: GLOBAL_DISTANCE }
    case 'orbit':
      return { kind: 'global', centerOnRocket: true, distance: GLOBAL_DISTANCE }
    case 'launch':
      return { kind: 'launch' }
    case 'follow':
      return { kind: 'follow', scale: 2.05 }
    case 'free':
      return null
  }
}

function unitVectorFromDomain(v: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.y, v.z).normalize()
}

export function CameraRig({ variant, model }: { variant: SceneVariant; model: MissionModel }) {
  const camera = useThree((state) => state.camera)
  const controlsRef = useRef<any>(null)
  const initialized = useRef(false)
  const lastShotKey = useRef('')
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  )

  const site = useMemo(() => {
    const basis = localBasis(MISSION_SITE.latDeg, MISSION_SITE.lonDeg)
    const U = unitVectorFromDomain(basis.up)
    const N = unitVectorFromDomain(basis.north)
    const E = unitVectorFromDomain(basis.east)
    const az = (model.launchAzimuthDeg * Math.PI) / 180
    const horizontal = new THREE.Vector3()
      .addScaledVector(N, Math.cos(az))
      .addScaledVector(E, Math.sin(az))
      .normalize()
    const base = unitGeo(MISSION_SITE.latDeg, MISSION_SITE.lonDeg, 1)
    // Low-orbit vantage point: behind and to the side of the southward launch corridor.
    const launchPosition = base
      .clone()
      .addScaledVector(U, 0.26)
      .addScaledVector(horizontal, -0.46)
      .addScaledVector(E, 0.13)
    const launchTarget = base.clone().addScaledVector(U, 0.045)
    return { base, U, N, E, horizontal, launchPosition, launchTarget }
  }, [model.launchAzimuthDeg])

  const targetVec = useMemo(() => new THREE.Vector3(), [])

  useFrame((state, delta) => {
    const store = useSimulationStore.getState()
    const t = store.t
    const dt = Math.min(delta, 0.05)

    let shot: Shot | null
    if (variant === 'overview') {
      shot = { kind: 'global', centerOnRocket: false, distance: GLOBAL_DISTANCE }
    } else if (variant === 'mini') {
      shot = autoShot(t)
    } else {
      shot = presetShot(store.cameraPreset, t)
    }

    const controls = controlsRef.current
    if (!shot) {
      if (controls) controls.update()
      return
    }

    const frame = rocketFrame(model, t)
    const goal: CameraGoal = { position: new THREE.Vector3(), target: new THREE.Vector3(), response: 3.4 }

    if (shot.kind === 'global') {
      const elapsed = state.clock.elapsedTime
      const driftLon = reducedMotion ? 118 : 116 + Math.sin(elapsed * 0.035) * 5
      const direction = unitGeo(20, driftLon, 1)
      if (shot.centerOnRocket) {
        const dir = frame.center.clone().normalize()
        // A small side offset keeps the earth and trail in a pleasing three-quarter view.
        dir.addScaledVector(frame.side, 0.12).normalize()
        goal.position.copy(dir).multiplyScalar(shot.distance)
        goal.target.set(0, 0, 0)
        goal.response = 1.5
      } else if (variant === 'overview') {
        goal.position.copy(direction).multiplyScalar(shot.distance)
        goal.target.set(0, 0, 0)
        goal.response = 2.0
      } else {
        goal.position.copy(direction).multiplyScalar(shot.distance)
        goal.target.set(0, 0, 0)
        goal.response = 2.0
      }
    } else if (shot.kind === 'launch') {
      goal.position.copy(site.launchPosition)
      goal.target.copy(site.launchTarget)
      goal.response = 2.6
    } else {
      const s = shot.scale
      goal.position
        .copy(frame.center)
        .addScaledVector(frame.tangent, -0.115 * s)
        .addScaledVector(frame.side, 0.085 * s)
        .addScaledVector(frame.radial, 0.055 * s)
      // Never let a chase camera dip into the atmosphere shell (or below the
      // surface) when the vehicle is still climbing steeply. Raising it along
      // the local radial keeps the rocket framed while preserving the side offset.
      const minCameraRadius = 1.16
      const deficit = minCameraRadius - goal.position.length()
      if (deficit > 0) goal.position.addScaledVector(frame.radial, deficit + 0.01)
      goal.target.copy(frame.center)
      goal.response = 6.2
    }

    if (!initialized.current) {
      camera.position.copy(goal.position)
      targetVec.copy(goal.target)
      initialized.current = true
      if (controls) {
        controls.target.copy(goal.target)
        controls.update()
      }
    }

    const shotKey = shot.kind === 'follow' ? `follow-${shot.scale}` : shot.kind === 'global' ? `global-${shot.centerOnRocket ? 'rocket' : 'fixed'}` : shot.kind
    if (lastShotKey.current && lastShotKey.current !== shotKey && variant === 'replay') {
      // A cut between shots is eased slightly faster than the normal follow lag, but stays smooth.
      goal.response = Math.max(goal.response, shot.kind === 'global' ? 1.8 : 2.8)
    }
    lastShotKey.current = shotKey

    const k = reducedMotion ? 1 : 1 - Math.exp(-goal.response * dt)
    camera.position.lerp(goal.position, k)
    targetVec.lerp(goal.target, k)

    if (controls) {
      controls.target.copy(targetVec)
      controls.update()
    } else {
      camera.lookAt(targetVec)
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
      onStart={() => {
        if (useSimulationStore.getState().cameraPreset !== 'free') {
          useSimulationStore.setState({ cameraPreset: 'free' })
        }
      }}
    />
  )
}
