import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sampleTrajectory } from '../domain/flight'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { rocketLocalPose } from './launchFrame'
import { ROCKET_HEIGHT_M } from './scales'

const Y_AXIS = new THREE.Vector3(0, 1, 0)

/* -------------------------------------------------------------------------- */
/*  Dimensions — model units. Converted to real metres at the scene boundary. */
/*  Relative proportions follow the public LM-2D figures (H/D ≈ 12.26).       */
/* -------------------------------------------------------------------------- */
const TOTAL_HEIGHT = 0.028
/** One model unit is only an internal modelling unit; the scene is in metres. */
const METRES_PER_MODEL_UNIT = ROCKET_HEIGHT_M / TOTAL_HEIGHT
const BODY_R = 0.00115
const FAIRING_R = 0.00142
const STAGE1_LEN = 0.0155
const INTERSTAGE_LEN = 0.00175
const STAGE2_BASE = STAGE1_LEN + INTERSTAGE_LEN
const STAGE2_LEN = 0.005
const STAGE2_TOP = STAGE2_BASE + STAGE2_LEN
const FAIRING_CYL_LEN = 0.00205
const FAIRING_NOSE_LEN = TOTAL_HEIGHT - (STAGE2_TOP + FAIRING_CYL_LEN)
const IGNITE_TIME = -2.4
const ENGINE_POSITIONS: Array<[number, number]> = [
  [0.00058, 0.00058],
  [-0.00058, 0.00058],
  [0.00058, -0.00058],
  [-0.00058, -0.00058],
]
const VERNIER_POSITIONS: Array<[number, number]> = [
  [0.00048, 0.00048],
  [-0.00048, 0.00048],
  [0.00048, -0.00048],
  [-0.00048, -0.00048],
]
const FIN_ANGLES = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]
const DECAL_ANGLES = { a: 20, b: 200, c: -55, d: 125, e: 70, f: 250 }

