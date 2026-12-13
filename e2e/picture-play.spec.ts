import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PLAY_STARTS_NO_RUN } from '../src/ui/factory/picture/words.ts'
import { homeLoopTravellers, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * Play on a drawing that is marked as a picture, not a factory. In AI factory, where no run is on the stage, Space
 * starts none: the loops that the picture shows travel alone, and a picture with no loop says why nothing runs.
 * A run that a view puts on the stage plays as on every drawing, and Basic plays the data flow.
 */

const RUN_BAR = '[data-testid="playback-bar"]'
const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count
const run = (page: Page) =>
  page.evaluate(() => {
    const { run, playing } = window.__app.factory.useRun.getState()
    return { made: run !== null, playing }
  })
const said = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))

/** Waits until a traveller stands elsewhere than the first one stood when this was called. */
async function seeThemMove(page: Page): Promise<void> {
  await expect.poll(() => travellers(page)).toBeGreaterThan(0)
  const { first } = await homeLoopTravellers(page)
  await expect
    .poll(async () => {
      const now = (await homeLoopTravellers(page)).first
      return now !== null && (now.x !== first?.x || now.z !== first?.z)
    })
    .toBe(true)
}

test('on a drawing marked as a picture Space starts no run: the ticket line of a factory folder says why in one message and plays its story in Story, the loops of a failed run travel alone, and in Basic the data flow plays', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })

  // A picture with no loop: one message, and no run until Story puts one on the stage.
  const errors = await openApp(page, 'sample=open-factory-ticket-line&mode=2d')
  await viewAtRest(page)
  await expect(page.getByTestId('factory-rest-chip')).toBeVisible()
  expect(await run(page)).toEqual({ made: false, playing: false })
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
  expect(await run(page)).toEqual({ made: false, playing: false })
  await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  expect(await travellers(page)).toBe(0)

  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Story$/ }).click()
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await run(page)).playing).toBe(false)
  // The message of the first press may have gone by now: no other one came.
  expect((await said(page)).filter((message) => message !== PLAY_STARTS_NO_RUN)).toEqual([])
  expect((await said(page)).length).toBeLessThanOrEqual(1)

  // A picture with loops: the arrowheads travel, with no run and no message, and the next press takes them away.
  // The address names Build, where the app would open in the view of the last visit, Story.
  errors.push(...(await openApp(page, 'sample=failed-run&mode=2d&view=build')))
  await viewAtRest(page)
  await expect(page.getByTestId('factory-rest-chip')).toBeVisible()
  expect(await run(page)).toEqual({ made: false, playing: false })
  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  expect(await run(page)).toEqual({ made: false, playing: false })
  expect(await said(page)).toEqual([])
  await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(await run(page)).toEqual({ made: false, playing: false })

  // In Basic the mark has no say: the data flow of the same drawing plays.
  errors.push(...(await openApp(page, 'app=basic&sample=open-factory-ticket-line&mode=2d')))
  await viewAtRest(page)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(true)
  expect(await said(page)).toEqual([])
  await page.keyboard.press(PLAY_KEY)
  expect(errors).toEqual([])
})
