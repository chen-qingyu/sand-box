import { ArrowLeftRight, Check, Minus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MISSIONS } from '../../data/catalog'
import { formatMissionTime } from '../../domain/format'
import type { MissionModel } from '../../domain/model'
import { getMissionModel } from '../../store/missionData'
import { useSimulationStore } from '../../store/simulation'

interface CompareRow {
  label: string
  current: string
  other: string
}

export function CompareView({ model }: { model: MissionModel }) {
  const mission = model.mission
  const storedOtherId = useSimulationStore((s) => s.compareMissionId)
  const setCompareMission = useSimulationStore((s) => s.setCompareMission)
  const [onlyDiff, setOnlyDiff] = useState(false)

  const otherId =
    storedOtherId && storedOtherId !== mission.id && MISSIONS.some((m) => m.id === storedOtherId)
      ? storedOtherId
      : MISSIONS.find((m) => m.id !== mission.id)!.id
  const otherModel = getMissionModel(otherId)
  const other = otherModel.mission

  const rows: CompareRow[] = useMemo(
    () => [
      { label: '任务名称', current: mission.name, other: other.name },
      { label: '任务代号', current: mission.code, other: other.code },
      { label: '公开称法', current: mission.designation, other: other.designation },
      { label: '发射时间', current: mission.liftoffLocal, other: other.liftoffLocal },
      { label: '发射场', current: model.launchSite.name, other: otherModel.launchSite.name },
      { label: '运载火箭', current: '长征二号丁', other: '长征二号丁' },
      { label: '载荷数量', current: `${mission.payloadCount} 颗`, other: `${other.payloadCount} 颗` },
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
    ],
    [mission, other, model.launchSite.name, otherModel.launchSite.name],
  )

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
            <span className="eyebrow">SAME VEHICLE · 同型号任务比对</span>
            <p className="compare-lead">
              选择另一条公开档案，与当前任务并排对照。差异会被高亮；未公开的字段保持「未公开」，不做推测填充。
            </p>
          </div>
          <div className="compare-targets" role="group" aria-label="选择对比任务">
            {MISSIONS.filter((m) => m.id !== mission.id).map((m) => (
              <button
                key={m.id}
                className={`compare-target-btn ${m.id === other.id ? 'is-active' : ''}`}
                onClick={() => setCompareMission(m.id)}
                aria-pressed={m.id === other.id}
              >
                <span className="mono">{m.code}</span>
                {m.name}
              </button>
            ))}
          </div>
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
          <p className="card-note">
            两条推演共用 CGWIC 公开的 LM-2D 典型时序节点，因此特征点完全一致。
          </p>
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
