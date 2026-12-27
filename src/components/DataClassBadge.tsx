import { provenanceLabel, provenanceTone } from '../labels'
import { useMissionData } from '../store/missionData'
import './DataClassBadge.css'

export function MissionDataClassBadge({ missionId }: { missionId: string }) {
  const meta = useMissionData((state) => state.meta[missionId])
  if (!meta) return null
  const tone = provenanceTone(meta)
  const label = provenanceLabel(meta)
  return (
    <span
      className={`prov-badge data-badge data-badge--${tone}`}
      title="数据性质与模型等级由服务端元数据决定；演示数据不用于任务决策"
      data-testid="data-class-badge"
    >
      <span className="prov-dot" />
      {label}
    </span>
  )
}
