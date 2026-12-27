import { create } from 'zustand'
import { getMissionModel, useMissionData } from './missionData'
import { T_END, T_MIN } from '../domain/flight'
import { PRIMARY_MISSION } from '../data/catalog'
import {
  clampFollowDistance,
  DEFAULT_FOLLOW_DISTANCE_M,
  FOLLOW_MAX_PITCH,
} from '../scene/adaptiveCamera'

export type Workspace = 'overview' | 'replay' | 'analysis' | 'admin'
export type AnalysisTab = 'compare' | 'telemetry' | 'link' | 'risk' | 'evaluation'
export type LayerKey = 'trajectory' | 'orbit' | 'links' | 'risks' | 'labels'
/** `select` is the launch-task picker shown after login; `mission` is the selected task's workspace. */
export type Screen = 'select' | 'mission'

/** Everything resets together when a new run starts. */
const followCameraDefaults = {
  zoomDistanceM: DEFAULT_FOLLOW_DISTANCE_M,
  cameraYaw: 0,
  cameraPitch: 0,
  cameraTracking: true,
} as const

export interface Layers {
  trajectory: boolean
  orbit: boolean
  links: boolean
  risks: boolean
  labels: boolean
}

interface SimulationState {
  missionId: string
  screen: Screen
  workspace: Workspace
  analysisTab: AnalysisTab
  t: number
  playing: boolean
  rate: number
  selectedEventId: string | null
  selectedRiskId: string | null
  selectedStationId: string
  /** Launch-site id whose map info card is open (click on the globe). */
  selectedSiteId: string | null
  compareMissionId: string | null
  layers: Layers
  /** Distance from the rocket in metres. The single source for adaptive LOD. */
  zoomDistanceM: number
  /** User offsets around the auto tracking direction, in radians. */
  cameraYaw: number
  cameraPitch: number
  /** True while the camera is on the default chase framing. */
  cameraTracking: boolean
  cameraResetNonce: number
  director: boolean
  showSources: boolean
  showStations: boolean
  showAbout: boolean

  chooseMission: (missionId: string) => void
  openMissionSelect: () => void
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
  setSelectedSiteId: (siteId: string | null) => void
  setCompareMission: (missionId: string | null) => void
  toggleLayer: (layer: LayerKey) => void
  zoomBy: (factor: number) => void
  orbitBy: (dx: number, dy: number) => void
  resetCameraFollow: () => void
  setShowSources: (open: boolean) => void
  setShowStations: (open: boolean) => void
  setShowAbout: (open: boolean) => void
  toggleLayersPanel: boolean
  setLayersPanel: (open: boolean) => void
}

const clampTime = (t: number) => Math.max(T_MIN, Math.min(T_END, t))

export const useSimulationStore = create<SimulationState>((set, get) => ({
  missionId: PRIMARY_MISSION.id,
  screen: 'select',
  workspace: 'overview',
  analysisTab: 'compare',
  t: T_MIN,
  playing: false,
  rate: 12,
  selectedEventId: null,
  selectedRiskId: null,
  selectedStationId: 'chengdu',
  selectedSiteId: null,
  compareMissionId: null,
  layers: { trajectory: true, orbit: true, links: true, risks: true, labels: true },
  ...followCameraDefaults,
  cameraResetNonce: 0,
  director: false,
  showSources: false,
  showStations: false,
  showAbout: false,
  toggleLayersPanel: false,

  chooseMission: (missionId) => {
    if (!useMissionData.getState().models[missionId]) return
    set({
      missionId,
      screen: 'mission',
      workspace: 'overview',
      t: T_MIN,
      playing: false,
      selectedEventId: null,
      selectedRiskId: null,
      selectedSiteId: null,
      compareMissionId: null,
      ...followCameraDefaults,
      cameraResetNonce: get().cameraResetNonce + 1,
      director: false,
      showSources: false,
      showStations: false,
      showAbout: false,
      selectedStationId: 'chengdu',
    })
  },
  openMissionSelect: () => {
    useMissionData.getState().clearModels()
    set({
      screen: 'select',
      playing: false,
      director: false,
      showSources: false,
      showStations: false,
      showAbout: false,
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
      selectedSiteId: null,
      ...followCameraDefaults,
      cameraResetNonce: get().cameraResetNonce + 1,
      showSources: false,
      showStations: false,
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
      selectedSiteId: null,
      ...followCameraDefaults,
      cameraResetNonce: get().cameraResetNonce + 1,
      analysisTab: 'compare',
      showSources: false,
      showStations: false,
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
    set({ t: next })
  },
  seek: (t) => {
    const next = clampTime(t)
    set({ t: next, director: false, selectedEventId: null })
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
    })
  },
  selectStation: (selectedStationId) => set({ selectedStationId }),
  setSelectedSiteId: (selectedSiteId) => set({ selectedSiteId }),
  setCompareMission: (compareMissionId) => set({ compareMissionId }),
  toggleLayer: (layer) => set({ layers: { ...get().layers, [layer]: !get().layers[layer] } }),
  zoomBy: (factor) => {
    if (!Number.isFinite(factor) || factor <= 0) return
    set({ zoomDistanceM: clampFollowDistance(get().zoomDistanceM * factor) })
  },
  orbitBy: (dx, dy) => {
    const state = get()
    set({
      cameraYaw: state.cameraYaw + dx * 0.0045,
      cameraPitch: Math.max(-FOLLOW_MAX_PITCH, Math.min(FOLLOW_MAX_PITCH, state.cameraPitch + dy * 0.0038)),
      cameraTracking: false,
    })
  },
  resetCameraFollow: () => {
    set({
      ...followCameraDefaults,
      cameraResetNonce: get().cameraResetNonce + 1,
    })
  },
  setShowSources: (showSources) => set({ showSources }),
  setShowStations: (showStations) => set({ showStations }),
  setShowAbout: (showAbout) => set({ showAbout }),
  setLayersPanel: (toggleLayersPanel) => set({ toggleLayersPanel }),
}))
