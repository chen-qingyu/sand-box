import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Layers,
  LocateFixed,
  TriangleAlert,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { PlaybackBar } from '../components/PlaybackBar'
import { CHANNEL_META } from '../data/catalog'
import { T_END, T_MIN, sampleTrajectory } from '../domain/flight'
import { formatCount, formatMissionTime, formatStopwatch } from '../domain/format'
import type { MissionModel } from '../domain/model'
import { flightPhaseInfo } from '../domain/phase'
import { SceneCanvas } from '../scene/SceneCanvas'
import { LAUNCH_CUT_SEC } from '../scene/scales'
import { resolveViewDomain, useSimulationStore } from '../store/simulation'
import type { Origin, RiskFinding } from '../domain/types'
import './Replay.css'

const ORIGIN_LABEL: Record<Origin, string> = {
  public: '公开基线',
  derived: '模型推导',
  simulated: '合成',
  assumed: '模型假设',
}

function OriginTag({ origin }: { origin: Origin }) {
  return <span className={`origin-tag origin-tag--${origin}`}>{ORIGIN_LABEL[origin]}</span>
}

function PhasePanel({ model }: { model: MissionModel }) {
  const t = useSimulationStore((s) => s.t)
  const selectedEventId = useSimulationStore((s) => s.selectedEventId)
  const selectEvent = useSimulationStore((s) => s.selectEvent)
  const phase = flightPhaseInfo(model, t)
  const selected = selectedEventId ? model.events.find((e) => e.id === selectedEventId) : undefined
  const displayEvent = selected ?? phase.previous ?? model.events[0]
  const idx = model.events.findIndex((e) => e.id === displayEvent.id)
  const prev = idx > 0 ? model.events[idx - 1] : undefined
  const next = idx < model.events.length - 1 ? model.events[idx + 1] : undefined
  const progress = Math.max(0, Math.min(100, ((t - T_MIN) / (T_END - T_MIN)) * 100))

  return (
    <aside className="replay-panel phase-panel">
      <div className="rp-head">
        <span className="eyebrow">FLIGHT PHASE</span>
        <span className="mono rp-head-code">{phase.code}</span>
      </div>
      <div className="phase-mission">
        <span className="mono phase-mission-code">{model.mission.code}</span>
        <span>{model.mission.name}</span>
        <span className="phase-mission-sep" />
        <span>{model.mission.designation}</span>
      </div>

      <div className="phase-label serif" key={phase.label}>
        {phase.label}
      </div>
      <div className="phase-clock mono">T{formatStopwatch(t)}</div>

      <div className="phase-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      <div className="phase-event">
        <div className="phase-event-head">
          <span className="eyebrow">{selected ? 'SELECTED EVENT' : 'LAST EVENT'}</span>
          <OriginTag origin={displayEvent.origin} />
        </div>
        <div className="phase-event-title">{displayEvent.label}</div>
        <p className="phase-event-desc">{displayEvent.description}</p>
        <div className="phase-event-time mono">
          {formatMissionTime(displayEvent.tSec)}
          {displayEvent.sourceId && <span> · 来源 {displayEvent.sourceId}</span>}
        </div>
      </div>

      <div className="phase-nav">
        <button
          className="phase-nav-btn"
          disabled={!prev}
          onClick={() => prev && selectEvent(prev.id)}
        >
          <ChevronLeft size={14} /> 上一节点
        </button>
        <button
          className="phase-nav-btn"
          disabled={!next}
          onClick={() => next && selectEvent(next.id)}
        >
          下一节点 <ChevronRight size={14} />
        </button>
      </div>
    </aside>
  )
}

