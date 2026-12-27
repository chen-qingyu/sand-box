import { useEffect, useState } from 'react'
import { apiGet, ApiError } from '../api/client'
import { APP_NAME, APP_SUBTITLE, APP_VERSION_LABEL } from '../appMeta'
import type { ReportRecord } from '../../server/reports'
import './ReportView.css'

function formatT(seconds: number): string {
  const sign = seconds < 0 ? '−' : '+'
  const abs = Math.abs(seconds)
  const m = Math.floor(abs / 60)
  const s = (abs % 60).toFixed(1).padStart(4, '0')
  return `T${sign}${String(m).padStart(2, '0')}:${s}`
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
}

export function ReportView({ reportId }: { reportId: string }) {
  const [record, setRecord] = useState<ReportRecord | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    apiGet<{ data: ReportRecord }>(`/api/v1/reports/${encodeURIComponent(reportId)}`)
      .then((response) => {
        if (alive) setRecord(response.data)
      })
      .catch((failure: unknown) => {
        if (!alive) return
        setError(failure instanceof ApiError ? failure.message : '汇报摘要加载失败')
      })
    return () => {
      alive = false
    }
  }, [reportId])

  useEffect(() => {
    document.title = `汇报摘要 ${reportId} — ${APP_NAME}`
  }, [reportId])

  if (error) {
    return (
      <main className="report-error">
        <h1>无法打开汇报摘要</h1>
        <p>{error}</p>
        <a className="btn btn--primary" href="./">
          返回系统
        </a>
      </main>
    )
  }
  if (!record) {
    return (
      <main className="report-error">
        <p>正在加载汇报摘要…</p>
      </main>
    )
  }

  const s = record.snapshot
  const mission = s.mission

  return (
    <main className="report-page">
      <div className="report-toolbar no-print">
        <a className="tb-action" href={`./?mission=${encodeURIComponent(mission.id)}&workspace=analysis&tab=evaluation`}>
          ← 返回分析评估
        </a>
        <button className="btn btn--primary" onClick={() => window.print()}>
          打印 / 另存为 PDF
        </button>
      </div>

      <article className="report-sheet">
        <header className="report-head">
          <div>
            <p className="report-eyebrow mono">{APP_SUBTITLE}</p>
            <h1>{APP_NAME}</h1>
            <p className="report-subtitle">任务汇报摘要 · 由系统按不可变快照生成</p>
          </div>
          <div className="report-meta">
            <span>{APP_VERSION_LABEL}</span>
            <span className="mono">{record.id}</span>
          </div>
        </header>

        <div className="report-record">
          <span>数据修订 <strong className="mono">{mission.revision}</strong></span>
          <span>模型版本 <strong className="mono">{s.modelVersion}</strong></span>
          <span>输入校验和 <strong className="mono">{s.inputChecksum.slice(0, 16)}…</strong></span>
        </div>

        <section className="report-mission">
          <p className="report-kicker mono">LAUNCH BRIEF</p>
          <h2>{mission.name}</h2>
          <p className="report-mission-meta">
            {mission.designation} · {mission.tagline} · 发射时刻 {mission.liftoffLocal}（北京时间）
          </p>
          <dl className="report-facts">
            <div><dt>目标轨道</dt><dd>{mission.publicOrbit.typeLabel} · {mission.publicOrbit.altitudeLabel} · {mission.publicOrbit.inclinationLabel}</dd></div>
            <div><dt>载荷 / 用途</dt><dd>{mission.payloadSummary ?? `${mission.payloadCount} 个载荷`}</dd></div>
            <div><dt>任务数据修订</dt><dd className="mono">{mission.revision}</dd></div>
            <div><dt>模型版本 / 校验和</dt><dd className="mono">{s.modelVersion} · {s.modelChecksum.slice(0, 16)}…</dd></div>
            <div><dt>生成人</dt><dd>{s.generatedBy.displayName}</dd></div>
            <div><dt>生成时间（北京时间）</dt><dd>{formatDate(s.generatedAt)}</dd></div>
            {mission.approval && (
              <>
                <div><dt>审批文号</dt><dd>{mission.approval.ref}</dd></div>
                <div><dt>审批范围</dt><dd>{mission.approval.scope}</dd></div>
                <div><dt>有效期至</dt><dd>{formatDate(mission.approval.validUntil)}</dd></div>
              </>
            )}
          </dl>
        </section>

        <section className="report-grid">
          <div>
            <p className="report-kicker mono">KEY FIGURES</p>
            <dl className="report-kpis">
              <div><dt>入轨高度</dt><dd>{s.ascentStats.finalAltKm.toFixed(1)} <small>km</small></dd></div>
              <div><dt>入轨速度</dt><dd>{s.ascentStats.finalSpeedKmS.toFixed(3)} <small>km/s</small></dd></div>
              <div><dt>最大动压</dt><dd>{(s.ascentStats.maxQPa / 1000).toFixed(1)} <small>kPa</small></dd></div>
              <div><dt>最大过载</dt><dd>{s.ascentStats.maxG.toFixed(2)} <small>g</small></dd></div>
              <div><dt>测控覆盖率</dt><dd>{(s.coverage.coverageRatio * 100).toFixed(1)} <small>%</small></dd></div>
              <div><dt>链路最低预测余量</dt><dd>{s.linkStats.minMarginDb.toFixed(1)} <small>dB</small></dd></div>
            </dl>
          </div>
          <div className="report-score">
            <p className="report-kicker mono">MODEL EVALUATION</p>
            <p className="report-score-total">
              {s.evaluation.total}
              <span>/ 100 · {s.evaluation.grade}</span>
            </p>
            <p className="report-score-headline">{s.evaluation.headline}</p>
            <p className="report-score-verdict">{s.evaluation.verdict}</p>
          </div>
        </section>

        <section>
          <p className="report-kicker mono">DIMENSIONS</p>
          <table className="report-table">
            <thead>
              <tr><th>维度</th><th>权重</th><th>得分</th><th>依据</th></tr>
            </thead>
            <tbody>
              {s.evaluation.dimensions.map((dimension) => (
                <tr key={dimension.key}>
                  <td>{dimension.label}</td>
                  <td>{Math.round(dimension.weight * 100)}%</td>
                  <td>{dimension.score.toFixed(0)}</td>
                  <td>{dimension.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <p className="report-kicker mono">RISK FINDINGS · {s.risks.length}</p>
          <table className="report-table">
            <thead>
              <tr><th>级别</th><th>时段</th><th>发现</th><th>证据</th><th>建议</th></tr>
            </thead>
            <tbody>
              {s.risks.map((risk) => (
                <tr key={risk.id}>
                  <td>{risk.severity}</td>
                  <td className="mono">{formatT(risk.startSec)} – {formatT(risk.endSec)}</td>
                  <td>{risk.title}</td>
                  <td>{risk.evidence.join('；')}</td>
                  <td>{risk.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <p className="report-kicker mono">EVENT TIMELINE</p>
          <div className="report-events">
            {s.events.map((event) => (
              <div key={event.id} className="report-event">
                <span className="mono">{formatT(event.tSec)}</span>
                <span>{event.label}</span>
                <em>{event.origin}</em>
              </div>
            ))}
          </div>
        </section>

        <section>
          <p className="report-kicker mono">SOURCES</p>
          <ol className="report-sources">
            {s.sources.map((source) => (
              <li key={source.id}>
                {source.title} — {source.publisher}
                {source.url && <span className="mono"> · {source.url}</span>}
              </li>
            ))}
          </ol>
        </section>

        <section className="report-disclaimer">
          <p className="report-kicker mono">DISCLAIMER</p>
          <p><strong>{s.disclaimer}</strong></p>
          <ul>
            {s.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <footer className="report-foot">
          <span>快照校验和 <span className="mono">{record.sha256}</span></span>
          <span>{s.app.name} {s.app.version} · 模型 {s.modelVersion}</span>
        </footer>
      </article>
    </main>
  )
}
