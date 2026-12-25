import { useEffect } from 'react'
import { T_END } from '../domain/flight'
import { useSimulationStore } from '../store/simulation'

/**
 * The single simulation clock. One rAF loop advances the store while playing;
 * every workspace, chart, HUD and the 3D scene read from this same time.
 */
export function ClockDriver() {
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const delta = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      const state = useSimulationStore.getState()
      if (state.playing) {
        let next = state.t + delta * state.rate
        if (next >= T_END) {
          next = T_END
          useSimulationStore.setState({ t: next, playing: false })
        } else {
          useSimulationStore.getState().setTime(next)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return null
}
