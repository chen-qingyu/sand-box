import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { useSimulationStore } from '../store/simulation'

const COMPLEX_URL = `${import.meta.env.BASE_URL}models/lc9/launch_complex.glb`

const ARM_NAMES = ['ArmUpper', 'ArmLower', 'ArmAux']

/**
 * Hand-built, reference-scaled LC-9 interpretation. It is a visual model, not
 * a survey mesh. Static geometry, swing arms and vehicles live in the same
 * local metre frame (Blender +Z up → three.js +Y up).
 */
export function LaunchComplex() {
  const { scene } = useGLTF(COMPLEX_URL)

  const arms = useMemo(() => {
    const found: THREE.Object3D[] = []
    scene.traverse((object) => {
      if (ARM_NAMES.includes(object.name)) found.push(object)
      const mesh = object as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const material of materials) {
          // Thin emissive lamps and glass should not turn into hard shadow
          // casters; they are small enough to omit from the shadow pass.
          if (material && 'transparent' in material && material.transparent) mesh.castShadow = false
        }
      }
    })
    return found
  }, [scene])

  useFrame(() => {
    const t = useSimulationStore.getState().t
    // Artistic service-arm swing: a few seconds before ignition, not a public
    // event and intentionally kept out of the mission timeline.
    const open = THREE.MathUtils.smoothstep(t, -6, -2.5)
    for (const arm of arms) {
      const sign = arm.name === 'ArmLower' ? -1 : 1
      arm.rotation.y = sign * open * 1.18
    }
  })

  return <primitive object={scene} dispose={null} />
}
