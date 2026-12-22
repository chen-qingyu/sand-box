import { useEffect, useState } from 'react'
import { useSimulationStore } from './simulation'

/**
 * Subscribe to the shared mission clock at a UI-friendly cadence. The 3D scene
 * keeps reading the store every frame; large SVG panels only need ~10 updates/s.
 */
export function useThrottledTime(hz = 10): number {
  const [t, setT] = useState(() => useSimulationStore.getState().t)
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = useSimulationStore.getState().t
      setT((prev) => (prev === next ? prev : next))
    }, Math.max(16, 1000 / hz))
    return () => window.clearInterval(id)
  }, [hz])
  return t
}
