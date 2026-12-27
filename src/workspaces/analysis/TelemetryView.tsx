import { useMemo, useState } from 'react'
import { FileDown, Table2 } from 'lucide-react'
import { LineChart, type ChartPoint } from '../../components/LineChart'
import { CHANNEL_META } from '../../data/catalog'
import { T_END, sampleTrajectory } from '../../domain/flight'
import { formatCount, formatMissionTime } from '../../domain/format'
import type { MissionModel } from '../../domain/model'
import { channelSeries } from '../../domain/series'
import type { ChannelKey, LinkSample } from '../../domain/types'
import { useThrottledTime } from '../../store/hooks'
import { useSimulationStore } from '../../store/simulation'

const FLIGHT_CHANNELS: ChannelKey[] = ['alt', 'speed', 'downrange', 'vz', 'fpa', 'gLoad', 'q', 'mass']
const DEFAULT_CHANNELS: ChannelKey[] = ['alt', 'speed']

type StationChannelKey = 'elevation' | 'azimuth' | 'range' | 'agc' | 'snr'

const STATION_CHANNELS: Array<{
  key: StationChannelKey
  label: string
  unit: string
  color: string
  digits: number
}> = [
  { key: 'elevation', label: '俯仰角 E', unit: '°', color: '#6ed8ff', digits: 1 },
  { key: 'azimuth', label: '方位角 A', unit: '°', color: '#b6a5ff', digits: 1 },
  { key: 'range', label: '斜距 R', unit: 'km', color: '#7de1c5', digits: 0 },
  { key: 'agc', label: 'AGC 电平', unit: 'dBm', color: '#ffc76a', digits: 1 },
  { key: 'snr', label: 'SNR', unit: 'dB', color: '#ff9e58', digits: 1 },
]

const flightValueFormat: Record<ChannelKey, (v: number) => string> = {
  alt: (v) => formatCount(v, 1),
  speed: (v) => formatCount(v, 3),
  downrange: (v) => formatCount(v, 0),
  vz: (v) => formatCount(v, 3),
  fpa: (v) => formatCount(v, 1),
  gLoad: (v) => formatCount(v, 2),
  q: (v) => formatCount(v, 1),
  mass: (v) => formatCount(v, 0),
}

