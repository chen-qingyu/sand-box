import { ArrowRight, Clapperboard, Database, Play, Rocket } from 'lucide-react'
import { getMission } from '../data/catalog'
import { getMissionModel } from '../store/missionData'
import { formatCount } from '../domain/format'
import { SceneCanvas } from '../scene/SceneCanvas'
import { useSimulationStore } from '../store/simulation'
import './Overview.css'

export function Overview() {
  const missionId = useSimulationStore((s) => s.missionId)
  const setShowMissionSwitcher = useSimulationStore((s) => s.setShowMissionSwitcher)
  const setShowSources = useSimulationStore((s) => s.setShowSources)
  const startReplay = useSimulationStore((s) => s.startReplay)
  const startDirector = useSimulationStore((s) => s.startDirector)
  const mission = getMission(missionId)
  const model = getMissionModel(missionId)
  const site = model.launchSite

  const titleParts = mission.name.split(' ')
  const titleMain = titleParts[0]
  const titleTail = titleParts.slice(1).join(' ')

  const stats = [
    {
      label: '发射时间',
      value: mission.liftoffLocal.split(' ')[1] ?? mission.liftoffLocal,
      sub: `${mission.liftoffLocal.split(' ')[0]} · 北京时间`,
    },
    {
      label: '运载火箭',
      value: '长二丁',
      sub: mission.designation,
    },
    {
      label: '目标轨道',
      value: 'SSO',
      sub:
        mission.publicOrbit.altitudeLabel === '未公开'
          ? '太阳同步轨道 · 高度未公开'
          : `${mission.publicOrbit.altitudeLabel} · ${mission.publicOrbit.inclinationLabel.replace('约 ', '')}`,
    },
    {
      label: '载荷',
      value: `${mission.payloadCount} 颗`,
      sub: mission.payloadHighlights.slice(0, 2).join(' · ') + (mission.payloadHighlights.length > 2 ? ' 等' : ''),
    },
  ]

  return (
    <section className="overview" aria-label="态势总览">
      <div className="overview-copy">
        <div className="ov-kicker fade-up" style={{ animationDelay: '40ms' }}>
          <span className="ov-kicker-dot" />
          <span>任务档案 01</span>
          <span className="ov-kicker-rule" />
          <span>{mission.code}</span>
          {mission.primary && <span className="tag tag--orange">主推演</span>}
        </div>

        <h1 className="ov-title serif fade-up" style={{ animationDelay: '110ms' }}>
          <span>{titleMain}</span>
          {titleTail && <span className="ov-title-tail">{titleTail}</span>}
        </h1>

        <div className="ov-subline fade-up" style={{ animationDelay: '180ms' }}>
          <span className="ov-subline-accent">{mission.designation}</span>
          <span className="ov-dot" />
          <span>{mission.tagline}</span>
        </div>

        <p className="ov-summary fade-up" style={{ animationDelay: '250ms' }}>
          {mission.summary}
        </p>

        <div className="ov-actions fade-up" style={{ animationDelay: '330ms' }}>
          <button className="btn btn--primary ov-cta" onClick={startReplay}>
            <Play size={16} fill="currentColor" /> 开始推演
            <ArrowRight size={15} />
          </button>
          <button className="btn ov-cta-ghost" onClick={startDirector} title="自动播放约 90 秒的完整叙事（D）">
            <Clapperboard size={16} /> 汇报导播
          </button>
          <button
            className="ov-text-btn"
            onClick={() => setShowMissionSwitcher(true)}
            title="切换任务档案（M）"
          >
            切换任务 <span className="mono">M</span>
          </button>
        </div>

        <div className="ov-source-note fade-up" style={{ animationDelay: '410ms' }}>
          <span className="ov-source-line" />
          <span>{mission.facts[0]?.value} · {site.name}</span>
          <button onClick={() => setShowSources(true)} className="ov-source-link">
            <Database size={12} /> 数据来源与方法
          </button>
        </div>
      </div>

      <div className="overview-visual" aria-label="WGS84 三维地球：真实地形、场址与公开轨道方向">
        <div className="overview-canvas">
          <SceneCanvas variant="overview" />
        </div>

        <div className="ov-visual-top fade-in" style={{ animationDelay: '260ms' }}>
          <div className="ov-instrument">
            <span className="eyebrow">ASCENT MODEL</span>
            <div className="ov-instrument-main">
              <Rocket size={15} />
              <span>WGS84 · 3-DOF 质心弹道</span>
            </div>
            <div className="ov-instrument-rows">
              <span>
                发射方位 <b className="mono">{model.launchAzimuthDeg.toFixed(2)}°</b>
              </span>
              <span>
                推演时长 <b className="mono">800 s</b>
              </span>
            </div>
            <span className="ov-instrument-foot">目标倾角 {mission.simulation.inclinationDeg.toFixed(2)}° → 方位由场址推导</span>
          </div>
        </div>

        <div className="ov-visual-bottom fade-in" style={{ animationDelay: '520ms' }}>
          <div className="ov-coord">
            <span className="eyebrow">OBSERVATION</span>
            <span className="mono">{site.latDeg.toFixed(3)}°N · {site.lonDeg.toFixed(3)}°E</span>
            <span className="ov-coord-note">{site.shortName} · WGS84 · 椭球高 {site.heightM} m</span>
          </div>
          <div className="ov-visual-right">
            <span className="ov-live-dot" />
            <span>模型推演</span>
            <span className="ov-visual-sep" />
            <span className="mono">{formatCount(model.trajectory.length)} samples</span>
          </div>
        </div>
      </div>

      <div className="ov-stats fade-up" style={{ animationDelay: '450ms' }}>
        {stats.map((stat) => (
          <div className="ov-stat" key={stat.label}>
            <span className="ov-stat-label eyebrow">{stat.label}</span>
            <span className="ov-stat-value serif">{stat.value}</span>
            <span className="ov-stat-sub">{stat.sub}</span>
          </div>
        ))}
      </div>

      <div className="ov-hint mono">
        <span><kbd>Space</kbd> 播放 / 暂停</span>
        <span><kbd>D</kbd> 导播</span>
        <span><kbd>M</kbd> 切换档案</span>
        <span>拖拽旋转 · 滚轮缩放 · 点击站点</span>
      </div>
    </section>
  )
}
