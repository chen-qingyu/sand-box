import { useMemo } from 'react'
import { Line } from '@react-three/drei'
import { useSimulationStore } from '../store/simulation'
import type { MissionModel } from '../domain/model'
import { fromKmVec, fromKm } from './assets'

type SceneVariant = 'overview' | 'replay' | 'mini'

function gradientColors(points: Array<[number, number, number]>, start: string, end: string): Array<[number, number, number]> {
  const a = start
  const b = end
  return points.map((_, i) => {
    const k = points.length <= 1 ? 0 : i / (points.length - 1)
    const ca = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)]
    const cb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)]
    return ca.map((value, idx) => (value + (cb[idx] - value) * k) / 255) as [number, number, number]
  })
}

export function TrajectoryLines({ model, variant }: { model: MissionModel; variant: SceneVariant }) {
  const layers = useSimulationStore((s) => s.layers)
  const tq = useSimulationStore((s) => Math.floor(s.t))
  if (!layers.trajectory) return null

  return <TrajectoryLinesInner model={model} variant={variant} tq={tq} showOrbit={layers.orbit} />
}

function TrajectoryLinesInner({
  model,
  variant,
  tq,
  showOrbit,
}: {
  model: MissionModel
  variant: SceneVariant
  tq: number
  showOrbit: boolean
}) {
  const full = useMemo(
    () =>
      model.trajectory
        .filter((s) => s.t >= 0)
        .map((s) => fromKm(s.xKm, s.yKm, s.zKm) as [number, number, number]),
    [model],
  )
  const colors = useMemo(() => gradientColors(full, '#ff8a3d', '#7de1ff'), [full])
  const orbit = useMemo(
    () => model.orbitRing.map((p) => fromKmVec(p) as [number, number, number]),
    [model],
  )
  const progressed = useMemo(() => {
    if (tq < 0) return []
    const points: Array<[number, number, number]> = []
    for (const s of model.trajectory) {
      if (s.t < 0) continue
      if (s.t > tq) break
      points.push(fromKm(s.xKm, s.yKm, s.zKm))
    }
    return points
  }, [model, tq])

  return (
    <group>
      {variant === 'overview' && (
        <>
          <Line points={full} vertexColors={colors} lineWidth={1.9} transparent opacity={0.86} />
          <Line points={full} color="#ff944d" lineWidth={9} transparent opacity={0.065} depthWrite={false} />
        </>
      )}

      {variant !== 'overview' && (
        <>
          {layersMainLine(variant) && (
            <Line
              points={full}
              vertexColors={colors}
              lineWidth={1.1}
              transparent
              opacity={variant === 'mini' ? 0.35 : 0.22}
              depthWrite={false}
            />
          )}
          {progressed.length > 1 && (
            <>
              <Line
                points={progressed}
                color="#ff9e58"
                lineWidth={variant === 'mini' ? 3.0 : 7.5}
                transparent
                opacity={0.1}
                depthWrite={false}
                blending={2}
              />
              <Line
                points={progressed}
                color="#ffd0a1"
                lineWidth={variant === 'mini' ? 1.5 : 2.3}
                transparent
                opacity={0.96}
                depthWrite={false}
              />
            </>
          )}
        </>
      )}

      {showOrbit && (
        <Line
          points={orbit}
          color="#7bdcff"
          lineWidth={variant === 'mini' ? 1.0 : 1.3}
          transparent
          opacity={variant === 'overview' ? 0.42 : 0.38}
          dashed
          dashSize={0.035}
          gapSize={0.018}
          depthWrite={false}
        />
      )}
    </group>
  )
}

function layersMainLine(variant: SceneVariant): boolean {
  return variant !== 'overview'
}
