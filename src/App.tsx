import { useEffect } from 'react'
import { ClockDriver } from './components/ClockDriver'
import { DirectorDriver } from './components/DirectorDriver'
import { MissionSwitcher } from './components/MissionSwitcher'
import { SourcesDrawer } from './components/SourcesDrawer'
import { StationDrawer } from './components/StationDrawer'
import { TopBar } from './components/TopBar'
import { MISSIONS } from './data/catalog'
import { T_END, T_MIN } from './domain/flight'
import { getMissionModel, useMissionData } from './store/missionData'
import { useSimulationStore, type AnalysisTab, type Workspace } from './store/simulation'
import { Analysis } from './workspaces/Analysis'
import { Overview } from './workspaces/Overview'
import { Replay } from './workspaces/Replay'
import './App.css'

const WORKSPACES: Workspace[] = ['overview', 'replay', 'analysis']
const TABS: AnalysisTab[] = ['compare', 'telemetry', 'link', 'risk', 'evaluation']

function readInitialLocation() {
  const params = new URLSearchParams(window.location.search)
  const missionId = params.get('mission')
  const workspace = params.get('workspace') as Workspace | null
  const tab = params.get('tab') as AnalysisTab | null
  const t = Number(params.get('t'))
  const patch: Record<string, unknown> = {}
  if (missionId && MISSIONS.some((m) => m.id === missionId)) patch.missionId = missionId
  if (workspace && WORKSPACES.includes(workspace)) patch.workspace = workspace
  if (tab && TABS.includes(tab)) patch.analysisTab = tab
  if (Number.isFinite(t)) patch.t = Math.max(T_MIN, Math.min(T_END, t))
  if (Object.keys(patch).length) useSimulationStore.setState(patch)
}

function useGlobalShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const state = useSimulationStore.getState()
      const field = target?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')
      const buttonLike = target?.closest('button, a')

      if (event.key === 'Escape') {
        if (state.showMissionSwitcher) {
          useSimulationStore.setState({ showMissionSwitcher: false })
        } else if (state.showSources) {
          useSimulationStore.setState({ showSources: false })
        } else if (state.showStations) {
          useSimulationStore.setState({ showStations: false })
        } else if (state.director) {
          state.cancelDirector()
        }
        return
      }
      if (field) return
      if (event.code === 'Space') {
        if (buttonLike) return
        event.preventDefault()
        state.togglePlay()
        return
      }
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        if (event.altKey || event.ctrlKey || event.metaKey) return
        event.preventDefault()
        const direction = event.key === 'ArrowRight' ? 1 : -1
        const step = event.shiftKey ? 30 : 2
        state.seek(state.t + direction * step)
        if (state.playing) state.setPlaying(false)
        return
      }
      if (event.key === 'd' || event.key === 'D') {
        event.preventDefault()
        state.startDirector()
        return
      }
      if (event.key === 'm' || event.key === 'M') {
        event.preventDefault()
        useSimulationStore.setState({ showMissionSwitcher: true })
        return
      }
      if (event.key === '1') state.setWorkspace('overview')
      if (event.key === '2') state.setWorkspace('replay')
      if (event.key === '3') state.setWorkspace('analysis')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

function useUrlMirror(missionId: string, workspace: Workspace, analysisTab: AnalysisTab) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    params.set('mission', missionId)
    params.set('workspace', workspace)
    if (workspace === 'analysis') params.set('tab', analysisTab)
    else params.delete('tab')
    const next = `${window.location.pathname}?${params.toString()}`
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', next)
    }
  }, [missionId, workspace, analysisTab])
}

function BootScreen({
  status,
  error,
  onRetry,
}: {
  status: 'idle' | 'loading' | 'error'
  error: string | null
  onRetry: () => void
}) {
  return (
    <div className="boot-screen" role="status" aria-live="polite">
      <div className="boot-mark">
        <span className="boot-mark-dot" />
        SANDBOX · FLIGHT REPLAY
      </div>
      {status === 'error' ? (
        <>
          <h1 className="serif">任务数据暂时不可用</h1>
          <p className="boot-error">{error}</p>
          <button className="btn btn--primary boot-retry" onClick={onRetry}>
            重新加载
          </button>
          <p className="boot-foot mono">检查内网 API 服务（默认 127.0.0.1:8787）与 /api/v1/health</p>
        </>
      ) : (
        <>
          <h1 className="serif">正在载入飞行推演</h1>
          <p className="boot-foot mono">MODEL SERVICE · /api/v1/missions/:id/model</p>
        </>
      )}
    </div>
  )
}

function AppReady() {
  const workspace = useSimulationStore((s) => s.workspace)
  const missionId = useSimulationStore((s) => s.missionId)
  const analysisTab = useSimulationStore((s) => s.analysisTab)
  const showSources = useSimulationStore((s) => s.showSources)
  const showStations = useSimulationStore((s) => s.showStations)
  const showMissionSwitcher = useSimulationStore((s) => s.showMissionSwitcher)

  useEffect(() => {
    readInitialLocation()
    // Expose the store for deep-link debugging and e2e visual checks.
    ;(window as unknown as { __sandbox?: unknown }).__sandbox = {
      store: useSimulationStore,
      getMissionModel,
    }
  }, [])

  useGlobalShortcuts()
  useUrlMirror(missionId, workspace, analysisTab)

  useEffect(() => {
    const mission = MISSIONS.find((m) => m.id === missionId)
    const label =
      workspace === 'overview'
        ? '飞行推演'
        : workspace === 'replay'
          ? '任务推演'
          : '分析评估'
    document.title = `${label} · ${mission?.name ?? 'SandBox'} — SandBox`
  }, [workspace, missionId, analysisTab])

  return (
    <div className={`app app--${workspace}`} data-workspace={workspace}>
      <ClockDriver />
      <DirectorDriver />
      <TopBar />
      <main className="app-main">
        {workspace === 'overview' && <Overview />}
        {workspace === 'replay' && <Replay />}
        {workspace === 'analysis' && <Analysis />}
      </main>
      {showMissionSwitcher && <MissionSwitcher />}
      {showSources && <SourcesDrawer />}
      {showStations && <StationDrawer />}
    </div>
  )
}

export default function App() {
  const status = useMissionData((s) => s.status)
  const error = useMissionData((s) => s.error)
  const load = useMissionData((s) => s.load)

  useEffect(() => {
    void load()
  }, [load])

  if (status !== 'ready') {
    return (
      <BootScreen
        status={status === 'error' ? 'error' : status === 'idle' ? 'idle' : 'loading'}
        error={error}
        onRetry={() => void load(true)}
      />
    )
  }
  return <AppReady />
}
