import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/*
 * THE JUMP TO THE NEXT BREAKPOINT FROM THE END OF A RUN, AND WHERE NO BREAKPOINT WILL EVER STOP IT, in the simple
 * UI, by real keys, at 1280 x 720. A moment of the run, the count of the chip and every message are read from
 * the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const OBSERVE = 'sample=ai-software-factory&view=observe&mode=2d'
const BUILD = 'sample=ai-software-factory&view=build&mode=2d'
/** A shape that work arrives at in the run of Observe, and that no step of the story of Build brings work to. */
const SHAPE = 'Review agent'
const CHIP = '[data-testid="lean-place"] [data-testid="lean-chip-stop"]'
const STOP_COUNT = `${CHIP} .lean-chip__count`
const COUNT = /^Breakpoint (\d+) of (\d+)\.$/
/** The message that the line of the simple UI says. */
const SAID = '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words'
const TO_BREAKPOINT = 'debug.toBreakpoint'
/** What the jump says where it started over (`JUMP_SAYS.startedOver` of src/runDebug/words.ts). */
const STARTED_OVER = 'The run was at its end: the jump started over from the beginning.'
/** What the jump says where no step of a story brings work to the one breakpoint that is set (`willNotStop` of src/runDebug/words.ts). */
const WILL_NOT_STOP = `A breakpoint on ${SHAPE} will not stop this story: no step of it brings work there.`

/** Every view has said what it puts in its places: the views' files arrive after the page has started. */
const viewsHaveSaid = (page: Page) =>
  page.waitForFunction(() => {
    const app = window.__app
    const ids = (app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view))) && app.movie !== undefined
  })

const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )

const time = (page: Page): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().time as number)
const plays = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)
/** The moment at which the run on the stage ends. */
const ends = (page: Page): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().run.ended as number)
const jump = (page: Page) => pressChord(page, 'Alt+J', 'windows')

/** True while the jump can run: a breakpoint is set. */
const canJump = (page: Page): Promise<boolean> =>
  page.evaluate((id) => {
    const command = (window.__app.allCommands() as Array<{ id: string; enabled?: () => boolean }>).find((one) => one.id === id)!
    return command.enabled?.() ?? true
  }, TO_BREAKPOINT)

/** A breakpoint on the shape of this name by its key, and the shape let go; a breakpoint that the tab kept through a load stays as it is. */
async function breakpointOn(page: Page, name: string): Promise<void> {
  if (await canJump(page)) return
  const pick = (label: string | null) =>
    page.evaluate((called) => {
      const { useDoc, useUI } = window.__app
      const shapes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
      useUI.getState().select({ nodeIds: called === null ? [] : [shapes.find((one) => one.label === called)!.id], edgeIds: [] })
    }, label)
  await pick(name)
  await page.keyboard.press('Alt+p')
  await expect.poll(() => canJump(page)).toBe(true)
  await pick(null)
}

/** Which stop the chip says it is, and of how many: its two numbers, read from the page. */
async function counted(page: Page): Promise<[number, number]> {
  const [, which, of] = COUNT.exec(await page.locator(STOP_COUNT).innerText()) ?? []
  return [Number(which), Number(of)]
}

/** Keeps every message that the app raises from here on, in order. */
const keepMessages = (page: Page) =>
  page.evaluate(() => {
    const said: string[] = []
    ;(window as unknown as { __said: string[] }).__said = said
    const seen = new Set<unknown>()
    window.__app.useUI.subscribe((state: { toasts: Array<{ id: unknown; message: string }> }) => {
      for (const toast of state.toasts) {
        if (seen.has(toast.id)) continue
        seen.add(toast.id)
        said.push(toast.message)
      }
    })
  })
const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __said: string[] }).__said)

test('as Observe opens the run stands at its end: one press of the jump starts over and lands on the first stop, the chip says Breakpoint 1 of the total and a message says that the jump started over; in Build a breakpoint on a shape that the story never brings work to moves nothing, and the jump says that it will not stop this story', async ({ page }) => {
  test.setTimeout(240_000)
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await runIsReady(page)
  await keepMessages(page)

  // Observe reads a whole run from its end.
  const end = await ends(page)
  expect(await time(page)).toBe(end)
  await breakpointOn(page, SHAPE)

  // One press: the run stands at its first stop, earlier, and does not play.
  await jump(page)
  await expect(page.locator(CHIP)).toBeVisible()
  const first = await time(page)
  expect(first).toBeLessThan(end)
  expect(await plays(page)).toBe(false)
  await expect.poll(async () => (await counted(page))[0]).toBe(1)
  const [, total] = await counted(page)
  expect(total).toBeGreaterThan(1)
  await expect(page.locator(SAID, { hasText: STARTED_OVER }).first()).toBeVisible()

  // The next press goes on to the second stop, and nothing more is said of starting over.
  await jump(page)
  await expect.poll(async () => (await counted(page))[0]).toBe(2)
  expect((await counted(page))[1]).toBe(total)
  expect(await time(page)).toBeGreaterThan(first)
  expect((await messages(page)).filter((said) => said === STARTED_OVER)).toHaveLength(1)

  // Build: no step of its story brings work to the shape.
  await page.goto(`/?${BUILD}&shell=lean`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await keepMessages(page)
  await breakpointOn(page, SHAPE)
  const stood = await time(page)
  await jump(page)
  await expect(page.locator(SAID, { hasText: WILL_NOT_STOP }).first()).toBeVisible()
  await expect(page.locator(CHIP)).toHaveCount(0)
  expect(await time(page)).toBe(stood)
  expect(await plays(page)).toBe(false)
  expect(await messages(page)).toEqual([WILL_NOT_STOP])
  expect(errors).toEqual([])
})
