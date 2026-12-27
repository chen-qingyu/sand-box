import { ArrowLeftRight, Check, Minus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { VEHICLE } from '../../data/catalog'
import { formatMissionTime } from '../../domain/format'
import type { MissionModel } from '../../domain/model'
import { useMissionData } from '../../store/missionData'
import { useSimulationStore } from '../../store/simulation'

interface CompareRow {
  label: string
  current: string
  other: string
}

export function CompareView({ model }: { model: MissionModel }) {
  const mission = model.mission
  const summaries = useMissionData((state) => state.missions)
  const models = useMissionData((state) => state.models)
  const loadModel = useMissionData((state) => state.loadModel)
  const storedOtherId = useSimulationStore((s) => s.compareMissionId)
  const setCompareMission = useSimulationStore((s) => s.setCompareMission)
  const [onlyDiff, setOnlyDiff] = useState(false)
  const [otherError, setOtherError] = useState<string | null>(null)
  const [otherAttempt, setOtherAttempt] = useState(0)

  const candidates = useMemo(() => summaries.filter((item) => item.id !== mission.id), [summaries, mission.id])
  const otherId =
    storedOtherId && candidates.some((item) => item.id === storedOtherId) ? storedOtherId : (candidates[0]?.id ?? null)
  const otherModel = otherId ? models[otherId] : undefined
  const otherLoaded = Boolean(otherModel)
  const other = otherModel?.mission

  useEffect(() => {
    if (!otherId || otherLoaded) return
    let alive = true
    setOtherError(null)
    void loadModel(otherId).catch((failure: unknown) => {
      if (alive) setOtherError(failure instanceof Error ? failure.message : '对比任务模型加载失败')
    })
    return () => {
      alive = false
    }
  }, [otherId, otherLoaded, otherAttempt, loadModel])

  const rows = useMemo<CompareRow[]>(() => {
    if (!other || !otherModel) return []
    return [
      { label: '任务名称', current: mission.name, other: other.name },
      { label: '任务代号', current: mission.code, other: other.code },
      { label: '火箭编号', current: mission.designation, other: other.designation },
      { label: '发射时间', current: mission.liftoffLocal, other: other.liftoffLocal },
      { label: '发射场', current: model.launchSite.name, other: otherModel.launchSite.name },
      { label: '运载火箭', current: VEHICLE.name, other: VEHICLE.name },
      {
        label: '载荷 / 用途',
        current: mission.payloadSummary ?? '—',
        other: other.payloadSummary ?? '—',
      },
      {
        label: '主要载荷',
        current: mission.payloadHighlights.join('、'),
        other: other.payloadHighlights.join('、'),
      },
      { label: '目标轨道', current: mission.publicOrbit.typeLabel, other: other.publicOrbit.typeLabel },
      {
        label: '公开轨道高度',
        current: mission.publicOrbit.altitudeLabel,
        other: other.publicOrbit.altitudeLabel,
      },
      {
        label: '公开轨道倾角',
        current: mission.publicOrbit.inclinationLabel,
        other: other.publicOrbit.inclinationLabel,
      },
    ]
  }, [mission, other, otherModel, model.launchSite.name])

  if (!otherId) {
    return (
      <div className="view-stack">
        <section className="view-card compare-targets-card">
          <p className="compare-lead">当前只有一个已发布发射任务，暂无可对比任务。</p>
        </section>
      </div>
    )
  }

  if (!otherModel || !other) {
    return (
      <div className="view-stack">
        <section className="view-card compare-targets-card">
          <p className="compare-lead" role="status">
            {otherError ? otherError : '正在载入对比任务模型…'}
          </p>
          {otherError && (
            <button className="compare-filter" onClick={() => setOtherAttempt((n) => n + 1)}>
              重试
            </button>
          )}
        </section>
      </div>
    )
  }

  const diffCount = rows.filter((row) => row.current !== row.other).length
  const visibleRows = onlyDiff ? rows.filter((row) => row.current !== row.other) : rows

  const publicEvents = model.events.filter((event) => event.origin === 'public')
  const segmentRows = model.stations.map((station) => {
    const a = model.taskSegments.find((segment) => segment.stationId === station.id)
    const b = otherModel.taskSegments.find((segment) => segment.stationId === station.id)
    const fmt = (segment?: (typeof model.taskSegments)[number]) =>
      segment ? `${formatMissionTime(segment.startSec)} – ${formatMissionTime(segment.endSec)}` : '—'
    return { station, current: fmt(a), other: fmt(b) }
  })
  const segmentDiffs = segmentRows.filter((row) => row.current !== row.other).length

  return (
    <div className="view-stack">
      <section className="view-card compare-targets-card">
        <div className="compare-targets-head">
          <div>
            <span className="eyebrow">TASK COMPARE · 发射任务比对</span>
            <p className="compare-lead">
              选择另一次发射任务，与当前任务并排对照。差异会被高亮；未公开的字段保持「未公开」，不做推测填充。
            </p>
          </div>
          <label className="compare-target-picker">
            <span className="eyebrow">对比任务</span>
            <select
              className="compare-target-select"
              value={otherId}
              onChange={(event) => setCompareMission(event.target.value)}
              aria-label="选择对比任务"
            >
              {candidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} · {item.name} · {item.liftoffLocal}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="compare-columns-head">
          <div className="compare-col-label eyebrow">PARAMETER</div>
          <div className="compare-col-mission is-current">
            <span className="tag tag--orange">当前任务</span>
            <strong>{mission.name}</strong>
            <span className="mono">{mission.designation}</span>
          </div>
          <div className="compare-col-mission">
            <span className="tag tag--cyan">对比任务</span>
            <strong>{other.name}</strong>
            <span className="mono">{other.designation}</span>
          </div>
        </div>

        <div className="compare-toolbar">
          <span className="compare-diff-count">
            差异 <b className="mono">{diffCount}</b> / {rows.length} 项
          </span>
          <button
            className={`compare-filter ${onlyDiff ? 'is-active' : ''}`}
            onClick={() => setOnlyDiff((value) => !value)}
            aria-pressed={onlyDiff}
          >
            {onlyDiff ? <Check size={12} /> : <Minus size={12} />} 只看差异
          </button>
        </div>

        <div className="compare-table" role="table" aria-label="任务公开参数比对">
          {visibleRows.map((row) => {
            const diff = row.current !== row.other
            return (
              <div key={row.label} className={`compare-row ${diff ? 'is-diff' : ''}`} role="row">
                <div className="compare-label" role="rowheader">
                  {row.label}
                </div>
                <div className="compare-value" role="cell">
                  {row.current}
                </div>
                <div className="compare-value compare-value--other" role="cell">
                  {row.other}
                </div>
                <div className="compare-state" aria-label={diff ? '不同' : '相同'}>
                  {diff ? <span className="compare-dot" /> : <Check size={11} />}
                </div>
              </div>
            )
          })}
        </div>
        {!visibleRows.length && <div className="compare-empty">没有差异项。</div>}
      </section>

      <div className="compare-lower">
        <section className="view-card">
          <div className="card-head">
            <div>
              <span className="eyebrow">FEATURE POINTS · 特征点</span>
              <h3 className="card-title serif">公开 LM-2D 时序基线</h3>
            </div>
            <span className="tag tag--green">
              <Check size={11} /> 0 项差异
            </span>
          </div>
          <p className="card-note">两条推演共用 CGWIC 公开的 LM-2D 典型时序节点，因此特征点完全一致。</p>
          <div className="feature-grid">
            {publicEvents.map((event) => (
              <div key={event.id} className="feature-item">
                <span className="feature-dot" />
                <span className="feature-name">{event.short}</span>
                <span className="feature-time mono">{formatMissionTime(event.tSec)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="view-card">
          <div className="card-head">
            <div>
              <span className="eyebrow">TASK SEGMENTS · 任务段</span>
              <h3 className="card-title serif">测控弧段</h3>
            </div>
            <span className="tag tag--amber">
              <ArrowLeftRight size={11} /> {segmentDiffs} 项差异
            </span>
          </div>
          <p className="card-note">任务段由各任务的弹道与测控布站推导，因此会随轨迹略有变化。</p>
          <div className="segment-compare">
            {segmentRows.map(({ station, current, other: otherValue }) => {
              const diff = current !== otherValue
              return (
                <div key={station.id} className={`segment-row ${diff ? 'is-diff' : ''}`}>
                  <span className="segment-station">
                    <span className="mono segment-code">{station.code}</span>
                    {station.name}
                  </span>
                  <span className="segment-value mono">{current}</span>
                  <span className="segment-value mono segment-value--other">{otherValue}</span>
                </div>
              )
            })}
            <div className="segment-legend mono">
              <span>当前 {mission.code}</span>
              <span>对比 {other.code}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
