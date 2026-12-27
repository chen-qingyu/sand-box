import { test, expect, type Page } from '@playwright/test'
import { createRequire } from 'node:module'

const pkg = createRequire(import.meta.url)('../package.json') as { version: string }

declare global {
  interface Window {
    __sandbox: {
      store: {
        getState: () => Record<string, any>
        setState: (patch: Record<string, any>) => void
      }
      getMissionModel: (id: string) => unknown
      cesium: {
        variant: string
        widget: any
        getSnapshot: () => Record<string, any>
        screenPointOfStation: (stationId: string) => { x: number; y: number } | null
        screenPointOfSite: (siteId: string) => { x: number; y: number } | null
      }
    }
  }
}

function captureErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return errors
}

async function state(page: Page) {
  return page.evaluate(() => window.__sandbox.store.getState())
}

async function load(page: Page, query: string) {
  await page.goto(`/?${query}`)
  await page.waitForFunction(() => Boolean(window.__sandbox))
}

async function waitForStage(page: Page) {
  await expect(page.locator('[data-testid="cesium-stage"]')).toHaveAttribute('data-stage-status', 'ready', {
    timeout: 45_000,
  })
}

async function stageSnapshot(page: Page) {
  return page.evaluate(() => window.__sandbox.cesium.getSnapshot())
}

