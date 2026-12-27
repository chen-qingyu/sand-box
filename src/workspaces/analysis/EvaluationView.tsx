import { Check } from 'lucide-react'
import { ReportExportButton } from '../../components/ReportExportButton'
import type { MissionModel } from '../../domain/model'

function scoreColor(score: number): string {
  if (score >= 85) return '#6de0b5'
  if (score >= 75) return '#ffc76a'
  return '#ff6875'
}

export function EvaluationView({ model }: { model: MissionModel }) {
  const evaluation = model.evaluation
  const radius = 55
  const circumference = 2 * Math.PI * radius
  const dash = circumference * (evaluation.total / 100)

  return (
    <div className="view-stack">
      <section className="view-card ev-hero">
        <div className="ev-gauge" aria-label={`综合评分 ${evaluation.total} 分，满分 100`} role="img">
          <svg viewBox="0 0 140 140" width="150" height="150">
            <defs>
              <linearGradient id="ev-gauge-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ff8a3d" />
                <stop offset="60%" stopColor="#ffb36e" />
                <stop offset="100%" stopColor="#6ed8ff" />
              </linearGradient>
            </defs>
            <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(125,169,196,0.18)" strokeWidth="8" />
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="url(#ev-gauge-grad)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${dash} ${circumference - dash}`}
              transform="rotate(-90 70 70)"
            />
          </svg>
          <div className="ev-gauge-label">
            <span className="serif">{evaluation.total}</span>
            <small className="mono">/ 100</small>
          </div>
          <span className="ev-gauge-grade mono">GRADE {evaluation.grade}</span>
        </div>

        <div className="ev-hero-copy">
          <span className="eyebrow">EVALUATION · 综合评估</span>
          <h3 className="ev-headline serif">{evaluation.headline}</h3>
          <p className="ev-verdict">{evaluation.verdict}</p>
          <div className="ev-method-row">
            <span>
              <Check size={12} /> 四个维度各 0–100
            </span>
            <span>
              <Check size={12} /> 默认等权 25%
            </span>
            <span>
              <Check size={12} /> 总分 = Σ(得分 × 权重)
            </span>
          </div>
          <ReportExportButton missionId={model.mission.id} />
        </div>
      </section>

      <div className="ev-dimension-grid">
        {evaluation.dimensions.map((dimension, index) => (
          <article key={dimension.key} className="view-card ev-dim-card">
            <div className="ev-dim-head">
              <span className="eyebrow">
                {String(index + 1).padStart(2, '0')} / {dimension.key.toUpperCase()}
              </span>
              <span className="ev-dim-weight mono">权重 {(dimension.weight * 100).toFixed(0)}%</span>
            </div>
            <div className="ev-dim-score-row">
              <h4 className="serif">{dimension.label}</h4>
              <span className="ev-dim-score mono" style={{ color: scoreColor(dimension.score) }}>
                {dimension.score}
              </span>
            </div>
            <div className="ev-dim-bar">
              <span style={{ width: `${dimension.score}%`, background: scoreColor(dimension.score) }} />
            </div>
            <p className="ev-dim-summary">{dimension.summary}</p>
            <ul className="ev-evidence">
              {dimension.evidence.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="ev-dim-foot mono">贡献 {Math.round(dimension.score * dimension.weight)} 分</div>
          </article>
        ))}
      </div>

    </div>
  )
}
