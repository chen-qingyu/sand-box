import { STATIONS } from '../data/catalog'
import type { LinkStats } from './access'
import { clamp } from './geodesy'
import type { AscentStats } from './flight'
import type { CoverageSummary } from './risk'
import type { Evaluation, EvaluationDimension, LinkSample, RiskFinding } from './types'

export interface EvaluationInput {
  ascentStats: AscentStats
  links: Record<string, LinkSample[]>
  coverage: CoverageSummary
  linkStats: LinkStats
  risks: RiskFinding[]
  trajectorySampleCount: number
}

const round1 = (value: number) => Math.round(value * 10) / 10

export function evaluateMission(input: EvaluationInput): Evaluation {
  const { ascentStats: stats, coverage, linkStats, risks } = input

  // 1. Orbit & timeline fit. The six public timeline markers are fixed anchors;
  // the score measures how close the fitted demonstration ascent gets to the
  // target insertion state.
  const orbitPenalty =
    Math.min(25, (Math.abs(stats.altitudeErrorKm) / 5) * 20) +
    Math.min(45, (Math.abs(stats.speedErrorKmS) / 0.15) * 30) +
    Math.min(30, (Math.abs(stats.finalFpaDeg) / 2) * 10)
  const orbitScore = Math.round(clamp(100 - orbitPenalty, 0, 100))

  // 2. TT&C coverage of the demonstration station network.
  const coverageScore = Math.round(coverage.coverageRatio * 100)

  // 3. Link margin: minimum predicted margin drives the score.
  const margin = linkStats.minMarginDb
  const criticalCount = risks.filter((r) => r.severity === 'critical').length
  const warningCount = risks.filter((r) => r.severity === 'warning').length
  const linkScore = Math.round(
    clamp(100 - Math.max(0, 3 - margin) * 12 - criticalCount * 12, 0, 100),
  )

  // 4. Completeness of the deterministic synthetic telemetry. Active segment
  // samples are fully populated by construction; the checks below document it.
  const activeSamples = Object.values(input.links)
    .flat()
    .filter((s) => s.active)
  const missing = activeSamples.filter(
    (s) => s.marginDb === null || s.snrPredDb === null || s.snrMeasuredDb === null || s.agcDbm === null,
  ).length
  const completenessScore = activeSamples.length ? Math.round(((activeSamples.length - missing) / activeSamples.length) * 100) : 0

  const dimensions: EvaluationDimension[] = [
    {
      key: 'orbit',
      label: '轨道与时序符合度',
      score: orbitScore,
      weight: 0.25,
      summary: '拟合的演示弹道与目标入轨状态、公开时序锚点的接近程度。',
      evidence: [
        `入轨高度 ${stats.finalAltKm.toFixed(1)} km，偏差 ${stats.altitudeErrorKm >= 0 ? '+' : '−'}${Math.abs(stats.altitudeErrorKm).toFixed(1)} km（目标 ${stats.targetAltKm} km）`,
        `速度 ${stats.finalSpeedKmS.toFixed(3)} km/s，偏差 ${stats.speedErrorKmS >= 0 ? '+' : '−'}${Math.abs(stats.speedErrorKmS).toFixed(3)} km/s（圆轨道 ${stats.targetSpeedKmS.toFixed(3)} km/s）`,
        `入轨路径角 ${stats.finalFpaDeg.toFixed(2)}°`,
        '公开 LM-2D 时序锚点 6/6 保留在事件时间轴上',
      ],
    },
    {
      key: 'coverage',
      label: '测控覆盖',
      score: coverageScore,
      weight: 0.25,
      summary: `${STATIONS.length} 个示意站在任务期间满足仰角门限的时间占比。`,
      evidence: [
        `覆盖 ${coverage.coveredSeconds} / ${coverage.totalSeconds} s（${(coverage.coverageRatio * 100).toFixed(1)}%）`,
        coverage.gaps.length ? `空窗 ${coverage.gaps.length} 段，最长 ${Math.max(...coverage.gaps.map((g) => g.durationSec))} s` : '无覆盖空窗',
        `${linkStats.visibleStations} 个站点参与测控（示意布站）`,
      ],
    },
    {
      key: 'link',
      label: '链路余量',
      score: linkScore,
      weight: 0.25,
      summary: '任务段内最低预测 SNR 余量决定该维度得分。',
      evidence: [
        `最低预测余量 ${margin.toFixed(1)} dB，告警门限 3 dB`,
        `任务段内平均预测余量 ${linkStats.meanMarginDb.toFixed(1)} dB`,
        `warning ${warningCount} 条 / critical ${criticalCount} 条（含覆盖类发现）`,
      ],
    },
    {
      key: 'completeness',
      label: '数据完整性',
      score: completenessScore,
      weight: 0.25,
      summary: '演示数据在任务段内是否完整、无空值；合成遥测由确定性模型生成。',
      evidence: [
        `弹道采样 ${input.trajectorySampleCount} 点（${Math.round((input.trajectorySampleCount - 1) / 1)} s 覆盖）`,
        `任务段内活动遥测点 ${activeSamples.length} 个`,
        `缺失字段 ${missing} 个`,
      ],
    },
  ]

  const total = Math.round(dimensions.reduce((sum, d) => sum + d.score * d.weight, 0))
  const grade: Evaluation['grade'] = total >= 90 ? 'A' : total >= 78 ? 'B' : 'C'
  const headline =
    grade === 'A'
      ? 'A · 具备演示展示条件'
      : grade === 'B'
        ? 'B · 整体可行，存在改进项'
        : 'C · 存在明显风险，建议调整'

  const warnings = risks.filter((r) => r.severity !== 'info')
  const verdict = warnings.length
    ? `公开时序与目标轨道基本吻合。主要扣分项：${warnings
        .map((r) => r.title)
        .slice(0, 3)
        .join('；')}。均为公开资料约束下的演示模型输出。`
    : '公开时序与目标轨道基本吻合，未触发演示风险门限。'

  return { total, grade, headline, verdict, dimensions }
}

export function weightedTotal(dimensions: EvaluationDimension[]): number {
  return round1(dimensions.reduce((sum, d) => sum + d.score * d.weight, 0))
}
