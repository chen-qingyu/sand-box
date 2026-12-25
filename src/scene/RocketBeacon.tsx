import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { rocketFrame } from './assets'

function makeBeaconTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  const halo = ctx.createRadialGradient(c, c, 0, c, c, c)
  halo.addColorStop(0, 'rgba(255,250,236,1)')
  halo.addColorStop(0.18, 'rgba(255,210,150,0.98)')
  halo.addColorStop(0.42, 'rgba(255,137,64,0.48)')
  halo.addColorStop(0.72, 'rgba(255,109,38,0.12)')
  halo.addColorStop(1, 'rgba(255,109,38,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = 'rgba(255,221,184,0.92)'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.arc(c, c, 39, 0, Math.PI * 2)
  ctx.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * In the orbital map the LM-2D is far below one pixel at true scale. Rather
 * than draw a giant toy rocket, show a screen-size-constant navigation marker
 * at its actual position. The numeric altitude/speed HUD remains the source
 * of truth for the vehicle's real scale.
 */
export function RocketBeacon({ model }: { model: MissionModel }) {
  const sprite = useRef<THREE.Sprite>(null)
  const texture = useMemo(makeBeaconTexture, [])

  useEffect(() => () => texture.dispose(), [texture])

  useFrame((state) => {
    const object = sprite.current
    if (!object) return
    const t = useSimulationStore.getState().t
    const frame = rocketFrame(model, t)
    // A tiny radial lift keeps the map marker clear of the earth depth buffer;
    // it is a symbol offset, not a claim about the vehicle's position.
    const rr = frame.base.clone().normalize()
    object.position.copy(frame.base).addScaledVector(rr, 0.0008)
    const perspective = state.camera as THREE.PerspectiveCamera
    const distance = state.camera.position.distanceTo(object.position)
    const worldPerPixel =
      (2 * distance * Math.tan(THREE.MathUtils.degToRad(perspective.fov * 0.5))) /
      Math.max(1, state.size.height)
    const pulse = 1 + 0.06 * Math.sin(state.clock.elapsedTime * 4.2)
    object.scale.setScalar(worldPerPixel * 30 * pulse)
  })

  return (
    <sprite ref={sprite} renderOrder={30} frustumCulled={false}>
      <spriteMaterial
        map={texture}
        transparent
        opacity={0.96}
        depthWrite={false}
        depthTest={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </sprite>
  )
}
