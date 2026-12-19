import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/monitors', route => route.fulfill({ json: {
    items: [], warnings: [], requests_used: 0, request_budget: 100, demo_mode: false,
  } }))
  await page.routeWebSocket('**/ws/games/**', () => {})
  await page.route('**/api/games/chart-test/latest', route => route.fulfill({ status: 404, json: {} }))
  await page.route('**/api/games/chart-test/history*', route => route.fulfill({ json: { items: [], warnings: [] } }))
})

test('赛后曲线支持直接回看、选择采样点和窄屏展示', async ({ page }) => {
  let reads = 0
  await page.route('**/api/games/chart-test/postgame', route => {
    reads++
    return route.fulfill({ json: { events: [
      { seconds: 227, side: 'red', teamSlug: 'dk', eventType: 'PLATE', objectiveType: 'BOT' },
      { seconds: 410, side: 'red', teamSlug: 'dk', eventType: 'DRAGON', objectiveType: 'cloud' },
      { seconds: 944, side: 'red', teamSlug: 'dk', eventType: 'CHAMPION_KILL', playerName: 'Smash', victimName: 'Cuzz' },
      { seconds: 944, side: 'red', teamSlug: 'dk', eventType: 'CHAMPION_KILL', playerName: 'Smash', victimName: 'Career' },
    ], items: [
      { seconds: 0, blue: 2500, red: 2500, diff: 0 },
      { seconds: 60, blue: 2530, red: 2505, diff: 25 },
      { seconds: 1380, blue: 37944, red: 52846, diff: -14902 },
    ] } })
  })
  await page.goto('/dashboard')
  const chart = page.getByRole('region', { name: '双方经济差曲线' })
  await expect(chart).toContainText('等待经济数据接入')
  await page.getByLabel('Game ID', { exact: true }).fill('chart-test')
  await chart.getByText('读取赛后曲线').click()
  await expect(chart).toContainText('红方领先 14,902')
  await expect(chart).toContainText('23:00')
  const slider = chart.getByRole('slider')
  await slider.press('Home')
  await expect(chart).toContainText('经济持平')
  await slider.press('ArrowRight')
  await expect(chart).toContainText('蓝方领先 25')
  await chart.getByText('最新').click()
  await expect(chart).toContainText('红方领先 14,902')
  const timeline = page.getByRole('region', { name: '对局关键事件时间线' })
  await expect(timeline).toContainText('共 3 个事件')
  await expect(timeline).toContainText('云端亚龙')
  await timeline.getByRole('button', { name: /15:44/ }).click()
  await expect(timeline).toContainText('Smash 击杀 Career')
  await timeline.getByRole('button', { name: '全部' }).click()
  await expect(timeline).toContainText('共 4 个事件')
  await expect(timeline).toContainText('下路镀层')
  await page.setViewportSize({ width: 375, height: 844 })
  expect(await timeline.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  expect(await chart.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  expect(reads).toBe(1)
})

test('比赛结束后自动读取曲线，失败时保留监控快照', async ({ page }) => {
  const snapshot = {
    game_id: 'chart-live', game_time: 60, game_state: 'in_game',
    blue: { gold: 2530 }, red: { gold: 2505 },
    source_ts: new Date().toISOString(), ingest_ts: new Date().toISOString(),
    quality: [], lanes: [], advantage: { factors: [] },
  }
  let reads = 0
  await page.route('**/api/games/chart-live/history*', route =>
    route.fulfill({ json: { items: [snapshot], warnings: [] } }))
  await page.route('**/api/games/chart-live/latest', route =>
    route.fulfill({ json: { ...snapshot, game_state: 'finished' } }))
  await page.route('**/api/games/chart-live/postgame', route => {
    reads++
    return route.fulfill({ status: 502, json: { detail: { message: '赛后曲线不可用' } } })
  })
  await page.goto('/dashboard?gameId=chart-live')
  const chart = page.getByRole('region', { name: '双方经济差曲线' })
  await expect(chart).toContainText('赛后曲线不可用')
  await expect(chart).toContainText('蓝方领先 25')
  expect(reads).toBe(1)
})
