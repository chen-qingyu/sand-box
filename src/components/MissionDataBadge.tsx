import { useMissionData } from '../store/missionData'
import './MissionDataBadge.css'

export function MissionDataBadge({ missionId }: { missionId: string }) {
  const meta = useMissionData((state) => state.meta[missionId])
  if (!meta) return null
  return (
    <span
      className="prov-badge data-rev-badge"
      title={`数据修订 ${meta.revision} · 模型版本 ${meta.modelVersion}`}
      data-testid="mission-data-badge"
    >
      <span className="prov-dot" />
      数据修订 <span className="mono">{meta.revision.slice(0, 8)}</span>
    </span>
  )
}
