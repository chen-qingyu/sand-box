import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { InspectCameraRig, PadCameraRig } from './CameraRig'
import { StarField } from './Earth'
import { LaunchComplex } from './LaunchComplex'
import { launchLocalDirection } from './launchFrame'
import { Rocket } from './Rocket'

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -0.2, 1.0);
    float up = smoothstep(0.0, 0.32, clamp(h, 0.0, 1.0));
    vec3 color = mix(uHorizonColor, uTopColor, up);
    color = mix(color * 0.62, color, smoothstep(-0.12, 0.015, h));
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    color += uSunColor * pow(sunDot, 1500.0) * 1.7;
    color += uSunColor * pow(sunDot, 26.0) * 0.10;
    float horizon = pow(1.0 - clamp(abs(h), 0.0, 1.0), 8.0);
    vec3 sunAzimuth = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
    vec3 dirAzimuth = normalize(vec3(dir.x, 0.0, dir.z));
    float azGlow = pow(max(dot(dirAzimuth, sunAzimuth), 0.0), 6.0);
    color += uSunColor * horizon * azGlow * 0.26;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const SMOKE_VERTEX = /* glsl */ `
  uniform float uViewportHeight;
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(320.0, aSize * uViewportHeight * 0.5 * projectionMatrix[1][1] / max(1.0, -mv.z));
    vAlpha = aAlpha;
    vColor = aColor;
  }
`

const SMOKE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float puff = texture2D(uMap, gl_PointCoord).a;
    float alpha = puff * vAlpha;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const SKY_DAY = {
  top: new THREE.Color('#2f69a8'),
  horizon: new THREE.Color('#c0d6e4'),
  sun: new THREE.Color('#fff2d2'),
  fog: new THREE.Color('#b2c1c6'),
  sunLight: new THREE.Color('#fff2dc'),
  ambient: new THREE.Color('#d4e1f1'),
  hemiSky: new THREE.Color('#a8c7e8'),
  hemiGround: new THREE.Color('#4a4034'),
}

const SKY_DUSK = {
  top: new THREE.Color('#0d1b32'),
  horizon: new THREE.Color('#c88862'),
  sun: new THREE.Color('#ffd0a0'),
  fog: new THREE.Color('#9c8778'),
  sunLight: new THREE.Color('#ffc792'),
  ambient: new THREE.Color('#7d8aa7'),
  hemiSky: new THREE.Color('#5d6d8a'),
  hemiGround: new THREE.Color('#2c241c'),
}

function makeGroundTexture(): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(size, size)
  let seed = 170311
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = (y * size + x) * 4
      const low = Math.sin((x / size) * Math.PI * 6) * Math.sin((y / size) * Math.PI * 8)
      const grain = rand() * 0.26 + rand() * 0.14 + low * 0.07
      image.data[index] = Math.round(118 + grain * 92)
      image.data[index + 1] = Math.round(112 + grain * 95)
      image.data[index + 2] = Math.round(90 + grain * 76)
      image.data[index + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  // A few larger dry/grass patches break up the per-pixel noise at a distance.
  for (let i = 0; i < 90; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 8 + rand() * 34
    ctx.fillStyle = i % 2 ? `rgba(71,78,54,${0.05 + rand() * 0.07})` : `rgba(158,137,102,${0.04 + rand() * 0.05})`
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * (0.4 + rand() * 0.8), rand() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(22, 22)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function makeTerrainGeometry(): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(12000, 12000, 96, 96)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    const r = Math.hypot(x, z)
    const rise = THREE.MathUtils.smoothstep(r, 900, 5400)
    const ridge =
      0.52 +
      0.25 * Math.sin(x * 0.00125 + 1.7 * Math.sin(z * 0.0008)) +
      0.16 * Math.sin(z * 0.0023 + x * 0.00045) +
      0.08 * Math.sin(x * 0.0061 + z * 0.0047)
    position.setY(i, rise * (55 + 120 * Math.max(0, ridge)) + rise * rise * 24)
    const tone = 0.82 + 0.12 * Math.sin(x * 0.002 + z * 0.003) + rise * 0.1
    c.setRGB(0.62 * tone, 0.65 * tone, 0.48 * tone)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function LocalSky({ sunDir, sunAltitudeDeg }: { sunDir: THREE.Vector3; sunAltitudeDeg: number }) {
  const palette = useMemo(() => {
    const day = THREE.MathUtils.smoothstep(sunAltitudeDeg, 5, 30)
    return {
      top: SKY_DUSK.top.clone().lerp(SKY_DAY.top, day),
      horizon: SKY_DUSK.horizon.clone().lerp(SKY_DAY.horizon, day),
      sun: SKY_DUSK.sun.clone().lerp(SKY_DAY.sun, day),
    }
  }, [sunAltitudeDeg])
  const uniforms = useMemo(
    () => ({
      uTopColor: { value: palette.top },
      uHorizonColor: { value: palette.horizon },
      uSunColor: { value: palette.sun },
      uSunDir: { value: sunDir },
    }),
    [palette, sunDir],
  )
  return (
    <mesh renderOrder={-10}>
      <sphereGeometry args={[14000, 48, 24]} />
      <shaderMaterial
        vertexShader={SKY_VERTEX}
        fragmentShader={SKY_FRAGMENT}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  )
}

function PadTerrain() {
  const geometry = useMemo(makeTerrainGeometry, [])
  const texture = useMemo(makeGroundTexture, [])
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial map={texture} vertexColors roughness={0.97} metalness={0} />
    </mesh>
  )
}

function makeSmokeTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  let seed = 778821
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 22; i++) {
    const x = size * (0.28 + rand() * 0.44)
    const y = size * (0.28 + rand() * 0.44)
    const radius = size * (0.12 + rand() * 0.17)
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, `rgba(255,255,255,${0.12 + rand() * 0.12})`)
    gradient.addColorStop(0.45, `rgba(255,255,255,${0.055 + rand() * 0.05})`)
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * Analytic flame-pad billow: every particle is a deterministic function of
 * mission time, so scrubbing the timeline backwards and forwards remains
 * consistent. This is an artistic launch effect, not a fluid simulation.
 */
