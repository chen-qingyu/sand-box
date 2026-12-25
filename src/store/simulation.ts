import { create } from 'zustand'
import { getMissionModel } from '../domain/model'
import { T_END, T_MIN } from '../domain/flight'
import { MISSIONS, PRIMARY_MISSION } from '../data/catalog'
import { LAUNCH_CUT_SEC } from '../scene/scales'

export type Workspace = 'overview' | 'replay' | 'analysis'
export type AnalysisTab = 'compare' | 'telemetry' | 'link' | 'risk' | 'evaluation'
export type CameraPreset = 'auto' | 'overview' | 'launch' | 'inspect' | 'free'
/** Which scale domain is on screen. Only `free` needs the store to remember it. */
export type ViewDomain = 'orbit' | 'pad' | 'inspect'
export type LayerKey = 'trajectory' | 'orbit' | 'links' | 'risks' | 'labels'

export function resolveViewDomain(preset: CameraPreset, t: number, freeDomain: ViewDomain): ViewDomain {
  if (preset === 'auto') return t < LAUNCH_CUT_SEC ? 'pad' : 'orbit'
  if (preset === 'overview') return 'orbit'
  if (preset === 'launch') return 'pad'
  if (preset === 'inspect') return 'inspect'
  return freeDomain
}

/** Leaving the launch window hands the picture back to the auto director. */
function timeCameraPatch(t: number, state: Pick<SimulationState, 'cameraPreset' | 'viewDomain'>) {
  const domain = resolveViewDomain(state.cameraPreset, t, state.viewDomain)
  if (domain === 'pad' && t >= LAUNCH_CUT_SEC) {
    return { cameraPreset: 'auto' as const, viewDomain: 'orbit' as const }
  }
  return {}
}

export interface Layers {
  trajectory: boolean
  orbit: boolean
  links: boolean
  risks: boolean
  labels: boolean
}

interface SimulationState {
  missionId: string
  workspace: Workspace
  analysisTab: AnalysisTab
  t: number
  playing: boolean
  rate: number
  selectedEventId: string | null
  selectedRiskId: string | null
  selectedStationId: string
  compareMissionId: string | null
  layers: Layers
  cameraPreset: CameraPreset
  viewDomain: ViewDomain
  director: boolean
  showSources: boolean
  showStations: boolean
  showMissionSwitcher: boolean

  setMission: (missionId: string) => void
  setWorkspace: (workspace: Workspace) => void
  setAnalysisTab: (tab: AnalysisTab) => void
  startReplay: () => void
  startDirector: () => void
  cancelDirector: () => void
  togglePlay: () => void
  setPlaying: (playing: boolean) => void
  setRate: (rate: number) => void
  setTime: (t: number) => void
  seek: (t: number) => void
  selectEvent: (eventId: string | null) => void
  selectRisk: (riskId: string | null) => void
  selectStation: (stationId: string) => void
  setCompareMission: (missionId: string | null) => void
  toggleLayer: (layer: LayerKey) => void
  setCameraPreset: (preset: CameraPreset) => void
  enterFreeView: (domain: ViewDomain) => void
  setShowSources: (open: boolean) => void
  setShowStations: (open: boolean) => void
  setShowMissionSwitcher: (open: boolean) => void
  toggleLayersPanel: boolean
  setLayersPanel: (open: boolean) => void
}

const clampTime = (t: number) => Math.max(T_MIN, Math.min(T_END, t))