function compactTick(key: ChannelKey, value: number): string {
  if (key === 'mass' && Math.abs(value) >= 1000) return `${(value / 1000).toFixed(0)}k`
  const digits = CHANNEL_META[key].digits
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`
  return formatCount(value, Math.min(digits, 2))
}

function stationActive(sample: LinkSample): boolean {
  return sample.active
}

export function TelemetryView({ model }: { model: MissionModel }) {
  const t = useThrottledTime(10)
  const seek = useSimulationStore((s) => s.seek)
  const selectedStationId = useSimulationStore((s) => s.selectedStationId)
  const selectStation = useSimulationStore((s) => s.selectStation)
  const [activeChannels, setActiveChannels] = useState<ChannelKey[]>(DEFAULT_CHANNELS)
  const [stationChannel, setStationChannel] = useState<StationChannelKey>('snr')

  const safeT = Math.max(0, Math.min(T_END, t))
  const current = sampleTrajectory(model.trajectory, safeT)
  const station = model.stations.find((s) => s.id === selectedStationId) ?? model.stations[0]
  const samples = model.links[station.id] ?? []
  const activeSamples = samples.filter(stationActive)

  const channelData = useMemo(() => {
    const result: Partial<Record<ChannelKey, ChartPoint[]>> = {}
    for (const key of FLIGHT_CHANNELS) result[key] = channelSeries(model, key)
    return result as Record<ChannelKey, ChartPoint[]>
  }, [model])

  const toggleChannel = (key: ChannelKey) => {
    setActiveChannels((prev) => {
      if (prev.includes(key)) {
        return prev.length === 1 ? prev : prev.filter((k) => k !== key)
      }
      if (prev.length >= 4) return prev
      return [...prev, key]
    })
  }

  const stationValue = (sample: LinkSample, key: StationChannelKey): number | null => {
    if (!sample.active) return null
    switch (key) {
      case 'elevation':
        return sample.elevationDeg
      case 'azimuth':
        return sample.azimuthDeg
      case 'range':
        return sample.rangeKm
      case 'agc':
        return sample.agcDbm
      case 'snr':
        return sample.snrPredDb
    }
  }

  const stationSeries = useMemo(() => {
    if (stationChannel === 'snr') {
      return [
        {
          key: 'snrPred',
          label: '预测 SNR',
          color: '#6ed8ff',
          points: samples.map((s) => ({ t: s.t, value: s.active ? s.snrPredDb : null })),
        },
        {
          key: 'snrMeasured',
          label: '模型估算 SNR',
          color: '#ff9e58',
          points: samples.map((s) => ({ t: s.t, value: s.active ? s.snrMeasuredDb : null })),
        },
      ]
    }
    const meta = STATION_CHANNELS.find((c) => c.key === stationChannel)!
    return [
      {
        key: stationChannel,
        label: meta.label,
        color: meta.color,
        points: samples.map((s) => ({ t: s.t, value: stationValue(s, stationChannel) })),
      },
    ]
  }, [samples, stationChannel])

  const currentStationSample = activeSamples.reduce<LinkSample | null>((best, sample) => {
    if (!best) return sample
    return Math.abs(sample.t - safeT) < Math.abs(best.t - safeT) ? sample : best
  }, null)
  const nearestIndex = currentStationSample ? activeSamples.indexOf(currentStationSample) : 0
  const tableRows = activeSamples.slice(Math.max(0, nearestIndex - 2), Math.max(0, nearestIndex - 2) + 6)
  const stationMeta = STATION_CHANNELS.find((c) => c.key === stationChannel)!
  const selectedSegment = model.taskSegments.find((segment) => segment.stationId === station.id)

  const exportCsv = () => {
    const header = 'time_s,T_plus,azimuth_deg,elevation_deg,range_km,AGC_dBm,SNR_measured_dB,SNR_predicted_dB,margin_dB\n'
    const body = activeSamples
      .map((s) =>
        [
          s.t.toFixed(1),
          formatMissionTime(s.t),
          s.azimuthDeg?.toFixed(2) ?? '',
          s.elevationDeg?.toFixed(2) ?? '',
          s.rangeKm?.toFixed(1) ?? '',
          s.agcDbm?.toFixed(2) ?? '',
          s.snrMeasuredDb?.toFixed(2) ?? '',
          s.snrPredDb?.toFixed(2) ?? '',
          s.marginDb?.toFixed(2) ?? '',
        ].join(','),
      )
      .join('\n')
    const blob = new Blob(['\ufeff' + header + body], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `mission-replay-${model.mission.id}-${station.id}-telemetry.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="view-stack">
      <section className="view-card">
        <div className="card-head">
          <div>
            <span className="eyebrow">FLIGHT TELEMETRY · 弹道遥测</span>
            <h3 className="card-title serif">沿同一条弹道，读每一秒</h3>
          </div>
          <span className="tag tag--orange">模型计算结果</span>
        </div>
        <p className="card-note">
          点击或拖动曲线可把全局时钟和右侧 3D 舞台带到对应时刻。最多同时对比 4 个通道。
        </p>
        <div className="tel-channel-picker" role="group" aria-label="选择弹道遥测通道">
          {FLIGHT_CHANNELS.map((key) => {
            const meta = CHANNEL_META[key]
            const on = activeChannels.includes(key)
            return (
              <button
                key={key}
                className={`tel-channel-chip ${on ? 'is-on' : ''}`}
                onClick={() => toggleChannel(key)}
                aria-pressed={on}
              >
                <i style={{ background: meta.color }} />
                {meta.label}
                <span className="mono">{meta.short}</span>
              </button>
            )
          })}
        </div>

        <div className={`tel-chart-grid ${activeChannels.length === 1 ? 'is-single' : ''}`}>
          {activeChannels.map((key) => {
            const meta = CHANNEL_META[key]
            const valueNow = current[chartFieldOf(key)] as number
            const displayValue = key === 'q' ? valueNow / 1000 : valueNow
            return (
              <article key={key} className="tel-chart-card">
                <header className="tel-chart-head">
                  <div className="tel-chart-title">
                    <span className="tel-chart-dot" style={{ background: meta.color }} />
                    <span>{meta.label}</span>
                    <span className="mono">{meta.short}</span>
                  </div>
                  <div className="tel-chart-now">
                    <span className="mono">{flightValueFormat[key](displayValue)}</span>
                    <small>{meta.unit}</small>
                  </div>
                </header>
                <LineChart
                  ariaLabel={`${meta.label}随时间变化曲线`}
                  series={[
                    {
                      key,
                      label: meta.label,
                      color: meta.color,
                      points: channelData[key],
                    },
                  ]}
                  tMin={0}
                  tMax={T_END}
                  height={188}
                  currentT={safeT}
                  onSeek={(value) => seek(value)}
                  valueFormat={flightValueFormat[key]}
                  tickFormat={(value) => compactTick(key, value)}
                  area
                  includeZero={key === 'q' || key === 'gLoad' || key === 'fpa' || key === 'alt'}
                />
              </article>
            )
          })}
        </div>
      </section>

      <section className="view-card">
        <div className="card-head">
          <div>
            <span className="eyebrow">GROUND EQUIPMENT · 地面设备遥测</span>
            <h3 className="card-title serif">测控弧段里的 A / E / AGC / SNR</h3>
          </div>
          <span className="tag">测控站配置 · 模型设备数据</span>
        </div>
        <p className="card-note">
          原型工程里的「数据查询」维度保留在这里：按站点 / 设备查看方位、俯仰、斜距、AGC 电平与信噪比。
          任务段之外没有数据，不以零填充。
        </p>

        <div className="tel-station-row">
          <div className="tel-station-tabs" role="group" aria-label="选择测控站">
            {model.stations.map((item) => (
              <button
                key={item.id}
                className={`tel-station-tab ${item.id === station.id ? 'is-active' : ''}`}
                onClick={() => selectStation(item.id)}
                aria-pressed={item.id === station.id}
              >
                <span className="mono">{item.code}</span>
                {item.shortName}
              </button>
            ))}
          </div>
          <span className="tel-station-window mono">
            {selectedSegment
              ? `${station.equipmentName} · ${formatMissionTime(selectedSegment.startSec)} – ${formatMissionTime(selectedSegment.endSec)}`
              : '本任务未排段'}
          </span>
        </div>

        <div className="tel-station-channel-row" role="group" aria-label="选择站点遥测参数">
          {STATION_CHANNELS.map((item) => (
            <button
              key={item.key}
              className={`tel-channel-chip tel-channel-chip--small ${stationChannel === item.key ? 'is-on' : ''}`}
              onClick={() => setStationChannel(item.key)}
              aria-pressed={stationChannel === item.key}
            >
              <i style={{ background: item.color }} />
              {item.label}
            </button>
          ))}
          <span className="tel-station-current mono">
            {currentStationSample
              ? `当前最近采样 ${formatMissionTime(currentStationSample.t)}`
              : '该任务段尚未开始'}
          </span>
        </div>

        <div className="tel-station-chart">
          <LineChart
            ariaLabel={`${station.name} ${stationMeta.label}曲线`}
            series={stationSeries}
            tMin={0}
            tMax={T_END}
            height={230}
            currentT={safeT}
            onSeek={(value) => seek(value)}
            valueFormat={(value) => formatCount(value, stationMeta.digits)}
            tickFormat={(value) => formatCount(value, stationMeta.digits > 1 ? 1 : stationMeta.digits)}
            thresholds={
              stationChannel === 'snr'
                ? [{ value: 6, label: '需求 SNR 6 dB', color: '#ffc76a' }, { value: 12, label: '余量目标 12 dB', color: '#6de0b5' }]
                : undefined
            }
            includeZero={stationChannel === 'elevation'}
            bands={model.risks
              .filter((risk) => risk.stationId === station.id)
              .map((risk) => ({ start: risk.startSec, end: risk.endSec }))}
          />
          <div className="tel-station-legend">
            {stationSeries.map((series) => (
              <span key={series.key}>
                <i style={{ background: series.color }} />
                {series.label}
              </span>
            ))}
            <span className="tel-legend-note">悬停读值 · 点击定位时刻</span>
          </div>
        </div>

        <div className="tel-table-head">
          <span className="eyebrow">
            <Table2 size={11} /> RAW SAMPLE · 当前时刻附近的原始记录
          </span>
          <button className="tel-export-btn" onClick={exportCsv} title="导出当前站点全部任务段数据">
            <FileDown size={13} /> 导出 CSV
          </button>
        </div>
        <div className="tel-table-wrap">
          <table className="tel-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>俯仰 E / °</th>
                <th>方位 A / °</th>
                <th>斜距 / km</th>
                <th>AGC / dBm</th>
                <th>SNR 测 / dB</th>
                <th>SNR 预 / dB</th>
                <th>余量 / dB</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((sample) => (
                <tr
                  key={sample.t}
                  className={currentStationSample?.t === sample.t ? 'is-current' : ''}
                  onClick={() => seek(sample.t)}
                >
                  <td className="mono">{formatMissionTime(sample.t)}</td>
                  <td className="mono">{sample.elevationDeg?.toFixed(1) ?? '—'}</td>
                  <td className="mono">{sample.azimuthDeg?.toFixed(1) ?? '—'}</td>
                  <td className="mono">{sample.rangeKm?.toFixed(0) ?? '—'}</td>
                  <td className="mono">{sample.agcDbm?.toFixed(1) ?? '—'}</td>
                  <td className="mono">{sample.snrMeasuredDb?.toFixed(1) ?? '—'}</td>
                  <td className="mono">{sample.snrPredDb?.toFixed(1) ?? '—'}</td>
                  <td className="mono">{sample.marginDb?.toFixed(1) ?? '—'}</td>
                </tr>
              ))}
              {!tableRows.length && (
                <tr>
                  <td colSpan={8} className="tel-table-empty">
                    当前站点没有可用任务段
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function chartFieldOf(key: ChannelKey): 'altKm' | 'speedKmS' | 'downrangeKm' | 'verticalSpeedKmS' | 'fpaDeg' | 'gLoad' | 'qPa' | 'massKg' {
  switch (key) {
    case 'alt':
      return 'altKm'
    case 'speed':
      return 'speedKmS'
    case 'downrange':
      return 'downrangeKm'
    case 'vz':
      return 'verticalSpeedKmS'
    case 'fpa':
      return 'fpaDeg'
    case 'gLoad':
      return 'gLoad'
    case 'q':
      return 'qPa'
    case 'mass':
      return 'massKg'
  }
}
