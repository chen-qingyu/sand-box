import { describe, expect, it } from 'vitest'
import type { MissionSummary } from '../../server/missions'
import {
  MISSIONS_PAGE_SIZE,
  filterMissions,
  missionYear,
  paginateMissions,
  sortMissionsNewestFirst,
} from './missionBrowser'

function mission(id: string, patch: Partial<MissionSummary> = {}): MissionSummary {
  return {
    id,
    name: `长征二号丁 ${id}`,
    shortName: '长征二号丁',
    code: id.toUpperCase(),
    designation: id,
    tagline: '',
    liftoffUtc: '2023-03-30T10:50:00.000Z',
    liftoffLocal: '2023.03.30 18:50',
    payloadCount: 1,
    payloadSummary: '',
    payloadHighlights: [],
    siteId: 'taiyuan-lc',
    vehicleId: 'cz-2d',
    primary: false,
    publicOrbit: { typeLabel: '太阳同步轨道', altitudeLabel: '', inclinationLabel: '' },
    modelVersion: 'test',
    revision: '0000000000000000',
    revisionId: `rev-${id}`,
    approval: null,
    appVersion: '0.3.0',
    ...patch,
  }
}

describe('mission browser helpers', () => {
  it('sorts newest launch first without mutating the catalog and reads the year', () => {
    const missions = [
      mission('a', { liftoffUtc: '2022-01-01T00:00:00.000Z', liftoffLocal: '2022.01.01 08:00' }),
      mission('b', { liftoffUtc: '2024-06-01T00:00:00.000Z', liftoffLocal: '2024.06.01 08:00' }),
      mission('c', { liftoffUtc: '2023-03-30T10:50:00.000Z', liftoffLocal: '2023.03.30 18:50' }),
    ]
    const sorted = sortMissionsNewestFirst(missions)
    expect(sorted.map((item) => item.id)).toEqual(['b', 'c', 'a'])
    expect(missions.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(missionYear(sorted[1])).toBe('2023')
  })

  it('searches rocket name, code, payload and launch site with multiple tokens', () => {
    const missions = [
      mission('y90', { name: '长征二号丁 遥九十', payloadSummary: '宏图一号 01 组 · 4 颗 SAR 卫星' }),
      mission('y71', {
        name: '长征二号丁 遥七十一',
        payloadSummary: '齐鲁二号 / 三号等 14 颗卫星',
        siteId: 'jiuquan',
        liftoffLocal: '2024.01.15 11:14',
        liftoffUtc: '2024-01-15T03:14:00.000Z',
      }),
    ]
    expect(filterMissions(missions, { query: '遥九十', year: '', siteId: '' })).toHaveLength(1)
    expect(filterMissions(missions, { query: 'y71', year: '', siteId: '' })[0].id).toBe('y71')
    expect(filterMissions(missions, { query: '宏图', year: '', siteId: '' })[0].id).toBe('y90')
    expect(filterMissions(missions, { query: '酒泉', year: '', siteId: '' })[0].id).toBe('y71')
    expect(filterMissions(missions, { query: '长征二号丁 卫星', year: '', siteId: '' })).toHaveLength(2)
    expect(filterMissions(missions, { query: '', year: '2024', siteId: 'jiuquan' })).toHaveLength(1)
    expect(filterMissions(missions, { query: '', year: '2023', siteId: 'jiuquan' })).toHaveLength(0)
  })

  it('paginates hundreds of launches with clamped page bounds', () => {
    const missions = Array.from({ length: 137 }, (_, index) => mission(`m${index}`))
    const first = paginateMissions(missions, 1)
    expect(MISSIONS_PAGE_SIZE).toBe(10)
    expect(first).toMatchObject({ page: 1, pageCount: 14, total: 137, from: 1, to: 10 })
    expect(first.items).toHaveLength(10)
    const middle = paginateMissions(missions, 3)
    expect(middle).toMatchObject({ page: 3, from: 21, to: 30 })
    const last = paginateMissions(missions, 999)
    expect(last).toMatchObject({ page: 14, from: 131, to: 137 })
    expect(last.items).toHaveLength(7)
    expect(paginateMissions([], 5)).toMatchObject({ items: [], page: 1, pageCount: 1, total: 0, from: 0, to: 0 })
  })
})