export const useSimulationStore = create<SimulationState>((set, get) => ({
  missionId: PRIMARY_MISSION.id,
  workspace: 'overview',
  analysisTab: 'compare',
  t: T_MIN,
  playing: false,
  rate: 12,
  selectedEventId: null,
  selectedRiskId: null,
  selectedStationId: 'chengdu',
  compareMissionId: null,
  layers: { trajectory: true, orbit: true, links: true, risks: true, labels: true },
  cameraPreset: 'auto',
  viewDomain: 'pad',
  director: false,
  showSources: false,
  showStations: false,
  showMissionSwitcher: false,
  toggleLayersPanel: false,

  setMission: (missionId) => {
    if (!MISSIONS.some((mission) => mission.id === missionId)) return
    set({
      missionId,
      t: T_MIN,
      playing: false,
      selectedEventId: null,
      selectedRiskId: null,
      compareMissionId: null,
      cameraPreset: 'auto',
      viewDomain: 'pad',
      director: false,
      showMissionSwitcher: false,
      selectedStationId: 'chengdu',
    })
  },
  setWorkspace: (workspace) => set({ workspace }),
  setAnalysisTab: (analysisTab) => set({ analysisTab }),
  startReplay: () =>
    set({
      workspace: 'replay',
      t: T_MIN,
      playing: true,
      rate: 12,
      director: false,
      selectedEventId: null,
      selectedRiskId: null,
      cameraPreset: 'auto',
      viewDomain: 'pad',
      showSources: false,
      showStations: false,
      showMissionSwitcher: false,
    }),
  startDirector: () =>
    set({
      workspace: 'replay',
      t: T_MIN,
      playing: true,
      rate: 2,
      director: true,
      selectedEventId: null,
      selectedRiskId: null,
      cameraPreset: 'auto',
      viewDomain: 'pad',
      analysisTab: 'compare',
      showSources: false,
      showStations: false,
      showMissionSwitcher: false,
    }),
  cancelDirector: () => {
    if (get().director) set({ director: false })
  },
  togglePlay: () => {
    const { playing, t } = get()
    if (t >= T_END - 0.25) {
      set({ t: T_MIN, playing: true, director: false, selectedEventId: null, selectedRiskId: null })
      return
    }
    set({ playing: !playing, director: false })
  },
  setPlaying: (playing) => set({ playing }),
  setRate: (rate) => set({ rate }),
  setTime: (t) => {
    const next = clampTime(t)
    const state = get()
    set({ t: next, ...timeCameraPatch(next, state) })
  },
  seek: (t) => {
    const next = clampTime(t)
    const state = get()
    set({ t: next, director: false, selectedEventId: null, ...timeCameraPatch(next, state) })
  },
  selectEvent: (eventId) => {
    if (!eventId) {
      set({ selectedEventId: null })
      return
    }
    const model = getMissionModel(get().missionId)
    const event = model.events.find((e) => e.id === eventId)
    if (!event) return
    const nextT = clampTime(event.tSec)
    set({
      t: nextT,
      selectedEventId: eventId,
      playing: false,
      director: false,
      selectedRiskId: null,
      ...timeCameraPatch(nextT, get()),
    })
  },
  selectRisk: (riskId) => {
    if (!riskId) {
      set({ selectedRiskId: null })
      return
    }
    const model = getMissionModel(get().missionId)
    const risk = model.risks.find((r) => r.id === riskId)
    if (!risk) return
    const nextT = clampTime(risk.focusSec)
    set({
      t: nextT,
      selectedRiskId: riskId,
      selectedEventId: null,
      selectedStationId: risk.stationId ?? get().selectedStationId,
      playing: false,
      director: false,
      ...timeCameraPatch(nextT, get()),
    })
  },
  selectStation: (selectedStationId) => set({ selectedStationId }),
  setCompareMission: (compareMissionId) => set({ compareMissionId }),
  toggleLayer: (layer) => set({ layers: { ...get().layers, [layer]: !get().layers[layer] } }),
  setCameraPreset: (cameraPreset) => {
    const state = get()
    set({
      cameraPreset,
      viewDomain: resolveViewDomain(cameraPreset, state.t, state.viewDomain),
    })
  },
  enterFreeView: (viewDomain) => set({ cameraPreset: 'free', viewDomain }),
  setShowSources: (showSources) => set({ showSources }),
  setShowStations: (showStations) => set({ showStations }),
  setShowMissionSwitcher: (showMissionSwitcher) => set({ showMissionSwitcher }),
  setLayersPanel: (toggleLayersPanel) => set({ toggleLayersPanel }),
}))