/* -------------------------------------------------------------------------- */
/*  Procedural surface textures (no external model / image assets)            */
/* -------------------------------------------------------------------------- */
function makeCanvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, width, height)
  paint(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

function makeHullTexture() {
  return makeCanvasTexture(1024, 1024, (ctx) => {
    ctx.fillStyle = '#e8e3d7'
    ctx.fillRect(0, 0, 1024, 1024)
    const gradient = ctx.createLinearGradient(0, 0, 0, 1024)
    gradient.addColorStop(0, 'rgba(255,255,255,0.10)')
    gradient.addColorStop(0.55, 'rgba(255,255,255,0)')
    gradient.addColorStop(1, 'rgba(68,61,48,0.15)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 1024, 1024)

    let seed = 20230330
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }

    // Fine paint / insulation speckle
    for (let i = 0; i < 3200; i++) {
      const dark = rand() > 0.45
      ctx.fillStyle = dark ? `rgba(72,66,54,${0.025 + rand() * 0.045})` : `rgba(255,255,255,${0.025 + rand() * 0.06})`
      ctx.fillRect(rand() * 1024, rand() * 1024, 1 + rand() * 2.4, 1 + rand() * 2.4)
    }

    // Faint vertical weathering streaks
    for (let i = 0; i < 85; i++) {
      ctx.fillStyle = `rgba(96,88,74,${0.018 + rand() * 0.022})`
      ctx.fillRect(rand() * 1024, rand() * 900, 1 + rand() * 1.5, 40 + rand() * 190)
    }

    // Panel seams around the barrel, with a highlight edge and sparse rivets
    for (const fraction of [0.17, 0.36, 0.64, 0.83]) {
      const y = fraction * 1024
      ctx.fillStyle = 'rgba(70,66,58,0.2)'
      ctx.fillRect(0, y, 1024, 1.8)
      ctx.fillStyle = 'rgba(255,255,255,0.22)'
      ctx.fillRect(0, y + 1.8, 1024, 1.1)
      for (let x = 4; x < 1024; x += 18) {
        ctx.fillStyle = 'rgba(65,62,56,0.22)'
        ctx.beginPath()
        ctx.arc(x, y - 4, 1.1, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // A few darker handling smudges
    for (let i = 0; i < 12; i++) {
      const g = ctx.createRadialGradient(rand() * 1024, rand() * 1024, 2, rand() * 1024, rand() * 1024, 30 + rand() * 70)
      g.addColorStop(0, 'rgba(70,63,52,0.045)')
      g.addColorStop(1, 'rgba(70,63,52,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 1024, 1024)
    }
  })
}

function makeTextTexture(text: string, color = '#1c355f', fontSize = 140) {
  return makeCanvasTexture(160, 1024, (ctx) => {
    ctx.fillStyle = color
    ctx.font = `700 ${fontSize}px "Noto Sans SC Variable", "Noto Sans SC", "Microsoft YaHei", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const characters = Array.from(text)
    const step = 1024 / characters.length
    characters.forEach((character, index) => ctx.fillText(character, 80, step * (index + 0.5) + 4))
  })
}

function makeCzTexture() {
  return makeCanvasTexture(768, 192, (ctx) => {
    ctx.fillStyle = '#1d3868'
    ctx.font = '700 130px "IBM Plex Mono", "Arial Narrow", Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CZ-2D', 384, 100)
  })
}

function makeRedSquaresTexture() {
  return makeCanvasTexture(56, 1024, (ctx) => {
    ctx.fillStyle = '#b2202a'
    for (let y = 18; y < 1010; y += 76) {
      ctx.fillRect(10, y, 36, 44)
      ctx.fillStyle = 'rgba(255,255,255,0.14)'
      ctx.fillRect(13, y + 3, 30, 3)
      ctx.fillStyle = '#b2202a'
    }
  })
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rotation = 0) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * 0.381966
    const angle = rotation + (i * Math.PI) / 5 - Math.PI / 2
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
}

function makeFlagTexture() {
  return makeCanvasTexture(768, 512, (ctx) => {
    ctx.fillStyle = '#c7202c'
    ctx.fillRect(0, 0, 768, 512)
    ctx.fillStyle = '#ffdd34'
    drawStar(ctx, 128, 128, 68)
    for (const [x, y, angle] of [
      [250, 64, 0.25],
      [300, 130, 0.55],
      [300, 220, 0.85],
      [250, 282, 1.1],
    ] as const) {
      drawStar(ctx, x, y, 23, angle)
    }
  })
}

function makeGlowTexture() {
  return makeCanvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 63)
    g.addColorStop(0, 'rgba(255,248,220,1)')
    g.addColorStop(0.18, 'rgba(255,205,128,0.82)')
    g.addColorStop(0.5, 'rgba(255,128,50,0.25)')
    g.addColorStop(1, 'rgba(255,90,20,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
}

function makeSparkTexture() {
  return makeCanvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 31)
    g.addColorStop(0, 'rgba(255,255,240,1)')
    g.addColorStop(0.24, 'rgba(255,224,154,0.92)')
    g.addColorStop(0.56, 'rgba(255,145,60,0.42)')
    g.addColorStop(1, 'rgba(255,90,20,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  })
}

/* -------------------------------------------------------------------------- */
/*  Shaders for the exhaust                                                   */
/* -------------------------------------------------------------------------- */
const PLUME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const PLUME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uVacuum;
  uniform vec3 uCore;
  uniform vec3 uMid;
  uniform vec3 uTail;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    // vUv.y = 1 at the nozzle, 0 at the tail (CylinderGeometry convention).
    float along = 1.0 - vUv.y;
    float angle = vUv.x * 6.2831853;
    float n = noise(vec2(angle * 2.3, along * 7.5 - uTime * 4.8)) * 0.62
            + noise(vec2(angle * 4.7 + 1.7, along * 16.0 - uTime * 8.4)) * 0.38;
    float fade = pow(max(1.0 - along, 0.0), 0.95);
    float alpha = uOpacity * fade * (0.5 + 0.62 * n);
    vec3 col = mix(uCore, uMid, smoothstep(0.0, 0.3, along));
    col = mix(col, uTail, smoothstep(0.28, 1.0, along));

    // Faint shock diamonds in the sea-level plume.
    float seaLevel = 1.0 - uVacuum;
    float diamond = pow(max(0.0, sin(along * 24.0 - uTime * 12.0)), 5.0) * exp(-along * 5.0) * seaLevel;
    col *= 0.84 + 0.5 * diamond;
    col += vec3(1.0, 0.82, 0.58) * diamond * 0.15 * (1.0 - along);

    gl_FragColor = vec4(col, alpha);
  }
`

function makePlumeMaterial(
  core: string,
  mid: string,
  tail: string,
  opacity: number,
  vacuum: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PLUME_VERTEX,
    fragmentShader: PLUME_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uVacuum: { value: vacuum },
      uCore: { value: new THREE.Color(core) },
      uMid: { value: new THREE.Color(mid) },
      uTail: { value: new THREE.Color(tail) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

/* -------------------------------------------------------------------------- */
/*  Geometry builders                                                         */
/* -------------------------------------------------------------------------- */
function makeBell(profile: Array<[number, number]>, segments = 24): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([radius, y]) => new THREE.Vector2(radius, y)),
    segments,
  )
}

function fairingProfile(): THREE.Vector2[] {
  const points: THREE.Vector2[] = []
  points.push(new THREE.Vector2(FAIRING_R, STAGE2_TOP))
  points.push(new THREE.Vector2(FAIRING_R, STAGE2_TOP + FAIRING_CYL_LEN))
  const noseBase = STAGE2_TOP + FAIRING_CYL_LEN
  const noseSteps = 28
  for (let i = 1; i <= noseSteps; i++) {
    const t = i / noseSteps
    const y = noseBase + FAIRING_NOSE_LEN * t
    // A rounded tangent-ogive style profile; slightly blunted at the tip.
    const radius = Math.max(0.000015, FAIRING_R * Math.pow(Math.cos((t * Math.PI) / 2), 0.72))
    points.push(new THREE.Vector2(radius, y))
  }
  return points
}

function makeFairingGeometry(): THREE.LatheGeometry {
  return new THREE.LatheGeometry(fairingProfile(), 64)
}

function makeFairingHalfGeometry(phiStart: number): THREE.LatheGeometry {
  return new THREE.LatheGeometry(fairingProfile(), 24, phiStart, Math.PI)
}

function makeFinGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(BODY_R * 0.94, 0.00015)
  shape.lineTo(BODY_R + 0.00078, 0.00005)
  shape.lineTo(BODY_R + 0.0003, 0.0029)
  shape.lineTo(BODY_R * 0.97, 0.0029)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.00012,
    bevelEnabled: false,
    curveSegments: 1,
  })
  geometry.translate(0, 0, -0.00006)
  return geometry
}

interface Strut {
  position: [number, number, number]
  quaternion: [number, number, number, number]
  length: number
  diagonal: boolean
}

function makeLattice(): Strut[] {
  const struts: Strut[] = []
  const y0 = STAGE1_LEN + 0.00005
  const y1 = STAGE2_BASE - 0.00004
  const radius = BODY_R * 0.9
  const count = 22
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2
    const x = Math.sin(angle) * radius
    const z = Math.cos(angle) * radius
    struts.push({
      position: [x, (y0 + y1) / 2, z],
      quaternion: [0, 0, 0, 1],
      length: y1 - y0,
      diagonal: false,
    })
    const nextAngle = angle + 0.36
    const a = new THREE.Vector3(x, y0, z)
    const b = new THREE.Vector3(Math.sin(nextAngle) * radius, y1, Math.cos(nextAngle) * radius)
    const direction = b.clone().sub(a)
    const quaternion = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, direction.clone().normalize())
    const midpoint = a.clone().add(b).multiplyScalar(0.5)
    struts.push({
      position: midpoint.toArray() as [number, number, number],
      quaternion: quaternion.toArray() as [number, number, number, number],
      length: direction.length(),
      diagonal: true,
    })
  }
  return struts
}

interface CylinderDecalProps {
  texture: THREE.Texture
  angleDeg: number
  centerY: number
  width: number
  height: number
  radius: number
  opacity?: number
}

/** A transparent cylindrical decal that hugs the hull instead of a flat billboard. */
function CylinderDecal({ texture, angleDeg, centerY, width, height, radius, opacity = 0.96 }: CylinderDecalProps) {
  const thetaLength = width / radius
  const thetaStart = (angleDeg * Math.PI) / 180 - thetaLength / 2
  return (
    <mesh position={[0, centerY, 0]} renderOrder={4}>
      <cylinderGeometry args={[radius, radius, height, 32, 1, true, thetaStart, thetaLength]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        alphaTest={0.04}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-3}
        polygonOffsetUnits={-3}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  )
}

/* -------------------------------------------------------------------------- */
/*  Rocket                                                                    */
/* -------------------------------------------------------------------------- */
export function Rocket({ model, stage }: { model: MissionModel; stage: 'local' | 'inspect' | 'chase' }) {
  const group = useRef<THREE.Group>(null)
  const stage1 = useRef<THREE.Group>(null)
  const stage2 = useRef<THREE.Group>(null)
  const fairing = useRef<THREE.Group>(null)
  const fairingHalfA = useRef<THREE.Mesh>(null)
  const fairingHalfB = useRef<THREE.Mesh>(null)
  const payload = useRef<THREE.Group>(null)
  const plume = useRef<THREE.Group>(null)
  const plumeGlow = useRef<THREE.SpriteMaterial>(null)
  const glowRef = useRef<THREE.Sprite>(null)
  const sparkRef = useRef<THREE.Points>(null)
  const sparkMatRef = useRef<THREE.PointsMaterial>(null)

  useEffect(() => {
    const root = group.current
    if (!root) return
    root.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const transparent = materials.some((material) => material?.transparent)
      mesh.castShadow = !transparent
      mesh.receiveShadow = !transparent
    })
  }, [])

  const times = useMemo(() => {
    const sep = model.events.find((e) => e.id === 'stage-sep')?.tSec ?? 156.659
    const fairingT = model.events.find((e) => e.id === 'fairing')?.tSec ?? 195.659
    const cutoff = model.events.find((e) => e.id === 'vernier-cutoff')?.tSec ?? 747.7
    const release = model.events.find((e) => e.id === 'payload-sep')?.tSec ?? 779.7
    return { sep, fairingT, cutoff, release }
  }, [model])

  const geos = useMemo(() => {
    const mainBellProfile: Array<[number, number]> = [
      [0.00016, 0],
      [0.000175, -0.00018],
      [0.00022, -0.00046],
      [0.000285, -0.00078],
      [0.00036, -0.00112],
      [0.00043, -0.00148],
    ]
    const upperBellProfile: Array<[number, number]> = [
      [0.00013, 0],
      [0.000145, -0.00015],
      [0.00019, -0.00038],
      [0.00025, -0.00067],
      [0.00033, -0.00108],
    ]
    const vernierProfile: Array<[number, number]> = [
      [0.000045, 0],
      [0.00005, -0.00007],
      [0.000064, -0.00019],
      [0.000085, -0.00034],
      [0.0001, -0.00047],
    ]
    return {
      mainBell: makeBell(mainBellProfile, 24),
      upperBell: makeBell(upperBellProfile, 24),
      vernierBell: makeBell(vernierProfile, 16),
      fairing: makeFairingGeometry(),
      fairingHalfA: makeFairingHalfGeometry(0),
      fairingHalfB: makeFairingHalfGeometry(Math.PI),
      fin: makeFinGeometry(),
      strut: new THREE.CylinderGeometry(1, 1, 1, 6, 1, false),
      plumeOuter: new THREE.CylinderGeometry(0.00056, 0.00205, 0.0105, 48, 28, true),
      plumeInner: new THREE.CylinderGeometry(0.00025, 0.00098, 0.0064, 48, 22, true),
    }
  }, [])

  const textures = useMemo(() => {
    const hull = makeHullTexture()
    return {
      hull,
      chinaSpace: makeTextTexture('中国航天', '#1d3664', 145),
      cz2d: makeCzTexture(),
      redSquares: makeRedSquaresTexture(),
      flag: makeFlagTexture(),
      glow: makeGlowTexture(),
      spark: makeSparkTexture(),
    }
  }, [])

  const materials = useMemo(() => {
    const hull = new THREE.MeshPhysicalMaterial({
      map: textures.hull,
      color: '#ffffff',
      metalness: 0.14,
      roughness: 0.58,
      clearcoat: 0.1,
      clearcoatRoughness: 0.72,
    })
    const hullDouble = hull.clone()
    hullDouble.side = THREE.DoubleSide
    return {
      hull,
      hullDouble,
      hullShade: new THREE.MeshStandardMaterial({ color: '#c9cdcd', roughness: 0.42, metalness: 0.4 }),
      blue: new THREE.MeshStandardMaterial({ color: '#17315e', roughness: 0.48, metalness: 0.22 }),
      dark: new THREE.MeshStandardMaterial({ color: '#202831', roughness: 0.55, metalness: 0.55 }),
      steel: new THREE.MeshStandardMaterial({ color: '#8e9aa4', roughness: 0.34, metalness: 0.88 }),
      nozzle: new THREE.MeshStandardMaterial({ color: '#655d51', roughness: 0.34, metalness: 0.92 }),
      nozzleInner: new THREE.MeshStandardMaterial({
        color: '#2a1d14',
        roughness: 0.6,
        metalness: 0.45,
        emissive: new THREE.Color('#3a1406'),
        emissiveIntensity: 0.35,
      }),
      gold: new THREE.MeshStandardMaterial({ color: '#c29a54', roughness: 0.38, metalness: 0.72 }),
      soot: new THREE.MeshStandardMaterial({ color: '#7d7260', roughness: 0.64, metalness: 0.32 }),
    }
  }, [textures.hull])

  const lattice = useMemo(() => makeLattice(), [])
  const plumeMaterials = useMemo(
    () => ({
      outer: makePlumeMaterial('#ffe2aa', '#ff893a', '#7f2816', 0.56, 0),
      inner: makePlumeMaterial('#fffbe6', '#ffd36a', '#ff7a2c', 0.95, 0),
    }),
    [],
  )
  const outerState = useRef({ vacuum: -1 })
  const sparkState = useRef({ seed: 918273 })
  const sparks = useMemo(() => {
    const count = 110
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const ages = new Float32Array(count)
    const lives = new Float32Array(count)
    const velocities = new Float32Array(count * 3)
    // Start with expired particles so the first burning frame respawns them.
    for (let i = 0; i < count; i++) {
      ages[i] = 1
      lives[i] = 0.4
      positions[i * 3 + 1] = -0.002
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return { count, geometry, positions, colors, ages, lives, velocities }
  }, [])

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const t = useSimulationStore.getState().t
    if (stage === 'local') {
      const pose = rocketLocalPose(model, t)
      g.position.copy(pose.position)
      g.quaternion.copy(pose.quaternion)
    } else if (stage === 'chase') {
      // Floating-origin chase stage: position is the vehicle base, attitude is
      // still the real trajectory tangent. This stays numerically stable even
      // when the rocket is thousands of kilometres downrange.
      const pose = rocketLocalPose(model, t)
      g.position.set(0, 0, 0)
      g.quaternion.copy(pose.quaternion)
    } else {
      // Inspection is not a geographic view: the vehicle stands at the origin
      // against a neutral studio sky, at the same 1:1 metre scale.
      g.position.set(0, 0, 0)
      g.quaternion.identity()
    }
    g.scale.setScalar(METRES_PER_MODEL_UNIT)

    if (stage1.current) {
      const detachedFor = t - times.sep
      if (detachedFor <= 0) {
        stage1.current.visible = true
        stage1.current.position.set(0, 0, 0)
        stage1.current.rotation.set(0, 0, 0)
      } else if (detachedFor < 18) {
        // The spent first stage drops behind along the old flight direction and
        // slowly tumbles. Offsets are in rocket-local units (visual, not flight dynamics).
        stage1.current.visible = true
        stage1.current.position.set(
          0.0018 * detachedFor,
          -0.0036 * detachedFor - 0.00105 * detachedFor * detachedFor,
          0.00115 * detachedFor,
        )
        stage1.current.rotation.set(
          0.055 * detachedFor,
          0.042 * detachedFor,
          0.145 * detachedFor,
        )
      } else {
        stage1.current.visible = false
      }
    }
    if (stage2.current) stage2.current.visible = t < times.release
    if (fairing.current) fairing.current.visible = t < times.fairingT
    if (payload.current) payload.current.visible = t >= times.fairingT

    // The clamshell fairing splits into two halves at jettison. The detailed
    // single-piece fairing is used up to the event, then two half-shells drift
    // apart and tumble away while the spacecraft becomes visible on top.
    if (fairingHalfA.current && fairingHalfB.current) {
      const detachedFor = t - times.fairingT
      if (detachedFor > 0 && detachedFor < 9) {
        fairingHalfA.current.visible = true
        fairingHalfB.current.visible = true
        fairingHalfA.current.position.set(
          0.0036 * detachedFor,
          -0.0010 * detachedFor - 0.00042 * detachedFor * detachedFor,
          0.0009 * detachedFor,
        )
        fairingHalfA.current.rotation.set(0.15 * detachedFor, 0.1 * detachedFor, -0.42 * detachedFor)
        fairingHalfB.current.position.set(
          -0.0032 * detachedFor,
          -0.0008 * detachedFor - 0.00048 * detachedFor * detachedFor,
          -0.0008 * detachedFor,
        )
        fairingHalfB.current.rotation.set(-0.13 * detachedFor, -0.09 * detachedFor, 0.38 * detachedFor)
      } else {
        fairingHalfA.current.visible = false
        fairingHalfB.current.visible = false
      }
    }

    const stage1Burn = t >= IGNITE_TIME && t < times.sep
    const stage2Burn = t >= times.sep && t < times.cutoff
    const burning = stage1Burn || stage2Burn
    const vacuum = t >= times.sep
    const altitudeKm = sampleTrajectory(model.trajectory, Math.max(0, t)).altKm
    const thinAir = THREE.MathUtils.clamp((altitudeKm - 8) / 55, 0, 1)
    if (plume.current) {
      plume.current.visible = burning
      if (burning) {
        // During the short ignition transient (T−2.4 → T+0) the plume grows in.
        const ramp = t < 0 ? THREE.MathUtils.clamp((t - IGNITE_TIME) / 2.4, 0.12, 1) : 1
        const flicker = 0.92 + 0.08 * Math.sin(state.clock.elapsedTime * 46.0) + 0.04 * Math.sin(state.clock.elapsedTime * 73.1)
        if (!vacuum) {
          plume.current.position.y = -0.0012
          // The exhaust expands as ambient pressure drops on the way out of the atmosphere.
          plume.current.scale.set(
            flicker * (1 + 0.3 * thinAir),
            (1.0 + 0.58 * thinAir + 0.1 * Math.sin(state.clock.elapsedTime * 57.0)) * ramp,
            flicker * (1 + 0.3 * thinAir),
          )
        } else {
          // Vacuum expansion: wider, longer and much paler.
          plume.current.position.y = 0.0161
          plume.current.scale.set(1.6 * flicker, 1.32 + 0.1 * Math.sin(state.clock.elapsedTime * 38.0), 1.6 * flicker)
        }
        if (glowRef.current) {
          // The glow sprite is a child of the plume group, so keep this a
          // local offset. Setting .0162 here as well (the old code did) put
          // the vacuum glow ~47 m above the rocket, outside every shot.
          glowRef.current.position.y = vacuum ? 0.0002 : -0.0010
          const glowScale = (vacuum ? 0.0040 : 0.0054) * ramp
          glowRef.current.scale.set(glowScale, glowScale, 1)
        }
        if (plumeGlow.current) {
          plumeGlow.current.opacity = (vacuum ? 0.34 : 0.9) * ramp
          plumeGlow.current.color.set(vacuum ? '#b9dcff' : '#ffd6a0')
        }
      }
    }

    if (outerState.current.vacuum !== (vacuum ? 1 : 0)) {
      outerState.current.vacuum = vacuum ? 1 : 0
      const outer = plumeMaterials.outer
      const inner = plumeMaterials.inner
      if (vacuum) {
        outer.uniforms.uVacuum.value = 1
        outer.uniforms.uOpacity.value = 0.4
        outer.uniforms.uCore.value.set('#eff7ff')
        outer.uniforms.uMid.value.set('#9bcfff')
        outer.uniforms.uTail.value.set('#4672d6')
        inner.uniforms.uVacuum.value = 1
        inner.uniforms.uOpacity.value = 0.74
        inner.uniforms.uCore.value.set('#ffffff')
        inner.uniforms.uMid.value.set('#d1e9ff')
        inner.uniforms.uTail.value.set('#86b2ff')
      } else {
        outer.uniforms.uVacuum.value = 0
        outer.uniforms.uOpacity.value = 0.56
        outer.uniforms.uCore.value.set('#ffe2aa')
        outer.uniforms.uMid.value.set('#ff893a')
        outer.uniforms.uTail.value.set('#7f2816')
        inner.uniforms.uVacuum.value = 0
        inner.uniforms.uOpacity.value = 0.95
        inner.uniforms.uCore.value.set('#fffbe6')
        inner.uniforms.uMid.value.set('#ffd36a')
        inner.uniforms.uTail.value.set('#ff7a2c')
      }
    }
    // Sea-level engine sparks: a small deterministic particle system in local rocket space.
    if (sparkRef.current) {
      sparkRef.current.visible = stage1Burn
      if (stage1Burn) {
        const dt = Math.min(delta, 0.05)
        const pos = sparks.positions
        const col = sparks.colors
        const age = sparks.ages
        const life = sparks.lives
        const vel = sparks.velocities
        let seed = sparkState.current.seed
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0
          return seed / 4294967296
        }
        for (let i = 0; i < sparks.count; i++) {
          age[i] += dt
          if (age[i] >= life[i]) {
            age[i] = 0
            life[i] = 0.28 + rand() * 0.52
            const [ex, ez] = ENGINE_POSITIONS[i % ENGINE_POSITIONS.length]
            pos[i * 3] = ex + (rand() - 0.5) * 0.00046
            pos[i * 3 + 1] = -0.00135 + (rand() - 0.5) * 0.0005
            pos[i * 3 + 2] = ez + (rand() - 0.5) * 0.00046
            vel[i * 3] = (ex / 0.00058) * 0.00035 + (rand() - 0.5) * 0.0015
            vel[i * 3 + 1] = -(0.0042 + rand() * 0.0068)
            vel[i * 3 + 2] = (ez / 0.00058) * 0.00035 + (rand() - 0.5) * 0.0015
          } else {
            pos[i * 3] += vel[i * 3] * dt
            pos[i * 3 + 1] += vel[i * 3 + 1] * dt
            pos[i * 3 + 2] += vel[i * 3 + 2] * dt
          }
          const k = age[i] / life[i]
          const fade = Math.max(0, 1 - k)
          const mix = fade * fade
          col[i * 3] = 1.0 * mix
          col[i * 3 + 1] = (0.86 - 0.5 * k) * mix
          col[i * 3 + 2] = (0.48 - 0.4 * k) * mix
        }
        sparkState.current.seed = seed
        const positionAttribute = sparks.geometry.getAttribute('position') as THREE.BufferAttribute
        const colorAttribute = sparks.geometry.getAttribute('color') as THREE.BufferAttribute
        positionAttribute.needsUpdate = true
        colorAttribute.needsUpdate = true
      }
    }
    plumeMaterials.outer.uniforms.uTime.value = state.clock.elapsedTime
    plumeMaterials.inner.uniforms.uTime.value = state.clock.elapsedTime
    void delta
  })

  return (
    <group ref={group}>
      {/* ------------------------------------------------------------------ */}
      {/*  FIRST STAGE                                                        */}
      {/* ------------------------------------------------------------------ */}
      <group ref={stage1}>
        <mesh position={[0, STAGE1_LEN / 2, 0]} material={materials.hull}>
          <cylinderGeometry args={[BODY_R, BODY_R, STAGE1_LEN, 72, 1, false]} />
        </mesh>

        {/* heat-discoloured engine skirt and bottom structural band */}
        <mesh position={[0, 0.00028, 0]} material={materials.soot}>
          <cylinderGeometry args={[BODY_R * 1.007, BODY_R * 1.015, 0.00056, 72, 1, true]} />
        </mesh>
        <mesh position={[0, 0.00062, 0]} material={materials.dark}>
          <cylinderGeometry args={[BODY_R * 1.009, BODY_R * 1.009, 0.000075, 72, 1, true]} />
        </mesh>

        {/* dark blue insulation band near the top of the stage */}
        <mesh position={[0, 0.01445, 0]} material={materials.blue}>
          <cylinderGeometry args={[BODY_R * 1.007, BODY_R * 1.007, 0.0005, 72, 1, true]} />
        </mesh>
        <mesh position={[0, 0.01515, 0]} material={materials.steel}>
          <cylinderGeometry args={[BODY_R * 1.008, BODY_R * 1.008, 0.00009, 72, 1, true]} />
        </mesh>

        {/* cable raceway along the barrel — one thin painted conduit */}
        <mesh position={[BODY_R * 0.985, 0.0076, -BODY_R * 0.17]} rotation={[0, 0, 0]} material={materials.hullShade}>
          <boxGeometry args={[0.00011, STAGE1_LEN * 0.84, 0.00015]} />
        </mesh>
        <mesh position={[BODY_R * 1.01, 0.0063, 0]} rotation={[0, 0, 0]} material={materials.hullShade}>
          <boxGeometry args={[0.000045, STAGE1_LEN * 0.74, 0.0001]} />
        </mesh>

        {/* four aerodynamic fins at the base */}
        {FIN_ANGLES.map((angle, index) => (
          <group key={`fin-${index}`} rotation={[0, angle, 0]}>
            <mesh geometry={geos.fin} material={materials.hullShade} />
          </group>
        ))}

        {/* four YF-21C main engine bells */}
        {ENGINE_POSITIONS.map(([x, z], index) => (
          <group key={`engine-${index}`} position={[x, 0.0001, z]}>
            <mesh geometry={geos.mainBell} material={materials.nozzle} />
            <mesh scale={[0.86, 0.86, 0.86]} material={materials.nozzleInner}>
              <cylinderGeometry args={[0.00017, 0.000385, 0.00138, 20, 1, true]} />
            </mesh>
            <mesh position={[0, 0.00025, 0]} material={materials.dark}>
              <cylinderGeometry args={[0.0002, 0.0002, 0.00055, 14]} />
            </mesh>
          </group>
        ))}

        {/* decals and markings: red markers, CZ-2D, vertical Chinese lettering */}
        <CylinderDecal
          texture={textures.redSquares}
          angleDeg={DECAL_ANGLES.c}
          centerY={0.0063}
          width={0.00014}
          height={0.0070}
          radius={BODY_R + 0.00001}
        />
        <CylinderDecal
          texture={textures.redSquares}
          angleDeg={DECAL_ANGLES.d}
          centerY={0.0063}
          width={0.00014}
          height={0.0070}
          radius={BODY_R + 0.00001}
        />
        <CylinderDecal
          texture={textures.chinaSpace}
          angleDeg={DECAL_ANGLES.a}
          centerY={0.0071}
          width={0.0005}
          height={0.0049}
          radius={BODY_R + 0.000012}
        />
        <CylinderDecal
          texture={textures.chinaSpace}
          angleDeg={DECAL_ANGLES.b}
          centerY={0.0071}
          width={0.0005}
          height={0.0049}
          radius={BODY_R + 0.000012}
        />
        <CylinderDecal
          texture={textures.cz2d}
          angleDeg={DECAL_ANGLES.e}
          centerY={0.01325}
          width={0.00084}
          height={0.00022}
          radius={BODY_R + 0.000012}
        />
        <CylinderDecal
          texture={textures.cz2d}
          angleDeg={DECAL_ANGLES.f}
          centerY={0.01325}
          width={0.00084}
          height={0.00022}
          radius={BODY_R + 0.000012}
        />

        {/* open interstage lattice — 22 vertical members plus diagonal bracing */}
        <group>
          {lattice.map((strut, index) => {
            if (!strut.diagonal) {
              return (
                <mesh
                  key={`lattice-${index}`}
                  geometry={geos.strut}
                  material={materials.steel}
                  position={strut.position}
                  scale={[0.000032, strut.length, 0.000032]}
                />
              )
            }
            return (
              <mesh
                key={`lattice-${index}`}
                geometry={geos.strut}
                material={materials.steel}
                position={strut.position}
                quaternion={strut.quaternion}
                scale={[0.000024, strut.length, 0.000024]}
              />
            )
          })}
          <mesh position={[0, STAGE1_LEN + 0.00011, 0]} material={materials.steel}>
            <cylinderGeometry args={[BODY_R * 1.02, BODY_R * 1.02, 0.00016, 48, 1, true]} />
          </mesh>
          <mesh position={[0, STAGE2_BASE - 0.00006, 0]} material={materials.steel}>
            <cylinderGeometry args={[BODY_R * 1.02, BODY_R * 1.02, 0.00016, 48, 1, true]} />
          </mesh>
          {/* dark inner blast shield glimpsed through the truss */}
          <mesh position={[0, STAGE1_LEN + 0.00004, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
            <circleGeometry args={[BODY_R * 0.92, 40]} />
          </mesh>
        </group>
      </group>

      {/* ------------------------------------------------------------------ */}
      {/*  SECOND STAGE                                                       */}
      {/* ------------------------------------------------------------------ */}
      <group ref={stage2}>
        <mesh position={[0, STAGE2_BASE + STAGE2_LEN / 2, 0]} material={materials.hull}>
          <cylinderGeometry args={[BODY_R, BODY_R, STAGE2_LEN, 72, 1, false]} />
        </mesh>
        <mesh position={[0, STAGE2_BASE + 0.00045, 0]} material={materials.blue}>
          <cylinderGeometry args={[BODY_R * 1.006, BODY_R * 1.006, 0.00042, 72, 1, true]} />
        </mesh>
        <mesh position={[0, STAGE2_BASE + 0.00014, 0]} material={materials.steel}>
          <cylinderGeometry args={[BODY_R * 1.008, BODY_R * 1.008, 0.0001, 72, 1, true]} />
        </mesh>
        <mesh position={[0, STAGE2_TOP - 0.00015, 0]} material={materials.steel}>
          <cylinderGeometry args={[BODY_R * 1.008, BODY_R * 1.008, 0.0001, 72, 1, true]} />
        </mesh>

        {/* second-stage engine cluster: one YF-24C main + four YF-23C verniers */}
        <group position={[0, STAGE2_BASE - 0.00002, 0]}>
          <mesh geometry={geos.upperBell} material={materials.nozzle} />
          <mesh position={[0, -0.00025, 0]} material={materials.nozzleInner}>
            <cylinderGeometry args={[0.00014, 0.0003, 0.00088, 20, 1, true]} />
          </mesh>
          <mesh position={[0, -0.00002, 0]} material={materials.soot}>
            <cylinderGeometry args={[BODY_R * 0.98, BODY_R * 0.98, 0.00013, 48, 1, true]} />
          </mesh>
          {VERNIER_POSITIONS.map(([x, z], index) => (
            <mesh key={`vernier-${index}`} geometry={geos.vernierBell} material={materials.nozzle} position={[x, 0.00005, z]} />
          ))}
        </group>
      </group>

      {/* ------------------------------------------------------------------ */}
      {/*  PAYLOAD FAIRING                                                    */}
      {/* ------------------------------------------------------------------ */}
      <group ref={fairing}>
        <mesh geometry={geos.fairing} material={materials.hull} />
        <mesh position={[0, STAGE2_TOP + 0.00013, 0]} material={materials.blue}>
          <cylinderGeometry args={[FAIRING_R * 1.003, FAIRING_R * 1.003, 0.00026, 72, 1, true]} />
        </mesh>
        <mesh position={[0, STAGE2_TOP + 0.0007, 0]} material={materials.steel}>
          <cylinderGeometry args={[FAIRING_R * 1.002, FAIRING_R * 1.002, 0.000055, 72, 1, true]} />
        </mesh>
        {/* thin longitudinal separation seam along the barrel section */}
        <mesh position={[FAIRING_R * 0.995, STAGE2_TOP + FAIRING_CYL_LEN * 0.58, 0]} material={materials.hullShade}>
          <boxGeometry args={[0.00002, FAIRING_CYL_LEN * 0.83, 0.00003]} />
        </mesh>
        <CylinderDecal
          texture={textures.flag}
          angleDeg={35}
          centerY={STAGE2_TOP + 0.00088}
          width={0.00086}
          height={0.00057}
          radius={FAIRING_R + 0.000012}
        />
        <CylinderDecal
          texture={textures.flag}
          angleDeg={215}
          centerY={STAGE2_TOP + 0.00088}
          width={0.00086}
          height={0.00057}
          radius={FAIRING_R + 0.000012}
        />
        <CylinderDecal
          texture={textures.cz2d}
          angleDeg={95}
          centerY={STAGE2_TOP + 0.0012}
          width={0.0007}
          height={0.00018}
          radius={FAIRING_R + 0.000012}
        />
      </group>
      <mesh ref={fairingHalfA} geometry={geos.fairingHalfA} material={materials.hullDouble} visible={false} />
      <mesh ref={fairingHalfB} geometry={geos.fairingHalfB} material={materials.hullDouble} visible={false} />

      {/* ------------------------------------------------------------------ */}
      {/*  SPACECRAFT after separation (gold MLI bus + solar wings)           */}
      {/* ------------------------------------------------------------------ */}
      <group ref={payload} visible={false}>
        <mesh position={[0, STAGE2_TOP + 0.0008, 0]} material={materials.gold}>
          <boxGeometry args={[0.00115, 0.0017, 0.00115]} />
        </mesh>
        <mesh position={[0.00145, STAGE2_TOP + 0.0008, 0]} material={materials.dark}>
          <boxGeometry args={[0.0015, 0.0009, 0.0012]} />
        </mesh>
        <mesh position={[-0.00145, STAGE2_TOP + 0.0008, 0]} material={materials.dark}>
          <boxGeometry args={[0.0015, 0.0009, 0.0012]} />
        </mesh>
        <mesh position={[0, STAGE2_TOP - 0.0002, 0]} material={materials.steel}>
          <cylinderGeometry args={[0.0004, 0.0006, 0.00045, 20, 1, true]} />
        </mesh>
      </group>

      {/* ------------------------------------------------------------------ */}
      {/*  EXHAUST PLUME · additive shader shells + glow sprite               */}
      {/* ------------------------------------------------------------------ */}
      <group ref={plume} visible={false}>
        <mesh position={[0, -0.00525, 0]} geometry={geos.plumeOuter} material={plumeMaterials.outer} />
        <mesh position={[0, -0.0032, 0]} geometry={geos.plumeInner} material={plumeMaterials.inner} />
        <sprite ref={glowRef} scale={[0.005, 0.005, 1]} position={[0, -0.001, 0]}>
          <spriteMaterial
            ref={plumeGlow}
            map={textures.glow}
            color="#ffd9a3"
            transparent
            opacity={0.85}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
      </group>

      <points ref={sparkRef} geometry={sparks.geometry} visible={false} frustumCulled={false}>
          <pointsMaterial
            ref={sparkMatRef}
          map={textures.spark}
          size={0.0018}
          sizeAttenuation
          transparent
          opacity={0.96}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
            vertexColors
            toneMapped={false}
            depthTest
          />
      </points>
    </group>
  )
}
