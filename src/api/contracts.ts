import type { MissionModel } from '../domain/model'
import type { AdminRevision, MissionSummary, ModelDocumentMeta } from '../../server/missions'

export type { AdminRevision, MissionSummary, ModelDocumentMeta }

export interface ModelResponse {
  data: MissionModel
  meta: ModelDocumentMeta
}

export interface PrincipalView {
  id: string
  username: string
  displayName: string
  roles: string[]
  permissions: string[]
  authMode: 'local' | 'proxy' | 'dev-anonymous'
  csrfToken: string | null
}
