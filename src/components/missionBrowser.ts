import { LAUNCH_SITES } from '../data/catalog'
import type { MissionSummary } from '../../server/missions'

export const MISSIONS_PAGE_SIZE = 10

export interface MissionFilters {
  query: string
  year: string
  siteId: string
}

export interface PageSlice<T> {
  items: T[]
  page: number
  pageCount: number
  total: number
  /** 1-based ordinal of the first item on the page, 0 when the list is empty. */
  from: number
  /** 1-based ordinal of the last item on the page, 0 when the list is empty. */
  to: number
}

export function missionYear(mission: Pick<MissionSummary, 'liftoffLocal' | 'liftoffUtc'>): string {
  return /^(\d{4})/.exec(mission.liftoffLocal)?.[1] ?? /^(\d{4})/.exec(mission.liftoffUtc)?.[1] ?? ''
}

export function launchSiteName(siteId: string): string {
  return LAUNCH_SITES.find((site) => site.id === siteId)?.name ?? siteId
}

function searchableText(mission: MissionSummary): string {
  return [
    mission.id,
    mission.name,
    mission.shortName,
    mission.code,
    mission.designation,
    mission.tagline,
    mission.payloadSummary,
    mission.payloadHighlights.join(' '),
    mission.liftoffLocal,
    mission.liftoffUtc,
    mission.siteId,
    launchSiteName(mission.siteId),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

/** Newest launch first. The input array is not mutated. */
export function sortMissionsNewestFirst(missions: MissionSummary[]): MissionSummary[] {
  return [...missions].sort((a, b) => Date.parse(b.liftoffUtc) - Date.parse(a.liftoffUtc))
}

export function filterMissions(missions: MissionSummary[], filters: MissionFilters): MissionSummary[] {
  const tokens = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return missions.filter((mission) => {
    if (filters.year && missionYear(mission) !== filters.year) return false
    if (filters.siteId && mission.siteId !== filters.siteId) return false
    if (!tokens.length) return true
    const text = searchableText(mission)
    return tokens.every((token) => text.includes(token))
  })
}

export function paginateMissions<T>(items: T[], requestedPage: number, pageSize = MISSIONS_PAGE_SIZE): PageSlice<T> {
  const total = items.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), pageCount)
  const start = (page - 1) * pageSize
  const slice = items.slice(start, start + pageSize)
  return {
    items: slice,
    page,
    pageCount,
    total,
    from: total ? start + 1 : 0,
    to: start + slice.length,
  }
}
