import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { MISSION_SITE, STATIONS } from '../data/catalog'
import { formatMissionTime } from '../domain/format'
import { sampleTrajectory } from '../domain/flight'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import { fromKm, unitGeo } from './assets'
import './scene.css'

type SceneVariant = 'overview' | 'replay' | 'mini'

function ringQuaternion(position: THREE.Vector3): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), position.clone().normalize())
}

export function LaunchMarker({ variant }: { variant: SceneVariant }) {
  const labels = useSimulationStore((s) => s.layers.labels)
  const pos = useMemo(() => unitGeo(MISSION_SITE.latDeg, MISSION_SITE.lonDeg, 1.002), [])
  const quat = useMemo(() => ringQuaternion(pos), [pos])
  const pulse = useRef<THREE.Mesh>(null)
  useFrame((state) => {
    if (pulse.current) {
      const s = 1 + 0.28 * Math.sin(state.clock.elapsedTime * 1.9)
      pulse.current.scale.setScalar(s)
    }
  })
  if (variant !== 'overview') return null
  return (
    <group position={pos}>
      <mesh>
        <sphereGeometry args={[0.0065, 16, 16]} />
        <meshBasicMaterial color="#ffb066" toneMapped={false} />
      </mesh>
      <mesh ref={pulse} quaternion={quat}>
        <ringGeometry args={[0.014, 0.017, 40]} />
        <meshBasicMaterial color="#ff9b58" transparent opacity={0.78} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
      {labels && (
        <Html position={[0, 0.035, 0]} center style={{ pointerEvents: 'none' }} zIndexRange={[30, 0]}>
          <div className="globe-label globe-label--site">
            <span className="globe-label-kicker mono">LAUNCH SITE</span>
            <span className="globe-label-name">太原卫星发射中心</span>
            <span className="globe-label-sub mono">38.85°N · 111.61°E</span>
          </div>
        </Html>
      )}
    </group>
  )
}

export function StationMarkers({ variant }: { variant: SceneVariant }) {
  const tq = useSimulationStore((s) => Math.floor(s.t))
  const preset = useSimulationStore((s) => s.cameraPreset)
  // City-size rings are ~100 px across in a chase shot and would sit on top of
  // the rocket. Only draw station geometry when the camera is pulled back.
  if (variant !== 'replay') return null
  const closeShot = (preset === 'auto' && tq < 340) || preset === 'follow' || preset === 'launch'
  if (closeShot) return null
  return (
    <group>
      {STATIONS.map((station) => {
        const pos = unitGeo(station.latDeg, station.lonDeg, 1.002)
        const quat = ringQuaternion(pos)
        return (
          <group key={station.id} position={pos}>
            <mesh>
              <sphereGeometry args={[0.0042, 12, 12]} />
              <meshBasicMaterial color="#9fe4ff" toneMapped={false} />
            </mesh>
            <mesh quaternion={quat}>
              <ringGeometry args={[0.0085, 0.0105, 28]} />
              <meshBasicMaterial color="#7dd9ff" transparent opacity={0.6} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

export function StationBeams({ model, variant }: { model: MissionModel; variant: SceneVariant }) {
  const tq = useSimulationStore((s) => Math.floor(s.t))
  const showLinks = useSimulationStore((s) => s.layers.links)
  const preset = useSimulationStore((s) => s.cameraPreset)
  const visible = useSimulationStore((s) => s.layers.labels)
  if (variant === 'replay') {
    const closeShot = (preset === 'auto' && tq < 340) || preset === 'follow' || preset === 'launch'
    if (closeShot) return null
  }
  if (tq < 0) return null
  const showLabels = visible && variant === 'replay'
  const sample = sampleTrajectory(model.trajectory, tq)
  const target: [number, number, number] = fromKm(sample.xKm, sample.yKm, sample.zKm)
  return (
    <group>
      {STATIONS.map((station) => {
        const segment = model.taskSegments.find((s) => s.stationId === station.id)
        const active = !!segment && tq >= segment.startSec && tq <= segment.endSec
        if (!active && !showLabels) return null
        const start = unitGeo(station.latDeg, station.lonDeg, 1.003)
        return (
          <group key={station.id}>
            {active && showLinks && (
              <>
                <Line
                  points={[start.toArray() as [number, number, number], target]}
                  color="#ffbd7d"
                  lineWidth={variant === 'mini' ? 0.9 : 1.35}
                  transparent
                  opacity={0.56}
                  depthWrite={false}
                />
                <Line
                  points={[start.toArray() as [number, number, number], target]}
                  color="#ff8a3d"
                  lineWidth={variant === 'mini' ? 3.2 : 5}
                  transparent
                  opacity={0.08}
                  depthWrite={false}
                  blending={2}
                />
              </>
            )}
            {showLabels && (
              <Html position={start.clone().multiplyScalar(1.001).toArray()} center style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
                <div className={`globe-label globe-label--station ${active ? 'is-tracking' : ''}`}>
                  <span className="globe-label-code mono">{station.code}</span>
                  <span>{station.shortName}{active ? ' · 跟踪' : ''}</span>
                </div>
              </Html>
            )}
          </group>
        )
      })}
    </group>
  )
}

export function RiskMarkers({ model, variant }: { model: MissionModel; variant: SceneVariant }) {
  const tq = useSimulationStore((s) => Math.floor(s.t))
  const showRisks = useSimulationStore((s) => s.layers.risks)
  const preset = useSimulationStore((s) => s.cameraPreset)
  if (!showRisks || variant !== 'replay') return null
  const closeShot = (preset === 'auto' && tq < 340) || preset === 'follow' || preset === 'launch'
  if (closeShot) return null
  const risky = model.risks.filter((r) => r.focusSec > 1)
  return (
    <group>
      {risky.map((risk) => {
        const sample = sampleTrajectory(model.trajectory, risk.focusSec)
        const pos = new THREE.Vector3().fromArray(fromKm(sample.xKm, sample.yKm, sample.zKm))
        const near = Math.abs(tq - risk.focusSec) < 36
        const color = risk.severity === 'critical' ? '#ff6875' : '#ffc76a'
        return (
          <group key={risk.id} position={pos}>
            <mesh>
              <octahedronGeometry args={[0.0052, 0]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
            {near && (
              <Html position={[0, 0.03, 0]} center style={{ pointerEvents: 'none' }} zIndexRange={[35, 0]}>
                <div className="globe-label globe-label--risk">
                  <span className="globe-label-kicker mono">RISK · {formatMissionTime(risk.focusSec)}</span>
                  <span>{risk.title}</span>
                </div>
              </Html>
            )}
          </group>
        )
      })}
    </group>
  )
}
