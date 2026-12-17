import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { observeSaysInSimple } from '../src/factory/words/shellSwitch.ts'
import { chordOf, openApp, settled, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { FIELD, inHand, LETTERS, LINE, LIST, placing, plays, run, SENTENCE, SINGLE_KEYS, turnedByShortcuts } from './leanTyping.ts'

/*
 * A LETTER TYPED WHERE A RUN IS READ: in Observe, Story, Simulate, Bottleneck, Phases and Movie of the simple UI a
 * small letter opens the list of shapes and no letter runs a shortcut, on the example that has a run, each read
 * once the view rests.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The example with a run in one view of AI factory, in the simple UI unless the advanced one is named. */
const watched = (view: string, shell: 'lean' | 'full' = 'lean') => `shell=${shell}&sample=ai-software-factory&view=${view}&mode=2d`
/** The chip of the place line that says a stop at a breakpoint: its sentence and its count. */
const STOP = '[data-testid="lean-place"] [data-testid="lean-chip-stop"]'
const STOP_SAYS = `${STOP} .lean-chip__words, ${STOP} .lean-chip__count`
/** The commands whose keys the cases press as the page names them. */
const BREAKPOINT = 'debug.breakpoint'
const NEXT_STEP = 'run.stepForward'
const TO_START = 'run.restart'
const RECORD = 'factory.dock'
const SEND_ONE = 'run.sendOne'

/** The run is worked out and stands on the stage. */
const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      const run = window.__app.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )
/** Observe of the simple UI with its run ready, or of the advanced UI, at rest. */
async function inObserve(page: Page, shell: 'lean' | 'full' = 'lean'): Promise<void> {
  await openApp(page, watched('observe', shell))
  await runIsReady(page)
  await viewAtRest(page)
}
/** The drawing as its file holds it, with how many steps Undo has. */
const drawing = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return JSON.stringify([doc, past.length])
  })
/** How many pieces of work a person sent into the run: the run's own count, which it has once one was sent. */
const sent = (page: Page): Promise<number> => page.evaluate(() => Number(window.__app.factory.useRun.getState().run?.sent ?? 0))
/** Where the playhead stands. */
const time = (page: Page): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().time as number)
/** What the status sentence of Observe says of the record while it is closed, where the record has this key. */
const recordSays = (key: string) => observeSaysInSimple('', { shown: true }, { shown: false, key })
/** No shape is in the hand. */
async function nothingInHand(page: Page): Promise<void> {
  expect([await inHand(page), (await placing(page)) ?? null]).toEqual(['select', null])
}

test('in Observe the word agent typed on the drawing with no pause opens the list of shapes with the word in its field and runs no shortcut: no shape is in the hand, the drawing is unchanged and no work is sent; Escape closes the list and Space plays', async ({ page }) => {
  await inObserve(page)
  const [before, file, work] = [await turnedByShortcuts(page), await drawing(page), await sent(page)]

  await page.keyboard.type('agent')
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue('agent')
  await runIsReady(page)
  await nothingInHand(page)
  expect([await turnedByShortcuts(page), await drawing(page), await sent(page)]).toEqual([before, file, work])

  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await drawing(page)).toBe(file)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(true)
})

test('at a stop of a breakpoint a letter opens the list of shapes, Escape closes it, the chip still says the stop and Space plays on', async ({ page }) => {
  await inObserve(page)
  // A breakpoint on one shape by its command, the shape let go, and Play: the run stands at the stop.
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const shapes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    useUI.getState().select({ nodeIds: [shapes.find((one) => one.label === 'Review agent')!.id], edgeIds: [] })
  })
  expect(await run(page, BREAKPOINT)).toBe(true)
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
  const from = await time(page)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    (was) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && state.time !== was
    },
    from,
    { timeout: 100_000 },
  )
  await viewAtRest(page)
  await expect(page.locator(STOP)).toBeVisible()
  const [stop, at, file] = [await page.locator(STOP_SAYS).allInnerTexts(), await time(page), await drawing(page)]
  expect(stop.join(' ')).toMatch(/\S/)

  await page.keyboard.press('a')
  await expect(page.locator(FIELD)).toHaveValue('a')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect([await page.locator(STOP_SAYS).allInnerTexts(), await time(page), await drawing(page)]).toEqual([stop, at, file])

  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction((was) => (window.__app.factory.useRun.getState().time as number) > was, at)
})

test('the list opens in each place where a run is read', async ({ page }) => {
  for (const view of ['story', 'simulate', 'bottleneck', 'phases', 'movie']) {
    await openApp(page, watched(view))
    await viewAtRest(page)
    await expect(page.locator(LINE), view).toBeVisible()
    const file = await drawing(page)
    await page.keyboard.press('q')
    await expect(page.locator(FIELD), view).toHaveValue('q')
    await nothingInHand(page)
    await page.keyboard.press('Escape')
    await expect(page.locator(LIST), view).toHaveCount(0)
    expect(await drawing(page), view).toBe(file)
  }
})

test('a letter beside the stepping keys opens the list and the next sign goes into its field', async ({ page }) => {
  await inObserve(page)
  expect(await run(page, TO_START)).toBe(true)
  await viewAtRest(page)
  const [step, at] = [await chordOf(page, NEXT_STEP), await time(page)]

  await page.keyboard.press('l')
  await expect(page.locator(FIELD)).toHaveValue('l')
  await page.keyboard.press(step)
  await expect(page.locator(FIELD)).toHaveValue(`l${step}`)
  expect(await time(page)).toBe(at)

  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  await page.keyboard.press(step)
  await page.waitForFunction((was) => (window.__app.factory.useRun.getState().time as number) > was, at)
})

test('with the letters given back to the shortcuts a letter runs its shortcut in Observe, and the key of the record is printed and works again', async ({ page }) => {
  await inObserve(page)
  const [work, record, send] = [await sent(page), await chordOf(page, RECORD), await chordOf(page, SEND_ONE)]
  await expect(page.locator(SENTENCE)).not.toContainText(recordSays(record))

  expect(await run(page, LETTERS)).toBe(true)
  await page.keyboard.press(send.toLowerCase())
  await expect.poll(() => sent(page)).toBe(work + 1)
  await expect(page.locator(LIST)).toHaveCount(0)

  await expect(page.locator(SENTENCE)).toContainText(recordSays(record))
  await page.keyboard.press(record.toLowerCase())
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().dock.observe.open as boolean)).toBe(true)
  await expect(page.locator('.app__dock')).toBeVisible()
})

test('with single-key shortcuts off a letter opens nothing in Observe', async ({ page }) => {
  await inObserve(page)
  expect(await run(page, SINGLE_KEYS)).toBe(true)
  await settled(page)
  const [before, file, work] = [await turnedByShortcuts(page), await drawing(page), await sent(page)]

  await page.keyboard.type('agent')
  await settled(page)
  await runIsReady(page)
  await expect(page.locator(LIST)).toHaveCount(0)
  expect([await turnedByShortcuts(page), await drawing(page), await sent(page)]).toEqual([before, file, work])
})

test('in the advanced UI e sends a piece of work in Observe, as before, and no list of the simple UI is in the page', async ({ page }) => {
  await inObserve(page, 'full')
  const [work, send] = [await sent(page), await chordOf(page, SEND_ONE)]
  await page.keyboard.press(send.toLowerCase())
  await expect.poll(() => sent(page)).toBe(work + 1)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(LINE)).toHaveCount(0)
})
