import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/*
 * A STOP AT A BREAKPOINT IN THE SIMPLE UI. By real keys, at 1280 x 720. What a case expects of a stop it reads
 * from the page: the sentence of the stop from the first part of the chip of the place line, which stop it is
 * and how many there are from the part after it, the hint of the pointer from the last part. The two sentences
 * of a pause and of a run that goes on are the stage's status region's own (src/ui/chrome/announce.ts).
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KEY = 'superglass.shell'
const OBSERVE = 'sample=ai-software-factory&view=observe&mode=2d'
const PLAIN = 'sample=event-pipeline&app=basic&mode=2d'
const PLACE = '[data-testid="lean-place"]'
const CHIP = `${PLACE} [data-testid="lean-chip-stop"]`
const STOP_WORDS = `${CHIP} .lean-chip__words`
const STOP_COUNT = `${CHIP} .lean-chip__count`
const STOP_HINT = `${CHIP} .lean-chip__more`
/** The count of a stop as the chip says it: which stop it is, and how many there are. */
const COUNT = /^Breakpoint (\d+) of (\d+)\.$/
const REGION = '[data-testid="stage-status"]'
const POPUP = '.chrome-toast:not([data-leaving])'
const PLAYING = 'Scenario playing'
const PAUSED = 'Scenario paused'
const FLOW_PAUSED = 'Data flow paused'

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

/** Keeps every sentence that the stage's status region is told from here on, in order. */
const watchRegion = (page: Page) =>
  page.evaluate((selector) => {
    const told: string[] = []
    ;(window as unknown as { __told: string[] }).__told = told
    const region = document.querySelector(selector)!
    new MutationObserver(() => told.push(region.textContent ?? '')).observe(region, { childList: true, characterData: true, subtree: true })
  }, REGION)
/** What the region was told since the watch was laid. It ends a sentence that it says twice in a row with a no-break space: the words are trimmed. */
const told = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __told: string[] }).__told.map((sentence) => sentence.trim()))

/** A deed of which the region says one sentence, and the moment it was told it: nothing of the deed is said later. */
async function andHeard(page: Page, deed: () => Promise<unknown>): Promise<void> {
  const before = (await told(page)).length
  await deed()
  await expect.poll(async () => (await told(page)).length).toBeGreaterThan(before)
}

/** A breakpoint on the shape of this name by its key, and the shape let go, so that nothing is pressed while the run plays. */
async function breakpointOn(page: Page, name: string): Promise<void> {
  const pick = (label: string | null) =>
    page.evaluate((called) => {
      const { useDoc, useUI } = window.__app
      const shapes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
      useUI.getState().select({ nodeIds: called === null ? [] : [shapes.find((one) => one.label === called)!.id], edgeIds: [] })
    }, label)
  await andHeard(page, () => pick(name))
  await andHeard(page, () => page.keyboard.press('Alt+p'))
  await andHeard(page, () => pick(null))
}

/** A deed that moves the playhead, and then the moment the run stands again somewhere else: looked for in every frame. */
async function toNextStop(page: Page, deed: () => Promise<void>): Promise<void> {
  const from = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  await deed()
  await page.waitForFunction(
    (was) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && state.time !== was
    },
    from,
    { timeout: 100_000 },
  )
  await viewAtRest(page)
}

const play = (page: Page) => page.keyboard.press(PLAY_KEY)
const jump = (page: Page) => pressChord(page, 'Alt+J', 'windows')

/** Which stop the chip says it is, and of how many: its two numbers, read from the page. */
async function counted(page: Page): Promise<[number, number]> {
  const [, which, of] = COUNT.exec(await page.locator(STOP_COUNT).innerText()) ?? []
  return [Number(which), Number(of)]
}

