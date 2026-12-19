import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * In AI factory, on a drawing where no piece of work would take a step, Play sends dots along the connectors
 * that carry data, as Basic plays them, and makes no run. The example of a review by risk: its connectors hand
 * no work on. What is read is the data flow of the page, which only the clock of the stage moves: its dots,
 * and how far along its connector each one is.
 */

/** The Play of the run bar, as it stands while something plays with no run on the stage. */
const RUN_BAR_PLAYS = '[data-testid="playback-bar"][data-run="none"] button[data-command="run.toggle"][aria-pressed="true"]'

const dotCount = (page: Page): Promise<number> => page.evaluate(() => window.__app.sim.flowEngine.packets.length)

/** Waits, frame by frame, until a dot is on a connector and then until it stands further along, or another dot has come. */
async function seeADotMove(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 0)
  const was = await page.evaluate(() => {
    const [dot] = window.__app.sim.flowEngine.packets
    return dot ? { id: dot.id as number, t: dot.t as number } : null
  })
  await page.waitForFunction(
    (first) => window.__app.sim.flowEngine.packets.some((dot: { id: number; t: number }) => first === null || dot.id !== first.id || dot.t !== first.t),
    was,
  )
}

/** Nothing but the dots came: no run, and no message. */
async function nothingElse(page: Page): Promise<void> {
  const seen = await page.evaluate(() => {
    const { useUI, factory } = window.__app
    return { run: factory.useRun.getState().run !== null, said: useUI.getState().toasts.map((toast: { message: string }) => toast.message) }
  })
  expect(seen).toEqual({ run: false, said: [] })
}

test('in AI factory, where no piece of work would take a step, Play sends dots along the connectors in the flat view and in 3D, is lit meanwhile, makes no run and says nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=review-by-risk')
  await viewAtRest(page)
  expect(await dotCount(page)).toBe(0)
  await expect(page.locator(RUN_BAR_PLAYS)).toHaveCount(0)

  await page.keyboard.press(PLAY_KEY)
  await seeADotMove(page)
  await expect(page.locator(RUN_BAR_PLAYS)).toBeVisible()
  await nothingElse(page)

  // A second press takes the dots away, and Play is no longer lit.
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => dotCount(page)).toBe(0)
  await expect(page.locator(RUN_BAR_PLAYS)).toHaveCount(0)
  await nothingElse(page)

  // In the 3D view they play too, and Shift+P takes them away.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await seeADotMove(page)
  await expect(page.locator(RUN_BAR_PLAYS)).toBeVisible()
  await page.keyboard.press('Shift+p')
  await expect.poll(() => dotCount(page)).toBe(0)
  await nothingElse(page)
  expect(errors).toEqual([])
})
