import { create } from 'zustand'
import { apiGet, ApiError } from '../api/client'
import type { MissionModel } from '../domain/model'
import type { MissionSummary, ModelDocumentMeta } from '../../server/missions'
import type { ModelResponse } from '../api/contracts'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

interface MissionDataState {
  status: LoadStatus
  error: string | null
  /** Published launch-task summaries. The directory is loaded without any model documents. */
  missions: MissionSummary[]
  /** Mission models are fetched on demand — one for the selected task (and one for compare). */
  models: Record<string, MissionModel>
  meta: Record<string, ModelDocumentMeta>
  modelVersion: string | null
  appVersion: string | null
  load: (force?: boolean) => Promise<void>
  loadModel: (missionId: string) => Promise<MissionModel>
  clearModels: () => void
  reset: () => void
}

interface CatalogResponse {
  data: MissionSummary[]
  meta: { app: { version: string }; modelVersion: string }
}

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return '需要登录后访问（401）'
    if (error.status === 403) return '当前账号没有查看任务数据的权限（403）'
    return error.message
  }
  return error instanceof Error ? error.message : fallback
}

let generation = 0
let catalogInflight: Promise<void> | null = null
const modelInflight = new Map<string, Promise<MissionModel>>()

export const useMissionData = create<MissionDataState>((set, get) => ({
  status: 'idle',
  error: null,
  missions: [],
  models: {},
  meta: {},
  modelVersion: null,
  appVersion: null,
  reset: () => {
    generation += 1
    catalogInflight = null
    modelInflight.clear()
    set({ status: 'idle', error: null, missions: [], models: {}, meta: {}, modelVersion: null, appVersion: null })
  },
  load: (force = false) => {
    if (!force && get().status === 'ready') return Promise.resolve()
    if (catalogInflight) return catalogInflight
    const epoch = generation
    set({ status: 'loading', error: null })
    catalogInflight = apiGet<CatalogResponse>('/api/v1/missions')
      .then((catalog) => {
        if (epoch !== generation) return
        set({
          status: 'ready',
          error: null,
          missions: catalog.data,
          modelVersion: catalog.meta.modelVersion,
          appVersion: catalog.meta.app.version,
        })
      })
      .catch((error: unknown) => {
        if (epoch !== generation) return
        set({ status: 'error', error: messageOf(error, '任务目录加载失败') })
      })
      .finally(() => {
        catalogInflight = null
      })
    return catalogInflight
  },
  loadModel: (missionId) => {
    const loaded = get().models[missionId]
    if (loaded) return Promise.resolve(loaded)
    const pending = modelInflight.get(missionId)
    if (pending) return pending

    const epoch = generation
    const request: Promise<MissionModel> = apiGet<ModelResponse>(`/api/v1/missions/${encodeURIComponent(missionId)}/model`)
      .then((document) => {
        if (epoch === generation) {
          set((state) => ({
            models: { ...state.models, [missionId]: document.data },
            meta: { ...state.meta, [document.meta.modelId]: document.meta },
          }))
        }
        return document.data
      })
      .finally(() => {
        if (modelInflight.get(missionId) === request) modelInflight.delete(missionId)
      })
    modelInflight.set(missionId, request)
    return request
  },
  clearModels: () => {
    generation += 1
    modelInflight.clear()
    set({ models: {}, meta: {} })
  },
}))

/**
 * Synchronous read for components rendered only after the selected task's
 * model has been loaded (see `loadModel` and the App-level gate).
 */
export function getMissionModel(missionId: string): MissionModel {
  const model = useMissionData.getState().models[missionId]
  if (!model) throw new Error(`Mission model not loaded: ${missionId}`)
  return model
}

export function useMissionModel(missionId: string): MissionModel | undefined {
  return useMissionData((state) => state.models[missionId])
}
