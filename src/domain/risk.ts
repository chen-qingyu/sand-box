import { formatMissionTime } from './format'
import { LINK_MODEL } from './link'
import type { GroundStation, LinkSample, Mission, RiskFinding, TaskSegment } from './types'

export interface CoverageSummary {
  gaps: Array<{ startSec: number; endSec: number; durationSec: number }>
  coveredSeconds: number
  totalSeconds: number
  coverageRatio: number
}

export function computeCoverage(links: Record<string, LinkSample[]>, endSec: number): CoverageSummary {
  let covered = 0
  const gaps: CoverageSummary['gaps'] = []
  let gapStart: number | null = null
  const total = endSec + 1
  for (let t = 0; t <= endSec; t++) {
    let isCovered = false
    for (const samples of Object.values(links)) {
      const sample = samples.find((s) => s.t === t)
      if (sample?.active) {
        isCovered = true
        break
      }
    }
    if (isCovered) {
      covered++
      if (gapStart !== null) {
        gaps.push({ startSec: gapStart, endSec: t - 1, durationSec: t - gapStart })
        gapStart = null
      }
    } else if (gapStart === null) {
      gapStart = t
    }
  }
  if (gapStart !== null) gaps.push({ startSec: gapStart, endSec, durationSec: endSec + 1 - gapStart })
  return { gaps, coveredSeconds: covered, totalSeconds: total, coverageRatio: covered / total }
}

function stationName(stations: GroundStation[], stationId: string | undefined): string {
  return stations.find((s) => s.id === stationId)?.name ?? stationId ?? '未知站'
}

function buildMarginRisks(links: Record<string, LinkSample[]>, stations: GroundStation[]): RiskFinding[] {
  const findings: RiskFinding[] = []
  for (const [stationId, samples] of Object.entries(links)) {
    let runStart: number | null = null
    const flush = (endIndex: number) => {
      if (runStart === null) return
      const run = samples.slice(runStart, endIndex + 1).filter((s) => s.marginDb !== null)
      if (run.length) {
        const worst = run.reduce((a, b) => ((a.marginDb ?? 0) <= (b.marginDb ?? 0) ? a : b))
        const margin = worst.marginDb ?? 0
        const severity = margin < LINK_MODEL.criticalMarginDb ? 'critical' : 'warning'
        findings.push({
          id: `${stationId}-margin-${run[0].t}`,
          severity,
          startSec: run[0].t,
          endSec: run[run.length - 1].t,
          focusSec: worst.t,
          stationId,
          title: `${stationName(stations, stationId)} · 链路余量低于告警门限`,
          summary: `${stationName(stations, stationId)}任务段末段预测余量最低 ${margin.toFixed(1)} dB，低于 ${LINK_MODEL.warningMarginDb} dB 告警门限。`,
          evidence: [
            `${formatMissionTime(run[0].t)}–${formatMissionTime(run[run.length - 1].t)}，持续 ${run.length} s`,
            `最低预测余量 ${margin.toFixed(1)} dB @ ${formatMissionTime(worst.t)}`,
            `对应仰角 ${worst.elevationDeg?.toFixed(1) ?? '—'}°，斜距 ${worst.rangeKm?.toFixed(0) ?? '—'} km`,
            `预测 SNR ${worst.snrPredDb?.toFixed(1) ?? '—'} dB，需求门限 ${LINK_MODEL.requiredSnrDb} dB`,
          ],
          recommendation:
            '处置建议：提前切换至更高仰角站点、延后任务段结束，或提升链路余量。实际任务须由测控总体复核。',
        })
      }
      runStart = null
    }
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i]
      const below = s.active && s.marginDb !== null && s.marginDb < LINK_MODEL.warningMarginDb
      if (below && runStart === null) runStart = i
      if (!below && runStart !== null) flush(i - 1)
    }
    flush(samples.length - 1)
  }
  return findings
}

function buildCoverageRisks(links: Record<string, LinkSample[]>, endSec: number, stations: GroundStation[]): RiskFinding[] {
  const coverage = computeCoverage(links, endSec)
  const maskDeg = Math.min(...stations.map((station) => station.maskDeg))
  return coverage.gaps
    .filter((gap) => gap.durationSec >= 60)
    .map((gap) => ({
      id: `coverage-${gap.startSec}`,
      severity: 'warning' as const,
      startSec: gap.startSec,
      endSec: gap.endSec,
      focusSec: gap.startSec,
      title: '起飞初段 · 测控覆盖空窗',
      summary: `按当前测控布站，${formatMissionTime(gap.startSec)} 至 ${formatMissionTime(gap.endSec)} 没有测控站高于 ${maskDeg}° 仰角门限。`,
      evidence: [
        `空窗时长 ${gap.durationSec} s（告警门限 60 s）`,
        `全程覆盖率 ${(coverage.coverageRatio * 100).toFixed(1)}%（${coverage.coveredSeconds} / ${coverage.totalSeconds} s）`,
        '该时段只有弹上遥测；遥测数据由模型计算',
      ],
      recommendation:
        '布站结果可用于分析覆盖薄弱环节。可考虑增设近场测控站或调整任务段；实际任务须由测控系统论证。',
    }))
}

export function buildRisks(
  mission: Mission,
  links: Record<string, LinkSample[]>,
  _taskSegments: TaskSegment[],
  endSec: number,
  stations: GroundStation[],
): RiskFinding[] {
  void mission
  const findings = [...buildCoverageRisks(links, endSec, stations), ...buildMarginRisks(links, stations)]
  const order = { critical: 0, warning: 1, info: 2 }
  return findings.sort((a, b) => order[a.severity] - order[b.severity] || a.startSec - b.startSec)
}
