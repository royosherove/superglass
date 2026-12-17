import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { A_PICTURE_PLAYS_IN_STORY, PLAY_STARTS_NO_RUN } from '../src/ui/factory/picture/words.ts'
import { STEP_INTO, STEP_OVER } from '../src/ui/runDebug/ids.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord, pressOrRun, tellPlatform } from './keys.ts'

/**
 * The doors of a run other than Space on a drawing that is marked as a picture, not a factory. In Build, with no
 * run on the stage, the step keys, Page Down, work sent by hand and "Next step" of the bar make none, and one
 * sentence says where the stories play. "Step over" and "Step into" are as "Next step" is, in the list of commands
 * too, and after Space and a step key one message stands. In Story the same keys step the story.
 */

const SENTENCE = `${A_PICTURE_PLAYS_IN_STORY}.`
const CARDS = ['abstract-one-station', 'abstract-factory', 'open-factory-ticket-line', 'open-factory-page-line']
const RUN_BAR = '[data-testid="playback-bar"]'
/** The keys of "Next step", "Previous step" and Page Down, as the commands have them: none is a letter. */
const KEYS = ["'", ';', 'PageDown']
/** "Send one piece of work now". Its key is a letter, and in the simple UI a typed letter opens the list of shapes. */
const SEND_ONE = 'run.sendOne'
/** The keys of "Step over" and "Step into", as the commands have them. */
const STEPS_OF_A_PIECE = ['Alt+.', 'Alt+Shift+.']
/** The rows of the list of commands that step on: none of them is grey on a picture. */
const ROWS_THAT_STEP_ON = ['run.stepForward', STEP_OVER, STEP_INTO]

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

/** After `door` was taken on a picture in Build: the sentence was said once, no run was made and the bar, where one stands, shows none. */
async function saidOnceAndNoRun(page: Page, bar: boolean, door: string): Promise<void> {
  await expect.poll(() => said(page), { message: door }).toEqual([SENTENCE])
  expect((await run(page)).made).toBe(false)
  if (bar) await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
  await unsay(page)
}

// The simple UI shows no bar of a run and no tabs of the views: there the keys are the doors.
for (const [shell, query, bar] of [
  ['the advanced UI', '', true],
  ['the simple UI', '&shell=lean', false],
] as const) {
  test(`on a drawing marked as a picture no door makes a run in Build, in ${shell}: the step keys, Step over and Step into, Page Down, Send one piece of work and the bar say why in one sentence and make none, on each of the four cards of Factory specs; Space and a step key leave one message; in Story the same keys step the story`, async ({ page }) => {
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
        await saidOnceAndNoRun(page, bar, key)
      }
      // By its key in the advanced UI; in the simple UI the command is run, as a pick of its row in the list of commands runs it.
      await pressOrRun(page, SEND_ONE)
      await saidOnceAndNoRun(page, bar, SEND_ONE)
      if (bar) {
        await page.locator(RUN_BAR).getByRole('button', { name: /^Next step/ }).click()
        await saidOnceAndNoRun(page, bar, 'Next step of the bar')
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
    // Where a run stands the key of "Step over" steps the piece of work and says nothing of a picture.
    await pressChord(page, STEPS_OF_A_PIECE[0], 'mac')
    await viewAtRest(page)
    expect((await said(page)).filter((message) => message === SENTENCE || message === PLAY_STARTS_NO_RUN)).toEqual([])
    await unsay(page)
    await openView(page, 'build', bar)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run === null)
    await viewAtRest(page)
    await pressChord(page, "'", 'mac')
    await saidOnceAndNoRun(page, bar, "' back in Build")

    // "Step over" and "Step into" are as "Next step" is: each key says the sentence once and makes no run.
    for (const key of STEPS_OF_A_PIECE) {
      await pressChord(page, key, 'mac')
      await saidOnceAndNoRun(page, bar, key)
    }
    // Space and then the key of "Next step", the first message still up: one message stands, what the last
    // press says; and the other way round.
    await pressChord(page, PLAY_KEY, 'mac')
    await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
    await pressChord(page, "'", 'mac')
    await expect.poll(() => said(page)).toEqual([SENTENCE])
    await pressChord(page, PLAY_KEY, 'mac')
    await expect.poll(() => said(page)).toEqual([PLAY_STARTS_NO_RUN])
    expect((await run(page)).made).toBe(false)
    await unsay(page)
    if (bar) {
      // In the list of commands the three rows that step on are alike: none is grey.
      await pressChord(page, 'Mod+K', 'mac')
      // The word is typed once the list has the keyboard: a letter pressed before that would go to the stage.
      await expect(page.locator('.palette__search input')).toBeFocused()
      await page.keyboard.type('step')
      for (const id of ROWS_THAT_STEP_ON) {
        const row = page.locator(`.palette__row[data-command="${id}"]`)
        await expect(row).toBeVisible()
        await expect(row).not.toHaveAttribute('aria-disabled', 'true')
      }
      await page.keyboard.press('Escape')
    }

    // The same two keys as Windows presses them.
    const windows = await page.context().newPage()
    await tellPlatform(windows, 'windows')
    await windows.setViewportSize({ width: 1280, height: 800 })
    await openApp(windows, `sample=open-factory-ticket-line&mode=2d${query}`)
    await viewAtRest(windows)
    for (const key of STEPS_OF_A_PIECE) {
      await pressChord(windows, key, 'windows')
      await saidOnceAndNoRun(windows, bar, `${key} on Windows`)
    }
    await windows.close()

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