/** The simple UI on this drawing, opened anew in the same tab, at rest and with the region watched. */
async function opened(page: Page, query: string, withRun: boolean): Promise<void> {
  await page.goto(`/?${query}&shell=lean`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  if (withRun) await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  if (withRun) await runIsReady(page)
  await watchRegion(page)
}

test('at a breakpoint the stage’s status region of the simple UI says the stop once, and the next stop after the jump; on a plain diagram it says where the data flow paused; in the classic UI it says Scenario paused', async ({ page }) => {
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  await breakpointOn(page, 'Review agent')

  // The run plays to the breakpoint: the region says the stop's sentence, as the chip's first part says it, once, and no pause.
  let heard = (await told(page)).length
  await toNextStop(page, () => play(page))
  const first = await page.locator(STOP_WORDS).innerText()
  expect(first).toMatch(/^Paused at Review agent: .+\.$/)
  const firstSaid = `${first} ${await page.locator(STOP_COUNT).innerText()}`
  await expect(page.locator(REGION)).toHaveText(firstSaid)
  expect((await told(page)).slice(heard)).toEqual([PLAYING, firstSaid])
  // How the values are found is for a hand on a pointer: the chip says it, the region does not.
  const hint = await page.locator(STOP_HINT).innerText()
  expect(hint).toMatch(/\S/)
  expect((await told(page)).join(' ')).not.toContain(hint)

  // The jump to the next breakpoint from that pause: one sentence more, the next stop's.
  heard = (await told(page)).length
  await toNextStop(page, () => jump(page))
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at Review agent: .+\.$/)
  const second = await page.locator(STOP_WORDS).innerText()
  const secondSaid = `${second} ${await page.locator(STOP_COUNT).innerText()}`
  await expect.poll(async () => (await told(page)).slice(heard)).toEqual([secondSaid])
  await expect(page.locator(REGION)).toHaveText(secondSaid)

  // The run goes on: said as it is with no stop, and nothing came between.
  await play(page)
  await expect.poll(async () => (await told(page)).slice(heard)[1]).toBe(PLAYING)

  // A plain diagram in the simple UI: the data flow pauses at a breakpoint, and the region says where.
  await page.goto(`/?${PLAIN}&shell=lean`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await watchRegion(page)
  await breakpointOn(page, 'Analytics')
  heard = (await told(page)).length
  await play(page)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)).toBe(true)
  await page.waitForFunction(() => !window.__app.sim.useSim.getState().playing, null, { timeout: 75_000 })
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at Analytics: .+\.$/)
  const flow = await page.locator(STOP_WORDS).innerText()
  await expect(page.locator(REGION)).toHaveText(flow)
  const ofTheFlow = (await told(page)).slice(heard)
  expect(ofTheFlow.filter((sentence) => sentence === flow)).toHaveLength(1)
  expect(ofTheFlow).not.toContain(FLOW_PAUSED)

  // The classic UI, in a browser that kept nothing: the stop is a message, and the region says the pause alone.
  await page.evaluate((key) => window.localStorage.removeItem(key), KEY)
  await page.goto(`/?${OBSERVE}`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toHaveCount(0)
  await runIsReady(page)
  await watchRegion(page)
  await breakpointOn(page, 'Review agent')
  heard = (await told(page)).length
  await toNextStop(page, () => play(page))
  await expect(page.locator(POPUP, { hasText: first }).first()).toBeVisible()
  await expect(page.locator(REGION)).toHaveText(PAUSED)
  expect((await told(page)).slice(heard)).toEqual([PLAYING, PAUSED])
  // The jump from that pause tells the region nothing: the next sentence that it is told is of the run that goes on.
  await toNextStop(page, () => jump(page))
  await expect(page.locator(POPUP, { hasText: second }).first()).toBeVisible()
  await play(page)
  await expect.poll(async () => (await told(page)).slice(heard)).toEqual([PLAYING, PAUSED, PLAYING])

  expect(errors).toEqual([])
})

test('at a breakpoint the chip of the simple UI says which stop it is and how many there are, before the hint; the next stop after the jump says the next number, up to the last; Play at the start of a run stops first where work already stands, at stop 1; on a plain diagram the chip has no count', async ({ page }) => {
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  await breakpointOn(page, 'Review agent')

  // Play to the breakpoint: the sentence of the stop, then the count, in sight at this width, then the hint; the region is told the first two.
  await toNextStop(page, () => play(page))
  const sentence = await page.locator(STOP_WORDS).innerText()
  expect(sentence).toMatch(/^Paused at Review agent: .+\.$/)
  await expect(page.locator(STOP_COUNT)).toBeVisible()
  const [which, stops] = await counted(page)
  expect(which).toBe(1)
  expect(stops).toBeGreaterThan(1)
  const count = await page.locator(STOP_COUNT).innerText()
  const hint = await page.locator(STOP_HINT).innerText()
  expect(hint).toMatch(/\S/)
  await expect(page.locator(`${CHIP} .lean-chip__says`)).toHaveText(`${sentence} ${count} ${hint}`)
  await expect(page.locator(REGION)).toHaveText(`${sentence} ${count}`)
  expect((await told(page)).join(' ')).not.toContain(hint)

  // The jump, stop after stop: the next number of the same total, up to the last.
  for (let next = 2; next <= stops; next++) {
    await toNextStop(page, () => jump(page))
    expect(await counted(page)).toEqual([next, stops])
  }
  // No stop is ahead: the jump is refused, and the chip is as it was.
  const last = await page.locator(STOP_WORDS).innerText()
  const stood = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  await jump(page)
  await viewAtRest(page)
  expect(await page.evaluate(() => window.__app.factory.useRun.getState().time as number)).toBe(stood)
  await expect(page.locator(STOP_WORDS)).toHaveText(last)
  expect(await counted(page)).toEqual([stops, stops])

  // Work is at "CI pipeline" as this run begins: Play stops there first, at the run's first moment, which is stop 1; the jump goes to stop 2, and Play goes on from there.
  await opened(page, OBSERVE, true)
  await breakpointOn(page, 'CI pipeline')
  await play(page)
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at CI pipeline: .+\.$/)
  await viewAtRest(page)
  expect(await page.evaluate(() => window.__app.factory.useRun.getState().time as number)).toBe(0)
  const [atStart, ofPipeline] = await counted(page)
  expect(atStart).toBe(1)
  await toNextStop(page, () => jump(page))
  expect(await counted(page)).toEqual([2, ofPipeline])
  const second = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  expect(second).toBeGreaterThan(0)
  await play(page)
  await page.waitForFunction((was) => (window.__app.factory.useRun.getState().time as number) > was, second, { timeout: 75_000 })

  // A plain diagram: the sentence of the flow and "Continue"; a data flow keeps no record, and the chip has no count.
  await opened(page, PLAIN, false)
  await breakpointOn(page, 'Analytics')
  await play(page)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)).toBe(true)
  await page.waitForFunction(() => !window.__app.sim.useSim.getState().playing, null, { timeout: 75_000 })
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at Analytics: .+\.$/)
  await expect(page.locator(STOP_COUNT)).toHaveCount(0)
  await expect(page.locator(`${CHIP} .lean-chip__says`)).toHaveText(await page.locator(STOP_WORDS).innerText())

  expect(errors).toEqual([])
})