function HudPanel({ model }: { model: MissionModel }) {
  const t = useSimulationStore((s) => s.t)
  const safeT = Math.max(0, t)
  const sample = sampleTrajectory(model.trajectory, safeT)
  const phase = flightPhaseInfo(model, t)
  const isCounting = t < 0
  const lastSample = model.trajectory[model.trajectory.length - 1]
  const maxQ = model.ascentStats.maxQPa
  const maxG = model.ascentStats.maxG

  const metrics = [
    {
      key: 'alt',
      label: '高度',
      en: 'ALT',
      value: isCounting ? '—' : formatCount(sample.altKm, 1),
      unit: 'km',
      ratio: isCounting ? 0 : Math.min(1, sample.altKm / model.ascentStats.targetAltKm),
      color: CHANNEL_META.alt.color,
    },
    {
      key: 'speed',
      label: '速度',
      en: 'VEL',
      value: isCounting ? '—' : sample.speedKmS.toFixed(3),
      unit: 'km/s',
      ratio: isCounting ? 0 : Math.min(1, sample.speedKmS / model.ascentStats.targetSpeedKmS),
      color: CHANNEL_META.speed.color,
    },
    {
      key: 'downrange',
      label: '射程',
      en: 'RANGE',
      value: isCounting ? '—' : formatCount(sample.downrangeKm, 0),
      unit: 'km',
      ratio: isCounting ? 0 : Math.min(1, sample.downrangeKm / Math.max(1, lastSample.downrangeKm)),
      color: CHANNEL_META.downrange.color,
    },
    {
      key: 'q',
      label: '动压',
      en: 'Q',
      value: isCounting ? '—' : formatCount(sample.qPa / 1000, 1),
      unit: 'kPa',
      ratio: isCounting ? 0 : Math.min(1, sample.qPa / Math.max(1, maxQ)),
      color: CHANNEL_META.q.color,
    },
    {
      key: 'gLoad',
      label: '过载',
      en: 'G-LOAD',
      value: isCounting ? '—' : sample.gLoad.toFixed(2),
      unit: 'g',
      ratio: isCounting ? 0 : Math.min(1, sample.gLoad / Math.max(1, maxG)),
      color: CHANNEL_META.gLoad.color,
    },
    {
      key: 'mass',
      label: '质量',
      en: 'MASS',
      value: formatCount(sample.massKg / 1000, 1),
      unit: 't',
      ratio: Math.min(1, sample.massKg / 249600),
      color: CHANNEL_META.mass.color,
    },
  ]

  return (
    <aside className="replay-panel hud-panel">
      <div className="rp-head">
        <span className="eyebrow">TELEMETRY · 演示遥测</span>
        <span className="hud-live">
          <span className="hud-live-dot" /> SIM
        </span>
      </div>
      <div className="hud-grid">
        {metrics.map((metric) => (
          <div key={metric.key} className="hud-cell">
            <div className="hud-cell-head">
              <span className="hud-label">{metric.label}</span>
              <span className="hud-en mono">{metric.en}</span>
            </div>
            <div className="hud-value-row">
              <span className="hud-value mono">{metric.value}</span>
              <span className="hud-unit mono">{metric.unit}</span>
            </div>
            <div className="hud-meter" aria-hidden="true">
              <span style={{ width: `${metric.ratio * 100}%`, background: metric.color }} />
            </div>
          </div>
        ))}
      </div>
      <div className="hud-foot">
        <span className="mono">STAGE · {phase.stageLabel}</span>
        <span className="hud-foot-sep" />
        <span>目标 {model.ascentStats.targetAltKm} km SSO</span>
        <span className="hud-foot-model mono">MODEL</span>
      </div>
    </aside>
  )
}

