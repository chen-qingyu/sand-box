import { test, expect, type Page } from '@playwright/test'

declare global {
  interface Window {
    __sandbox: {
      store: {
        getState: () => Record<string, any>
        setState: (patch: Record<string, any>) => void
      }
      getMissionModel: (id: string) => unknown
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

test.describe('SandBox v2 main flows', () => {
  test('overview loads with local assets, the 3D canvas and the primary mission', async ({ page }) => {
    const errors = captureErrors(page)
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    await load(page, '')
    await expect(page.locator('.ov-title')).toContainText('宏图一号')
    await expect(page.locator('.ov-title-tail')).toContainText('01 组')
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('canvas').first()).toBeVisible()
    await expect(page.locator('.prov-badge')).toContainText('合成推演')
    await expect(page.locator('.ov-stats')).toContainText('18:50')
    await expect(page.locator('.ov-stats')).toContainText('SSO')
    expect(await page.title()).toContain('飞行推演')

    const externalRequests = requests.filter((url) => {
      if (!url.startsWith('http')) return false
      return new URL(url).origin !== 'http://127.0.0.1:5173'
    })
    expect(externalRequests).toEqual([])
    expect(errors).toEqual([])
  })

  test('mission switcher swaps the public archive and resets mission context', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, '')
    await page.getByRole('button', { name: /切换任务，当前 宏图一号/ }).click()
    await expect(page.locator('.mission-panel')).toBeVisible()
    await page.locator('.mission-card', { hasText: '一箭十四星' }).click()
    await expect(page.locator('.ov-title')).toContainText('一箭十四星')
    expect((await state(page)).missionId).toBe('yijian-14')
    expect((await state(page)).t).toBe(-10)
    await expect(page.locator('.mission-panel')).toHaveCount(0)
    // The mission switcher is a dialog that opens with the API-fetched archive; verify the three cards existed.
    await page.getByRole('button', { name: /切换任务，当前 一箭十四星/ }).click()
    await expect(page.locator('.mission-card')).toHaveCount(3)
    expect(errors).toEqual([])
  })

  test('replay clock, event jump and manual playback stay in sync', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=hongtu-1&workspace=replay&t=300')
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

  test('scale-aware replay: launch complex at 1:1, then the orbital marker', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=hongtu-1&workspace=replay&t=300')
    await expect(page.locator('.scale-badge')).toContainText('轨道图 · 真实比例')
    await expect(page.locator('.view-foot')).toContainText('轨道图按真实比例')

    await page.getByRole('button', { name: '发射场', exact: true }).click()
    const s = await state(page)
    expect(s.t).toBe(-6)
    expect(s.cameraPreset).toBe('launch')
    expect(s.playing).toBe(false)
    await expect(page.locator('.scale-badge')).toContainText('1:1 发射场')
    await expect(page.locator('.view-foot')).toContainText('发射场 1:1 米制')
    await expect(page.locator('.view-foot')).not.toContainText('示意放大')
    await page.waitForTimeout(900)

    await page.getByRole('button', { name: '自动', exact: true }).click()
    await page.evaluate(() => {
      window.__sandbox.store.setState({ t: 9.7, rate: 40, playing: true })
    })
    await page.waitForFunction(() => window.__sandbox.store.getState().t > 10.3, undefined, { timeout: 4_000 })
    await expect(page.locator('.scale-badge')).toContainText('轨道图 · 真实比例')
    await page.evaluate(() => window.__sandbox.store.setState({ playing: false }))

    await page.getByRole('button', { name: '箭体', exact: true }).click()
    await expect(page.locator('.scale-badge')).toContainText('箭体检视')
    await expect(page.locator('.view-foot')).toContainText('非地理视图')
    expect(errors).toEqual([])
  })

  test('analysis tabs render, switch and link charts to the shared clock', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=hongtu-1&workspace=analysis&tab=compare&t=300')
    await expect(page.locator('.an-title')).toHaveText('参数比对')
    await expect(page.locator('.compare-row.is-diff').first()).toBeVisible()
    await expect(page.locator('.compare-table')).toContainText('载荷数量')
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
    await expect(page.locator('.link-station-card')).toHaveCount(3)
    await page.locator('.link-station-card', { hasText: '太原' }).click()
    await expect(page.locator('.link-chart-head')).toContainText('太原站')

    await page.locator('.an-tabs').getByRole('button', { name: /综合评估/ }).click()
    await expect(page.locator('.ev-headline')).toBeVisible()
    await expect(page.locator('.ev-dim-card')).toHaveCount(4)
    await expect(page.locator('.ev-gauge')).toContainText('90')
    expect(errors).toEqual([])
  })

  test('risk cards and evidence are reachable and jump the clock', async ({ page }) => {
    const errors = captureErrors(page)
    await load(page, 'mission=hongtu-1&workspace=analysis&tab=risk&t=300')
    const cards = page.locator('.risk-card')
    await expect(cards).toHaveCount(3)
    const marginCard = cards.filter({ hasText: '成都站' })
    await marginCard.getByRole('button', { name: /定位到该时刻/ }).click()
    expect((await state(page)).t).toBe(729)
    expect((await state(page)).selectedRiskId).toBe('chengdu-margin-712')
    await expect(page.locator('.live-time')).toContainText('T+12:09')
    expect(errors).toEqual([])
  })

  test('director scripted run flows from liftoff to link evidence to evaluation', async ({ page }) => {
    test.setTimeout(75_000)
    const errors = captureErrors(page)
    await load(page, '')
    await page.getByRole('button', { name: /一键导播/ }).first().click()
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
    expect(s.selectedRiskId).toBe('chengdu-margin-712')
    await expect(page.locator('.link-risk-card')).toContainText('成都站')
    await expect(page.locator('.link-risk-card')).toContainText('最低预测余量 1.9 dB')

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
    await load(page, 'mission=hongtu-1&workspace=overview')
    await page.getByRole('button', { name: /打开数据来源与方法/ }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.locator('.source-item')).toHaveCount(15)
    await expect(page.locator('.drawer')).toContainText('不是真实遥测')
    await page.keyboard.press('Escape')
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: /打开测控站点/ }).click()
    await expect(page.locator('.station-card')).toHaveCount(3)
    await expect(page.locator('.station-card').first()).toContainText('TY-01')
    await page.keyboard.press('Escape')
    await expect(page.locator('.drawer')).toHaveCount(0)
    expect(errors).toEqual([])
  })
})
