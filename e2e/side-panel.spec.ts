import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * The side panel, with its tabs such as Design and Agent, hidden and brought back:
 * by the button at the end of its tabs, by the button that then stands at the window's right edge in
 * the very place of the first, and by the chat's key, which brings the panel as everything that needs it does.
 */

const HIDE = '[data-side-panel="hide"] button'
const SHOW = '[data-side-panel="show"] button'
const SIDE = '.app__side'

/** Two frames: the window is laid out again after the panel went or came. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
const stageWidth = async (page: Page) => Math.round((await page.locator('.app__stage').boundingBox())!.width)
const side = (page: Page) => page.evaluate(() => ({ panels: window.__app.useUI.getState().panels, tab: window.__app.useUI.getState().sidePanel }))

test('the side panel is hidden by the button at the end of its tabs and comes back by the button at the window’s edge, and by the chat’s key', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, 'sample=agent-platform-2027&theme=dark')
  await page.setViewportSize({ width: 1280, height: 720 })
  await settled(page)
  const withPanel = await stageWidth(page)
  const panel = (await page.locator(SIDE).boundingBox())!

  // The button at the end of the tabs says what it does and its key; one press, and the stage has the panel's room.
  const hide = page.locator(HIDE)
  await expect(hide).toHaveAttribute('aria-label', 'Hide side panel')
  const at = (await hide.boundingBox())!
  const point = { x: at.x + at.width / 2, y: at.y + at.height / 2 }
  await page.mouse.click(point.x, point.y)
  await expect(page.locator(SIDE)).toBeHidden()
  await settled(page)
  expect(await stageWidth(page)).toBe(withPanel + Math.round(panel.width))
  expect(await page.evaluate(() => document.activeElement === document.body), 'the keyboard is on the stage').toBe(true)

  // The way back stands where the pointer is: at the window's right edge, in the place of the button that was pressed.
  const show = page.locator(SHOW)
  await expect(show).toHaveAttribute('aria-label', 'Show side panel')
  const back = (await show.boundingBox())!
  expect([Math.round(back.x), Math.round(back.y), Math.round(back.width), Math.round(back.height)]).toEqual([Math.round(at.x), Math.round(at.y), Math.round(at.width), Math.round(at.height)])
  expect(Math.round(back.x + back.width)).toBe(1280)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator(SIDE)).toBeVisible()
  await expect(show).toHaveCount(0)
  expect(await side(page)).toEqual({ panels: { layers: true, inspector: true }, tab: 'design' })
  await settled(page)
  expect(await stageWidth(page)).toBe(withPanel)

  // Hidden again by the command's key; the chat's key brings the panel with the chat in front, and the two
  // parts of Design come back under it.
  await page.mouse.move(400, 400)
  await page.keyboard.press('Alt+\\')
  await expect(page.locator(SIDE)).toBeHidden()
  await page.keyboard.press('j')
  await expect(page.locator(SIDE)).toBeVisible()
  await expect(page.locator('#side-tab-agent')).toHaveAttribute('aria-selected', 'true')
  expect(await side(page)).toEqual({ panels: { layers: true, inspector: true }, tab: 'agent' })
  await page.locator('#side-tab-design').click()
  await expect(page.locator(`${SIDE} .layers`)).toBeVisible()

  expect(errors).toEqual([])
})

test('a hide stands when a view is opened, the panel then shows that view’s tab, and the distraction-free build has no button at the edge', async ({ page }) => {
  const errors = await openApp(page, 'sample=agent-platform-2027&theme=dark')
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.locator(HIDE).click()
  await expect(page.locator(SIDE)).toBeHidden()

  // Opening a view is not asking for the panel: each of the four by its key, once its own panel is in the page.
  for (const [view, key] of [
    ['story', 'Shift+2'],
    ['simulate', 'Shift+3'],
    ['observe', 'Shift+4'],
    ['bottleneck', 'Alt+Shift+5'],
  ]) {
    await page.keyboard.press(key)
    await page.locator(`[data-view-panel="${view}"]`).waitFor({ state: 'attached' })
    await settled(page)
    await expect(page.locator(SIDE), `the panel after ${view} opened`).toBeHidden()
    await expect(page.locator(SHOW), `the way back in ${view}`).toBeVisible()
  }
  // A second opening too (Simulate comes back to the tab it was left with).
  await page.keyboard.press('Shift+3')
  await page.locator('[data-view-panel="simulate"]').waitFor({ state: 'attached' })
  await settled(page)
  await expect(page.locator(SIDE)).toBeHidden()

  // Asked for, the panel shows the open view's own tab.
  await page.locator(SHOW).click()
  await expect(page.locator(SIDE)).toBeVisible()
  await expect(page.locator('#side-tab-view')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#side-tab-view')).toHaveText('Simulate')

  // The distraction-free build promises a bare stage: the panel goes, and no button stands at the edge.
  await page.keyboard.press('Shift+1')
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(SIDE)).toBeHidden()
  await settled(page)
  await expect(page.locator(SHOW)).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(SIDE)).toBeVisible()

  expect(errors).toEqual([])
})
