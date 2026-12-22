import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sampleTrajectory } from '../domain/flight'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { ROCKET_SCALE, rocketFrame } from './assets'

const Y_AXIS = new THREE.Vector3(0, 1, 0)

/**
 * A procedural, deliberately stylised LM-2D: two core stages, an interstage,
 * a payload adapter, a two-part-looking fairing silhouette, engine bells and
 * a glow plume. Dimensions are exaggerated against the earth on purpose.
 *
 * Coordinates: local +Y is the flight direction, local origin sits at the base
 * of the first stage. Total height 0.028 earth radii in scene units.
 */
export function Rocket({ model }: { model: MissionModel }) {
  const group = useRef<THREE.Group>(null)
  const stage1 = useRef<THREE.Group>(null)
  const stage2 = useRef<THREE.Group>(null)
  const fairing = useRef<THREE.Group>(null)
  const payload = useRef<THREE.Group>(null)
  const plume = useRef<THREE.Group>(null)
  const plumeOuter = useRef<THREE.MeshBasicMaterial>(null)
  const plumeInner = useRef<THREE.MeshBasicMaterial>(null)

  const times = useMemo(() => {
    const sep = model.events.find((e) => e.id === 'stage-sep')?.tSec ?? 156.659
    const fairing = model.events.find((e) => e.id === 'fairing')?.tSec ?? 195.659
    const cutoff = model.events.find((e) => e.id === 'vernier-cutoff')?.tSec ?? 747.7
    const release = model.events.find((e) => e.id === 'payload-sep')?.tSec ?? 779.7
    return { sep, fairing, cutoff, release }
  }, [model])

  const mats = useMemo(
    () => ({
      hull: new THREE.MeshStandardMaterial({ color: '#ddd8ca', roughness: 0.42, metalness: 0.32 }),
      hullShade: new THREE.MeshStandardMaterial({ color: '#9ba6ad', roughness: 0.48, metalness: 0.42 }),
      dark: new THREE.MeshStandardMaterial({ color: '#262f38', roughness: 0.55, metalness: 0.5 }),
      orange: new THREE.MeshStandardMaterial({ color: '#ff8a3d', roughness: 0.5, metalness: 0.25 }),
      gold: new THREE.MeshStandardMaterial({ color: '#caa25e', roughness: 0.35, metalness: 0.62 }),
    }),
    [],
  )

  const up = useMemo(() => new THREE.Vector3(), [])

  useFrame((state, _delta) => {
    const g = group.current
    if (!g) return
    const t = useSimulationStore.getState().t
    const frame = rocketFrame(model, t)
    g.position.copy(frame.base)
    g.scale.setScalar(ROCKET_SCALE)
    g.quaternion.setFromUnitVectors(Y_AXIS, frame.tangent)
    up.copy(frame.tangent)

    const sample = sampleTrajectory(model.trajectory, Math.max(0, t))
    const stage = sample.stage
    if (stage1.current) stage1.current.visible = t < times.sep
    // The upper stage hull is part of the stack from liftoff: only the first
    // stage drops away at staging. (The interstage/engine bell are deliberately
    // hidden inside the first-stage silhouette before that point.)
    if (stage2.current) stage2.current.visible = t < times.release
    if (fairing.current) fairing.current.visible = t < times.fairing
    if (payload.current) payload.current.visible = t >= times.release

    if (plume.current) {
      const burning = sample.thrustKN > 0 && t >= 0
      plume.current.visible = burning
      if (burning) {
        const stage1Burn = stage === 'stage1'
        // The plume root sits at the active engine plane.
        plume.current.position.y = stage1Burn ? 0.0002 : 0.0115
        const flicker = 0.9 + 0.1 * Math.sin(state.clock.elapsedTime * 46.0) + 0.05 * Math.sin(state.clock.elapsedTime * 71.3)
        if (stage1Burn) {
          plume.current.scale.set(flicker, 1.08 + 0.15 * Math.sin(state.clock.elapsedTime * 59), flicker)
        } else {
          // Vacuum expansion: wider and a little longer, much paler.
          plume.current.scale.set(1.65 * flicker, 1.25 + 0.1 * Math.sin(state.clock.elapsedTime * 38), 1.65 * flicker)
        }
        if (plumeOuter.current) plumeOuter.current.color.set(stage1Burn ? '#ff7b32' : '#79b6ff')
        if (plumeInner.current) plumeInner.current.color.set(stage1Burn ? '#fff0b4' : '#dceeff')
      }
    }
  })

  return (
    <group ref={group}>
      {/* first stage: hull, engine skirt and four visible bells */}
      <group ref={stage1}>
        <mesh position={[0, 0.006, 0]} material={mats.hull}>
          <cylinderGeometry args={[0.0013, 0.0013, 0.012, 28]} />
        </mesh>
        <mesh position={[0, 0.0110, 0]} material={mats.hullShade}>
          <cylinderGeometry args={[0.00135, 0.00135, 0.0009, 28]} />
        </mesh>
        <mesh position={[0, 0.01093, 0]} material={mats.orange}>
          <cylinderGeometry args={[0.00137, 0.00137, 0.00016, 28]} />
        </mesh>
        {[
          [0.00062, 0.00062],
          [-0.00062, 0.00062],
          [0.00062, -0.00062],
          [-0.00062, -0.00062],
        ].map(([x, z], index) => (
          <mesh key={index} position={[x, -0.00055, z]} material={mats.dark}>
            <cylinderGeometry args={[0.00022, 0.00044, 0.0014, 14, 1, true]} />
          </mesh>
        ))}
      </group>

      {/* second stage */}
      <group ref={stage2}>
        <mesh position={[0, 0.016, 0]} material={mats.hull}>
          <cylinderGeometry args={[0.0013, 0.0013, 0.0066, 28]} />
        </mesh>
        <mesh position={[0, 0.01235, 0]} material={mats.dark}>
          <cylinderGeometry args={[0.00138, 0.00138, 0.0007, 28]} />
        </mesh>
        <mesh position={[0, 0.0123, 0]} material={mats.dark}>
          <cylinderGeometry args={[0.0003, 0.00056, 0.0011, 18, 1, true]} />
        </mesh>
        <mesh position={[0, 0.01885, 0]} material={mats.orange}>
          <cylinderGeometry args={[0.00132, 0.00132, 0.00014, 28]} />
        </mesh>
      </group>

      <group ref={fairing}>
        <mesh position={[0, 0.0208, 0]} material={mats.hull}>
          <cylinderGeometry args={[0.00166, 0.00166, 0.0031, 28]} />
        </mesh>
        <mesh position={[0, 0.02525, 0]} material={mats.hull}>
          <coneGeometry args={[0.00166, 0.0059, 28]} />
        </mesh>
        <mesh position={[0, 0.0218, 0]} material={mats.hullShade}>
          <cylinderGeometry args={[0.00168, 0.00168, 0.00012, 28]} />
        </mesh>
      </group>

      {/* simplified spacecraft visible after payload separation */}
      <group ref={payload} visible={false}>
        <mesh position={[0, 0.022, 0]} material={mats.gold}>
          <boxGeometry args={[0.00135, 0.0019, 0.00135]} />
        </mesh>
        <mesh position={[0.00145, 0.022, 0]} material={mats.dark}>
          <boxGeometry args={[0.0013, 0.0009, 0.0009]} />
        </mesh>
        <mesh position={[-0.00145, 0.022, 0]} material={mats.dark}>
          <boxGeometry args={[0.0013, 0.0009, 0.0009]} />
        </mesh>
      </group>

      {/* exhaust plume: additive shells, warm and wide for stage 1, blue and pale in vacuum */}
      <group ref={plume} visible={false}>
        <mesh position={[0, -0.0031, 0]}>
          <cylinderGeometry args={[0.00052, 0.0018, 0.0062, 24, 1, true]} />
          <meshBasicMaterial
            ref={plumeOuter}
            color="#ff7b32"
            transparent
            opacity={0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, -0.0022, 0]}>
          <cylinderGeometry args={[0.00026, 0.00088, 0.0042, 20, 1, true]} />
          <meshBasicMaterial
            ref={plumeInner}
            color="#fff0b4"
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, -0.0002, 0]}>
          <sphereGeometry args={[0.00047, 16, 16]} />
          <meshBasicMaterial
            color="#fff6cf"
            transparent
            opacity={0.96}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  )
}
