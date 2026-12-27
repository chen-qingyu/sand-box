import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiGet, apiPatch, apiPost, ApiError } from '../api/client'
import { useAuthStore } from '../store/auth'
import { provenanceLabel } from '../labels'
import type { AdminRevision } from '../../server/missions'
import type { UserView } from '../../server/users'
import './AdminWorkspace.css'

type AdminTab = 'missions' | 'users' | 'audit' | 'system'

const ALL_ROLES = ['viewer', 'operator', 'data_admin', 'sys_admin'] as const
const ROLE_LABELS: Record<string, string> = {
  viewer: '观摩',
  operator: '讲解 / 值班',
  data_admin: '数据管理员',
  sys_admin: '系统管理员',
}
const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  validated: '已校验',
  approved: '已审批',
  published: '已发布',
  retired: '已下架',
}

interface AuditItem {
  id: number
  ts: string
  actor_name: string
  action: string
  target_type: string | null
  target_id: string | null
  outcome: string
  details: Record<string, unknown>
  hash: string
}

function errorText(error: unknown): string {
  return error instanceof ApiError || error instanceof Error ? error.message : '操作失败'
}

function defaultValidUntil(): string {
  const date = new Date(Date.now() + 90 * 86400_000)
  return date.toISOString().slice(0, 10)
}

