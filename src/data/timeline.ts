import type { TimelineEvent } from '../domain/types'

/**
 * Public baseline: the six LM-2D flight events published on CGWIC's VRSS-2
 * mission page. They are a same-vehicle baseline, not telemetry from the
 * missions shown in this demo.
 */
export const PUBLIC_LM2D_TIMELINE = [
  { tSec: 0, label: '火箭起飞', short: '起飞' },
  { tSec: 156.659, label: '一、二级分离', short: '一二级分离' },
  { tSec: 195.659, label: '抛整流罩', short: '抛整流罩' },
  { tSec: 322.59, label: '二级主发动机关机', short: '主机关机' },
  { tSec: 747.7, label: '二级游动发动机关机', short: '游机关机' },
  { tSec: 779.7, label: '星箭分离 · 入轨', short: '星箭分离' },
] as const

export const BASE_TIMELINE: TimelineEvent[] = [
  {
    id: 'terminal',
    tSec: -10,
    label: '终端倒计时',
    short: 'T-10',
    phase: 'terminal',
    description: '演示从终端倒计时刻切入。倒计时的具体节点为叙事设定，非公开任务数据。',
    origin: 'simulated',
  },
  {
    id: 'ignition',
    tSec: -2.4,
    label: '一级发动机点火',
    short: '点火',
    phase: 'ascent',
    description: '一级发动机推力爬升，牵制释放前建立推力。该时刻为演示模型设定。',
    origin: 'simulated',
  },
  {
    id: 'liftoff',
    tSec: 0,
    label: '火箭起飞',
    short: '起飞',
    phase: 'ascent',
    description: '长二丁公开飞行时序的 T+0 节点。',
    origin: 'public',
    sourceId: 'cgwic-lm2d',
  },
  {
    id: 'pitchover',
    tSec: 17,
    label: '程序转弯',
    short: '程序转弯',
    phase: 'ascent',
    description: '公开典型时序中的程序转弯时刻；演示弹道的俯仰程序在此时段前后连续下压。',
    origin: 'derived',
    sourceId: 'huijiwiki-cz2d',
  },
  {
    id: 'stage-sep',
    tSec: 156.659,
    label: '一、二级分离',
    short: '一二级分离',
    phase: 'staging',
    description: '公开 LM-2D 飞行时序节点。二级主发动机随后工作。',
    origin: 'public',
    sourceId: 'cgwic-lm2d',
  },
  {
    id: 'fairing',
    tSec: 195.659,
    label: '抛整流罩',
    short: '抛整流罩',
    phase: 'upper',
    description: '公开 LM-2D 飞行时序节点。两瓣整流罩分离，载荷暴露。',
    origin: 'public',
    sourceId: 'cgwic-lm2d',
  },
  {
    id: 'meco',
    tSec: 322.59,
    label: '二级主发动机关机',
    short: '主机关机',
    phase: 'upper',
    description: '公开 LM-2D 飞行时序节点。此后二级游动发动机继续工作，进行末速修正。',
    origin: 'public',
    sourceId: 'cgwic-lm2d',
  },
  {
    id: 'vernier-cutoff',
    tSec: 747.7,
    label: '二级游动发动机关机',
    short: '游机关机',
    phase: 'upper',
    description: '公开 LM-2D 飞行时序节点。二级发动机关机后进入惯性滑行。',
    origin: 'public',
    sourceId: 'cgwic-lm2d',
  },
  {
    id: 'payload-sep',
    tSec: 779.7,
    label: '星箭分离 · 入轨',
    short: '星箭分离',
    phase: 'insertion',
    description: '公开 LM-2D 飞行时序的星箭分离节点。演示进入目标太阳同步轨道。',
    origin: 'public',
    sourceId: 'cgwic-lm2d',
  },
]
