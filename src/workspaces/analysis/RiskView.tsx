import { ArrowRight, CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { STATIONS } from '../../data/catalog'
import { T_END } from '../../domain/flight'
import { formatMissionTime } from '../../domain/format'
import type { MissionModel } from '../../domain/model'
import type { RiskFinding, RiskSeverity } from '../../domain/types'
import { useSimulationStore } from '../../store/simulation'

const SEVERITY_LABEL: Record<RiskSeverity, string> = {
  info: '提示',
  warning: '警告',
  critical: '严重',
}

function SeverityIcon({ severity }: { severity: RiskSeverity }) {
  if (severity === 'critical') return <CircleAlert size={17} />
  if (severity === 'warning') return <TriangleAlert size={17} />
  return <Info size={17} />
}

function RiskCard({ risk, index, selected }: { risk: RiskFinding; index: number; selected: boolean }) {
  const selectRisk = useSimulationStore((s) => s.selectRisk)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  return (
    <article className={`risk-card risk-card--${risk.severity} ${selected ? 'is-selected' : ''}`}>
      <div className="risk-card-index">
        <span className="mono">R{String(index + 1).padStart(2, '0')}</span>
        <span className={`risk-severity risk-severity--${risk.severity}`}>
          <SeverityIcon severity={risk.severity} />
          {SEVERITY_LABEL[risk.severity]}
        </span>
      </div>
      <div className="risk-card-main">
        <div className="risk-card-top">
          <h4 className="risk-card-title serif">{risk.title}</h4>
          <span className="risk-card-window mono">
            {formatMissionTime(risk.startSec)} – {formatMissionTime(risk.endSec)}
          </span>
        </div>
        <p className="risk-card-summary">{risk.summary}</p>
        <ul className="risk-card-evidence">
          {risk.evidence.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <div className="risk-card-recommendation">
          <span className="eyebrow">处置建议</span>
          {risk.recommendation}
        </div>
        <div className="risk-card-actions">
          <button
            className="btn btn--ghost btn--small"
            onClick={() => selectRisk(risk.id)}
            title="将全局时钟与右侧 3D 舞台定位到该时刻"
          >
            定位到该时刻 <span className="mono">{formatMissionTime(risk.focusSec)}</span>
          </button>
          <button
            className="btn btn--ghost btn--small"
            onClick={() => {
              selectRisk(risk.id)
              setWorkspace('replay')
            }}
          >
            在任务推演中查看 <ArrowRight size={12} />
          </button>
        </div>
      </div>
    </article>
  )
}

export function RiskView({ model }: { model: MissionModel }) {
  const selectedRiskId = useSimulationStore((s) => s.selectedRiskId)
  const warnings = model.risks.filter((r) => r.severity === 'warning').length
  const criticals = model.risks.filter((r) => r.severity === 'critical').length
  const infos = model.risks.filter((r) => r.severity === 'info').length
  const total = model.risks.length

  return (
    <div className="view-stack">
      <section className="view-card risk-overview-card">
        <div className="card-head">
          <div>
            <span className="eyebrow">RISK REGISTER · 风险分析</span>
            <h3 className="card-title serif">把风险放回时间轴与地球上</h3>
          </div>
          <span className="tag tag--amber">规则评估 · 模型输出</span>
        </div>
        <p className="card-note">
          规则门限完全公开：仰角 7°、预测余量 3 dB 告警 / 0 dB 严重、无覆盖空窗 60 s。结论基于当前测控布站与模型遥测，
          用于辅助分析，实际任务须结合完整测控方案复核。
        </p>

        <div className="risk-overview-grid">
          <div className="risk-kpi-row">
            <div className="risk-kpi">
              <span className="eyebrow">FINDINGS</span>
              <b className="mono">{total}</b>
              <small>条发现</small>
            </div>
            <div className="risk-kpi risk-kpi--warning">
              <span className="eyebrow">WARNING</span>
              <b className="mono">{warnings}</b>
              <small>警告</small>
            </div>
            <div className="risk-kpi risk-kpi--critical">
              <span className="eyebrow">CRITICAL</span>
              <b className="mono">{criticals}</b>
              <small>严重</small>
            </div>
            <div className="risk-kpi risk-kpi--info">
              <span className="eyebrow">INFO</span>
              <b className="mono">{infos}</b>
              <small>提示</small>
            </div>
            <div className="risk-kpi">
              <span className="eyebrow">COVERAGE</span>
              <b className="mono">{(model.coverage.coverageRatio * 100).toFixed(1)}%</b>
              <small>测控覆盖</small>
            </div>
          </div>

          <div className="risk-coverage">
            <div className="risk-coverage-head">
              <span className="eyebrow">COVERAGE TIMELINE · 测控覆盖</span>
              <span className="mono">T+00:00 → {formatMissionTime(T_END)}</span>
            </div>
            <div className="risk-coverage-track">
              <span className="risk-coverage-base" />
              {model.coverage.gaps.map((gap) => (
                <span
                  key={`${gap.startSec}-${gap.endSec}`}
                  className="risk-coverage-gap"
                  style={{
                    left: `${(gap.startSec / T_END) * 100}%`,
                    width: `${(gap.durationSec / T_END) * 100}%`,
                  }}
                  title={`无测控覆盖 ${formatMissionTime(gap.startSec)} – ${formatMissionTime(gap.endSec)}`}
                />
              ))}
            </div>
            <div className="risk-coverage-lanes">
              {STATIONS.map((station) => {
                const segment = model.taskSegments.find((s) => s.stationId === station.id)
                return (
                  <div key={station.id} className="risk-coverage-lane">
                    <span className="mono">{station.code}</span>
                    <div className="risk-coverage-lane-track">
                      {segment && (
                        <i
                          style={{
                            left: `${(segment.startSec / T_END) * 100}%`,
                            width: `${((segment.endSec - segment.startSec) / T_END) * 100}%`,
                          }}
                          title={`${station.name} 任务段 ${formatMissionTime(segment.startSec)} – ${formatMissionTime(segment.endSec)}`}
                        />
                      )}
                    </div>
                    <small className="mono">
                      {segment ? `${formatMissionTime(segment.startSec)}–${formatMissionTime(segment.endSec)}` : '—'}
                    </small>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      <div className="risk-list">
        {model.risks.map((risk, index) => (
          <RiskCard key={risk.id} risk={risk} index={index} selected={selectedRiskId === risk.id} />
        ))}
        {!model.risks.length && (
          <section className="view-card risk-empty">
            <span className="tag tag--green">未触发门限</span>
            <p>在当前阈值下没有发现风险事件。</p>
          </section>
        )}
      </div>
    </div>
  )
}
