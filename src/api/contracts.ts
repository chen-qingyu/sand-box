import type { MissionModel } from '../domain/model'
import type { ModelDocumentMeta } from '../../server/mission-service'

export interface ModelResponse {
  data: MissionModel
  meta: ModelDocumentMeta
}