function ViewPanel() {
  const preset = useSimulationStore((s) => s.cameraPreset)
  const domain = useSimulationStore((s) => resolveViewDomain(s.cameraPreset, s.t, s.viewDomain))
  const layers = useSimulationStore((s) => s.layers)
  const setCameraPreset = useSimulationStore((s) => s.setCameraPreset)
  const toggleLayer = useSimulationStore((s) => s.toggleLayer)
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)
  const [seekNotice, setSeekNotice] = useState<string | null>(null)

  const cameras: Array<{ id: 'auto' | 'overview' | 'launch' | 'inspect'; label: string; hint: string }> = [
    { id: 'auto', label: '自动', hint: '随飞行阶段自动选尺度：发射场 → 轨道图' },
    { id: 'overview', label: '全景', hint: '整颗地球的轨道图' },
    { id: 'launch', label: '发射场', hint: '太原 LC-9 · 1:1 米制；不在窗口时定位到 T−6' },
    { id: 'inspect', label: '箭体', hint: '检视箭体、分离与抛罩；不是地理视图' },
  ]
  const layerItems: Array<{ key: keyof typeof layers; label: string }> = [
    { key: 'trajectory', label: '弹道' },
    { key: 'orbit', label: '目标轨道' },
    { key: 'links', label: '测控链路' },
    { key: 'risks', label: '风险标记' },
    { key: 'labels', label: '标签' },
  ]

  return (
    <aside className="replay-panel view-panel">
      <div className="rp-head">
        <span className="eyebrow">CAMERA</span>
        <span className="view-drag-hint">拖拽可自由观察</span>
      </div>
      <div className="view-camera-row">
        {cameras.map((cam) => (
          <button
            key={cam.id}
            className={`view-cam-btn ${preset === cam.id ? 'is-active' : ''}`}
            title={cam.hint}
            onClick={() => {
              cancelDirector()
              if (cam.id === 'launch') {
                const state = useSimulationStore.getState()
                if (state.t < T_MIN || state.t >= LAUNCH_CUT_SEC) {
                  useSimulationStore.setState({
                    t: -6,
                    playing: false,
                    selectedEventId: null,
                  })
                  setSeekNotice('已定位到 T−6 发射场镜头')
                  window.setTimeout(() => setSeekNotice(null), 2600)
                }
              }
              setCameraPreset(cam.id)
            }}
          >
            {cam.label}
          </button>
        ))}
      </div>
      {preset === 'free' && <div className="view-free-note">自由视角中 · 点「自动」交还镜头导演</div>}
      {seekNotice && (
        <div className="view-free-note" role="status">
          {seekNotice}
        </div>
      )}

      <div className="view-layers-head">
        <span className="eyebrow">
          <Layers size={11} /> LAYERS
        </span>
      </div>
      <div className="view-layer-row">
        {layerItems.map((layer) => (
          <button
            key={layer.key}
            className={`view-layer-chip ${layers[layer.key] ? 'is-on' : ''}`}
            aria-pressed={layers[layer.key]}
            onClick={() => toggleLayer(layer.key)}
          >
            <i />
            {layer.label}
          </button>
        ))}
      </div>
      <div className="view-foot">
        <LocateFixed size={11} />
        {domain === 'pad'
          ? '发射场 1:1 米制 · 基地为示意性重建，摆杆与烟尘为艺术化动效'
          : domain === 'inspect'
            ? '箭体检视 · 外形 1:1，非地理视图'
            : '轨道图按真实比例 · 飞行器只以标记显示'}
      </div>
    </aside>
  )
}

function activeRiskAt(model: MissionModel, t: number): RiskFinding | undefined {
  const active = model.risks.filter((risk) => t >= risk.startSec && t <= risk.endSec)
  if (!active.length) return undefined
  return active.find((r) => r.severity === 'critical') ?? active[0]
}

function RiskToast({ model }: { model: MissionModel }) {
  const t = useSimulationStore((s) => s.t)
  const selectRisk = useSimulationStore((s) => s.selectRisk)
  const setAnalysisTab = useSimulationStore((s) => s.setAnalysisTab)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  const risk = activeRiskAt(model, t)
  if (!risk) return undefined
  const isCritical = risk.severity === 'critical'
  return (
    <div className={`risk-toast ${isCritical ? 'risk-toast--critical' : ''}`} role="status">
      <span className="risk-toast-icon">
        <TriangleAlert size={16} />
      </span>
      <div className="risk-toast-copy">
        <span className="eyebrow">
          {isCritical ? 'CRITICAL' : 'WARNING'} · {formatMissionTime(risk.startSec)} – {formatMissionTime(risk.endSec)} · 模型输出
        </span>
        <strong>{risk.title}</strong>
      </div>
      <button
        className="risk-toast-action"
        onClick={() => {
          selectRisk(risk.id)
          setAnalysisTab(risk.stationId ? 'link' : 'risk')
          setWorkspace('analysis')
        }}
      >
        查看依据 <ArrowRight size={13} />
      </button>
    </div>
  )
}

