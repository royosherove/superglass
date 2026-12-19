import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { STEP_INTO, STEP_OVER } from '../src/ui/runDebug/ids.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord, pressOrRun, tellPlatform } from './keys.ts'

/**
 * The doors of a run other than Space on a drawing that carries the mark `factory.picture`. In Build, with no run
 * on the stage, the step keys, Page Down, work sent by hand and "Next step" of the bar make a run as on every
 * drawing and say no sentence. "Step over" and "Step into" wait for a run, in the list of commands too, and step
 * the piece of work once one stands. The address that plays starts something.
 */

const CARDS = ['abstract-one-station', 'abstract-factory', 'open-factory-ticket-line', 'open-factory-page-line']
/** The card on which every door is taken; on the others the key of "Next step" and work sent by hand are. */
const EVERY_DOOR_ON = 'open-factory-ticket-line'
const RUN_BAR = '[data-testid="playback-bar"]'
const REST_CHIP = '[data-testid="factory-rest-chip"]'
/** The keys of "Next step", "Previous step" and Page Down, as the commands have them: none is a letter. */
const KEYS = ["'", ';', 'PageDown']
/** "Send one piece of work now". Its key is a letter, and in the simple UI a typed letter opens the list of shapes. */
const SEND_ONE = 'run.sendOne'
/** What that command says on every drawing where no bar of a run shows the work: in the simple UI. */
const SENT_WHERE_NO_BAR = 'One piece of work was sent.'
/** The key of "Step over", as the command has it. */
const STEP_OVER_KEY = 'Alt+.'
/** The rows of the list of commands that step a piece of work: grey until a run stands, live once one does. */
const ROWS_OF_A_PIECE = [STEP_OVER, STEP_INTO]

const run = (page: Page) =>
  page.evaluate(() => {
    const { run, beat } = window.__app.factory.useRun.getState()
    return { made: run !== null, step: beat }
  })
const said = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))

/** Opens a view: by its tab where the interface shows the tabs, else as a press on its tab does. */
async function openView(page: Page, view: 'build' | 'story', tabs: boolean): Promise<void> {
  if (tabs) await page.locator('.factory-tabs [role="tab"]', { hasText: view === 'story' ? /^Story$/ : /^Build$/ }).click()
  else await page.evaluate((next) => window.__app.useUI.getState().setFactoryView(next), view)
}

/**
 * Opens the drawing anew in Build, where no run stands and nothing is said, and takes the door: a run then stands,
 * the bar, where one stands, shows it, and nothing was said but what the door says on every drawing (`says`).
 * Gives back what the page raised.
 */
async function doorMakesARun(page: Page, address: string, bar: boolean, name: string, door: () => Promise<unknown>, says: string[] = []): Promise<string[]> {
  const errors = await openApp(page, address)
  await viewAtRest(page)
  await expect(page.locator(REST_CHIP), name).toHaveCount(0)
  expect([await run(page), await said(page)], name).toEqual([{ made: false, step: -1 }, []])
  await door()
  await expect.poll(async () => (await run(page)).made, { message: name }).toBe(true)
  if (bar) await expect(page.locator(RUN_BAR), name).not.toHaveAttribute('data-run', 'none')
  expect(await said(page), name).toEqual(says)
  return errors
}

// The simple UI shows no bar of a run and no tabs of the views: there the keys are the doors.
for (const [shell, query, bar] of [
  ['the advanced UI', '', true],
  ['the simple UI', '&shell=lean', false],
] as const) {
  test(`on a drawing that carries the mark every door makes its run in Build, in ${shell}: the step keys, Page Down, Send one piece of work and the bar make a run and say no sentence, on the ticket line of a factory folder; Next step and Send one piece of work on each of the four cards of Factory specs; Step over waits for a run and steps once one stands; the address that plays starts something`, async ({ page }) => {
    test.setTimeout(180_000)
    await tellPlatform(page, 'mac')
    await page.setViewportSize({ width: 1280, height: 800 })

    for (const card of CARDS) {
      // Each door is taken on the drawing opened anew: a page of its own for each card, which draws the stage a few times and is closed.
      const tab = await page.context().newPage()
      await tellPlatform(tab, 'mac')
      await tab.setViewportSize({ width: 1280, height: 800 })
      const address = `sample=${card}&mode=2d${query}`
      const doors: Array<[string, () => Promise<unknown>, string[]?]> = KEYS.slice(0, card === EVERY_DOOR_ON ? KEYS.length : 1).map((key) => [key, () => pressChord(tab, key, 'mac')])
      // By its key in the advanced UI; in the simple UI the command is run, as a pick of its row in the list of commands runs it.
      doors.push([SEND_ONE, () => pressOrRun(tab, SEND_ONE), bar ? [] : [SENT_WHERE_NO_BAR]])
      if (bar && card === EVERY_DOOR_ON) doors.push(['Next step of the bar', () => tab.locator(RUN_BAR).getByRole('button', { name: /^Next step/ }).click()])
      for (const [name, door, says] of doors) expect(await doorMakesARun(tab, address, bar, `${card}: ${name}`, door, says), `${card}: ${name}`).toEqual([])
      await tab.close()
    }

    // In Story the view puts its run on the stage and the key steps it; back in Build the run still stands and the key steps it on.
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
    await viewAtRest(page)
    expect(await run(page)).toEqual({ made: true, step: from + 1 })
    await pressChord(page, "'", 'mac')
    await expect.poll(async () => (await run(page)).step).toBe(from + 2)
    // Where a run stands the key of "Step over" steps the piece of work.
    await pressChord(page, STEP_OVER_KEY, 'mac')
    await viewAtRest(page)
    expect(await said(page)).toEqual([])

    if (bar) {
      // In the list of commands the two rows that step a piece of work are live while the run stands, and grey without one.
      for (const stands of [true, false]) {
        if (!stands) {
          await openApp(page, `sample=open-factory-ticket-line&mode=2d&view=build${query}`)
          await viewAtRest(page)
        }
        await pressChord(page, 'Mod+K', 'mac')
        // The word is typed once the list has the keyboard: a letter pressed before that would go to the stage.
        await expect(page.locator('.palette__search input')).toBeFocused()
        await page.keyboard.type('step')
        for (const id of ROWS_OF_A_PIECE) {
          const row = page.locator(`.palette__row[data-command="${id}"]`)
          await expect(row).toBeVisible()
          if (stands) await expect(row).not.toHaveAttribute('aria-disabled', 'true')
          else await expect(row).toHaveAttribute('aria-disabled', 'true')
        }
        await page.keyboard.press('Escape')
      }
    }

    // The address: Play in Build starts something and says nothing; Story at a step stands on it.
    await openApp(page, `sample=open-factory-ticket-line&mode=2d&play=1${query}`)
    await expect.poll(async () => (await run(page)).made).toBe(true)
    expect(await said(page)).toEqual([])
    await pressChord(page, PLAY_KEY, 'mac')
    await openApp(page, `sample=open-factory-ticket-line&mode=2d&view=story&beat=1${query}`)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null)
    await viewAtRest(page)
    await expect.poll(() => run(page)).toEqual({ made: true, step: 1 })
  })
}
