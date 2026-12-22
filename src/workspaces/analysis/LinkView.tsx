import { useMemo } from 'react'
import { Clock3, Radio, TriangleAlert } from 'lucide-react'
import { LineChart } from '../../components/LineChart'
import { STATIONS } from '../../data/catalog'
import { T_END } from '../../domain/flight'
import { formatMissionTime } from '../../domain/format'
import { LINK_MODEL } from '../../domain/link'
import type { MissionModel } from '../../domain/model'
import type { LinkSample, RiskFinding } from '../../domain/types'
import { useThrottledTime } from '../../store/hooks'
import { useSimulationStore } from '../../store/simulation'

interface StationStats {
  stationId: string
  minMarginDb: number | null
  minMarginTime: number | null
  meanMarginDb: number | null
  minElevationDb: number | null
  windowStart: number | null
  windowEnd: number | null
}

function statsFor(model: MissionModel, stationId: string): StationStats {
  const samples = (model.links[stationId] ?? []).filter(
    (s: LinkSample) => s.active && s.marginDb !== null,
  )
  const segment = model.taskSegments.find((s) => s.stationId === stationId)
  if (!samples.length) {
    return {
      stationId,
      minMarginDb: null,
      minMarginTime: null,
      meanMarginDb: null,
      minElevationDb: null,
      windowStart: null,
      windowEnd: null,
    }
  }
  const worst = samples.reduce((a, b) => ((a.marginDb ?? 0) <= (b.marginDb ?? 0) ? a : b))
  return {
    stationId,
    minMarginDb: worst.marginDb ?? null,
    minMarginTime: worst.t,
    meanMarginDb: samples.reduce((sum, s) => sum + (s.marginDb ?? 0), 0) / samples.length,
    minElevationDb: worst.elevationDeg,
    windowStart: segment?.startSec ?? null,
    windowEnd: segment?.endSec ?? null,
  }
}

