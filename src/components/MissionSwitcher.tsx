import { useEffect, useRef } from 'react'
import { ArrowUpRight, Check, Rocket, X } from 'lucide-react'
import { MISSIONS, VEHICLE } from '../data/catalog'
import { useSimulationStore } from '../store/simulation'
import './MissionSwitcher.css'

export function MissionSwitcher() {
  const close = () => useSimulationStore.setState({ showMissionSwitcher: false })
  const currentId = useSimulationStore((s) => s.missionId)
  const setMission = useSimulationStore((s) => s.setMission)
  const setWorkspace = useSimulationStore((s) => s.setWorkspace)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    const first = panelRef.current?.querySelector<HTMLButtonElement>('.mission-card')
    first?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const choose = (id: string) => {
    setMission(id)
    setWorkspace('overview')
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div
        className="mission-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mission-switcher-title"
        ref={panelRef}
      >
        <div className="mission-panel-head">
          <div>
            <div className="eyebrow">MISSION ARCHIVE · 公开任务档案</div>
            <h2 id="mission-switcher-title" className="serif">
              选择要推演的任务
            </h2>
          </div>
          <button className="icon-btn" onClick={close} aria-label="关闭任务选择" autoFocus={false}>
            <X size={18} />
          </button>
        </div>
        <p className="mission-panel-lead">
          三条档案均为 2023 年太原卫星发射中心的长征二号丁任务。任务事实来自公开报道；飞行剖面、
          遥测与评估为合成推演。
        </p>

        <div className="mission-cards">
          {MISSIONS.map((mission, index) => {
            const selected = mission.id === currentId
            return (
              <button
                key={mission.id}
                className={`mission-card ${selected ? 'is-current' : ''}`}
                onClick={() => choose(mission.id)}
              >
                <span className="mission-card-top">
                  <span className="mono mission-card-index">0{index + 1}</span>
                  {mission.primary && <span className="tag tag--orange">主推演</span>}
                  <span className="mission-card-state">
                    {selected ? (
                      <>
                        <Check size={13} /> 当前档案
                      </>
                    ) : (
                      <>
                        载入 <ArrowUpRight size={13} />
                      </>
                    )}
                  </span>
                </span>
                <span className="mission-card-name serif">{mission.name}</span>
                <span className="mission-card-designation">{mission.designation}</span>
                <span className="mission-card-tagline">{mission.tagline}</span>
                <span className="mission-card-orbit">{mission.publicOrbit.typeLabel}</span>
                <span className="mission-card-meta mono">
                  {mission.liftoffLocal} · {mission.payloadCount} 颗载荷
                </span>
              </button>
            )
          })}
        </div>

        <div className="mission-panel-foot">
          <span className="mission-foot-vehicle">
            <Rocket size={15} /> 统一载具 · {VEHICLE.name} {VEHICLE.code}
          </span>
          <span className="mono mission-foot-note">PUBLIC FACTS + SYNTHETIC TRAJECTORY</span>
        </div>
      </div>
    </div>
  )
}
