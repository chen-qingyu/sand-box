import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { AboutPanel } from './components/AboutPanel'
import { ClockDriver } from './components/ClockDriver'
import { DirectorDriver } from './components/DirectorDriver'
import { LoginScreen } from './components/LoginScreen'
import { MissionSelect } from './components/MissionSelect'
import { SourcesDrawer } from './components/SourcesDrawer'
import { StationDrawer } from './components/StationDrawer'
import { TopBar } from './components/TopBar'
import { APP_NAME, APP_SUBTITLE } from './appMeta'
import { T_END, T_MIN } from './domain/flight'
import { ReportView } from './report/ReportView'
import { useAuthStore } from './store/auth'
import { getMissionModel, useMissionData } from './store/missionData'
import { useSimulationStore, type AnalysisTab, type Screen, type Workspace } from './store/simulation'
import { AdminWorkspace } from './workspaces/AdminWorkspace'
import { Analysis } from './workspaces/Analysis'
import { Overview } from './workspaces/Overview'
import { Replay } from './workspaces/Replay'
import './App.css'

const WORKSPACES: Workspace[] = ['overview', 'replay', 'analysis', 'admin']
const TABS: AnalysisTab[] = ['compare', 'telemetry', 'link', 'risk', 'evaluation']

function readInitialLocation() {
  const params = new URLSearchParams(window.location.search)
  const missionId = params.get('mission')
  const workspace = params.get('workspace') as Workspace | null
  const tab = params.get('tab') as AnalysisTab | null
  const t = Number(params.get('t'))
  const patch: Record<string, unknown> = {}
  if (missionId && useMissionData.getState().models[missionId]) {
    patch.missionId = missionId
    patch.screen = 'mission'
  }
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
      if (state.screen !== 'mission') return
      const field = target?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')
      const buttonLike = target?.closest('button, a')

      if (event.key === 'Escape') {
        if (state.showAbout) {
          useSimulationStore.setState({ showAbout: false })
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
        state.openMissionSelect()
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

function useUrlMirror(screen: Screen, missionId: string, workspace: Workspace, analysisTab: AnalysisTab) {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('report')) return
    const params = new URLSearchParams(window.location.search)
    if (screen === 'select') {
      params.delete('mission')
      params.delete('workspace')
      params.delete('tab')
      params.delete('t')
    } else {
      params.set('mission', missionId)
      params.set('workspace', workspace)
      if (workspace === 'analysis') params.set('tab', analysisTab)
      else params.delete('tab')
    }
    const query = params.toString()
    const next = `${window.location.pathname}${query ? `?${query}` : ''}`
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', next)
    }
  }, [screen, missionId, workspace, analysisTab])
}

function BootScreen({
  status,
  error,
  onRetry,
  retryLabel = '重新加载',
}: {
  status: 'idle' | 'loading' | 'error'
  error: string | null
  onRetry: () => void
  retryLabel?: string
}) {
  return (
    <div className="boot-screen" role="status" aria-live="polite">
      <div className="boot-mark">
        <span className="boot-mark-dot" />
        {APP_NAME} · {APP_SUBTITLE}
      </div>
      {status === 'error' ? (
        <>
          <h1 className="serif">{error ?? '系统暂时不可用'}</h1>
          <p className="boot-error">{error}</p>
          <button className="btn btn--primary boot-retry" onClick={onRetry}>
            {retryLabel}
          </button>
          <p className="boot-foot mono">检查内网 API 服务与 /api/v1/health/live</p>
        </>
      ) : (
        <>
          <h1 className="serif">正在载入任务推演</h1>
          <p className="boot-foot mono">MODEL SERVICE · /api/v1/missions/:id/model</p>
        </>
      )}
    </div>
  )
}

/** Deep links (`?mission=<id>`) fetch only that task's model before the workspace mounts. */
function ModelBootstrap({ missionId, children }: { missionId: string | null; children: ReactNode }) {
  const loaded = useMissionData((state) => (missionId ? Boolean(state.models[missionId]) : true))
  const loadModel = useMissionData((state) => state.loadModel)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!missionId || loaded) return
    let alive = true
    setError(null)
    void loadModel(missionId).catch((failure: unknown) => {
      if (alive) setError(failure instanceof Error ? failure.message : '任务模型加载失败')
    })
    return () => {
      alive = false
    }
  }, [missionId, loaded, attempt, loadModel])

  if (!missionId || loaded) return <>{children}</>
  if (error) return <BootScreen status="error" error={error} onRetry={() => setAttempt((n) => n + 1)} retryLabel="重试" />
  return <BootScreen status="loading" error={null} onRetry={() => undefined} />
}

