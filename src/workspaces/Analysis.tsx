import {
  Activity,
  ArrowUpRight,
  BadgeCheck,
  ChartNoAxesCombined,
  Clock3,
  Radio,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { getMission } from '../data/catalog'
import { formatMissionTime, formatStopwatch } from '../domain/format'
import { getMissionModel } from '../store/missionData'
import { flightPhaseInfo } from '../domain/phase'
import { SceneCanvas } from '../scene/SceneCanvas'
import { useThrottledTime } from '../store/hooks'
import { useSimulationStore, type AnalysisTab } from '../store/simulation'
import { CompareView } from './analysis/CompareView'
import { EvaluationView } from './analysis/EvaluationView'
import { LinkView } from './analysis/LinkView'
import { RiskView } from './analysis/RiskView'
import { TelemetryView } from './analysis/TelemetryView'
import './Analysis.css'
import './analysis/views.css'

const TABS: Array<{
  id: AnalysisTab
  index: string
  label: string
  en: string
  blurb: string
  Icon: typeof Activity
}> = [
  {
    id: 'compare',
    index: '01',
    label: '参数比对',
    en: 'PARAMETER DIFF',
    blurb: '同型号任务并排对照。公开事实、模型推导与模型计算分层呈现，差异一眼可见。',
    Icon: ChartNoAxesCombined,
  },
  {
    id: 'telemetry',
    index: '02',
    label: '遥测数据',
    en: 'TELEMETRY',
    blurb: '弹道遥测与地面设备遥测。沿同一条弹道读每一秒，曲线、游标与 3D 舞台共享一个时钟。',
    Icon: Activity,
  },
  {
    id: 'link',
    index: '03',
    label: '链路电平',
    en: 'LINK MARGIN',
    blurb: '每个测控站任务段内的预测 SNR、模型估算 SNR 与需求门限，低仰角风险有据可查。',
    Icon: Radio,
  },
  {
    id: 'risk',
    index: '04',
    label: '风险分析',
    en: 'RISK REGISTER',
    blurb: '把覆盖空窗与链路余量告警放回时间轴和地球。每条发现都有证据、门限与处置建议。',
    Icon: TriangleAlert,
  },
  {
    id: 'evaluation',
    index: '05',
    label: '综合评估',
    en: 'EVALUATION',
    blurb: '四个维度、透明等权、证据可展开。它评估的是推演结果内部的一致性，模型假设与适用范围见系统说明。',
    Icon: BadgeCheck,
  },
]

function AnalysisHeader({ model }: { model: ReturnType<typeof getMissionModel> }) {
  const tab = useSimulationStore((s) => s.analysisTab)
  const t = useThrottledTime(6)
  const meta = TABS.find((item) => item.id === tab)!
  const phase = flightPhaseInfo(model, t)
  return (
    <header className="an-header">
      <div className="an-header-main">
        <span className="eyebrow">03 / ANALYSIS · {meta.en}</span>
        <div className="an-header-title-row">
          <h1 className="an-title serif">{meta.label}</h1>
          <span className="an-header-index mono">{meta.index} / 05</span>
        </div>
        <p className="an-blurb">{meta.blurb}</p>
      </div>
      <div className="an-header-right">
        <div className="an-header-clock">
          <span className="eyebrow">SHARED CLOCK · {phase.label}</span>
          <span className="an-header-time mono">T{formatStopwatch(t)}</span>
        </div>
        <div className="an-header-mission">
          <span className="mono an-header-code">{model.mission.code}</span>
          <span>{model.mission.name}</span>
        </div>
      </div>
    </header>
  )
}

function LiveStage({ model }: { model: ReturnType<typeof getMissionModel> }) {
  const t = useThrottledTime(8)
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  const phase = flightPhaseInfo(model, t)
  const bestEvent = phase.previous

  return (
    <aside className="an-side">
      <div className="live-card">
        <div className="live-head">
          <span className="eyebrow">LIVE STAGE · 3D 联动</span>
          <span className="live-time mono">T{formatStopwatch(t)}</span>
        </div>
        <div className="live-canvas">
          <SceneCanvas variant="mini" />
          <div className="live-canvas-overlay">
            <span className="live-phase">{phase.label}</span>
            <span className="live-phase-code mono">{phase.code}</span>
          </div>
          <div className="live-corner live-corner--tl" />
          <div className="live-corner live-corner--br" />
        </div>
        <div className="live-foot">
          <span className="mono">{model.mission.designation}</span>
          <span className="live-foot-sep" />
          <span>{model.mission.tagline}</span>
        </div>
      </div>

      <div className="live-focus-card">
        <span className="eyebrow">CURRENT FOCUS</span>
        <strong>{bestEvent?.label ?? '—'}</strong>
        <span className="live-focus-time mono">{bestEvent ? formatMissionTime(bestEvent.tSec) : ''}</span>
        <p>{bestEvent?.description}</p>
      </div>

      <div className="live-risk-card">
        <div className="live-risk-head">
            <span className="eyebrow">EVALUATION SCORECARD</span>
          <span className="live-risk-grade mono">{model.evaluation.grade}</span>
        </div>
        <div className="live-risk-row">
          <span>风险发现</span>
          <b className="mono">{model.risks.length}</b>
        </div>
        <div className="live-risk-row">
          <span>综合评分</span>
          <b className="mono">{model.evaluation.total} / 100</b>
        </div>
        <div className="live-risk-row">
          <span>测控覆盖</span>
          <b className="mono">{(model.coverage.coverageRatio * 100).toFixed(1)}%</b>
        </div>
      </div>

      <div className="live-hint">
        <Clock3 size={13} />
        <span>点击任意曲线、事件或风险卡片，3D 舞台与共享时钟会同步到同一时刻。</span>
      </div>

      <button
        className="live-enter-btn"
        onClick={() => {
          cancelDirector()
          setWorkspace('replay')
        }}
      >
        进入任务推演 <ArrowUpRight size={14} />
      </button>
    </aside>
  )
}

export function Analysis() {
  const missionId = useSimulationStore((s) => s.missionId)
  const tab = useSimulationStore((s) => s.analysisTab)
  const setAnalysisTab = useSimulationStore((s) => s.setAnalysisTab)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)
  const setShowSources = useSimulationStore((s) => s.setShowSources)
  const model = getMissionModel(missionId)
  const mission = getMission(missionId)
  const t = useThrottledTime(6)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' })
  }, [tab, missionId])

  const riskCount = model.risks.length

  return (
    <section className="analysis" aria-label="分析评估">
      <aside className="an-nav">
        <div className="an-nav-head">
          <span className="eyebrow">ANALYSIS</span>
          <h2 className="serif">分析评估</h2>
          <p>同一任务、同一时钟，把数字放回飞行里看。</p>
        </div>

        <nav className="an-tabs" aria-label="分析子视图">
          {TABS.map((item) => {
            const Icon = item.Icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                className={`an-tab ${active ? 'is-active' : ''}`}
                onClick={() => setAnalysisTab(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <span className="an-tab-icon">
                  <Icon size={15} />
                </span>
                <span className="an-tab-copy">
                  <span className="an-tab-label">
                    {item.label}
                    {item.id === 'risk' && riskCount > 0 && <span className="an-tab-badge">{riskCount}</span>}
                    {item.id === 'evaluation' && <span className="an-tab-badge">{model.evaluation.grade}</span>}
                  </span>
                  <span className="an-tab-en mono">{item.en}</span>
                </span>
                <span className="an-tab-index mono">{item.index}</span>
              </button>
            )
          })}
        </nav>

        <div className="an-nav-context">
          <span className="eyebrow">当前任务</span>
          <strong>{mission.shortName}</strong>
          <span className="an-nav-context-sub mono">{mission.designation}</span>
          <div className="an-nav-context-clock">
            <span className="mono">T{formatStopwatch(t)}</span>
            <span>{flightPhaseInfo(model, t).label}</span>
          </div>
        </div>

        <div className="an-nav-foot">
          <button className="an-source-btn" onClick={() => setShowSources(true)}>
            <BadgeCheck size={13} /> 公开资料 + 模型推演
          </button>
          <span className="eyebrow">MISSION REPLAY &amp; EVALUATION</span>
        </div>
      </aside>

      <div className="an-main">
        <AnalysisHeader model={model} />
        <div className="an-scroll" ref={scrollRef}>
          {tab === 'compare' && <CompareView model={model} />}
          {tab === 'telemetry' && <TelemetryView model={model} />}
          {tab === 'link' && <LinkView model={model} />}
          {tab === 'risk' && <RiskView model={model} />}
          {tab === 'evaluation' && <EvaluationView model={model} />}
        </div>
      </div>

      <LiveStage model={model} />

      <button
        className="an-floating-back"
        onClick={() => {
          cancelDirector()
          setWorkspace('overview')
        }}
      >
        返回态势总览
      </button>
    </section>
  )
}
