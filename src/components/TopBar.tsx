import {
  BookOpen,
  ChevronDown,
  Clapperboard,
  Info,
  MapPin,
} from 'lucide-react'
import { getMission } from '../data/catalog'
import { APP_NAME } from '../appMeta'
import { useAuthStore } from '../store/auth'
import { useSimulationStore, type Workspace } from '../store/simulation'
import { MissionDataClassBadge } from './DataClassBadge'
import './TopBar.css'

const BASE_WORKSPACE_ITEMS: Array<{ id: Workspace; index: string; label: string; en: string }> = [
  { id: 'overview', index: '01', label: '态势总览', en: 'OVERVIEW' },
  { id: 'replay', index: '02', label: '任务推演', en: 'FLIGHT REPLAY' },
  { id: 'analysis', index: '03', label: '分析评估', en: 'ANALYSIS' },
]
const ADMIN_WORKSPACE_ITEM: { id: Workspace; index: string; label: string; en: string } = {
  id: 'admin',
  index: '04',
  label: '系统管理',
  en: 'ADMIN',
}
const ADMIN_PERMISSIONS = [
  'missions:draft',
  'missions:approve',
  'missions:publish',
  'missions:retire',
  'users:manage',
  'system:manage',
  'audit:read',
]

function BrandMark() {
  return (
    <svg className="brandmark" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <ellipse
        cx="20"
        cy="20"
        rx="16.5"
        ry="5.4"
        fill="none"
        stroke="#ff9b58"
        strokeWidth="1.4"
        transform="rotate(-28 20 20)"
      />
      <circle cx="20" cy="20" r="2.1" fill="currentColor" />
      <circle cx="33.2" cy="12.2" r="1.25" fill="#ff9b58" />
    </svg>
  )
}

export function TopBar() {
  const workspace = useSimulationStore((s) => s.workspace)
  const missionId = useSimulationStore((s) => s.missionId)
  const director = useSimulationStore((s) => s.director)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  const setShowSources = useSimulationStore((s) => s.setShowSources)
  const setShowStations = useSimulationStore((s) => s.setShowStations)
  const setShowMissionSwitcher = useSimulationStore((s) => s.setShowMissionSwitcher)
  const setShowAbout = useSimulationStore((s) => s.setShowAbout)
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)
  const mission = getMission(missionId)
  const permissions = useAuthStore((s) => s.principal?.permissions ?? [])
  const canAdmin = ADMIN_PERMISSIONS.some((permission) => permissions.includes(permission))
  const WORKSPACE_ITEMS = canAdmin ? [...BASE_WORKSPACE_ITEMS, ADMIN_WORKSPACE_ITEM] : BASE_WORKSPACE_ITEMS

  const go = (next: Workspace) => {
    cancelDirector()
    setWorkspace(next)
  }

  return (
    <header className={`topbar topbar--${workspace}`}>
      <button
        className="brand"
        onClick={() => go('overview')}
        aria-label={`${APP_NAME} — 返回态势总览`}
        title="返回态势总览"
      >
        <BrandMark />
        <span className="brand-copy">
          <span className="brand-name">{APP_NAME}</span>
          <span className="brand-sub">MISSION REPLAY</span>
        </span>
      </button>

      <nav className="main-nav" aria-label="工作区">
        {WORKSPACE_ITEMS.map((item) => (
          <button
            key={item.id}
            className={`nav-btn ${workspace === item.id ? 'is-active' : ''}`}
            onClick={() => go(item.id)}
            aria-current={workspace === item.id ? 'page' : undefined}
          >
            <span className="nav-index mono">{item.index}</span>
            <span className="nav-label">{item.label}</span>
            <span className="nav-en mono">{item.en}</span>
          </button>
        ))}
      </nav>

      <div className="topbar-right">
        {director && (
          <span className="director-pill" role="status">
            <Clapperboard size={13} />
            导播中
            <kbd>Esc</kbd>
          </span>
        )}
        <MissionDataClassBadge missionId={missionId} />
        <button
          className="tb-action"
          onClick={() => setShowStations(true)}
          aria-label="打开测控站点"
        >
          <MapPin size={15} />
          <span>测控站点</span>
        </button>
        <button
          className="tb-action"
          onClick={() => setShowSources(true)}
          aria-label="打开数据来源与方法"
        >
          <BookOpen size={15} />
          <span>来源与方法</span>
        </button>
        <button
          className="tb-action"
          onClick={() => setShowAbout(true)}
          aria-label="打开关于系统"
        >
          <Info size={15} />
          <span>关于</span>
        </button>
        <button
          className="mission-switch"
          onClick={() => setShowMissionSwitcher(true)}
          aria-label={`切换任务，当前 ${mission.name}`}
        >
          <span className="mission-switch-label eyebrow">当前档案</span>
          <span className="mission-switch-main">
            <span className="mission-switch-code mono">{mission.code}</span>
            <span className="mission-switch-name">{mission.name}</span>
            <ChevronDown size={15} />
          </span>
        </button>
      </div>
    </header>
  )
}
