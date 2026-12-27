export type DataClass = 'demo' | 'approved'
export type ModelClass = 'demo' | 'validated'

export interface ProvenanceLike {
  dataClass: DataClass | string
  modelClass: ModelClass | string
  approval?: { ref: string; scope: string; validUntil: string; approvedAt: string; approvedByName: string | null } | null
}

export function provenanceLabel(info: ProvenanceLike): string {
  const { dataClass, modelClass } = info
  if (dataClass === 'approved' && modelClass === 'validated') {
    const ref = info.approval?.ref ? ` · ${info.approval.ref}` : ''
    return `业务可用${ref}`
  }
  if (dataClass === 'approved') return `已审批数据${info.approval?.ref ? ` · ${info.approval.ref}` : ''} · 演示模型 · 结果不作结论`
  if (modelClass === 'validated') return '公开数据 · 已验证模型'
  return '演示数据 · 演示模型 · 不用于任务决策'
}

export function provenanceTone(info: ProvenanceLike): 'demo' | 'approved' | 'validated' {
  if (info.dataClass === 'approved' && info.modelClass === 'validated') return 'validated'
  if (info.dataClass === 'approved') return 'approved'
  return 'demo'
}