export function AdminWorkspace() {
  const permissions = useAuthStore((state) => state.principal?.permissions ?? [])
  const can = useCallback((permission: string) => permissions.includes(permission), [permissions])
  const tabs = useMemo(() => {
    const items: Array<{ id: AdminTab; label: string; visible: boolean }> = [
      {
        id: 'missions',
        label: '任务数据',
        visible: ['missions:draft', 'missions:approve', 'missions:publish', 'missions:retire', 'system:manage'].some(can),
      },
      { id: 'users', label: '用户管理', visible: can('users:manage') },
      { id: 'audit', label: '审计日志', visible: can('audit:read') },
      { id: 'system', label: '系统状态', visible: can('system:manage') },
    ]
    return items.filter((item) => item.visible)
  }, [can])
  const [tab, setTab] = useState<AdminTab>(tabs[0]?.id ?? 'missions')

  useEffect(() => {
    if (!tabs.some((item) => item.id === tab) && tabs[0]) setTab(tabs[0].id)
  }, [tabs, tab])

  if (!tabs.length) {
    return (
      <section className="admin-root">
        <div className="admin-empty">当前账号没有系统管理权限。</div>
      </section>
    )
  }

  return (
    <section className="admin-root">
      <header className="admin-head">
        <div>
          <p className="eyebrow">SYSTEM ADMINISTRATION · 0.2.0</p>
          <h1 className="serif">系统管理</h1>
          <p>任务数据包、账号与权限、审计追溯与系统自检。</p>
        </div>
        <nav className="admin-tabs" aria-label="系统管理分区">
          {tabs.map((item) => (
            <button
              key={item.id}
              className={`admin-tab ${tab === item.id ? 'is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>
      <div className="admin-body">
        {tab === 'missions' && <MissionsAdmin can={can} />}
        {tab === 'users' && <UsersAdmin />}
        {tab === 'audit' && <AuditAdmin />}
        {tab === 'system' && <SystemAdmin />}
      </div>
    </section>
  )
}

function MissionsAdmin({ can }: { can: (permission: string) => boolean }) {
  const [items, setItems] = useState<AdminRevision[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [importText, setImportText] = useState('')
  const [approvingId, setApprovingId] = useState<string | null>(null)
  const [approvalRef, setApprovalRef] = useState('')
  const [approvalScope, setApprovalScope] = useState('')
  const [validUntil, setValidUntil] = useState(defaultValidUntil)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const response = await apiGet<{ data: AdminRevision[] }>('/api/v1/admin/missions')
      setItems(response.data)
      setError(null)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const act = async (fn: () => Promise<unknown>, successMessage: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await fn()
      setNotice(successMessage)
      await refresh()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  const onImport = () => {
    let parsed: unknown
    try {
      parsed = JSON.parse(importText)
    } catch {
      setError('JSON 解析失败，请检查格式')
      return
    }
    void act(async () => {
      const response = await apiPost<{ data: AdminRevision }>('/api/v1/admin/missions/import', parsed)
      setImportText('')
      setNotice(`已导入并通过校验：${response.data.title} · ${response.data.revision.slice(0, 12)}`)
    }, `已导入 ${(parsed as { payload?: { name?: string } }).payload?.name ?? '数据包'}`)
  }

  const submitApprove = (revisionId: string) => {
    void act(
      () => apiPost(`/api/v1/admin/missions/${revisionId}/approve`, { approvalRef, approvalScope, validUntil }),
      '审批完成',
    ).then(() => {
      setApprovingId(null)
      setApprovalRef('')
      setApprovalScope('')
    })
  }

  const importDemoTemplate = () => {
    const sample = {
      packageSchema: 1,
      dataClass: 'approved',
      payload: {
        _hint: '请替换为经中心审批的 Mission 载荷；字段结构参照 src/domain/types.ts 的 Mission。',
      },
    }
    setImportText(JSON.stringify(sample, null, 2))
  }

  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <div>
          <h2>任务数据修订</h2>
          <p>状态机：已校验 → 已审批（非作者）→ 已发布 → 已下架。过期数据自动隐藏。</p>
        </div>
        <button className="admin-button" onClick={() => void refresh()} disabled={loading}>
          {loading ? '刷新中…' : '刷新'}
        </button>
      </div>

      {error && <div className="admin-alert admin-alert--error" role="alert">{error}</div>}
      {notice && <div className="admin-alert admin-alert--ok" role="status">{notice}</div>}

      {can('missions:draft') && (
        <details className="admin-import">
          <summary>导入任务数据包（JSON）</summary>
          <p className="admin-hint">
            包为 <code>{'{ packageSchema: 1, dataClass: "demo" | "approved", payload: Mission }'}</code>。
            0.2 仅支持演示模型，导入后自动通过 Zod 与模型构建校验。
          </p>
          <textarea
            className="admin-textarea mono"
            value={importText}
            onChange={(event) => setImportText(event.target.value)}
            rows={10}
            spellCheck={false}
            placeholder="粘贴任务数据包 JSON…"
          />
          <div className="admin-actions">
            <button className="admin-button admin-button--primary" onClick={onImport} disabled={busy || !importText.trim()}>
              校验并导入
            </button>
            <button className="admin-button" onClick={importDemoTemplate}>
              查看包结构示例
            </button>
          </div>
        </details>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>任务 / 修订</th>
              <th>数据性质</th>
              <th>状态</th>
              <th>作者 / 时间</th>
              <th>审批信息</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const expired = item.isExpired
              return (
                <tr key={item.revisionId} data-testid="admin-revision-row">
                  <td>
                    <strong>{item.name}</strong>
                    <div className="mono admin-sub">{item.id} · {item.revision.slice(0, 12)}</div>
                    <div className="admin-sub">{item.designation}</div>
                  </td>
                  <td>
                    <span className={`admin-chip admin-chip--${item.dataClass}`}>{provenanceLabel(item)}</span>
                  </td>
                  <td>
                    <span className={`admin-status admin-status--${item.status}`}>
                      {STATUS_LABELS[item.status] ?? item.status}
                    </span>
                    {expired && <span className="admin-expired">已过期</span>}
                  </td>
                  <td>
                    <div>{item.createdByName ?? '系统内置'}</div>
                    <div className="mono admin-sub">{new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false })}</div>
                  </td>
                  <td>
                    {item.approval ? (
                      <>
                        <div>{item.approval.ref} · {item.approval.approvedByName}</div>
                        <div className="admin-sub">范围：{item.approval.scope}</div>
                        <div className="mono admin-sub">有效期至 {item.approval.validUntil.slice(0, 10)}</div>
                      </>
                    ) : (
                      <span className="admin-sub">—</span>
                    )}
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      {item.status === 'validated' && can('missions:approve') && (
                        <button
                          className="admin-button admin-button--small"
                          onClick={() => {
                            setApprovingId(approvingId === item.revisionId ? null : item.revisionId)
                            setApprovalRef('')
                            setApprovalScope('')
                            setValidUntil(defaultValidUntil())
                            setError(null)
                          }}
                        >
                          {approvingId === item.revisionId ? '收起' : '审批'}
                        </button>
                      )}
                      {item.status === 'approved' && can('missions:publish') && (
                        <button
                          className="admin-button admin-button--small admin-button--primary"
                          disabled={busy || expired}
                          onClick={() => void act(() => apiPost(`/api/v1/admin/missions/${item.revisionId}/publish`), '发布完成')}
                        >
                          发布
                        </button>
                      )}
                      {['validated', 'approved', 'published'].includes(item.status) && can('missions:retire') && (
                        <button
                          className="admin-button admin-button--small admin-button--danger"
                          disabled={busy}
                          onClick={() => {
                            const reason = window.prompt('下架原因（可留空）') ?? ''
                            if (!window.confirm(`确认下架「${item.name}」修订 ${item.revision.slice(0, 12)}？`)) return
                            void act(() => apiPost(`/api/v1/admin/missions/${item.revisionId}/retire`, { reason }), '已下架')
                          }}
                        >
                          下架
                        </button>
                      )}
                    </div>
                    {approvingId === item.revisionId && (
                      <div className="admin-approve-form">
                        <input
                          placeholder="审批文号（必填）"
                          value={approvalRef}
                          onChange={(event) => setApprovalRef(event.target.value)}
                        />
                        <input
                          placeholder="批准用途 / 范围（必填）"
                          value={approvalScope}
                          onChange={(event) => setApprovalScope(event.target.value)}
                        />
                        <label>
                          有效期至
                          <input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
                        </label>
                        <button
                          className="admin-button admin-button--small admin-button--primary"
                          disabled={busy || !approvalRef.trim() || !approvalScope.trim() || !validUntil}
                          onClick={() => submitApprove(item.revisionId)}
                        >
                          确认审批
                        </button>
                        <p className="admin-hint">审批人不能是该修订的导入作者。</p>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
            {!items.length && (
              <tr><td colSpan={6} className="admin-empty">暂无任务数据修订</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function UsersAdmin() {
  const [users, setUsers] = useState<UserView[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [roles, setRoles] = useState<string[]>(['viewer'])
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const response = await apiGet<{ data: UserView[] }>('/api/v1/admin/users')
      setUsers(response.data)
    } catch (failure) {
      setError(errorText(failure))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await fn()
      setNotice(message)
      await refresh()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  const create = () => {
    void run(async () => {
      await apiPost('/api/v1/admin/users', { username: username.trim(), displayName: displayName.trim(), password, roles })
      setUsername('')
      setDisplayName('')
      setPassword('')
      setRoles(['viewer'])
    }, '用户已创建')
  }

  const toggleRole = (user: UserView, role: string) => {
    const next = user.roles.includes(role as never)
      ? user.roles.filter((item) => item !== role)
      : [...user.roles, role]
    if (!next.length) {
      setError('至少保留一个角色')
      return
    }
    void run(() => apiPatch(`/api/v1/admin/users/${user.id}`, { roles: next }), `已更新 ${user.username} 的角色`)
  }

  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <div>
          <h2>账号与角色</h2>
          <p>本地账号密码使用 scrypt 加盐哈希；禁用账号会立即失效其所有会话。</p>
        </div>
        <button className="admin-button" onClick={() => void refresh()}>刷新</button>
      </div>
      {error && <div className="admin-alert admin-alert--error" role="alert">{error}</div>}
      {notice && <div className="admin-alert admin-alert--ok" role="status">{notice}</div>}

      <div className="admin-create-user">
        <h3>新建用户</h3>
        <div className="admin-form-grid">
          <label>用户名<input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="3–32 位小写字母数字" /></label>
          <label>显示名<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="姓名 / 席位" /></label>
          <label>初始密码<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 10 位，含字母和数字" /></label>
        </div>
        <div className="admin-role-checks">
          {ALL_ROLES.map((role) => (
            <label key={role}>
              <input
                type="checkbox"
                checked={roles.includes(role)}
                onChange={() =>
                  setRoles((current) => (current.includes(role) ? current.filter((item) => item !== role) : [...current, role]))
                }
              />
              {ROLE_LABELS[role]}
            </label>
          ))}
        </div>
        <button
          className="admin-button admin-button--primary"
          disabled={busy || !username.trim() || !displayName.trim() || !password || !roles.length}
          onClick={create}
        >
          创建用户
        </button>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>用户</th><th>角色（点击切换）</th><th>状态</th><th>最近登录</th><th>操作</th></tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <strong>{user.displayName}</strong>
                  <div className="mono admin-sub">{user.username}</div>
                </td>
                <td>
                  <div className="admin-role-checks">
                    {ALL_ROLES.map((role) => (
                      <label key={role}>
                        <input
                          type="checkbox"
                          checked={user.roles.includes(role as never)}
                          disabled={busy}
                          onChange={() => toggleRole(user, role)}
                        />
                        {ROLE_LABELS[role]}
                      </label>
                    ))}
                  </div>
                </td>
                <td>{user.status === 'active' ? '正常' : '已禁用'}</td>
                <td className="mono admin-sub">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('zh-CN', { hour12: false }) : '从未登录'}</td>
                <td>
                  <div className="admin-row-actions">
                    <button
                      className="admin-button admin-button--small"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => apiPatch(`/api/v1/admin/users/${user.id}`, { status: user.status === 'active' ? 'disabled' : 'active' }),
                          user.status === 'active' ? '账号已禁用' : '账号已启用',
                        )
                      }
                    >
                      {user.status === 'active' ? '禁用' : '启用'}
                    </button>
                    <button
                      className="admin-button admin-button--small"
                      disabled={busy}
                      onClick={() => {
                        const next = window.prompt(`为 ${user.username} 设置新密码（至少 10 位，含字母和数字）`)
                        if (!next) return
                        void run(() => apiPatch(`/api/v1/admin/users/${user.id}`, { password: next }), '密码已重置，旧会话已失效')
                      }}
                    >
                      重置密码
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AuditAdmin() {
  const [items, setItems] = useState<AuditItem[]>([])
  const [chain, setChain] = useState<{ ok: boolean; checked: number; brokenAt?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const query = new URLSearchParams({ limit: '100' })
      if (outcome) query.set('outcome', outcome)
      const response = await apiGet<{ data: { items: AuditItem[]; chain: { ok: boolean; checked: number; brokenAt?: number } } }>(
        `/api/v1/admin/audit?${query}`,
      )
      setItems(response.data.items)
      setChain(response.data.chain)
      setError(null)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setLoading(false)
    }
  }, [outcome])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <div>
          <h2>审计日志</h2>
          <p>
            只追加哈希链：
            {chain ? (
              <span className={chain.ok ? 'admin-chain-ok' : 'admin-chain-bad'}>
                {chain.ok ? `完整（${chain.checked} 条）` : `断裂于 #${chain.brokenAt}`}
              </span>
            ) : '校验中…'}
          </p>
        </div>
        <div className="admin-actions">
          <select value={outcome} onChange={(event) => setOutcome(event.target.value)}>
            <option value="">全部结果</option>
            <option value="success">成功</option>
            <option value="failure">失败</option>
          </select>
          <button className="admin-button" onClick={() => void load()} disabled={loading}>刷新</button>
        </div>
      </div>
      {error && <div className="admin-alert admin-alert--error" role="alert">{error}</div>}
      <div className="admin-table-wrap">
        <table className="admin-table admin-table--audit">
          <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>目标</th><th>结果</th><th>细节</th></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="mono admin-sub">{new Date(item.ts).toLocaleString('zh-CN', { hour12: false })}</td>
                <td>{item.actor_name}</td>
                <td className="mono">{item.action}</td>
                <td className="mono admin-sub">{item.target_type ?? '—'}{item.target_id ? ` · ${item.target_id.slice(0, 14)}` : ''}</td>
                <td className={item.outcome === 'success' ? 'admin-chain-ok' : 'admin-chain-bad'}>{item.outcome}</td>
                <td className="mono admin-sub admin-details">{JSON.stringify(item.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

interface SystemInfo {
  app: { name: string; version: string; modelVersion: string; apiContract: string; commit: string; buildTime: string }
  apiContract: string
  migrations: { applied: number; expected: number }
  dbDriver: string
  uptimeSec: number
  counts: { missionRevisions: number; users: number; reports: number; audit: number }
  auditChain: { ok: boolean; checked: number }
  build: { commit: string; time: string }
}

function SystemAdmin() {
  const [info, setInfo] = useState<SystemInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const response = await apiGet<{ data: SystemInfo }>('/api/v1/admin/system')
      setInfo(response.data)
      setError(null)
    } catch (failure) {
      setError(errorText(failure))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <div><h2>系统状态</h2><p>版本、数据库迁移、数据量与审计链自检。</p></div>
        <button className="admin-button" onClick={() => void load()}>刷新</button>
      </div>
      {error && <div className="admin-alert admin-alert--error">{error}</div>}
      {info && (
        <>
          <dl className="admin-system-grid">
            <div><dt>产品</dt><dd>{info.app.name}</dd></div>
            <div><dt>版本</dt><dd className="mono">{info.app.version}</dd></div>
            <div><dt>模型版本</dt><dd className="mono">{info.app.modelVersion}</dd></div>
            <div><dt>接口契约</dt><dd className="mono">{info.apiContract}</dd></div>
            <div><dt>构建提交</dt><dd className="mono">{info.app.commit}</dd></div>
            <div><dt>数据库驱动</dt><dd className="mono">{info.dbDriver === 'pg' ? 'PostgreSQL' : 'PGlite (dev)'}</dd></div>
            <div><dt>数据库迁移</dt><dd>{info.migrations.applied} / {info.migrations.expected}</dd></div>
            <div><dt>审计链</dt><dd className={info.auditChain.ok ? 'admin-chain-ok' : 'admin-chain-bad'}>{info.auditChain.ok ? '完整' : '异常'} · {info.auditChain.checked} 条</dd></div>
            <div><dt>运行时长</dt><dd>{Math.floor(info.uptimeSec / 60)} 分钟</dd></div>
            <div><dt>任务修订</dt><dd>{info.counts.missionRevisions}</dd></div>
            <div><dt>用户</dt><dd>{info.counts.users}</dd></div>
            <div><dt>汇报摘要</dt><dd>{info.counts.reports}</dd></div>
          </dl>
          <p className="admin-hint">
            运行期只允许同源请求；字体、贴图、模型等静态资源全部随发布包托管，不访问 CDN 或外部网络。
            生产环境请使用 PostgreSQL（<code>DATABASE_URL</code>）；PGlite 仅用于本地开发 / 离线演示。
          </p>
        </>
      )}
    </div>
  )
}
