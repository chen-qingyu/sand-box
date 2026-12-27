import { useEffect, useState } from 'react'
import { X, LogOut } from 'lucide-react'
import { apiGet } from '../api/client'
import { APP_NAME, APP_SUBTITLE, APP_VERSION_LABEL } from '../appMeta'
import { provenanceLabel } from '../labels'
import { useAuthStore } from '../store/auth'
import { useMissionData } from '../store/missionData'
import { useSimulationStore } from '../store/simulation'
import './AboutPanel.css'

interface LiveInfo {
  status: string
  app: { name: string; version: string; modelVersion: string; apiContract: string; commit: string; buildTime: string }
  uptimeSec: number
}

export function AboutPanel() {
  const close = () => useSimulationStore.setState({ showAbout: false })
  const principal = useAuthStore((state) => state.principal)
  const logout = useAuthStore((state) => state.logout)
  const missionId = useSimulationStore((state) => state.missionId)
  const meta = useMissionData((state) => state.meta[missionId])
  const [live, setLive] = useState<LiveInfo | null>(null)
  const [liveError, setLiveError] = useState(false)

  useEffect(() => {
    let alive = true
    apiGet<{ data: LiveInfo }>('/api/v1/health/live')
      .then((response) => {
        if (alive) setLive(response.data)
      })
      .catch(() => {
        if (alive) setLiveError(true)
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="about-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <section className="about-panel" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <button className="about-close" aria-label="关闭系统说明" onClick={close}>
          <X size={18} />
        </button>
        <p className="eyebrow">{APP_SUBTITLE}</p>
        <h2 id="about-title" className="serif">{APP_NAME}</h2>
        <p className="about-version mono">{APP_VERSION_LABEL}</p>

        <div className="about-provenance">
          <span className="eyebrow">当前任务数据性质</span>
          <strong>{meta ? provenanceLabel(meta) : '加载中…'}</strong>
          {meta && (
            <span className="mono">
              {meta.dataClass} / {meta.modelClass} · revision {meta.revision.slice(0, 12)} · model {meta.modelVersion}
            </span>
          )}
        </div>

        <dl className="about-grid">
          <div><dt>产品版本</dt><dd>{APP_VERSION_LABEL}</dd></div>
          <div><dt>模型版本</dt><dd className="mono">{meta?.modelVersion ?? live?.app.modelVersion ?? '—'}</dd></div>
          <div><dt>接口契约</dt><dd className="mono">{live?.app.apiContract ?? '—'}</dd></div>
          <div><dt>构建提交</dt><dd className="mono">{live?.app.commit ?? '—'}</dd></div>
          <div><dt>服务状态</dt><dd>{liveError ? '不可达' : live ? (live.status === 'ok' ? '正常' : live.status) : '检查中…'}</dd></div>
          <div><dt>运行时长</dt><dd>{live ? `${Math.floor(live.uptimeSec / 60)} 分钟` : '—'}</dd></div>
        </dl>

        <div className="about-user">
          <div>
            <span className="eyebrow">当前登录</span>
            <strong>{principal?.displayName ?? '—'}</strong>
            <span className="mono">{principal?.roles.join(' · ') || '—'}</span>
          </div>
          {principal?.authMode === 'local' && (
            <button className="tb-action about-logout" onClick={() => void logout()}>
              <LogOut size={14} /> 退出登录
            </button>
          )}
          {principal?.authMode === 'dev-anonymous' && <span className="about-devmode">开发环境 · 未鉴权</span>}
        </div>

        <div className="about-notes">
          <p><strong>数据边界：</strong>0.2 内置任务为公开资料 + 合成推演；弹道是演示级 3-DOF 模型，不是飞行级仿真，不用于任务决策。</p>
          <p><strong>离线运行：</strong>页面字体、贴图、三维模型与 API 全部同源，不访问 CDN 或外部网络。</p>
          <p><strong>资产归属：</strong>NASA GIBS Blue Marble（公有领域）；Solar System Scope 贴图（CC BY 4.0）；Noto Sans / Serif SC 与 IBM Plex Mono（SIL OFL）；Lucide（ISC）。</p>
        </div>
      </section>
    </div>
  )
}