export function LinkView({ model }: { model: MissionModel }) {
  const t = useThrottledTime(10)
  const safeT = Math.max(0, Math.min(T_END, t))
  const selectedStationId = useSimulationStore((s) => s.selectedStationId)
  const selectStation = useSimulationStore((s) => s.selectStation)
  const selectedRiskId = useSimulationStore((s) => s.selectedRiskId)
  const selectRisk = useSimulationStore((s) => s.selectRisk)
  const seek = useSimulationStore((s) => s.seek)
  const station = STATIONS.find((s) => s.id === selectedStationId) ?? STATIONS[0]
  const samples = model.links[station.id] ?? []
  const statsByStation = useMemo(
    () => Object.fromEntries(STATIONS.map((s) => [s.id, statsFor(model, s.id)])),
    [model],
  )
  const stats = statsByStation[station.id]
  const stationRisks = model.risks.filter((risk) => risk.stationId === station.id)
  const activeRisk: RiskFinding | undefined =
    model.risks.find((risk) => risk.id === selectedRiskId && risk.stationId === station.id) ?? stationRisks[0]

  const series = useMemo(
    () => [
      {
        key: 'snrPred',
        label: '预测 SNR',
        color: '#6ed8ff',
        points: samples.map((s) => ({ t: s.t, value: s.active ? s.snrPredDb : null })),
      },
      {
        key: 'snrMeasured',
        label: '实测 SNR（合成）',
        color: '#ff9e58',
        dashed: true,
        points: samples.map((s) => ({ t: s.t, value: s.active ? s.snrMeasuredDb : null })),
      },
    ],
    [samples],
  )

  const pickStation = (stationId: string) => {
    selectStation(stationId)
    if (selectedRiskId && model.risks.find((r) => r.id === selectedRiskId)?.stationId !== stationId) {
      selectRisk(null)
    }
  }

  return (
    <div className="view-stack">
      <section className="view-card link-summary-card">
        <div className="card-head">
          <div>
            <span className="eyebrow">LINK MARGIN · 电平预测</span>
            <h3 className="card-title serif">信号电平与链路余量</h3>
          </div>
          <span className="tag tag--orange">演示链路模型 · 非真实接收数据</span>
        </div>
        <p className="card-note">
          按站点选择任务段，查看预测 SNR、实测 SNR（合成）与需求门限。余量 = 预测 SNR − 需求 SNR；
          低仰角或远距离会让余量下降。
        </p>

        <div className="link-station-cards" role="group" aria-label="选择测控站">
          {STATIONS.map((item) => {
            const itemStats = statsByStation[item.id]
            const bad = itemStats.minMarginDb !== null && itemStats.minMarginDb < LINK_MODEL.warningMarginDb
            return (
              <button
                key={item.id}
                className={`link-station-card ${item.id === station.id ? 'is-active' : ''} ${bad ? 'is-warn' : ''}`}
                onClick={() => pickStation(item.id)}
                aria-pressed={item.id === station.id}
              >
                <div className="link-station-card-head">
                  <span className="mono link-station-code">{item.code}</span>
                  <span>{item.name}</span>
                  <Radio size={13} />
                </div>
                <div className="link-station-min">
                  <span className="mono">{itemStats.minMarginDb?.toFixed(1) ?? '—'}</span>
                  <small>dB 最低余量</small>
                </div>
                <div className="link-station-meta mono">
                  {itemStats.windowStart !== null
                    ? `${formatMissionTime(itemStats.windowStart)} – ${formatMissionTime(itemStats.windowEnd ?? 0)}`
                    : '未排段'}
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {activeRisk && (
        <section className={`view-card link-risk-card ${activeRisk.severity === 'critical' ? 'is-critical' : ''}`}>
          <div className="link-risk-icon">
            <TriangleAlert size={17} />
          </div>
          <div className="link-risk-copy">
            <div className="link-risk-kicker eyebrow">
              {activeRisk.severity === 'critical' ? 'CRITICAL' : 'WARNING'} · {formatMissionTime(activeRisk.startSec)} –{' '}
              {formatMissionTime(activeRisk.endSec)} · 演示模型输出
            </div>
            <strong>{activeRisk.title}</strong>
            <p>{activeRisk.summary}</p>
            <ul className="link-risk-evidence">
              {activeRisk.evidence.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="link-risk-recommend">{activeRisk.recommendation}</div>
          </div>
        </section>
      )}

      <section className="view-card">
        <div className="link-chart-head">
          <div>
            <span className="eyebrow">
              {station.name} · {station.equipmentName}
            </span>
            <h4 className="link-chart-title serif">
              {stats.minMarginDb !== null ? (
                <>
                  最低余量 <span className="mono">{stats.minMarginDb.toFixed(1)} dB</span>
                  <small> · {stats.minMarginTime !== null ? formatMissionTime(stats.minMarginTime) : ''}</small>
                </>
              ) : (
                '暂无任务段'
              )}
            </h4>
          </div>
          <div className="link-stat-chips">
            <span className="link-stat-chip">
              <small>任务段</small>
              <b className="mono">
                {stats.windowStart !== null
                  ? `${formatMissionTime(stats.windowStart)}–${formatMissionTime(stats.windowEnd ?? 0)}`
                  : '—'}
              </b>
            </span>
            <span className="link-stat-chip">
              <small>平均余量</small>
              <b className="mono">{stats.meanMarginDb !== null ? `${stats.meanMarginDb.toFixed(1)} dB` : '—'}</b>
            </span>
          </div>
        </div>

        <div className="link-chart-wrap">
          <LineChart
            ariaLabel={`${station.name} 预测与实测 SNR 曲线`}
            series={series}
            tMin={0}
            tMax={T_END}
            height={272}
            currentT={safeT}
            onSeek={(value) => seek(value)}
            valueFormat={(value) => value.toFixed(1)}
            thresholds={[
              { value: LINK_MODEL.requiredSnrDb, label: `需求 SNR ${LINK_MODEL.requiredSnrDb} dB`, color: '#ffc76a' },
              { value: LINK_MODEL.requiredSnrDb + LINK_MODEL.warningMarginDb, label: '余量告警 3 dB', color: '#6de0b5' },
            ]}
            bands={stationRisks.map((risk) => ({ start: risk.startSec, end: risk.endSec }))}
            area
            includeZero
          />
          <div className="tel-station-legend">
            <span>
              <i style={{ background: '#6ed8ff' }} /> 预测 SNR
            </span>
            <span>
              <i style={{ background: '#ff9e58' }} /> 实测 SNR（合成，虚线）
            </span>
            <span>
              <i style={{ background: '#ffc76a' }} /> 需求/告警门限
            </span>
            <span className="tel-legend-note">点击曲线定位时刻</span>
          </div>
        </div>

        <div className="link-model-note">
          <div className="link-model-note-head">
            <Clock3 size={12} /> 透明模型假设
          </div>
          <code>
            SNR_pred = {LINK_MODEL.referenceSnrDb} dB − 20·log10(max(R, {LINK_MODEL.minimumRangeKm}) /{' '}
            {LINK_MODEL.referenceRangeKm}) − max(0, ({LINK_MODEL.lowElevationStartDeg}° − El) /{' '}
            {LINK_MODEL.lowElevationStartDeg}°) × {LINK_MODEL.lowElevationPenaltyDb} dB
          </code>
          <p>
            需求 SNR {LINK_MODEL.requiredSnrDb} dB；预测余量 = SNR_pred − {LINK_MODEL.requiredSnrDb} dB；余量 &lt; 3 dB
            记 warning，&lt; 0 dB 记 critical。所有 SNR / AGC 数值均为演示模型生成的合成数据。
          </p>
        </div>
      </section>
    </div>
  )
}