test.describe('任务推演评估系统 WGS84/Cesium main flows', () => {
  test('entry is launch-task selection; choosing a task opens the WGS84 overview', async ({ page }) => {
    const errors = captureErrors(page)
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    await load(page, '')
    await expect(page.locator('.mission-select')).toBeVisible()
    await expect(page.locator('.ms-title')).toHaveText('选择发射任务')
    await expect(page.locator('.ms-row')).toHaveCount(3)
    await expect(page.locator('.ms-row').first()).toContainText('长征二号丁')
    await expect(page.locator('.ov-title')).toHaveCount(0)
    expect((await state(page)).screen).toBe('select')
    expect(requests.filter((url) => url.includes('/api/v1/missions/') && url.endsWith('/model'))).toHaveLength(0)

    await page.getByLabel('搜索发射任务').fill('宏图一号')
    await expect(page.locator('.ms-row')).toHaveCount(1)
    await expect(page.locator('.ms-row')).toContainText('CZ2D-Y90')
    await page.getByRole('button', { name: '重置筛选' }).click()
    await expect(page.locator('.ms-row')).toHaveCount(3)

    await page.locator('.ms-row[data-mission-id="cz2d-y90"]').click()
    await expect(page.locator('.mission-select')).toHaveCount(0)
    await expect(page.locator('.ov-title')).toContainText('长征二号丁')
    await expect(page.locator('.ov-title-tail')).toContainText('遥九十')
    await expect(page.locator('.ov-summary')).toContainText('长征二号丁遥九十运载火箭')
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('canvas').first()).toBeVisible()
    await waitForStage(page)
    expect((await stageSnapshot(page)).terrainProvider).toBe('CustomHeightmapTerrainProvider')
    await expect(page.locator('[data-testid="mission-data-badge"]')).toContainText('数据修订')
    await expect(page.locator('[data-testid="data-class-badge"]')).toHaveCount(0)
    await expect(page.locator('.ov-stats')).toContainText('18:50')
    await expect(page.locator('.ov-stats')).toContainText('SSO')
    await expect(page.locator('.ov-stats')).toContainText('个载荷')
    expect((await state(page)).screen).toBe('mission')
    expect((await state(page)).missionId).toBe('cz2d-y90')
    const modelRequests = requests.filter((url) => url.includes('/api/v1/missions/') && url.endsWith('/model'))
    expect(modelRequests).toHaveLength(1)
    expect(modelRequests[0]).toContain('/api/v1/missions/cz2d-y90/model')
    expect(await page.title()).toContain('任务推演评估系统')

    const externalRequests = requests.filter((url) => {
      if (!url.startsWith('http')) return false
      return new URL(url).origin !== 'http://127.0.0.1:5173'
    })
    expect(externalRequests).toEqual([])
    expect(errors).toEqual([])
  })

  test('WGS84 globe shows multiple real sites and supports click picking', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=overview')
    await waitForStage(page)
    await page.waitForTimeout(1800)

    const geodetic = await page.evaluate(() => {
      const model = window.__sandbox.getMissionModel('cz2d-y90') as any
      return {
        lat: model.launchSite.latDeg,
        lon: model.launchSite.lonDeg,
        heightM: model.launchSite.heightM,
        stations: model.stations.length,
        stationIds: model.stations.map((station: any) => station.id),
      }
    })
    expect(geodetic.lat).toBeCloseTo(38.863128, 6)
    expect(geodetic.lon).toBeCloseTo(111.589567, 6)
    expect(geodetic.heightM).toBe(1461)
    expect(geodetic.stations).toBe(7)
    expect(geodetic.stationIds).toEqual(['taiyuan', 'chengdu', 'sanya', 'kashgar', 'jiamusi', 'qingdao', 'kunming'])

    const snap = await stageSnapshot(page)
    expect(snap.variant).toBe('overview')
    expect(snap.stations).toBe(7)
    expect(snap.launchSites).toBe(4)
    expect(snap.terrainProvider).toBe('CustomHeightmapTerrainProvider')
    expect(String(snap.credits)).toContain('DEM')

    const stationPoint = await page.evaluate(() => window.__sandbox.cesium.screenPointOfStation('chengdu'))
    expect(stationPoint).not.toBeNull()
    await page.mouse.click(stationPoint!.x, stationPoint!.y)
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.locator('.station-card.is-selected')).toHaveCount(1)
    expect((await state(page)).showStations).toBe(true)
    expect((await state(page)).selectedStationId).toBe('chengdu')
    await page.keyboard.press('Escape')
    await expect(page.locator('.drawer')).toHaveCount(0)

    const launchPoint = await page.evaluate(() => window.__sandbox.cesium.screenPointOfSite('taiyuan-lc'))
    expect(launchPoint).not.toBeNull()
    await page.mouse.click(launchPoint!.x, launchPoint!.y)
    const card = page.locator('.geo-site-card')
    await expect(card).toBeVisible()
    await expect(card).toContainText('38.863128')
    await expect(card).toContainText('111.589567')
    await expect(card).toContainText('椭球高 1461 m')
    expect((await state(page)).selectedSiteId).toBe('taiyuan-lc')
    expect(errors).toEqual([])
  })

  test('launch-task picker is reused from the top bar and choosing a task resets mission context', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, '')
    await page.locator('.ms-row[data-mission-id="cz2d-y71"]').click()
    await expect(page.locator('.ov-title')).toContainText('长征二号丁')
    await expect(page.locator('.ov-title-tail')).toContainText('遥七十一')
    expect((await state(page)).missionId).toBe('cz2d-y71')
    expect((await state(page)).t).toBe(-10)
    await expect(page.locator('.ov-summary')).toContainText('长征二号丁遥七十一运载火箭')
    await page.evaluate(() => window.__sandbox.store.setState({ t: 240 }))
    await page.getByRole('button', { name: /选择发射任务，当前 长征二号丁 遥七十一/ }).click()
    await expect(page.locator('.mission-select')).toBeVisible()
    await expect(page.locator('.ms-row')).toHaveCount(3)
    expect((await state(page)).screen).toBe('select')
    await expect.poll(() => new URL(page.url()).searchParams.get('mission')).toBeNull()
    await page.locator('.ms-row[data-mission-id="cz2d-y88"]').click()
    await expect(page.locator('.ov-title-tail')).toContainText('遥八十八')
    expect((await state(page)).missionId).toBe('cz2d-y88')
    expect((await state(page)).t).toBe(-10)
    expect(errors).toEqual([])
  })

  test('replay clock, event jump and manual playback stay in sync', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=replay&t=300')
    await expect(page.locator('.phase-label')).toHaveText('二级主机飞行')
    await expect(page.locator('.pb-clock-time')).toHaveText('T+05:00.0')
    await expect(page.locator('.pb-play')).toHaveAttribute('aria-label', '播放推演')

    // Click a public event anchor on the timeline.
    await page.getByRole('button', { name: /定位事件：抛整流罩/ }).click()
    await expect(page.locator('.pb-clock-time')).toHaveText('T+03:15.7')
    await expect(page.locator('.phase-event-title')).toHaveText('抛整流罩')
    expect((await state(page)).t).toBeCloseTo(195.659, 2)
    await expect(page.locator('.pb-play')).toHaveAttribute('aria-label', '播放推演')

    // Press play and confirm the shared clock advances; pause and confirm it holds.
    await page.locator('.pb-play').click()
    await expect(page.locator('.pb-play')).toHaveAttribute('aria-label', '暂停推演')
    const startT = (await state(page)).t
    await page.waitForTimeout(900)
    const advancedT = (await state(page)).t
    expect(advancedT).toBeGreaterThan(startT + 2)
    await page.locator('.pb-play').click()
    await expect(page.locator('.pb-play')).toHaveAttribute('aria-label', '播放推演')
    const pausedT = (await state(page)).t
    await page.waitForTimeout(500)
    expect((await state(page)).t).toBe(pausedT)

    // The phase panel, HUD and clock all reflect the same event time.
    await expect(page.locator('.phase-label')).toHaveText('二级主机飞行')
    await expect(page.locator('.hud-value').first()).not.toHaveText('—')
    expect(errors).toEqual([])
  })

  test('WGS84 replay is one continuous Cesium stage across the old T+10 and T+742 boundaries', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=replay&t=-10')
    await waitForStage(page)
    await expect(page.locator('.scale-badge')).toContainText('近景跟随')
    await expect(page.locator('.scale-badge')).toContainText('132 m')
    await expect(page.locator('.view-follow-btn')).toContainText('自动跟踪中')
    let snap = await stageSnapshot(page)
    expect(snap.variant).toBe('replay')
    expect(snap.hasVehicleModel).toBe(true)
    expect(snap.vehiclePartsShown).toBeGreaterThanOrEqual(5)
    expect(snap.vehicleMarkerShown).toBe(false)
    expect(snap.inspectionLighting).toBe(true)

    // Advance the shared clock through both old camera cut points. Nothing in
    // the store may reset the zoom or hand the view to a global camera.
    await page.evaluate(() => {
      window.__sandbox.store.setState({ t: 9.7, rate: 12, playing: true })
    })
    await page.waitForFunction(() => window.__sandbox.store.getState().t > 12, undefined, { timeout: 5_000 })
    let s = await state(page)
    expect(s.zoomDistanceM).toBe(132)
    expect(s.cameraTracking).toBe(true)
    await expect(page.locator('.scale-badge')).toContainText('近景跟随')
    snap = await stageSnapshot(page)
    expect(snap.vehiclePartsShown).toBeGreaterThan(0)
    await expect(page.locator('[data-testid="cesium-stage"]')).toHaveCount(1)

    await page.evaluate(() => {
      window.__sandbox.store.setState({ t: 740, playing: true })
    })
    await page.waitForFunction(() => window.__sandbox.store.getState().t > 744, undefined, { timeout: 5_000 })
    await page.evaluate(() => window.__sandbox.store.setState({ playing: false }))
    s = await state(page)
    expect(s.zoomDistanceM).toBe(132)
    expect(s.cameraTracking).toBe(true)
    await expect(page.locator('.scale-badge')).toContainText('近景跟随')
    snap = await stageSnapshot(page)
    expect(snap.vehiclePartsShown).toBeGreaterThan(0)
    expect(snap.hasVehicleModel).toBe(true)
    // The former split near/globe DOM layers are gone for good.
    await expect(page.locator('.adaptive-layer--near')).toHaveCount(0)
    await expect(page.locator('.adaptive-layer--globe')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('wheel zoom is continuous, the marker takes over, and the button restores close tracking', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=replay&t=300')
    await waitForStage(page)
    await page.mouse.move(960, 540)
    await page.mouse.wheel(0, 400)
    await page.waitForTimeout(350)
    let s = await state(page)
    expect(s.zoomDistanceM).toBeGreaterThan(132)
    expect(s.zoomDistanceM).toBeLessThan(2000)
    expect(s.cameraTracking).toBe(true)
    let snap = await stageSnapshot(page)
    expect(snap.vehicleMarkerShown).toBe(false)
    expect(snap.vehiclePartsShown).toBeGreaterThan(0)
    expect(snap.inspectionLighting).toBe(true)

    // A farther wheel step reaches the marker hand-over while still showing the local stage.
    await page.evaluate(() => window.__sandbox.store.setState({ zoomDistanceM: 3000 }))
    await page.waitForTimeout(300)
    snap = await stageSnapshot(page)
    expect(snap.vehicleMarkerShown).toBe(true)
    expect(snap.vehiclePartsShown).toBeGreaterThan(0)
    await expect(page.locator('.scale-badge')).toContainText('箭体 → 标记')
    await expect(page.locator('[data-testid="cesium-stage"]')).toHaveCount(1)

    // Keep pulling out: the same ellipsoid scene hands over to the Earth-scale
    // night-lights / sun-lit view and the metre-scale rocket bodies hide.
    await page.evaluate(() => window.__sandbox.store.setState({ zoomDistanceM: 23_000_000 }))
    await page.waitForTimeout(500)
    await expect(page.locator('.scale-badge')).toContainText('地球跟随')
    snap = await stageSnapshot(page)
    expect(snap.inspectionLighting).toBe(false)
    expect(snap.nightLayerVisible).toBe(true)
    expect(snap.vehiclePartsShown).toBe(0)
    expect(snap.vehicleMarkerShown).toBe(true)
    await expect(page.locator('[data-testid="cesium-stage"]')).toHaveCount(1)

    // Drag still orbits around the rocket, and the primary button restores the
    // default close chase with automatic tracking.
    await page.mouse.move(960, 540)
    await page.mouse.down()
    await page.mouse.move(1040, 570, { steps: 6 })
    await page.mouse.up()
    s = await state(page)
    expect(s.cameraTracking).toBe(false)
    expect(Math.abs(s.cameraYaw) + Math.abs(s.cameraPitch)).toBeGreaterThan(0)
    await expect(page.locator('.view-follow-status')).toContainText('手动环绕')

    await page.getByRole('button', { name: /回到火箭近景/ }).click()
    await page.waitForTimeout(250)
    s = await state(page)
    expect(s.zoomDistanceM).toBe(132)
    expect(s.cameraYaw).toBe(0)
    expect(s.cameraPitch).toBe(0)
    expect(s.cameraTracking).toBe(true)
    await expect(page.locator('.scale-badge')).toContainText('近景跟随')
    await expect(page.locator('.view-follow-btn')).toContainText('自动跟踪中')
    snap = await stageSnapshot(page)
    expect(snap.inspectionLighting).toBe(true)
    expect(errors).toEqual([])
  })

  test('analysis tabs render, switch and link charts to the shared clock', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=analysis&tab=compare&t=300')
    await expect(page.locator('.an-title')).toHaveText('参数比对')
    await expect(page.locator('.compare-row.is-diff').first()).toBeVisible()
    await expect(page.locator('.compare-table')).toContainText('载荷 / 用途')
    await expect(page.locator('.live-card')).toBeVisible()

    await page.locator('.an-tabs').getByRole('button', { name: /遥测数据/ }).click()
    await expect(page.locator('.an-title')).toHaveText('遥测数据')
    await expect(page.locator('.tel-chart-card').first()).toBeVisible()
    const before = (await state(page)).t
    const chart = page.locator('.tel-chart-card .line-chart').first()
    const box = await chart.boundingBox()
    expect(box).not.toBeNull()
    if (box) await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.5)
    const after = (await state(page)).t
    expect(Math.abs(after - before)).toBeGreaterThan(5)

    // Station telemetry tab (ground equipment data) is also present.
    await page.locator('.tel-station-tab', { hasText: '太原' }).click()
    await expect(page.locator('.tel-station-window')).toContainText('TY-01')

    await page.locator('.an-tabs').getByRole('button', { name: /风险分析/ }).click()
    await expect(page.locator('.risk-card').first()).toBeVisible()
    await expect(page.locator('.risk-card').filter({ hasText: '链路余量低于告警门限' }).first()).toBeVisible()

    await page.locator('.an-tabs').getByRole('button', { name: /链路电平/ }).click()
    await expect(page.locator('.link-station-card')).toHaveCount(7)
    await page.locator('.link-station-card', { hasText: '太原' }).click()
    await expect(page.locator('.link-chart-head')).toContainText('太原站')

    await page.locator('.an-tabs').getByRole('button', { name: /综合评估/ }).click()
    await expect(page.locator('.ev-headline')).toBeVisible()
    await expect(page.locator('.ev-dim-card')).toHaveCount(4)
    await expect(page.locator('.ev-gauge')).toContainText('92')
    expect(errors).toEqual([])
  })

  test('risk cards and evidence are reachable and jump the clock', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=analysis&tab=risk&t=300')
    const cards = page.locator('.risk-card')
    await expect(cards).toHaveCount(4)
    const marginCard = cards.filter({ hasText: '成都站' })
    await marginCard.getByRole('button', { name: /定位到该时刻/ }).click()
    expect((await state(page)).t).toBe(731)
    expect((await state(page)).selectedRiskId).toBe('chengdu-margin-714')
    await expect(page.locator('.live-time')).toContainText('T+12:11')
    expect(errors).toEqual([])
  })

  test('director scripted run flows from liftoff to link evidence to evaluation', async ({ page }) => {
    test.setTimeout(75_000)
    const errors = captureErrors(page)
    await load(page, '')
    await page.locator('.ms-row[data-mission-id="cz2d-y90"]').click()
    await expect(page.locator('.ov-title')).toContainText('长征二号丁')
    await page.getByRole('button', { name: /汇报导播/ }).first().click()
    await expect(page.locator('.replay')).toBeVisible()
    let s = await state(page)
    expect(s.director).toBe(true)
    expect(s.workspace).toBe('replay')
    expect(s.playing).toBe(true)
    await expect(page.locator('.director-caption')).toBeVisible()

    // Fast-forward the shared clock to the end of playback; the director's
    // script should then cut to link evidence and finally to evaluation.
    await page.evaluate(() => {
      window.__sandbox.store.setState({ t: 789.9, playing: true })
    })
    await page.waitForFunction(() => {
      const st = window.__sandbox.store.getState()
      return st.workspace === 'analysis' && st.analysisTab === 'link'
    }, undefined, { timeout: 8_000 })
    s = await state(page)
    expect(s.selectedStationId).toBe('chengdu')
    expect(s.selectedRiskId).toBe('chengdu-margin-714')
    await expect(page.locator('.link-risk-card')).toContainText('成都站')
    await expect(page.locator('.link-risk-card')).toContainText('最低预测余量 1.8 dB')

    await page.waitForFunction(() => window.__sandbox.store.getState().analysisTab === 'evaluation', undefined, {
      timeout: 10_000,
    })
    await expect(page.locator('.ev-headline')).toBeVisible()
    await page.waitForFunction(() => window.__sandbox.store.getState().director === false, undefined, {
      timeout: 10_000,
    })
    await expect(page.locator('.director-pill')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('overlay drawers open and close without breaking the canvas', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=overview')
    await page.getByRole('button', { name: /打开数据来源与方法/ }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.locator('.source-item')).toHaveCount(19)
    await expect(page.locator('.drawer')).toContainText('模型假设与适用范围')
    await page.keyboard.press('Escape')
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: /打开测控站点/ }).click()
    await expect(page.locator('.station-card')).toHaveCount(7)
    await expect(page.locator('.station-card').first()).toContainText('TY-01')
    await page.keyboard.press('Escape')
    await expect(page.locator('.drawer')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('about panel shows package version, WGS84 identity, data revision and service status', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=overview')
    await page.getByRole('button', { name: /打开关于系统/ }).click()
    const panel = page.locator('.about-panel')
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('任务推演评估系统')
    await expect(panel).toContainText(pkg.version)
    await expect(panel).toContainText('当前任务数据')
    await expect(panel).toContainText('修订')
    await expect(panel).toContainText('lm2d-wgs84-3dof-2026.12')
    await expect(panel).toContainText('开发环境 · 未鉴权')
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('evaluation view generates an immutable report snapshot with print view', async ({ page, context }) => {
    test.setTimeout(60_000)
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=analysis&tab=evaluation')
    await expect(page.locator('.ev-gauge')).toContainText('92')
    await page.getByRole('button', { name: '生成汇报摘要' }).click()
    const link = page.getByRole('link', { name: /打开 \/ 打印汇报摘要/ })
    await expect(link).toBeVisible()
    const href = await link.getAttribute('href')
    expect(href).toMatch(/^\/\?report=rpt-/)
    const report = await context.newPage()
    await report.goto(`http://127.0.0.1:5173${href}`)
    await expect(report.locator('.report-sheet')).toContainText('任务推演评估系统')
    await expect(report.locator('.report-sheet')).toContainText('任务汇报摘要')
    await expect(report.locator('.report-sheet')).toContainText('长征二号丁 遥九十')
    await expect(report.locator('.report-sheet')).toContainText('宏图一号 01 组 · 4 颗 SAR 卫星')
    await expect(report.locator('.report-record')).toContainText('数据修订')
    await expect(report.locator('.report-record')).toContainText('模型版本')
    await expect(report.locator('.report-disclaimer')).toContainText('模型假设与适用范围')
    await expect(report.locator('.report-classification')).toHaveCount(0)
    await expect(report.locator('.report-sheet')).toContainText('92')
    await expect(report.getByRole('button', { name: /打印 \/ 另存为 PDF/ })).toBeVisible()
    expect(await report.title()).toContain('汇报摘要')
    await report.close()
    expect(errors).toEqual([])
  })

  test('system admin workspace lists data packages, audit chain and system status', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=cz2d-y90&workspace=admin')
    await page.getByRole('button', { name: /系统管理/ }).click()
    await expect(page.locator('.admin-root')).toBeVisible()
    await expect(page.locator('[data-testid="admin-revision-row"]')).toHaveCount(3)
    await expect(page.locator('.admin-root')).toContainText('已发布')

    await page.getByRole('button', { name: '审计日志' }).click()
    await expect(page.locator('.admin-table--audit')).toContainText('mission.seed')
    await expect(page.locator('.admin-panel-head')).toContainText('完整')

    await page.getByRole('button', { name: '系统状态' }).click()
    await expect(page.locator('.admin-system-grid')).toContainText(pkg.version)
    await expect(page.locator('.admin-system-grid')).toContainText('lm2d-wgs84-3dof-2026.12')
    expect(errors).toEqual([])
  })
})
