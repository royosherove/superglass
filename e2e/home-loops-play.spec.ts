import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopReach, homeLoopTravellers, openApp, viewAtRest } from './helpers.ts'

/**
 * While it plays, a loop shows which way it runs, in the flat view: small arrowheads travel round it, out along the
 * way out and back along the way back. The testing example of loops on a drawing that plays: five loops, and a
 * connector from each shape to the next. What is read is what the stage draws.
 */

const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count

/** Waits until a traveller stands elsewhere than the first one stood when this was called. They are drawn for as long as it plays. */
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

test('while the data flow plays, small arrowheads go round a loop; paused, the loop is as before', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.sim.useSim.getState().playing)
  expect(await homeLoopCount(page)).toBe(5)
  const reach = await homeLoopReach(page, 'h_review')
  expect(reach).not.toBeNull()
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await homeLoopReach(page, 'h_review')).toEqual(reach)

  // With less motion asked of the system the data flow still plays, and nothing travels round a loop.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('p')
  await expect.poll(playing).toBe(true)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().stats.emitted)).toBeGreaterThan(1)
  expect(await travellers(page)).toBe(0)
  await page.keyboard.press('p')
  expect(errors).toEqual([])
})

test('while a run plays in AI factory the arrowheads go round too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.factory.useRun.getState().playing)
  // Build says which part of the scenario P plays; a P pressed before it has loaded plays the whole load, which Build pauses as it comes.
  await page.waitForFunction(() => !!window.__app.factory.build)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press('p')
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(errors).toEqual([])
})
