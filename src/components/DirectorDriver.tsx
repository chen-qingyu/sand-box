import { useEffect } from 'react'
import { T_END } from '../domain/flight'
import { getMissionModel } from '../domain/model'
import { LAUNCH_CUT_SEC } from '../scene/scales'
import { useSimulationStore } from '../store/simulation'

/**
 * The "director" is a tiny deterministic script that drives the same store
 * and clock a presenter would use manually: launch the replay, hold on orbit,
 * cut to the weakest link, then finish on the evaluation card.
 */
export function DirectorDriver() {
  const director = useSimulationStore((s) => s.director)
  const missionId = useSimulationStore((s) => s.missionId)

  useEffect(() => {
    if (!director) return
    const model = getMissionModel(missionId)
    const worstStationId = model.linkStats.minMarginStationId
    const worstRisk =
      model.risks.find((risk) => risk.stationId === worstStationId) ??
      model.risks.find((risk) => risk.severity !== 'info')
    const insertionEvent = model.events.find((event) => event.id === 'payload-sep')

    let stage = 0
    let stageAt = 0
    let disposed = false
    let fastRate = false

    const timer = window.setInterval(() => {
      if (disposed) return
      const state = useSimulationStore.getState()
      if (!state.director) return
      if (state.missionId !== missionId) {
        useSimulationStore.setState({ director: false })
        return
      }
      const now = performance.now()

      if (!fastRate && state.t >= LAUNCH_CUT_SEC) {
        fastRate = true
        useSimulationStore.setState({ rate: 12 })
      }

      if (stage === 0) {
        if (state.t >= T_END - 0.2) {
          if (stageAt === 0) stageAt = now
          if (now - stageAt > 1200) {
            useSimulationStore.setState({
              workspace: 'analysis',
              analysisTab: 'link',
              t: model.linkStats.minMarginTime,
              selectedStationId: worstStationId,
              selectedRiskId: worstRisk?.id ?? null,
              selectedEventId: null,
              playing: false,
              cameraPreset: 'auto',
            })
            stage = 1
            stageAt = now
          }
        } else {
          stageAt = 0
        }
      } else if (stage === 1) {
        if (now - stageAt > 6500) {
          useSimulationStore.setState({
            analysisTab: 'evaluation',
            t: model.insertionTimeSec,
            selectedEventId: insertionEvent?.id ?? null,
          })
          stage = 2
          stageAt = now
        }
      } else if (stage === 2) {
        if (now - stageAt > 6500) {
          useSimulationStore.setState({ director: false })
          stage = 3
          window.clearInterval(timer)
        }
      }
    }, 100)

    return () => {
      disposed = true
      window.clearInterval(timer)
    }
  }, [director, missionId])

  return null
}
