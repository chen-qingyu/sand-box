import { create } from 'zustand'
import { apiGet, ApiError } from '../api/client'
import type { MissionModel } from '../domain/model'
import type { MissionSummary, ModelDocumentMeta } from '../../server/mission-service'
import type { ModelResponse } from '../api/contracts'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

interface MissionDataState {
  status: LoadStatus
  error: string | null
  models: Record<string, MissionModel>
  meta: Record<string, ModelDocumentMeta>
  modelVersion: string | null
  load: (force?: boolean) => Promise<void>
}

let inflight: Promise<void> | null = null

async function fetchAll(signal?: AbortSignal): Promise<Pick<MissionDataState, 'models' | 'meta' | 'modelVersion'>> {
  const catalog = await apiGet<{ data: { missions: MissionSummary[]; modelVersion: string } }>('/api/v1/catalog', signal)
  const summaries = catalog.data.missions
  const documents = await Promise.all(
    summaries.map((mission) =>
      apiGet<ModelResponse>(`/api/v1/missions/${encodeURIComponent(mission.id)}/model`, signal),
    ),
  )
  const models: Record<string, MissionModel> = {}
  const meta: Record<string, ModelDocumentMeta> = {}
  documents.forEach((document) => {
    models[document.data.mission.id] = document.data
    meta[document.meta.modelId] = document.meta
  })
  return { models, meta, modelVersion: catalog.data.modelVersion }
}

export const useMissionData = create<MissionDataState>((set, get) => ({
  status: 'idle',
  error: null,
  models: {},
  meta: {},
  modelVersion: null,
  load: (force = false) => {
    if (!force && get().status === 'ready') return Promise.resolve()
    if (inflight) return inflight
    set({ status: 'loading', error: null })
    inflight = fetchAll()
      .then((result) => {
        set({ ...result, status: 'ready', error: null })
      })
      .catch((error: unknown) => {
        const message =
          error instanceof ApiError
            ? error.status === 401
              ? '需要登录后访问（401）'
              : error.status === 403
                ? '当前账号没有查看任务模型的权限（403）'
                : error.message
            : '任务模型加载失败'
        set({ status: 'error', error: message })
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  },
}))

/**
 * Synchronous read for components rendered under the App-level loading gate.
 * All mission models are loaded once through the backend API before the UI mounts.
 */
export function getMissionModel(missionId: string): MissionModel {
  const model = useMissionData.getState().models[missionId]
  if (!model) throw new Error(`Mission model not loaded: ${missionId}`)
  return model
}

/** Optional hook for components that want to react to a missing model. */
export function useMissionModel(missionId: string): MissionModel | undefined {
  return useMissionData((state) => state.models[missionId])
}
