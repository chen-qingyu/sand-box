import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { formatMissionTime } from '../domain/format'
import './LineChart.css'

export interface ChartPoint {
  t: number
  value: number | null
}

export interface ChartSeries {
  key: string
  label: string
  color: string
  points: ChartPoint[]
  dashed?: boolean
}

export interface ChartThreshold {
  value: number
  label: string
  color?: string
}

export interface ChartBand {
  start: number
  end: number
  color?: string
  label?: string
}

interface LineChartProps {
  series: ChartSeries[]
  tMin: number
  tMax: number
  height?: number
  currentT: number
  onSeek: (t: number) => void
  ariaLabel: string
  unit?: string
  valueFormat?: (value: number) => string
  tickFormat?: (value: number) => string
  thresholds?: ChartThreshold[]
  bands?: ChartBand[]
  area?: boolean
  includeZero?: boolean
  yDomain?: [number, number]
  className?: string
}

function niceStep(range: number, targetCount: number): number {
  const rough = range / Math.max(1, targetCount)
  if (!(rough > 0)) return 1
  const pow = Math.pow(10, Math.floor(Math.log10(rough)))
  const norm = rough / pow
  const nice = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10
  return nice * pow
}

function buildTicks(min: number, max: number, count: number): number[] {
  const step = niceStep(max - min, count)
  const start = Math.ceil(min / step) * step
  const ticks: number[] = []
  for (let v = start; v <= max + step * 1e-6; v += step) ticks.push(Number(v.toFixed(10)))
  return ticks
}

export function valueAt(points: ChartPoint[], t: number): number | null {
  if (!points.length) return null
  if (t <= points[0].t) return points[0].value
  if (t >= points[points.length - 1].t) return points[points.length - 1].value
  let lo = 0
  let hi = points.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].t <= t) lo = mid
    else hi = mid
  }
  const a = points[lo]
  const b = points[hi]
  if (a.value === null || b.value === null) return null
  if (b.t === a.t) return a.value
  return a.value + (b.value - a.value) * ((t - a.t) / (b.t - a.t))
}

function buildPath(points: ChartPoint[], x: (t: number) => number, y: (v: number) => number): string {
  let d = ''
  let penDown = false
  for (const point of points) {
    if (point.value === null) {
      penDown = false
      continue
    }
    const cmd = penDown ? 'L' : 'M'
    d += `${cmd}${x(point.t).toFixed(1)} ${y(point.value).toFixed(1)} `
    penDown = true
  }
  return d.trim()
}

function buildArea(points: ChartPoint[], x: (t: number) => number, y: (v: number) => number, baseline: number): string {
  // Area fill is intended for gap-free flight telemetry. Null runs simply start a new shape.
  const runs: ChartPoint[][] = []
  let run: ChartPoint[] = []
  for (const p of points) {
    if (p.value === null) {
      if (run.length) runs.push(run)
      run = []
    } else {
      run.push(p)
    }
  }
  if (run.length) runs.push(run)
  return runs
    .filter((r) => r.length > 1)
    .map((r) => {
      let d = `M${x(r[0].t).toFixed(1)} ${baseline.toFixed(1)} `
      for (const p of r) d += `L${x(p.t).toFixed(1)} ${y(p.value as number).toFixed(1)} `
      d += `L${x(r[r.length - 1].t).toFixed(1)} ${baseline.toFixed(1)} Z`
      return d
    })
    .join(' ')
}