function PadExhaust() {
  const count = 180
  const pointsRef = useRef<THREE.Points>(null)
  const materialRef = useRef<THREE.ShaderMaterial>(null)
  const map = useMemo(makeSmokeTexture, [])

  const state = useMemo(() => {
    let seed = 551937
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const positions = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const alphas = new Float32Array(count)
    const colors = new Float32Array(count * 3)
    const meta = new Array(count).fill(null).map(() => {
      const angle = rand() * Math.PI * 2
      const radial = 3.4 + rand() * 8.4
      const spawn = -0.35 + (rand() + rand()) * 4.8
      return {
        spawn,
        life: 4.6 + rand() * 4.6,
        x: Math.cos(angle) * (1.2 + rand() * 2.4),
        z: Math.sin(angle) * (1.2 + rand() * 2.4),
        y: 1.6 + rand() * 1.4,
        vx: Math.cos(angle) * radial + 1.8,
        vz: Math.sin(angle) * radial + 4.0,
        vy: 1.9 + rand() * 4.2,
        s0: 2.2 + rand() * 3.2,
        s1: 8.5 + rand() * 12.0,
        alpha: 0.15 + rand() * 0.17,
        tint: rand(),
        phase: rand() * Math.PI * 2,
      }
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    return { positions, sizes, alphas, colors, meta, geometry }
  }, [])

  const uniforms = useMemo(
    () => ({
      uMap: { value: map },
      uViewportHeight: { value: 800 },
    }),
    [map],
  )

  useFrame((frame) => {
    const t = useSimulationStore.getState().t
    const { positions, sizes, alphas, colors, meta, geometry } = state
    for (let i = 0; i < count; i++) {
      const p = meta[i]
      const age = t - p.spawn
      const index = i * 3
      if (age <= 0 || age >= p.life) {
        sizes[i] = 0
        alphas[i] = 0
        continue
      }
      const k = age / p.life
      const curve = 1 - Math.pow(1 - k, 2.2)
      const turbulence = Math.sin(age * 0.85 + p.phase) * (0.7 + age * 0.22)
      positions[index] = p.x + p.vx * curve * 0.55 + turbulence * 0.7
      positions[index + 1] = p.y + p.vy * age + 0.36 * age * age
      positions[index + 2] = p.z + p.vz * curve * 0.55 + Math.sin(age * 0.57 + p.phase * 1.7) * age * 0.65
      sizes[i] = p.s0 + (p.s1 - p.s0) * Math.pow(k, 0.62)
      const fade = Math.min(1, age * 3.2) * Math.pow(1 - k, 1.65)
      alphas[i] = p.alpha * fade
      const warm = Math.exp(-age * 1.3)
      const gray = p.tint > 0.74 ? 0.42 : 0.64
      colors[index] = Math.min(1, gray + warm * 0.42)
      colors[index + 1] = Math.min(1, gray * 0.94 + warm * 0.24)
      colors[index + 2] = Math.min(1, gray * 0.87 + warm * 0.07)
    }
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.aSize.needsUpdate = true
    geometry.attributes.aAlpha.needsUpdate = true
    geometry.attributes.aColor.needsUpdate = true
    if (materialRef.current) {
      materialRef.current.uniforms.uViewportHeight.value = frame.size.height * frame.gl.getPixelRatio()
    }
  })

  return (
    <points ref={pointsRef} geometry={state.geometry} frustumCulled={false} renderOrder={6}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={SMOKE_VERTEX}
        fragmentShader={SMOKE_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        depthTest
        blending={THREE.NormalBlending}
      />
    </points>
  )
}

function PadStage({ model }: { model: MissionModel }) {
  const sunDir = useMemo(
    () => launchLocalDirection(model.sunDir.x, model.sunDir.y, model.sunDir.z),
    [model],
  )
  const sunAltitudeDeg = model.sunAltitudeAtSiteDeg
  const day = THREE.MathUtils.smoothstep(sunAltitudeDeg, 5, 30)
  const fog = SKY_DUSK.fog.clone().lerp(SKY_DAY.fog, day)
  const sunColor = SKY_DUSK.sunLight.clone().lerp(SKY_DAY.sunLight, day)
  const lightPosition: [number, number, number] = [
    sunDir.x * 520,
    Math.max(0.1, sunDir.y) * 520,
    sunDir.z * 520,
  ]

  return (
    <>
      <LocalSky sunDir={sunDir} sunAltitudeDeg={sunAltitudeDeg} />
      <fogExp2 attach="fog" args={[fog.getHex(), 0.00022]} />

      <ambientLight intensity={0.36 + day * 0.18} color={SKY_DUSK.ambient.clone().lerp(SKY_DAY.ambient, day)} />
      <hemisphereLight
        args={[
          SKY_DUSK.hemiSky.clone().lerp(SKY_DAY.hemiSky, day).getHex(),
          SKY_DUSK.hemiGround.clone().lerp(SKY_DAY.hemiGround, day).getHex(),
          0.62 + day * 0.15,
        ]}
      />
      <directionalLight
        position={lightPosition}
        intensity={2.9 + day * 0.5}
        color={sunColor}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-150}
        shadow-camera-right={150}
        shadow-camera-top={150}
        shadow-camera-bottom={-150}
        shadow-camera-near={10}
        shadow-camera-far={1100}
        shadow-bias={-0.00025}
        shadow-normalBias={0.08}
      />

      {[
        [31, 21, -37],
        [-38, 19, -35],
        [33, 19, 36],
        [-35, 21, 35],
      ].map(([x, y, z], index) => (
        <pointLight
          key={`flood-${index}`}
          position={[x, y, z]}
          color="#ffd3a1"
          intensity={THREE.MathUtils.lerp(5200, 1600, day)}
          distance={220}
          decay={2}
        />
      ))}

      <PadTerrain />
      <LaunchComplex />
      <PadExhaust />
      <Rocket model={model} stage="local" />
      <PadCameraRig model={model} />
    </>
  )
}

function InspectStage({ model }: { model: MissionModel }) {
  return (
    <>
      <mesh renderOrder={-20}>
        <sphereGeometry args={[650, 32, 18]} />
        <meshBasicMaterial color="#050810" side={THREE.BackSide} depthWrite={false} />
      </mesh>
      <StarField />
      <ambientLight intensity={0.3} color="#c7d6f4" />
      <directionalLight position={[85, 130, 110]} intensity={3.4} color="#fff1dc" />
      <directionalLight position={[-100, 55, -80]} intensity={1.25} color="#7fb3ff" />
      <directionalLight position={[0, 70, -120]} intensity={1.1} color="#ffae68" />
      <Rocket model={model} stage="inspect" />
      <InspectCameraRig model={model} />
    </>
  )
}

export function LaunchSiteStage({ model, domain }: { model: MissionModel; domain: 'pad' | 'inspect' }) {
  return domain === 'pad' ? <PadStage model={model} /> : <InspectStage model={model} />
}