function AppReady() {
  const screen = useSimulationStore((s) => s.screen)
  const workspace = useSimulationStore((s) => s.workspace)
  const missionId = useSimulationStore((s) => s.missionId)
  const analysisTab = useSimulationStore((s) => s.analysisTab)
  const showSources = useSimulationStore((s) => s.showSources)
  const showStations = useSimulationStore((s) => s.showStations)
  const showAbout = useSimulationStore((s) => s.showAbout)

  useLayoutEffect(() => {
    readInitialLocation()
    if (import.meta.env.DEV) {
      // Development-only hook for Playwright visual/state checks; stripped from production builds.
      ;(window as unknown as { __sandbox?: unknown }).__sandbox = {
        store: useSimulationStore,
        getMissionModel,
      }
    }
  }, [])

  useGlobalShortcuts()
  useUrlMirror(screen, missionId, workspace, analysisTab)

  useEffect(() => {
    if (screen !== 'mission') {
      document.title = `选择发射任务 · ${APP_NAME}`
      return
    }
    const mission = useMissionData.getState().missions.find((item) => item.id === missionId)
    const label =
      workspace === 'overview'
        ? '态势总览'
        : workspace === 'replay'
          ? '任务推演'
          : workspace === 'analysis'
            ? '分析评估'
            : '系统管理'
    document.title = `${label} · ${mission?.name ?? APP_NAME} — ${APP_NAME}`
  }, [screen, workspace, missionId, analysisTab])

  if (screen === 'select') return <MissionSelect />

  return (
    <div className={`app app--${workspace}`} data-workspace={workspace}>
      <ClockDriver />
      <DirectorDriver />
      <TopBar />
      <main className="app-main">
        {workspace === 'overview' && <Overview />}
        {workspace === 'replay' && <Replay />}
        {workspace === 'analysis' && <Analysis />}
        {workspace === 'admin' && <AdminWorkspace />}
      </main>
      {showSources && <SourcesDrawer />}
      {showStations && <StationDrawer />}
      {showAbout && <AboutPanel />}
    </div>
  )
}

export default function App() {
  const authStatus = useAuthStore((state) => state.status)
  const authError = useAuthStore((state) => state.error)
  const dataStatus = useMissionData((state) => state.status)
  const dataError = useMissionData((state) => state.error)
  const missions = useMissionData((state) => state.missions)
  const load = useMissionData((state) => state.load)
  const [reportId] = useState(() => new URLSearchParams(window.location.search).get('report'))

  useEffect(() => {
    void useAuthStore.getState().init()
  }, [])

  useEffect(() => {
    if (authStatus !== 'authenticated' || reportId) return
    if (useMissionData.getState().status === 'idle') void load()
  }, [authStatus, reportId, load])

  useEffect(() => {
    if (authStatus !== 'authenticated' || dataStatus !== 'ready' || !missions.length) return
    const state = useSimulationStore.getState()
    if (!missions.some((mission) => mission.id === state.missionId)) {
      useSimulationStore.setState({
        missionId: missions.find((mission) => mission.primary)?.id ?? missions[0].id,
      })
    }
  }, [authStatus, dataStatus, missions])

  if (authStatus === 'idle' || authStatus === 'loading') {
    return <BootScreen status="loading" error={null} onRetry={() => void useAuthStore.getState().init()} />
  }
  if (authStatus === 'anonymous') return <LoginScreen />
  if (authStatus === 'error') {
    return (
      <BootScreen
        status="error"
        error={authError ?? '认证服务不可用'}
        onRetry={() => void useAuthStore.getState().init()}
        retryLabel="重试"
      />
    )
  }
  if (reportId) return <ReportView reportId={reportId} />
  if (dataStatus !== 'ready') {
    return (
      <BootScreen
        status={dataStatus === 'error' ? 'error' : 'loading'}
        error={dataError}
        onRetry={() => void load(true)}
      />
    )
  }
  if (!missions.length) {
    return (
      <BootScreen
        status="error"
        error="当前没有已发布且未过期的任务数据，请联系数据管理员"
        onRetry={() => void load(true)}
      />
    )
  }
  const requestedMissionId = new URLSearchParams(window.location.search).get('mission')
  const initialMissionId =
    requestedMissionId && missions.some((mission) => mission.id === requestedMissionId) ? requestedMissionId : null
  return (
    <ModelBootstrap missionId={initialMissionId}>
      <AppReady />
    </ModelBootstrap>
  )
}
