import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { rocketFrame, unitGeo } from './assets'
import {
  adaptiveCameraDirection,
  adaptiveCameraDirectionLocal,
  EARTH_RADIUS_M,
  globeStageLens,
  nearStageLens,
  usesSpaceEnvironment,
  type FollowLens,
} from './adaptiveCamera'
import { rocketLocalPose } from './launchFrame'
import { ROCKET_HEIGHT_M } from './scales'

const UP = new THREE.Vector3(0, 1, 0)
/**
 * The overview/analysis camera never gets closer than the Earth's limb. A
 * generous near plane (instead of 0.008) keeps depth precision high enough
 * that the cloud shell cannot z-fight with the surface on smaller GPUs.
 */
const ORBIT_NEAR = 0.5
const ORBIT_FAR = 240
const ORBIT_FOV = 35
const GLOBAL_DISTANCE = 3.7

function useReducedMotion(): boolean {
  return useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  )
}

function setLens(camera: THREE.Camera, near: number, far: number, fov: number): void {
  if (!(camera instanceof THREE.PerspectiveCamera)) return
  if (camera.near === near && camera.far === far && camera.fov === fov) return
  camera.near = near
  camera.far = far
  camera.fov = fov
  camera.updateProjectionMatrix()
}

function lensFor(camera: THREE.PerspectiveCamera, lens: FollowLens): void {
  setLens(camera, lens.near, lens.far, lens.fov)
}

/**
 * Overview / analysis mini globe. Replay no longer uses this rig: its camera is
 * the single adaptive follow camera below.
 */
export function GlobalCameraRig({
  variant,
  model,
}: {
  variant: 'overview' | 'mini'
  model: MissionModel
}) {
  const camera = useThree((state) => state.camera)
  const targetVec = useRef(new THREE.Vector3())
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    setLens(camera, ORBIT_NEAR, ORBIT_FAR, ORBIT_FOV)
  }, [camera])

  useFrame((state, delta) => {
    const store = useSimulationStore.getState()
    const t = store.t
    const dt = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime
    const goalPosition = new THREE.Vector3()
    const goalTarget = new THREE.Vector3(0, 0, 0)
    const centerOnRocket = variant === 'mini' && t >= 0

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

    const response = variant === 'overview' ? 2.0 : 1.6
    const k = reducedMotion ? 1 : 1 - Math.exp(-response * dt)
    if (reducedMotion) camera.position.copy(goalPosition)
    else camera.position.lerp(goalPosition, k)
    targetVec.current.lerp(goalTarget, k)
    camera.up.copy(UP)
    camera.lookAt(targetVec.current)
  })

  return null
}

/**
 * Metre-scale half of the adaptive follow camera. It drives the local chase
 * world at every mission time; the target is always the vehicle centre.
 */
export function ChaseCameraRig({ model }: { model: MissionModel }) {
  const camera = useThree((state) => state.camera)

  useFrame(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const store = useSimulationStore.getState()
    const t = store.t
    const distanceM = store.zoomDistanceM
    lensFor(camera, nearStageLens(distanceM))

    const directionLocal = adaptiveCameraDirectionLocal(
      model,
      t,
      distanceM,
      store.cameraYaw,
      store.cameraPitch,
    )
    const pose = rocketLocalPose(model, t)
    const target = new THREE.Vector3()

    if (usesSpaceEnvironment(model, t)) {
      // Rocket is drawn at the origin in "chase" staging; its pose is still the
      // real flight attitude, so the camera tracks the same body frame.
      const tangent = UP.clone().applyQuaternion(pose.quaternion).normalize()
      target.copy(tangent).multiplyScalar(ROCKET_HEIGHT_M / 2)
    } else {
      target.copy(pose.center)
    }

    camera.position.copy(target).addScaledVector(directionLocal, distanceM)
    // At pad level a low orbit drag must never push the camera underground.
    if (!usesSpaceEnvironment(model, t) && camera.position.y < 4) camera.position.y = 4
    camera.up.copy(UP)
    camera.lookAt(target)
  })

  return null
}

/**
 * Earth-scale half of the same camera. Distance is the same metre value as the
 * chase stage, converted to Earth radii; the target stays on the rocket.
 */
export function GlobeFollowCameraRig({ model }: { model: MissionModel }) {
  const camera = useThree((state) => state.camera)

  useFrame(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const store = useSimulationStore.getState()
    const t = store.t
    const distanceM = store.zoomDistanceM
    const frame = rocketFrame(model, t)
    const direction = adaptiveCameraDirection(frame, distanceM, store.cameraYaw, store.cameraPitch)
    const distanceR = distanceM / EARTH_RADIUS_M
    camera.position.copy(frame.center).addScaledVector(direction, distanceR)
    // Numerical guard for extreme manual drags near the limb.
    const radius = camera.position.length()
    if (radius < 1.0005) camera.position.multiplyScalar(1.0005 / Math.max(radius, 1e-6))
    const altitudeR = Math.max(0.0002, camera.position.length() - 1)
    lensFor(camera, globeStageLens(distanceM, altitudeR))
    camera.up.copy(UP)
    camera.lookAt(frame.center)
  })

  return null
}
