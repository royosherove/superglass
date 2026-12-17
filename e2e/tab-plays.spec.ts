import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/*
 * A person plays a run in one tab of the app, opens a copy of the diagram in a second tab and plays it there,
 * and goes back and forth by a press on each tab: both runs play on, each further than it stood by what the
 * other tab played meanwhile. The two tabs hold the same drawing, so their runs go at one pace: what the tab in
 * front played while the other was behind is the measure of how far the other must have come, and no case
 * waits on a clock.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const tabs = (page: Page) => page.locator('.doc-tabs [role="tab"]')

/** The two playbacks, each by whether it plays and where its own clock stands. */
const PLAYBACKS = {
  'the run of Simulate': {
    query: 'sample=review-bottleneck&view=simulate',
    reads: () => {
      const run = window.__app.factory.useRun.getState()
      return { playing: run.playing as boolean, clock: run.time as number }
    },
  },
  "Basic's data flow": {
    query: 'sample=dev-workflow&app=basic',
    reads: () => ({ playing: window.__app.sim.useSim.getState().playing as boolean, clock: window.__app.sim.flowEngine.stats.time as number }),
  },
}

for (const [name, { query, reads }] of Object.entries(PLAYBACKS)) {
  /** Waits until what plays in the tab in front has come past `clock`, and says where it stands. */
  const playsPast = async (page: Page, clock: number): Promise<number> => {
    await expect.poll(async () => (await page.evaluate(reads)).playing, `${name} plays`).toBe(true)
    await expect.poll(async () => (await page.evaluate(reads)).clock, `${name} goes on past ${clock}`).toBeGreaterThan(clock)
    return (await page.evaluate(reads)).clock
  }

  test(`${name} plays on in a tab that went behind while another tab plays`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.keyboard.press(PLAY_KEY)
    const firstStood = await playsPast(page, 0)

    await page.evaluate(() => window.__app.runCommand('tabs.duplicate'))
    await expect(tabs(page)).toHaveCount(2)
    expect((await page.evaluate(reads)).playing, 'the copy in the second tab does not play by itself').toBe(false)
    await page.keyboard.press(PLAY_KEY)
    const playedInSecond = await playsPast(page, firstStood / 2)

    await tabs(page).nth(0).click()
    await expect(tabs(page).nth(0)).toHaveAttribute('aria-selected', 'true')
    const firstBack = await playsPast(page, firstStood)
    // Behind for as long as the second tab played, at the least: it stands that much further, and plays on.
    expect(firstBack, 'the first tab went on by what the second played meanwhile').toBeGreaterThan(firstStood + 0.9 * playedInSecond)
    await playsPast(page, firstBack)

    await tabs(page).nth(1).click()
    await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true')
    await playsPast(page, playedInSecond)
    expect(errors).toEqual([])
  })
}

test('a run that was paused before its tab went behind comes back paused', async ({ page }) => {
  const { query, reads } = PLAYBACKS['the run of Simulate']
  await openApp(page, query)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await page.evaluate(reads)).clock).toBeGreaterThan(0)
  await page.keyboard.press(PLAY_KEY)
  expect((await page.evaluate(reads)).playing).toBe(false)

  await page.evaluate(() => window.__app.runCommand('tabs.duplicate'))
  await expect(tabs(page)).toHaveCount(2)
  await tabs(page).nth(0).click()
  await expect(tabs(page).nth(0)).toHaveAttribute('aria-selected', 'true')
  await page.evaluate(() => new Promise((seen) => requestAnimationFrame(() => requestAnimationFrame(seen))))

  expect((await page.evaluate(reads)).playing).toBe(false)
})
