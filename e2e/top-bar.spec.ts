import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * The top bar with the modes' buttons in it ("Present" in both interfaces, "Full screen" in AI factory alone:
 * left of the interface switch), on the reference drawing. Two rules that each failed once unseen:
 * right of the interface switch the bar is the same in both interfaces, so the switch that was pressed
 * stays under the pointer; and the keys of presenting go after their three seconds though the pointer that
 * pressed "Present" rests on them.
 */

const REFERENCE = 'sample=agent-platform-2027&theme=dark'
const SWITCH = '.chrome-top .factory-interface'
const WIDTHS = [1280, 1320, 1440, 1600, 1920]

/** Two frames: the bar is measured again after a change of width or of interface, before the browser paints. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/** The left edge of the interface switch, in tenths of a pixel. */
const switchLeft = (page: Page) => page.locator(SWITCH).evaluate((el) => Math.round(el.getBoundingClientRect().left * 10))

/**
 * Presses one side of the interface switch with a real pointer and leaves the pointer where it pressed. Answers
 * whether the pointer still lies on that side once the other interface is drawn.
 */
async function pressAndStay(page: Page, side: 'factory' | 'basic'): Promise<boolean> {
  const button = page.locator(`${SWITCH} [role="radio"]`).nth(side === 'factory' ? 0 : 1)
  const box = await button.boundingBox()
  expect(box, `the switch's side "${side}"`).not.toBeNull()
  const at = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.click(at.x, at.y)
  await page.waitForFunction((mode) => window.__app.useUI.getState().appMode === mode, side)
  await settled(page)
  return button.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), at)
}

test('the interface switch stands at the same place in both interfaces, and stays under the pointer that pressed it', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, REFERENCE)
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 720 })
    await page.waitForFunction((w) => window.innerWidth === w, width)
    await settled(page)
    const inFactory = await switchLeft(page)
    expect(await pressAndStay(page, 'basic'), `at ${width} px, pressed "Basic": the pointer is still on it`).toBe(true)
    expect(await switchLeft(page), `at ${width} px: the switch's left edge in Basic, against AI factory's`).toBe(inFactory)
    expect(await pressAndStay(page, 'factory'), `at ${width} px, pressed "AI factory": the pointer is still on it`).toBe(true)
    expect(await switchLeft(page), `at ${width} px: the switch's left edge back in AI factory`).toBe(inFactory)
  }
  expect(errors).toEqual([])
})

test('"Present" on the top bar, the pointer left where it pressed: the keys are said, and then the stage is bare', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openApp(page, REFERENCE)
  const box = await page.locator('.chrome-top button[data-command="factory.present"]').boundingBox()
  expect(box, '"Present" is in the top bar at 1440 px').not.toBeNull()
  const at = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.click(at.x, at.y)
  const keys = page.locator('.chrome-toast', { hasText: 'Presenting.' })
  await expect(keys).toBeVisible()
  // What this test is for: the keys are drawn where the button was, under the pointer that has not moved (asked
  // until their message has come to rest: it slides in, and the pointer lies a few pixels inside its upper edge).
  await expect
    // Asked of the message's box: a message lets the pointer through, so `elementFromPoint` passes it by.
    .poll(() => keys.evaluate((message, point) => ((box) => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom)(message.getBoundingClientRect()), at), {
      message: 'the pointer rests on the keys’ message (if the bar changed and it no longer does, press from a place where it does)',
      timeout: 2500,
    })
    .toBe(true)
  // Three seconds on the page, and a wide margin for a busy machine: before the cure they stood for as long as the pointer rested.
  await expect(page.locator('.chrome-toast')).toHaveCount(0, { timeout: 12_000 })
  await expect(page.locator('.modes-note[data-shown]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !window.__app.useUI.getState().presenting)
  expect(errors).toEqual([])
})

// "Full screen" left the top bar, which is short of room, for the stage's own bar
// beside the grid and the zoom; its lit button there is what says how to leave the whole screen.
test('on the whole screen the lit "Leave full screen" stands at the bottom right of the stage, and a press on it leaves; the top bar has no "Full screen"', async ({ page }) => {
  const errors = await openApp(page, REFERENCE)
  await expect(page.locator('.chrome-top button[data-command="view.fullScreen"]')).toHaveCount(0)
  const fullScreen = page.locator('.chrome-viewbar button[data-command="view.fullScreen"]')
  for (const width of [1280, 1440, 1512]) {
    await page.setViewportSize({ width, height: 800 })
    await page.waitForFunction((w) => window.innerWidth === w, width)
    await settled(page)
    await expect(fullScreen, `at ${width} px, in its window`).toBeVisible()
    await expect(fullScreen).toHaveAccessibleName('Full screen')
    await page.keyboard.press('Alt+Enter')
    await page.waitForFunction(() => !!document.fullscreenElement)
    await expect(fullScreen, `at ${width} px, on the whole screen: the button that says how to leave`).toBeVisible()
    await expect(fullScreen).toHaveAttribute('aria-pressed', 'true')
    await expect(fullScreen).toHaveAccessibleName('Leave full screen')
    await fullScreen.click()
    await page.waitForFunction(() => !document.fullscreenElement)
  }
  expect(errors).toEqual([])
})
