import {
  BookOpen,
  ChevronDown,
  Clapperboard,
  MapPin,
} from 'lucide-react'
import { getMission } from '../data/catalog'
import { useSimulationStore, type Workspace } from '../store/simulation'
import './TopBar.css'

const WORKSPACE_ITEMS: Array<{ id: Workspace; index: string; label: string; en: string }> = [
  { id: 'overview', index: '01', label: '态势总览', en: 'OVERVIEW' },
  { id: 'replay', index: '02', label: '任务推演', en: 'FLIGHT REPLAY' },
  { id: 'analysis', index: '03', label: '分析评估', en: 'ANALYSIS' },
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
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)
  const mission = getMission(missionId)

  const go = (next: Workspace) => {
    cancelDirector()
    setWorkspace(next)
  }

  return (
    <header className={`topbar topbar--${workspace}`}>
      <button
        className="brand"
        onClick={() => go('overview')}
        aria-label="SandBox — 返回态势总览"
        title="返回态势总览"
      >
        <BrandMark />
        <span className="brand-copy">
          <span className="brand-name">SANDBOX</span>
          <span className="brand-sub">FLIGHT REPLAY · 02</span>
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
        <span className="prov-badge" title="公开资料为骨架；弹道、遥测与评分由确定性演示模型生成">
          <span className="prov-dot" />
          公开资料 <span className="prov-plus">+</span> 合成推演
        </span>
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
