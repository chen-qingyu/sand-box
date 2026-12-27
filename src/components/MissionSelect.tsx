import { useDeferredValue, useMemo, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, LogOut, Search, X } from 'lucide-react'
import { APP_NAME, APP_SUBTITLE, APP_VERSION_LABEL } from '../appMeta'
import { VEHICLE } from '../data/catalog'
import { useAuthStore } from '../store/auth'
import { useMissionData } from '../store/missionData'
import { useSimulationStore } from '../store/simulation'
import { BrandMark } from './BrandMark'
import {
  MISSIONS_PAGE_SIZE,
  filterMissions,
  launchSiteName,
  missionYear,
  paginateMissions,
  sortMissionsNewestFirst,
} from './missionBrowser'
import './MissionSelect.css'

/** Kept across remounts so returning from a mission keeps the user's place in a large catalog. */
const remembered = { query: '', year: '', siteId: '', page: 1 }

function payloadLabel(payloadSummary: string | undefined, payloadHighlights: string[]): string {
  return payloadSummary || payloadHighlights.slice(0, 2).join(' · ') || '—'
}

/** Entry screen: a searchable, paginated directory of rocket launch tasks. */
export function MissionSelect() {
  const missions = useMissionData((state) => state.missions)
  const loadModel = useMissionData((state) => state.loadModel)
  const chooseMission = useSimulationStore((s) => s.chooseMission)
  const principal = useAuthStore((s) => s.principal)
  const logout = useAuthStore((s) => s.logout)

  const [query, setQuery] = useState(remembered.query)
  const [year, setYear] = useState(remembered.year)
  const [siteId, setSiteId] = useState(remembered.siteId)
  const [page, setPage] = useState(remembered.page)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const deferredQuery = useDeferredValue(query)

  const years = useMemo(
    () => [...new Set(missions.map(missionYear).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
    [missions],
  )
  const sites = useMemo(() => {
    const seen = new Map<string, string>()
    for (const mission of missions) {
      if (!seen.has(mission.siteId)) seen.set(mission.siteId, launchSiteName(mission.siteId))
    }
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  }, [missions])

  const filtered = useMemo(
    () => sortMissionsNewestFirst(filterMissions(missions, { query: deferredQuery, year, siteId })),
    [missions, deferredQuery, year, siteId],
  )
  const pageData = useMemo(() => paginateMissions(filtered, page), [filtered, page])
  const filteredActive = Boolean(query.trim() || year || siteId)
  const totalPages = pageData.pageCount

  const goToPage = (next: number) => {
    const value = Math.min(Math.max(1, next), totalPages)
    remembered.page = value
    setPage(value)
  }

  const changeQuery = (value: string) => {
    remembered.query = value
    remembered.page = 1
    setQuery(value)
    setPage(1)
  }
  const changeYear = (value: string) => {
    remembered.year = value
    remembered.page = 1
    setYear(value)
    setPage(1)
  }
  const changeSite = (value: string) => {
    remembered.siteId = value
    remembered.page = 1
    setSiteId(value)
    setPage(1)
  }
  const resetFilters = () => {
    remembered.query = ''
    remembered.year = ''
    remembered.siteId = ''
    remembered.page = 1
    setQuery('')
    setYear('')
    setSiteId('')
    setPage(1)
    setOpenError(null)
  }

  const openMission = async (missionId: string) => {
    if (openingId) return
    setOpeningId(missionId)
    setOpenError(null)
    try {
      await loadModel(missionId)
      chooseMission(missionId)
    } catch (failure) {
      setOpenError(failure instanceof Error ? failure.message : '任务模型加载失败')
      setOpeningId(null)
    }
  }

  return (
    <main className="mission-select" aria-labelledby="mission-select-title">
      <header className="ms-top">
        <div className="ms-brand">
          <BrandMark />
          <div className="ms-brand-copy">
            <span className="ms-brand-name serif">{APP_NAME}</span>
            <span className="ms-brand-sub mono">{APP_SUBTITLE}</span>
          </div>
        </div>
        <div className="ms-user">
          {principal && (
            <span className="ms-user-name">
              <span className="eyebrow">当前用户</span>
              {principal.displayName}
            </span>
          )}
          {principal?.authMode === 'local' && (
            <button className="ms-logout" onClick={() => void logout()}>
              <LogOut size={14} /> 退出登录
            </button>
          )}
          {principal?.authMode === 'dev-anonymous' && <span className="ms-devmode mono">开发环境 · 未鉴权</span>}
        </div>
      </header>

      <section className="ms-body">
        <div className="ms-intro">
          <div className="ms-intro-main">
            <p className="eyebrow mono ms-eyebrow">LAUNCH MISSIONS · 发射任务</p>
            <h1 id="mission-select-title" className="serif ms-title">
              选择发射任务
            </h1>
          </div>
          <p className="ms-lead">
            每个任务对应一次运载火箭发射。选择要推演的发射任务，再进入它的态势总览、飞行回放、遥测与评估；载荷只是任务的一部分。
          </p>
        </div>

        <div className="ms-toolbar" role="search" aria-label="搜索和筛选发射任务">
          <label className="ms-search">
            <Search size={15} aria-hidden="true" />
            <input
              className="ms-search-input"
              type="search"
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              placeholder="搜索火箭型号、遥号、发射场、载荷或日期…"
              aria-label="搜索发射任务"
              spellCheck={false}
            />
            {query && (
              <button className="ms-search-clear" type="button" onClick={() => changeQuery('')} aria-label="清空搜索">
                <X size={13} />
              </button>
            )}
          </label>
          <label className="ms-filter">
            <span>年份</span>
            <select value={year} onChange={(event) => changeYear(event.target.value)} aria-label="按年份筛选">
              <option value="">全部年份</option>
              {years.map((item) => (
                <option key={item} value={item}>
                  {item} 年
                </option>
              ))}
            </select>
          </label>
          <label className="ms-filter">
            <span>发射场</span>
            <select value={siteId} onChange={(event) => changeSite(event.target.value)} aria-label="按发射场筛选">
              <option value="">全部发射场</option>
              {sites.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {filteredActive && (
            <button className="ms-reset" type="button" onClick={resetFilters}>
              重置筛选
            </button>
          )}
        </div>

        <div className="ms-result-summary mono" role="status" aria-live="polite">
          <span>共 {missions.length} 次发射任务</span>
          <span>
            {filteredActive ? `筛选到 ${filtered.length} 条` : '按发射时间倒序'}
            {filtered.length > 0 ? ` · 每页 ${MISSIONS_PAGE_SIZE} 条` : ''}
          </span>
        </div>

        {openError && (
          <div className="ms-alert" role="alert">
            {openError}
          </div>
        )}

        {filtered.length > 0 ? (
          <>
            <div className="ms-table">
              <div className="ms-table-head" aria-hidden="true">
                <span>发射任务（运载火箭 / 遥号）</span>
                <span>发射时间</span>
                <span>发射场</span>
                <span>载荷 / 用途</span>
                <span />
              </div>
              {pageData.items.map((mission) => {
                const opening = openingId === mission.id
                return (
                  <button
                    key={mission.id}
                    type="button"
                    className={`ms-row ${opening ? 'is-opening' : ''}`}
                    data-mission-id={mission.id}
                    disabled={openingId !== null}
                    onClick={() => void openMission(mission.id)}
                    aria-label={`进入发射任务：${mission.name}`}
                  >
                    <span className="ms-row-main">
                      <span className="ms-row-ident">
                        <span className="ms-row-code mono">{mission.code}</span>
                        <span className="ms-row-name serif">{mission.name}</span>
                      </span>
                      <span className="ms-row-tagline">{mission.tagline}</span>
                    </span>
                    <span className="ms-row-date mono">{mission.liftoffLocal}</span>
                    <span className="ms-row-site">{launchSiteName(mission.siteId)}</span>
                    <span className="ms-row-payload">{payloadLabel(mission.payloadSummary, mission.payloadHighlights)}</span>
                    <span className="ms-row-go" aria-hidden="true">
                      {opening ? '载入中…' : '进入'} <ArrowRight size={14} />
                    </span>
                  </button>
                )
              })}
            </div>

            <nav className="ms-pager" aria-label="发射任务分页">
              <span className="ms-pager-range mono">
                第 {pageData.from}–{pageData.to} 条 · 共 {pageData.total} 条
              </span>
              <div className="ms-pager-controls">
                <button
                  type="button"
                  className="ms-page-btn"
                  onClick={() => goToPage(pageData.page - 1)}
                  disabled={pageData.page <= 1 || openingId !== null}
                  aria-label="上一页"
                >
                  <ChevronLeft size={15} /> 上一页
                </button>
                <span className="ms-page-now mono">
                  {pageData.page} / {pageData.pageCount}
                </span>
                <button
                  type="button"
                  className="ms-page-btn"
                  onClick={() => goToPage(pageData.page + 1)}
                  disabled={pageData.page >= pageData.pageCount || openingId !== null}
                  aria-label="下一页"
                >
                  下一页 <ChevronRight size={15} />
                </button>
              </div>
            </nav>
          </>
        ) : (
          <div className="ms-empty" role="status">
            <Search size={24} aria-hidden="true" />
            <p className="serif">没有符合条件的发射任务</p>
            <span>换一个关键词，或清除年份 / 发射场筛选。</span>
            <button type="button" className="ms-reset" onClick={resetFilters}>
              清空筛选
            </button>
          </div>
        )}
      </section>

      <footer className="ms-foot mono">
        <span>{APP_VERSION_LABEL}</span>
        <span>一次任务 = 一次火箭发射 · {VEHICLE.name}</span>
      </footer>
    </main>
  )
}
