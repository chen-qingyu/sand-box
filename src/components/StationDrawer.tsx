import { Activity, Clock3, MapPin, Radio } from 'lucide-react'
import { formatMissionTime } from '../domain/format'
import { getMissionModel } from '../store/missionData'
import { useSimulationStore } from '../store/simulation'
import { DrawerShell } from './DrawerShell'
import './StationDrawer.css'

export function StationDrawer() {
  const missionId = useSimulationStore((s) => s.missionId)
  const t = useSimulationStore((s) => s.t)
  const setShowStations = useSimulationStore((s) => s.setShowStations)
  const selectStation = useSimulationStore((s) => s.selectStation)
  const setAnalysisTab = useSimulationStore((s) => s.setAnalysisTab)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  const setTime = useSimulationStore((s) => s.setTime)
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)
  const selectedStationId = useSimulationStore((s) => s.selectedStationId)
  const model = getMissionModel(missionId)

  return (
    <DrawerShell
      eyebrow="GROUND SEGMENT · 测控布站"
      title="测控站点"
      onClose={() => setShowStations(false)}
    >
      <div className="stations-drawer">
        <p className="station-intro">
          {model.stations.length} 个测控站以 WGS84 椭球上的真实经纬高表达；站址来自公开近似资料，控制点精度需实测校准，
          设备名与链路为任务数据配置，任务段由椭球法线下的可见性推导。点击地球站点标记也会选中此处。
        </p>
        {model.stations.map((station) => {
          const segment = model.taskSegments.find((s) => s.stationId === station.id)
          const samples = model.links[station.id]
          const activeSamples = samples.filter((s) => s.active && s.elevationDeg !== null)
          const maxEl = activeSamples.length
            ? Math.max(...activeSamples.map((s) => s.elevationDeg ?? 0))
            : null
          const maxElSample = maxEl !== null ? activeSamples.find((s) => s.elevationDeg === maxEl) : null
          const isActive = !!segment && t >= segment.startSec && t <= segment.endSec
          const accepted = activeSamples.filter((s) => s.marginDb !== null)
          const minMargin = accepted.length ? Math.min(...accepted.map((s) => s.marginDb ?? 99)) : null

          return (
            <article
              key={station.id}
              className={`station-card ${isActive ? 'is-active' : ''} ${selectedStationId === station.id ? 'is-selected' : ''}`}
            >
              <div className="station-card-head">
                <span className="station-code mono">{station.code}</span>
                <div>
                  <h3 className="station-name">{station.name}</h3>
                  <span className="station-note">{station.note}</span>
                </div>
                <span className={`tag ${isActive ? 'tag--orange' : ''}`}>
                  <Radio size={11} /> {isActive ? '跟踪中' : segment ? '待机' : '未排段'}
                </span>
              </div>

              <div className="station-facts">
                <div>
                  <span className="station-fact-label">
                    <MapPin size={11} /> 站址
                  </span>
                  <span className="station-fact-value mono">
                    {station.latDeg.toFixed(3)}°N / {station.lonDeg.toFixed(3)}°E · h {station.heightM} m
                  </span>
                </div>
                <div>
                  <span className="station-fact-label">
                    <Activity size={11} /> 设备
                  </span>
                  <span className="station-fact-value">{station.equipmentName}</span>
                </div>
                <div>
                  <span className="station-fact-label">
                    <Clock3 size={11} /> 任务段
                  </span>
                  <span className="station-fact-value mono">
                    {segment
                      ? `${formatMissionTime(segment.startSec)} – ${formatMissionTime(segment.endSec)}`
                      : '本任务未排段'}
                  </span>
                </div>
                <div>
                  <span className="station-fact-label">几何 / 链路</span>
                  <span className="station-fact-value mono">
                    {segment ? `最高仰角 ${maxEl?.toFixed(1)}° · 最低余量 ${minMargin?.toFixed(1)} dB` : '—'}
                  </span>
                </div>
              </div>

              <div className="station-card-foot">
                <span className="station-elevation-note mono">
                  mask {station.maskDeg}° · peak @ {maxElSample ? formatMissionTime(maxElSample.t) : '—'}
                </span>
                <div className="station-card-actions">
                  <button
                    className="btn btn--ghost btn--small"
                    disabled={!segment}
                    onClick={() => {
                      if (!segment) return
                      cancelDirector()
                      setTime(segment.startSec)
                      setWorkspace('replay')
                      setShowStations(false)
                    }}
                  >
                    定位弧段
                  </button>
                  <button
                    className="btn btn--ghost btn--small"
                    disabled={!segment}
                    onClick={() => {
                      cancelDirector()
                      selectStation(station.id)
                      setAnalysisTab('telemetry')
                      setWorkspace('analysis')
                      setShowStations(false)
                    }}
                  >
                    查看遥测
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </DrawerShell>
  )
}
