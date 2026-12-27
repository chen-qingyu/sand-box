import { create } from 'zustand'
import { apiGet, apiPost, ApiError, setCsrfToken, setUnauthorizedHandler } from '../api/client'
import type { PrincipalView } from '../api/contracts'
import { useMissionData } from './missionData'
import { useSimulationStore } from './simulation'

type AuthStatus = 'idle' | 'loading' | 'anonymous' | 'authenticated' | 'error'

interface AuthState {
  status: AuthStatus
  principal: PrincipalView | null
  error: string | null
  init: () => Promise<void>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  hasPermission: (permission: string) => boolean
}

function applyPrincipal(principal: PrincipalView | null): void {
  setCsrfToken(principal?.csrfToken ?? null)
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'idle',
  principal: null,
  error: null,
  init: async () => {
    if (get().status === 'loading' || get().status === 'authenticated') return
    set({ status: 'loading', error: null })
    try {
      const response = await apiGet<{ data: PrincipalView }>('/api/v1/auth/me')
      applyPrincipal(response.data)
      set({ status: 'authenticated', principal: response.data, error: null })
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        applyPrincipal(null)
        set({ status: 'anonymous', principal: null, error: null })
      } else {
        set({ status: 'error', error: error instanceof Error ? error.message : '无法连接认证服务' })
      }
    }
  },
  login: async (username, password) => {
    set({ error: null })
    const response = await apiPost<{ data: PrincipalView }>('/api/v1/auth/login', { username, password })
    applyPrincipal(response.data)
    useMissionData.getState().reset()
    set({ status: 'authenticated', principal: response.data, error: null })
  },
  logout: async () => {
    try {
      await apiPost('/api/v1/auth/logout', {})
    } catch {
      // Even if the session was already gone, fall back to the anonymous state.
    }
    applyPrincipal(null)
    useMissionData.getState().reset()
    useSimulationStore.getState().openMissionSelect()
    if (typeof window !== 'undefined') window.history.replaceState(null, '', window.location.pathname)
    set({ status: 'anonymous', principal: null, error: null })
  },
  hasPermission: (permission) => Boolean(get().principal?.permissions.includes(permission)),
}))

setUnauthorizedHandler(() => {
  applyPrincipal(null)
  useMissionData.getState().reset()
  useAuthStore.setState({ status: 'anonymous', principal: null, error: null })
})
