import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { A_PICTURE_PLAYS_IN_STORY, PLAY_STARTS_NO_RUN } from '../src/ui/factory/picture/words.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'

/**
 * The doors of a run other than Space on a drawing that is marked as a picture, not a factory. In Build, with no
 * run on the stage, the step keys, Page Down, work sent by hand and "Next step" of the bar make none, and one
 * sentence says where the stories play. In Story the same keys step the story.
 */

const SENTENCE = `${A_PICTURE_PLAYS_IN_STORY}.`
const CARDS = ['abstract-one-station', 'abstract-factory', 'open-factory-ticket-line', 'open-factory-page-line']
const RUN_BAR = '[data-testid="playback-bar"]'
/** The keys of "Next step", "Previous step", Page Down and "Send one piece of work now", as the commands have them. */
const KEYS = ["'", ';', 'PageDown', 'E']

const run = (page: Page) =>
  page.evaluate(() => {
    const { run, beat } = window.__app.factory.useRun.getState()
    return { made: run !== null, step: beat }
  })
const said = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))
const unsay = (page: Page): Promise<void> => page.evaluate(() => window.__app.useUI.setState({ toasts: [] }))

/** Opens a view: by its tab where the interface shows the tabs, else as a press on its tab does. */
async function openView(page: Page, view: 'build' | 'story', tabs: boolean): Promise<void> {
  if (tabs) await page.locator('.factory-tabs [role="tab"]', { hasText: view === 'story' ? /^Story$/ : /^Build$/ }).click()
  else await page.evaluate((next) => window.__app.useUI.getState().setFactoryView(next), view)
}

/** After a press on a picture in Build: the sentence was said once, no run was made and the bar, where one stands, shows none. */
async function saidOnceAndNoRun(page: Page, bar: boolean): Promise<void> {
  await expect.poll(() => said(page)).toEqual([SENTENCE])
  expect((await run(page)).made).toBe(false)
  if (bar) await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  await unsay(page)
}

// The simple interface shows no bar of a run and no tabs of the views: there the keys are the doors.
for (const [shell, query, bar] of [
  ['the classic interface', '', true],
  ['the simple interface', '&shell=lean', false],
] as const) {
  test(`on a drawing marked as a picture no door makes a run in Build, in ${shell}: the step keys, Page Down, Send one piece of work and the bar say why in one sentence and make none, on each of the four cards of Factory specs; in Story the same keys step the story`, async ({ page }) => {
    test.setTimeout(180_000)
    await tellPlatform(page, 'mac')
    await page.setViewportSize({ width: 1280, height: 800 })

    for (const card of CARDS) {
      const errors = await openApp(page, `sample=${card}&mode=2d${query}`)
      await viewAtRest(page)
      await expect(page.getByTestId('factory-rest-chip')).toBeVisible()
      expect(await run(page)).toEqual({ made: false, step: -1 })
      expect(await said(page)).toEqual([])
      for (const key of KEYS) {
        await pressChord(page, key, 'mac')
        await saidOnceAndNoRun(page, bar)
      }
      if (bar) {
        await page.locator(RUN_BAR).getByRole('button', { name: /^Next step/ }).click()
        await saidOnceAndNoRun(page, bar)
      }
      expect(errors, card).toEqual([])
    }

    // In Story the view puts its run on the stage and the key steps it; back in Build the run is gone.
    await openApp(page, `sample=open-factory-ticket-line&mode=2d${query}`)
    await viewAtRest(page)
    await openView(page, 'story', bar)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
    await viewAtRest(page)
    const from = (await run(page)).step
    await pressChord(page, "'", 'mac')
    await expect.poll(async () => (await run(page)).step).toBe(from + 1)
    expect(await said(page)).toEqual([])
    await openView(page, 'build', bar)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run === null)
    await viewAtRest(page)
    await pressChord(page, "'", 'mac')
    await saidOnceAndNoRun(page, bar)

    // The address: Play in Build makes no run and says what the key of Play says; Story at a step stands on it.
    await openApp(page, `sample=open-factory-ticket-line&mode=2d&play=1${query}`)
    await viewAtRest(page)
    await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
    expect((await run(page)).made).toBe(false)
    await openApp(page, `sample=open-factory-ticket-line&mode=2d&view=story&beat=1${query}`)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
    await viewAtRest(page)
    await expect.poll(() => run(page)).toEqual({ made: true, step: 1 })
  })
}