export function LineChart({
  series,
  tMin,
  tMax,
  height = 190,
  currentT,
  onSeek,
  ariaLabel,
  valueFormat = (v) => v.toFixed(1),
  tickFormat,
  thresholds = [],
  bands = [],
  area = false,
  includeZero = false,
  yDomain,
  className,
}: LineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hoverT, setHoverT] = useState<number | null>(null)
  const dragging = useRef(false)
  const uid = useId().replace(/:/g, '')
  const margin = { left: 46, right: 14, top: 12, bottom: 24 }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => setWidth(Math.round(el.clientWidth))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const plotW = Math.max(10, width - margin.left - margin.right)
  const plotH = Math.max(10, height - margin.top - margin.bottom)

  const yRange = useMemo(() => {
    const values: number[] = []
    for (const s of series) for (const p of s.points) if (p.t >= tMin && p.t <= tMax && p.value !== null) values.push(p.value)
    for (const th of thresholds) values.push(th.value)
    if (includeZero) values.push(0)
    if (!values.length) return [0, 1] as const
    let min = Math.min(...values)
    let max = Math.max(...values)
    if (yDomain) {
      min = yDomain[0]
      max = yDomain[1]
    } else {
      if (max === min) {
        const pad = Math.abs(max) * 0.1 || 1
        min -= pad
        max += pad
      }
      const pad = (max - min) * 0.09
      min -= pad
      max += pad
    }
    return [min, max] as const
  }, [series, thresholds, includeZero, tMin, tMax, yDomain])

  const yTicks = useMemo(() => buildTicks(yRange[0], yRange[1], 4), [yRange])
  const xTickCount = width < 420 ? 3 : width < 700 ? 5 : 7
  const xTicks = useMemo(() => {
    const arr: number[] = []
    for (let i = 0; i <= xTickCount; i++) arr.push(tMin + ((tMax - tMin) * i) / xTickCount)
    return arr
  }, [tMin, tMax, xTickCount])

  const x = (t: number) => margin.left + ((t - tMin) / (tMax - tMin || 1)) * plotW
  const y = (v: number) => margin.top + plotH - ((v - yRange[0]) / (yRange[1] - yRange[0] || 1)) * plotH
  const baseline = margin.top + plotH

  const xFromEvent = (clientX: number): number => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return tMin
    const svgX = ((clientX - rect.left) / rect.width) * width
    const raw = tMin + ((svgX - margin.left) / plotW) * (tMax - tMin)
    return Math.max(tMin, Math.min(tMax, raw))
  }

  const handleMove = (clientX: number) => {
    const t = xFromEvent(clientX)
    setHoverT(t)
    if (dragging.current) onSeek(t)
  }

  const hoverX = hoverT === null ? null : x(hoverT)
  const cursorT = Math.max(tMin, Math.min(tMax, currentT))
  const cursorX = x(cursorT)
  const hoverLeft = hoverT === null ? 0 : Math.min(Math.max(x(hoverT), 120), Math.max(120, width - 120))

  return (
    <div
      ref={containerRef}
      className={`line-chart ${className ?? ''}`}
      style={{ height }}
    >
      {width > 120 && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={(event) => handleMove(event.clientX)}
          onPointerLeave={() => {
            if (!dragging.current) setHoverT(null)
          }}
          onPointerDown={(event) => {
            dragging.current = true
            event.currentTarget.setPointerCapture?.(event.pointerId)
            const t = xFromEvent(event.clientX)
            setHoverT(t)
            onSeek(t)
          }}
          onPointerUp={() => {
            dragging.current = false
          }}
          onPointerCancel={() => {
            dragging.current = false
            setHoverT(null)
          }}
        >
          <defs>
            <clipPath id={`clip-${uid}`}>
              <rect x={margin.left} y={margin.top} width={plotW} height={plotH} />
            </clipPath>
            {series.map((s) => (
              <linearGradient key={s.key} id={`grad-${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.24" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {/* horizontal grid + y labels */}
          {yTicks.map((tick) => (
            <g key={`y-${tick}`}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={y(tick)}
                y2={y(tick)}
                stroke="rgba(139,184,214,0.12)"
                strokeWidth="1"
              />
              <text x={margin.left - 8} y={y(tick) + 3} textAnchor="end" className="lc-axis-label">
                {(tickFormat ?? valueFormat)(tick)}
              </text>
            </g>
          ))}
          <line x1={margin.left} x2={width - margin.right} y1={baseline} y2={baseline} stroke="rgba(139,184,214,0.26)" />
          <line x1={margin.left} x2={margin.left} y1={margin.top} y2={baseline} stroke="rgba(139,184,214,0.16)" />

          {/* x labels */}
          {xTicks.map((tick, index) => (
            <g key={`x-${index}`}>
              <line x1={x(tick)} x2={x(tick)} y1={baseline} y2={baseline + 4} stroke="rgba(139,184,214,0.35)" />
              <text x={x(tick)} y={height - 6} textAnchor="middle" className="lc-axis-label">
                {formatMissionTime(tick).replace('T', '')}
              </text>
            </g>
          ))}

          <g clipPath={`url(#clip-${uid})`}>
            {area &&
              series.slice(0, 1).map((s) => (
                <path
                  key={`area-${s.key}`}
                  d={buildArea(s.points, x, y, baseline)}
                  fill={`url(#grad-${uid}-${s.key})`}
                />
              ))}

            {bands.map((band, index) => (
              <rect
                key={`band-${index}`}
                x={x(Math.max(tMin, band.start))}
                y={margin.top}
                width={Math.max(1, x(Math.min(tMax, band.end)) - x(Math.max(tMin, band.start)))}
                height={plotH}
                fill={band.color ?? 'rgba(255,199,106,0.10)'}
              />
            ))}

            {thresholds.map((threshold) => (
              <g key={`threshold-${threshold.label}`}>
                <line
                  x1={margin.left}
                  x2={width - margin.right}
                  y1={y(threshold.value)}
                  y2={y(threshold.value)}
                  stroke={threshold.color ?? '#ffc76a'}
                  strokeOpacity="0.82"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
                <text
                  x={width - margin.right - 5}
                  y={y(threshold.value) - 5}
                  textAnchor="end"
                  className="lc-threshold-label"
                  fill={threshold.color ?? '#ffc76a'}
                >
                  {threshold.label}
                </text>
              </g>
            ))}

            {series.map((s) => (
              <path
                key={s.key}
                d={buildPath(
                  s.points.filter((p) => p.t >= tMin && p.t <= tMax),
                  x,
                  y,
                )}
                fill="none"
                stroke={s.color}
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dashed ? '5 4' : undefined}
                opacity={s.dashed ? 0.72 : 0.96}
              />
            ))}
          </g>

          {/* current simulation time cursor */}
          <line x1={cursorX} x2={cursorX} y1={margin.top} y2={baseline} stroke="rgba(237,232,220,0.55)" strokeWidth="1" />
          {series.map((s) => {
            const v = valueAt(s.points, cursorT)
            if (v === null) return null
            return (
              <g key={`cur-${s.key}`}>
                <circle cx={cursorX} cy={y(v)} r="3.2" fill="#07101a" stroke={s.color} strokeWidth="1.6" />
              </g>
            )
          })}

          {hoverX !== null && (
            <g pointerEvents="none">
              <line x1={hoverX} x2={hoverX} y1={margin.top} y2={baseline} stroke="rgba(110,216,255,0.6)" strokeDasharray="3 3" strokeWidth="1" />
              {series.map((s) => {
                const v = valueAt(s.points, hoverT as number)
                if (v === null) return null
                return <circle key={`hov-${s.key}`} cx={hoverX} cy={y(v)} r="3.3" fill={s.color} stroke="#07101a" strokeWidth="1.2" />
              })}
            </g>
          )}
        </svg>
      )}

      {hoverT !== null && width > 120 && (
        <div className="lc-tooltip" style={{ left: hoverLeft, top: 0 }}>
          <div className="lc-tooltip-time mono">{formatMissionTime(hoverT)}</div>
          {series.map((s) => {
            const v = valueAt(s.points, hoverT)
            return (
              <div key={s.key} className="lc-tooltip-row">
                <i style={{ background: s.color }} />
                <span>{s.label}</span>
                <b className="mono">{v === null ? '—' : valueFormat(v)}</b>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