function directorCaption(model: MissionModel, t: number): { step: string; title: string; text: string } {
  const stats = model.ascentStats
  const stageSep = model.events.find((e) => e.id === 'stage-sep')?.tSec ?? 156.659
  const fairing = model.events.find((e) => e.id === 'fairing')?.tSec ?? 195.659
  const meco = model.events.find((e) => e.id === 'meco')?.tSec ?? 322.59
  const cutoff = model.events.find((e) => e.id === 'vernier-cutoff')?.tSec ?? 747.7
  const sep = model.events.find((e) => e.id === 'payload-sep')?.tSec ?? 779.7

  if (t < 0) {
    return {
      step: '01 / 开场',
      title: '太原 · 长征二号丁遥 90',
      text: '一颗地球，一次飞行。任务事实来自公开报道，飞行剖面在公开 LM-2D 时序约束下由演示模型生成。',
    }
  }
  if (t < 17) {
    return {
      step: '02 / 起飞',
      title: 'T+0 离架',
      text: '一级推力约 2.96 MN，起飞质量约 249.6 t（公开资料汇总）。发射场镜头为 1:1 米制；过塔后切到轨道图，只留飞行标记。',
    }
  }
  if (t < stats.maxQTime) {
    return {
      step: '03 / 程序转弯',
      title: `发射方位 ${model.launchAzimuthDeg.toFixed(1)}°`,
      text: '俯仰程序连续下压，火箭沿太原发射走廊向南偏西飞行；方位由场址纬度与目标倾角推导。',
    }
  }
  if (t < stageSep) {
    return {
      step: '04 / 最大动压',
      title: `Max-Q · ${(stats.maxQPa / 1000).toFixed(1)} kPa`,
      text: `动压峰值出现在 ${formatMissionTime(stats.maxQTime)}，由演示弹道积分求得的派生量。`,
    }
  }
  if (t < fairing) {
    return {
      step: '05 / 一、二级分离',
      title: '二级主发动机接力',
      text: '公开 LM-2D 时序节点 T+02:36.7；分离后一级不再提供推力，二级主发动机工作。',
    }
  }
  if (t < meco) {
    return {
      step: '06 / 抛整流罩',
      title: '载荷暴露 · 二级主机加速',
      text: '公开时序节点 T+03:15.7。抛整流罩后气动阻力大幅下降，二级主机继续加速。',
    }
  }
  if (t < cutoff) {
    return {
      step: '07 / 游机末速修正',
      title: '主机关机 · 游机继续工作',
      text: `二级主机关机于 ${formatMissionTime(meco)}，游动发动机持续修正末速直到 ${formatMissionTime(cutoff)}。`,
    }
  }
  if (t < sep) {
    return {
      step: '08 / 末段滑行',
      title: '发动机关机 · 惯性滑行',
      text: '所有发动机已关机，二级与载荷组合体惯性滑行，等待星箭分离窗口。',
    }
  }
  return {
    step: '09 / 入轨',
    title: `星箭分离 · ${stats.finalAltKm.toFixed(0)} km`,
    text: `演示入轨速度 ${stats.finalSpeedKmS.toFixed(2)} km/s，路径角 ${stats.finalFpaDeg.toFixed(2)}°；目标为太阳同步轨道。`,
  }
}

function ScaleBadge() {
  const domain = useSimulationStore((s) => resolveViewDomain(s.cameraPreset, s.t, s.viewDomain))
  const text = domain === 'pad'
    ? '1:1 发射场 · 米制'
    : domain === 'inspect'
      ? '箭体检视 · 非地理视'
      : '轨道图 · 真实比例'
  return (
    <div className={`scale-badge scale-badge--${domain}`} role="status" aria-live="polite">
      <span className="scale-badge-kicker mono">SCALE</span>
      <span>{text}</span>
    </div>
  )
}

function DirectorCaption({ model }: { model: MissionModel }) {
  const t = useSimulationStore((s) => s.t)
  const text = directorCaption(model, t)
  return (
    <div className="director-caption" role="status">
      <div className="director-caption-index">
        <Clapperboard size={14} />
        <span className="mono">{text.step}</span>
      </div>
      <div className="director-caption-copy">
        <strong className="serif">{text.title}</strong>
        <span>{text.text}</span>
      </div>
      <span className="director-caption-tail eyebrow">DIRECTOR · AUTO</span>
    </div>
  )
}

export function Replay() {
  const missionId = useSimulationStore((s) => s.missionId)
  const director = useSimulationStore((s) => s.director)
  const model = useMemo(() => {
    // Reuse the cached model built for the selected mission.
    return getModel(missionId)
  }, [missionId])

  return (
    <section className="replay" aria-label="任务推演">
      <div className="replay-canvas">
        <SceneCanvas variant="replay" />
      </div>
      <div className="replay-shade" aria-hidden="true" />
      <ScaleBadge />

      <PhasePanel model={model} />
      <HudPanel model={model} />
      <ViewStack />
      <RiskToast model={model} />
      {director && <DirectorCaption model={model} />}

      <div className="replay-playback">
        <PlaybackBar model={model} />
      </div>
      <div className="replay-credit mono">
        PUBLIC FACTS · 3-DOF DEMO MODEL · {model.mission.code} / {model.mission.designation}
      </div>
    </section>
  )
}

function ViewStack() {
  return (
    <div className="replay-view-stack">
      <ViewPanel />
    </div>
  )
}

import { getMissionModel as getModel } from '../domain/model'
