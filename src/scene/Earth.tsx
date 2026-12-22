import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { assetUrl } from './assets'

const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uSpecular;
  uniform vec3 uSunDirection;
  uniform float uExposure;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float sun = dot(N, uSunDirection);
    float dayMix = smoothstep(-0.14, 0.26, sun);
    vec3 dayTex = texture2D(uDay, vUv).rgb;
    vec3 nightTex = texture2D(uNight, vUv).rgb;

    vec3 dayCol = dayTex * (1.07 + 0.22 * max(sun, 0.0));
    // Lift the city lights a little so the terminator read stays legible on a big screen.
    vec3 nightCol = pow(nightTex, vec3(1.45)) * vec3(1.2, 1.08, 0.86);
    vec3 col = mix(nightCol, dayCol, dayMix);

    // Ocean sun glint: the specular map is mostly white over water.
    float ocean = texture2D(uSpecular, vUv).r;
    vec3 H = normalize(uSunDirection + V);
    float glint = pow(max(dot(N, H), 0.0), 62.0) * ocean * dayMix;
    col += vec3(0.52, 0.74, 0.96) * glint * 0.24;

    // A subtle limb lift gives the sphere more presence against the black sky.
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    col += vec3(0.10, 0.30, 0.52) * rim * 0.46;

    gl_FragColor = vec4(col * uExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const CLOUD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D uClouds;
  uniform vec3 uSunDirection;
  varying vec2 vUv;
  varying vec3 vNormalW;
  void main() {
    float density = texture2D(uClouds, vUv).r;
    float sun = dot(normalize(vNormalW), uSunDirection);
    float light = smoothstep(-0.18, 0.38, sun);
    float alpha = density * (0.1 + 0.66 * light);
    vec3 col = mix(vec3(0.05, 0.08, 0.12), vec3(0.92, 0.95, 1.0), light);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const ATMO_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const ATMO_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uPower;
  void main() {
    float intensity = pow(max(0.0, 0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0))), uPower);
    gl_FragColor = vec4(uColor * intensity * uStrength, 1.0);
  }
`

export function Earth({ sunDir }: { sunDir: THREE.Vector3 }) {
  const [day, night, clouds, specular] = useTexture([
    assetUrl('8k_earth_daymap.jpg'),
    assetUrl('8k_earth_nightmap.jpg'),
    assetUrl('8k_earth_clouds.jpg'),
    assetUrl('earth_specular_2048.jpg'),
  ]) as THREE.Texture[]

  useMemo(() => {
    day.colorSpace = THREE.SRGBColorSpace
    night.colorSpace = THREE.SRGBColorSpace
    clouds.colorSpace = THREE.SRGBColorSpace
    specular.colorSpace = THREE.NoColorSpace
    day.anisotropy = 8
    night.anisotropy = 8
    clouds.anisotropy = 8
    day.needsUpdate = true
    night.needsUpdate = true
    clouds.needsUpdate = true
  }, [day, night, clouds, specular])

  const earthUniforms = useMemo(
    () => ({
      uDay: { value: day },
      uNight: { value: night },
      uSpecular: { value: specular },
      uSunDirection: { value: sunDir.clone() },
      uExposure: { value: 1.04 },
    }),
    [day, night, specular],
  )

  const cloudUniforms = useMemo(
    () => ({
      uClouds: { value: clouds },
      uSunDirection: { value: sunDir.clone() },
    }),
    [clouds],
  )

  useEffect(() => {
    earthUniforms.uSunDirection.value.copy(sunDir)
    cloudUniforms.uSunDirection.value.copy(sunDir)
  }, [sunDir, earthUniforms, cloudUniforms])

  const cloudRef = useRef<THREE.Mesh>(null)
  useFrame((_, delta) => {
    if (cloudRef.current) cloudRef.current.rotation.y += Math.min(delta, 0.05) * 0.002
  })

  const atmosphereUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#3f88e8') },
      uStrength: { value: 1.15 },
      uPower: { value: 3.4 },
    }),
    [],
  )
  const haloUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#3f88e8') },
      uStrength: { value: 0.42 },
      uPower: { value: 2.3 },
    }),
    [],
  )

  return (
    <group>
      <mesh renderOrder={0}>
        <sphereGeometry args={[1, 128, 128]} />
        <shaderMaterial
          vertexShader={EARTH_VERTEX}
          fragmentShader={EARTH_FRAGMENT}
          uniforms={earthUniforms}
        />
      </mesh>

      <mesh ref={cloudRef} renderOrder={1} scale={1.0045}>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial
          vertexShader={CLOUD_VERTEX}
          fragmentShader={CLOUD_FRAGMENT}
          uniforms={cloudUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      <mesh scale={1.038} renderOrder={2}>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial
          vertexShader={ATMO_VERTEX}
          fragmentShader={ATMO_FRAGMENT}
          uniforms={atmosphereUniforms}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>

      <mesh scale={1.09} renderOrder={3}>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial
          vertexShader={ATMO_VERTEX}
          fragmentShader={ATMO_FRAGMENT}
          uniforms={haloUniforms}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

export function StarField() {
  const geometry = useMemo(() => {
    const count = 1900
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    let seed = 739391
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const palette = [
      new THREE.Color('#e9f0ff'),
      new THREE.Color('#c2ddff'),
      new THREE.Color('#fff1d1'),
      new THREE.Color('#a7c8ff'),
    ]
    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2
      const z = rand() * 2 - 1
      const r = 35 + rand() * 55
      const xy = Math.sqrt(1 - z * z)
      positions[i * 3] = Math.cos(theta) * xy * r
      positions[i * 3 + 1] = z * r
      positions[i * 3 + 2] = Math.sin(theta) * xy * r
      const c = palette[Math.floor(rand() * palette.length)]
      const brightness = 0.35 + rand() * 0.65
      colors[i * 3] = c.r * brightness
      colors[i * 3 + 1] = c.g * brightness
      colors[i * 3 + 2] = c.b * brightness
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geo
  }, [])

  // Soft round points, generated in a canvas so we do not need a texture file.
  const sprite = useMemo(() => {
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.28, 'rgba(255,255,255,0.86)')
    gradient.addColorStop(0.56, 'rgba(255,255,255,0.28)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }, [])

  return (
    <points geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        map={sprite}
        size={0.055}
        sizeAttenuation
        vertexColors
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}
