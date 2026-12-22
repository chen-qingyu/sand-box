import { create } from 'zustand'
import { getMissionModel } from '../domain/model'
import { T_END, T_MIN } from '../domain/flight'
import { MISSIONS, PRIMARY_MISSION } from '../data/catalog'

export type Workspace = 'overview' | 'replay' | 'analysis'
export type AnalysisTab = 'compare' | 'telemetry' | 'link' | 'risk' | 'evaluation'
export type CameraPreset = 'auto' | 'overview' | 'launch' | 'follow' | 'orbit' | 'free'
export type LayerKey = 'trajectory' | 'orbit' | 'links' | 'risks' | 'labels'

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
      showSources: false,
      showStations: false,
      showMissionSwitcher: false,
    }),
  startDirector: () =>
    set({
      workspace: 'replay',
      t: T_MIN,
      playing: true,
      rate: 10,
      director: true,
      selectedEventId: null,
      selectedRiskId: null,
      cameraPreset: 'auto',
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
  setTime: (t) => set({ t: clampTime(t) }),
  seek: (t) => set({ t: clampTime(t), director: false, selectedEventId: null }),
  selectEvent: (eventId) => {
    if (!eventId) {
      set({ selectedEventId: null })
      return
    }
    const model = getMissionModel(get().missionId)
    const event = model.events.find((e) => e.id === eventId)
    if (!event) return
    set({
      t: clampTime(event.tSec),
      selectedEventId: eventId,
      playing: false,
      director: false,
      selectedRiskId: null,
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
    set({
      t: clampTime(risk.focusSec),
      selectedRiskId: riskId,
      selectedEventId: null,
      selectedStationId: risk.stationId ?? get().selectedStationId,
      playing: false,
      director: false,
    })
  },
  selectStation: (selectedStationId) => set({ selectedStationId }),
  setCompareMission: (compareMissionId) => set({ compareMissionId }),
  toggleLayer: (layer) => set({ layers: { ...get().layers, [layer]: !get().layers[layer] } }),
  setCameraPreset: (cameraPreset) => set({ cameraPreset }),
  setShowSources: (showSources) => set({ showSources }),
  setShowStations: (showStations) => set({ showStations }),
  setShowMissionSwitcher: (showMissionSwitcher) => set({ showMissionSwitcher }),
  setLayersPanel: (toggleLayersPanel) => set({ toggleLayersPanel }),
}))
