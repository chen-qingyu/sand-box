import type { MissionModel } from './model'
import type { TimelineEvent } from './types'
import { sampleTrajectory } from './flight'

export interface FlightPhaseInfo {
  label: string
  code: string
  stageLabel: string
  next?: TimelineEvent
  previous?: TimelineEvent
}

export function flightPhaseInfo(model: MissionModel, t: number): FlightPhaseInfo {
  const eventTime = (id: string, fallback: number) => model.events.find((e) => e.id === id)?.tSec ?? fallback
  const stageSep = eventTime('stage-sep', 156.659)
  const fairing = eventTime('fairing', 195.659)
  const meco = eventTime('meco', 322.59)
  const cutoff = eventTime('vernier-cutoff', 747.7)
  const sep = eventTime('payload-sep', 779.7)

  let label = '终端倒计时'
  let code = '01 / 08'
  let stageLabel = '待发'
  if (t >= 0 && t < stageSep) {
    label = '一级动力飞行'
    code = '02 / 08'
    stageLabel = '一级'
  } else if (t >= stageSep && t < fairing) {
    label = '二级主机点火'
    code = '03 / 08'
    stageLabel = '二级'
  } else if (t >= fairing && t < meco) {
    label = '二级主机飞行'
    code = '04 / 08'
    stageLabel = '二级'
  } else if (t >= meco && t < cutoff) {
    label = '游机末速修正'
    code = '05 / 08'
    stageLabel = '二级'
  } else if (t >= cutoff && t < sep) {
    label = '末段滑行'
    code = '06 / 08'
    stageLabel = '二级'
  } else if (t >= sep) {
    label = '入轨 · 星箭分离'
    code = '08 / 08'
    stageLabel = '载荷'
  }
  const previous = [...model.events].reverse().find((event) => event.tSec <= t)
  const next = model.events.find((event) => event.tSec > t)

  let derivedStage = stageLabel
  if (t >= 0) {
    const sample = sampleTrajectory(model.trajectory, t)
    if (sample.stage === 'stage1') derivedStage = '一级'
    else if (sample.stage === 'stage2') derivedStage = '二级'
    else if (sample.stage === 'payload') derivedStage = '载荷'
  }
  return { label, code, stageLabel: derivedStage, next, previous }
}
