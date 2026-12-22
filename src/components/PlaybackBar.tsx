import { useMemo } from 'react'
import { Clapperboard, Pause, Play, RotateCcw } from 'lucide-react'
import { T_END, T_MIN } from '../domain/flight'
import { formatMissionTime, formatStopwatch } from '../domain/format'
import { flightPhaseInfo } from '../domain/phase'
import type { MissionModel } from '../domain/model'
import { useSimulationStore } from '../store/simulation'
import './PlaybackBar.css'

const SPEEDS = [1, 4, 12, 30, 60]
const LABELED_EVENTS = new Set(['liftoff', 'max-q', 'stage-sep', 'fairing', 'meco', 'payload-sep'])

export function PlaybackBar({ model }: { model: MissionModel }) {
  const t = useSimulationStore((s) => s.t)
  const playing = useSimulationStore((s) => s.playing)
  const rate = useSimulationStore((s) => s.rate)
  const selectedEventId = useSimulationStore((s) => s.selectedEventId)
  const togglePlay = useSimulationStore((s) => s.togglePlay)
  const setTime = useSimulationStore((s) => s.setTime)
  const setPlaying = useSimulationStore((s) => s.setPlaying)
  const setRate = useSimulationStore((s) => s.setRate)
  const seek = useSimulationStore((s) => s.seek)
  const selectEvent = useSimulationStore((s) => s.selectEvent)
  const startDirector = useSimulationStore((s) => s.startDirector)
  const cancelDirector = useSimulationStore((s) => s.cancelDirector)

  const phase = flightPhaseInfo(model, t)
  const percent = ((t - T_MIN) / (T_END - T_MIN)) * 100
  const ticks = useMemo(() => {
    const arr: number[] = []
    for (let sec = 0; sec <= T_END; sec += 100) arr.push(sec)
    return arr
  }, [])

  const handleRestart = () => {
    cancelDirector()
    setTime(T_MIN)
    setPlaying(true)
  }

  const toggleFromBar = () => {
    togglePlay()
  }

  return (
    <div className="playback-bar" role="group" aria-label="推演播放控制">
      <div className="pb-main">
        <div className="pb-controls">
          <button
            className="pb-play"
            onClick={toggleFromBar}
            aria-label={playing ? '暂停推演' : '播放推演'}
            title={playing ? '暂停（Space）' : '播放（Space）'}
          >
            {playing ? <Pause size={19} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button
            className="pb-restart"
            onClick={handleRestart}
            aria-label="从头重播"
            title="回到 T−10 并播放"
          >
            <RotateCcw size={16} />
          </button>
          <div className="pb-clock" aria-live="off">
            <div className="pb-clock-time mono">T{formatStopwatch(t)}</div>
            <div className="pb-clock-sub eyebrow">MISSION CLOCK · T+00:00 → T+13:10</div>
          </div>
        </div>

        <div className="pb-middle">
          <span className="pb-phase-dot" />
          <span className="pb-phase-label">{phase.label}</span>
          <span className="pb-phase-stage mono">STAGE · {phase.stageLabel}</span>
        </div>

        <div className="pb-right">
          <div className="pb-rate" role="group" aria-label="播放倍速">
            {SPEEDS.map((speed) => (
              <button
                key={speed}
                className={`pb-rate-btn mono ${rate === speed ? 'is-active' : ''}`}
                aria-pressed={rate === speed}
                onClick={() => {
                  cancelDirector()
                  setRate(speed)
                }}
              >
                {speed}×
              </button>
            ))}
          </div>
          <button
            className="pb-director-btn"
            onClick={() => startDirector()}
            title="自动播放约 90 秒的完整叙事（D）"
          >
            <Clapperboard size={14} /> 一键导播
          </button>
        </div>
      </div>

      <div className="pb-track-wrap">
        <div className="pb-ticks" aria-hidden="true">
          {ticks.map((sec) => (
            <span
              key={sec}
              className="pb-tick"
              style={{ left: `${((sec - T_MIN) / (T_END - T_MIN)) * 100}%` }}
            >
              <i />
              <em className="mono">{formatMissionTime(sec).replace('T+', '+')}</em>
            </span>
          ))}
        </div>

        <div className="pb-risk-bands" aria-hidden="true">
          {model.risks.map((risk) => {
            const left = ((Math.max(risk.startSec, T_MIN) - T_MIN) / (T_END - T_MIN)) * 100
            const width = ((Math.min(risk.endSec, T_END) - Math.max(risk.startSec, T_MIN)) / (T_END - T_MIN)) * 100
            return (
              <span
                key={risk.id}
                className={`pb-risk-band pb-risk-band--${risk.severity}`}
                style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%` }}
                title={risk.title}
              />
            )
          })}
        </div>

        <div className="pb-progress" aria-hidden="true" style={{ width: `${percent}%` }} />
        <div className="pb-progress-glow" aria-hidden="true" style={{ left: `${percent}%` }} />

        {model.events.map((event) => {
          const left = ((event.tSec - T_MIN) / (T_END - T_MIN)) * 100
          const selected = selectedEventId === event.id
          return (
            <button
              key={event.id}
              className={`pb-event ${selected ? 'is-selected' : ''} ${LABELED_EVENTS.has(event.id) ? 'has-label' : ''}`}
              style={{ left: `${left}%` }}
              onClick={() => selectEvent(event.id)}
              aria-label={`定位事件：${event.label}，${formatMissionTime(event.tSec)}`}
              aria-pressed={selected}
            >
              <span className="pb-event-stem" />
              <span className="pb-event-dot" />
              <span className="pb-event-tip">
                {event.short} <span className="mono">{formatMissionTime(event.tSec)}</span>
              </span>
            </button>
          )
        })}

        <input
          className="pb-range"
          type="range"
          aria-label="任务时间轴"
          aria-valuetext={`${formatMissionTime(t)}，${phase.label}`}
          min={T_MIN}
          max={T_END}
          step={0.1}
          value={t}
          onChange={(event) => seek(Number(event.target.value))}
        />
      </div>
    </div>
  )
}
