import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'
import { lessMotionHoldsPlay } from '../src/factory/words/nothingPlays.ts'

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
/** The message that the line of the simple UI says. */
const SAID = `${PLACE} [data-testid="lean-said"] .lean-said__words`
/** What Play says where less motion is asked and a breakpoint is set, up to the key of the jump, and that key in its brackets. */
const PLAY_NAMES_THE_JUMP = lessMotionHoldsPlay({ key: undefined }).slice(0, -1)
const KEY_IN_BRACKETS = /\(([^)]+)\)\.$/
const PLAYING = 'Scenario playing'
const PAUSED = 'Scenario paused'
const FLOW_PAUSED = 'Data flow paused'
/** The command that puts a run back at the breakpoint that it left, and the rows of the list of commands. */
const BACK = 'debug.backToBreakpoint'
const STEP_BACK = 'run.stepBack'
/** The jump to the next breakpoint, "Play" of a run, and the command that puts a run back at its start. */
const TO_BREAKPOINT = 'debug.toBreakpoint'
const PLAY = 'run.toggle'
const TO_START = 'run.restart'
const ROWS_OF_COMMANDS = '.palette__rows [role="option"]'
/** "More" at the end of the place line, and the list that it opens. */
const MORE_BUTTON = `${PLACE} [data-testid="lean-more"] button`
const LIST = '.k-menu'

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
/** Where the playhead stands, and whether the run plays. */
const time = (page: Page): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().time as number)
const plays = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)
/** A command as the page's own registry has it: its title, and its first key. */
const registered = (page: Page, id: string): Promise<{ title: string; key: string }> =>
  page.evaluate((command) => {
    const { title, keys } = (window.__app.allCommands() as Array<{ id: string; title: string; keys?: string[] }>).find((one) => one.id === command)!
    return { title, key: keys?.[0] ?? '' }
  }, id)
/** Steps back by the key of the step back, each step once the playhead stands earlier than it stood. */
async function stepsBack(page: Page, steps: number): Promise<void> {
  const { key } = await registered(page, STEP_BACK)
  for (let step = 0; step < steps; step++) {
    const was = await time(page)
    await page.keyboard.press(key)
    await page.waitForFunction((from) => (window.__app.factory.useRun.getState().time as number) < from, was)
  }
  await viewAtRest(page)
}
/** A press as a hand makes it: the pointer travels to the middle of the control. */
async function press(page: Page, on: Locator): Promise<void> {
  const { x, y, width, height } = (await on.boundingBox())!
  await page.mouse.move(x + width / 2 - 20, y + height / 2 + 14, { steps: 2 })
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 3 })
  await page.mouse.down()
  await page.mouse.up()
}
async function closeList(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
}
/** The diagram that the stage shows: the one inside a shape, or null for the drawing's own. */
const onStage = (page: Page): Promise<string | null> => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId as string | null | undefined) ?? null)
/** The list of commands by its key, with these words typed: its first row. */
async function firstRowFor(page: Page, words: string) {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.locator(ROWS_OF_COMMANDS).first()).toBeVisible()
  await page.keyboard.type(words)
  return page.locator(ROWS_OF_COMMANDS).first()
}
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

test('after two steps back from a breakpoint the list of commands goes back to it: the stop is said again and the run stands where it stood; at the stop the command is grey and says why', async ({ page }) => {
  // The advanced UI, in a browser that kept nothing.
  const errors = await openApp(page, OBSERVE)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toHaveCount(0)
  await runIsReady(page)
  await watchRegion(page)
  await breakpointOn(page, 'Review agent')
  const { title } = await registered(page, BACK)

  // The run plays to the stop: what the message says and where the playhead stands are the page's.
  await toNextStop(page, () => play(page))
  const message = page.locator(POPUP, { hasText: /Paused at Review agent: / })
  await expect(message).toHaveCount(1)
  const said = await message.innerText()
  const stood = await time(page)

  // At the stop the command leads the list for its title, grey, and says why in one sentence.
  let first = await firstRowFor(page, title)
  await expect(first).toHaveAttribute('data-command', BACK)
  await expect(first).toHaveAttribute('aria-disabled', 'true')
  await expect(first.locator('.palette__hint')).toHaveAttribute('title', /^[A-Z][^.!?]+$/)
  await page.keyboard.press('Escape')
  await expect(page.locator(ROWS_OF_COMMANDS)).toHaveCount(0)

  // Two steps back: the run has left the stop, and its message has gone.
  await stepsBack(page, 2)
  expect(await time(page)).toBeLessThan(stood)
  await expect(message).toHaveCount(0)

  // The list again: the row can run; Enter: the same sentence again, the playhead where it stood, and the run does not play.
  first = await firstRowFor(page, title)
  await expect(first).toHaveAttribute('data-command', BACK)
  await expect(first).not.toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect(page.locator(ROWS_OF_COMMANDS)).toHaveCount(0)
  await expect(message).toHaveCount(1)
  expect(await message.innerText()).toBe(said)
  await viewAtRest(page)
  expect(await time(page)).toBe(stood)
  expect(await plays(page)).toBe(false)

  expect(errors).toEqual([])
})

test('after two steps back the row Back to the breakpoint, in the small list of breakpoints of More, puts the run back at the stop: the chip says what it said; from inside another shape it brings the diagram of the stop back; at the stop the small list has no such row', async ({ page }) => {
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  await breakpointOn(page, 'Review agent')

  // The run plays to the first stop and jumps to the second: the chip is read whole, and where the playhead stands.
  await toNextStop(page, () => play(page))
  await toNextStop(page, () => jump(page))
  const says = page.locator(`${CHIP} .lean-chip__says`)
  await expect(says).toHaveText(/^Paused at Review agent: /)
  // Every part of it, also one that gives way at this width: the text of the page, not what is in sight.
  const said = (await says.textContent())!
  const stood = await time(page)
  const diagram = await onStage(page)

  // At the stop the small list of breakpoints has no such row.
  await expect(await breakpointRow(page, BACK)).toHaveCount(0)
  await closeList(page)

  // Two steps back: the row is there, in the small list; a press, and the chip says to the letter what it said.
  await stepsBack(page, 2)
  await expect(page.locator(CHIP)).toHaveCount(0)
  let row = await breakpointRow(page, BACK)
  await expect(row).toHaveCount(1)
  await press(page, row)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(says).toHaveText(said)
  await viewAtRest(page)
  expect(await time(page)).toBe(stood)
  expect(await plays(page)).toBe(false)
  await expect(await breakpointRow(page, BACK)).toHaveCount(0)
  await closeList(page)

  // At that stop the stage goes into the diagram inside a shape that has one, by the key that opens it: the row is there, and a press brings the diagram of the stop back.
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const shapes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; explodesTo?: string | null }>
    useUI.getState().select({ nodeIds: [shapes.find((one) => one.explodesTo)!.id], edgeIds: [] })
  })
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => onStage(page)).not.toBe(diagram)
  await viewAtRest(page)
  row = await breakpointRow(page, BACK)
  await expect(row).toHaveCount(1)
  await press(page, row)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect.poll(() => onStage(page)).toBe(diagram)
  await viewAtRest(page)
  await expect(says).toHaveText(said)
  expect(await time(page)).toBe(stood)

  expect(errors).toEqual([])
})

/** The jump to the next breakpoint and the clearing of all, and the two commands of the watch window. */
const TO_NEXT = 'debug.toBreakpoint'
const CLEAR_ALL = 'debug.breakpoints.clearAll'
const WATCH = ['debug.watch', 'debug.watchAway']
/** Whether the page's own registry says that the command can run now. */
const canRun = (page: Page, id: string): Promise<boolean> =>
  page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; enabled?: () => boolean }>).find((one) => one.id === command)!.enabled?.() ?? true, id)
/** The five commands of a breakpoint and of a stop, in the order of their small list. */
const OF_A_BREAKPOINT = [TO_NEXT, CLEAR_ALL, ...WATCH, BACK]
/** The row of "More" that opens the small list of breakpoints: it wears the commands of the rows inside it and is found by them, not by its word. */
const opensSmallList = (page: Page) => page.locator(OF_A_BREAKPOINT.map((id) => `${LIST} .k-menu__item[aria-haspopup="menu"][data-menu-command~="${id}"]`).join(', '))
/** The small list, once a press opened it: the second of the two lists that stand. */
const smallList = (page: Page) => page.locator(LIST).nth(1)
/** The rows of an open list in their order, of "More" itself unless another is named: each by its words and by what its key cap says. */
const rowsOpen = (page: Page, list: Locator = page.locator(LIST).first()): Promise<Array<{ words: string; key: string }>> =>
  list.locator('.k-menu__item').evaluateAll((rows) => rows.map((row) => ({ words: row.querySelector('.k-menu__label')?.textContent ?? '', key: row.querySelector('.k-menu__kbd')?.textContent ?? '' })))
/**
 * A list has ended opening and stands at its whole size. While it opens, its box and the boxes of its rows are scaled, and
 * a list that opens beside one of its rows is put beside the scaled box of that row, a few pixels from where it will stand.
 */
const standsWhole = (list: Locator) => list.evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
/**
 * One press on "More" and, where it has the row of breakpoints, one on that row once "More" has opened, as a hand presses it: its
 * small list has opened and stands. The row of the open lists that runs this command, and none where neither list holds it.
 */
async function breakpointRow(page: Page, id: string): Promise<Locator> {
  await expect(page.locator(LIST)).toHaveCount(0)
  await press(page, page.locator(MORE_BUTTON))
  await expect(page.locator(LIST).first()).toBeVisible()
  if ((await opensSmallList(page).count()) > 0) {
    await standsWhole(page.locator(LIST).first())
    await press(page, opensSmallList(page))
    await expect(smallList(page)).toBeVisible()
    await standsWhole(smallList(page))
  }
  return page.locator(`${LIST} .k-menu__item[data-menu-command="${id}"]`)
}

test('in Observe the small list of breakpoints of More holds the jump and the clearing of all once a breakpoint is set, each under the title of its command with its key; a press on the jump stands the run at the next stop; after the clearing the one row puts the breakpoints back; with none set More has no such list', async ({ page }) => {
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  const title = async (id: string) => (await registered(page, id)).title
  const toJump = await title(TO_NEXT)
  const toClear = await title(CLEAR_ALL)
  /** The small list begins with the two rows, the clearing directly under the jump, each with a key that is no function key. */
  const holdsBoth = async () => {
    const jump = await breakpointRow(page, TO_NEXT)
    await expect(jump).toHaveCount(1)
    const rows = (await rowsOpen(page, smallList(page))).slice(0, 2)
    expect(rows.map((row) => row.words)).toEqual([toJump, toClear])
    for (const { words: row, key } of rows) expect(key, row).toMatch(/^(?!.*F\d).+$/)
    return jump
  }

  // No breakpoint: "More" has no row that opens such a list, and no row of the two.
  await expect(await breakpointRow(page, TO_NEXT)).toHaveCount(0)
  await expect(opensSmallList(page)).toHaveCount(0)
  expect((await rowsOpen(page)).map((row) => row.words)).not.toContain(toClear)
  await closeList(page)

  // One set: both rows. The run plays to its first stop; there a press on the jump stands it at the next one without playing, and the chip says so.
  await breakpointOn(page, 'Review agent')
  await holdsBoth()
  await closeList(page)
  await toNextStop(page, () => play(page))
  const jump = await holdsBoth()
  await toNextStop(page, () => press(page, jump))
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(`${CHIP} .lean-chip__says`)).toHaveText(/^Paused at Review agent: /)
  expect(await plays(page)).toBe(false)

  // The clearing: no breakpoint stands, and the command says under another title what its next press does.
  const clear = await breakpointRow(page, CLEAR_ALL)
  await expect(clear).toHaveCount(1)
  await press(page, clear)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect.poll(() => canRun(page, TO_NEXT)).toBe(false)
  await expect.poll(() => title(CLEAR_ALL)).not.toBe(toClear)
  const toPutBack = await title(CLEAR_ALL)

  // The jump has nothing to go to and its row is gone; the one row puts the breakpoint back, and the two rows stand again.
  const putBack = await breakpointRow(page, CLEAR_ALL)
  await expect(putBack).toHaveCount(1)
  const words = (await rowsOpen(page, smallList(page))).map((row) => row.words)
  expect([words.includes(toJump), words.includes(toClear), words.includes(toPutBack)]).toEqual([false, false, true])
  await press(page, putBack)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect.poll(() => canRun(page, TO_NEXT)).toBe(true)
  await expect.poll(() => title(CLEAR_ALL)).toBe(toClear)
  await holdsBoth()
  await closeList(page)

  expect(errors).toEqual([])
})

test('with less motion asked of the system the chip of a stop in Observe offers the jump to the next breakpoint: a press lands on the next stop and says the next number; with the setting given back the button is Continue again and plays on; as Observe opens the key of Play says that the jump is a way on, with the key of the jump, and that key lands on the first stop', async ({ page }) => {
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await breakpointOn(page, 'Review agent')

  // Observe opens with the run at its end. The key of Play, once: nothing plays, the run stands where it stood,
  // and the line says one message: the ways on, the jump to the next breakpoint last, with its key in brackets.
  const end = await time(page)
  await play(page)
  const said = page.locator(SAID)
  await expect(said).toContainText(PLAY_NAMES_THE_JUMP)
  const message = ((await said.textContent()) ?? '').trim()
  const key = KEY_IN_BRACKETS.exec(message)?.[1] ?? ''
  expect(key).not.toBe('')
  expect(message).toBe(lessMotionHoldsPlay({ key }))
  expect(await plays(page)).toBe(false)
  expect(await time(page)).toBe(end)

  // The key that the message names, pressed as it is written there: the run stands at its first stop, earlier,
  // playing nothing, and the chip says the first of its count once the line has room for it.
  await toNextStop(page, () => pressChord(page, key, 'windows'))
  expect(await time(page)).toBeLessThan(end)
  expect(await plays(page)).toBe(false)
  await expect.poll(async () => (await counted(page))[0], { timeout: 30_000 }).toBe(1)

  // Back to the start by its key: from there too the jump by its key lands on the first stop.
  await page.keyboard.press((await registered(page, TO_START)).key)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().time === 0)
  await toNextStop(page, () => jump(page))
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at Review agent: .+\.$/)
  const [which, stops] = await counted(page)
  expect(stops).toBeGreaterThan(which)

  // The chip's one button is the jump, named by the title that the page's list of commands has for it.
  const { title } = await registered(page, TO_BREAKPOINT)
  const button = page.locator(`${CHIP} button`)
  await expect(button).toHaveCount(1)
  await expect(button).toHaveAttribute('data-command', TO_BREAKPOINT)
  await expect(button).toHaveAccessibleName(title)

  // A press of the pointer: the run stands at a later moment, at the next stop of the same total.
  const from = await time(page)
  await toNextStop(page, () => press(page, button))
  expect(await time(page)).toBeGreaterThan(from)
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at Review agent: .+\.$/)
  expect(await counted(page)).toEqual([which + 1, stops])

  // The setting given back and nothing else touched: the one button is "Play" by itself, and a press plays on.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(button).toHaveAttribute('data-command', PLAY)
  await expect(button).toHaveCount(1)
  await expect(button).not.toHaveAccessibleName(title)
  await press(page, button)
  await expect.poll(() => plays(page)).toBe(true)

  expect(errors).toEqual([])
})

/** What the page reports of the stop to an agent that reads the view; undefined with no stop. */
const reportedStop = (page: Page): Promise<{ words: string; rows: string[] } | undefined> => page.evaluate(() => window.__app.remote.currentViewState().stop as { words: string; rows: string[] } | undefined)
/** The rows of the watch window, in their order. */
const WATCH_ROWS = '.watch-window .watch-group__row'

/** Sets or clears the breakpoint of the shape of this name by its key, and lets the shape go. */
async function turnBreakpoint(page: Page, name: string): Promise<void> {
  const pick = (label: string | null) =>
    page.evaluate((called) => {
      const { useDoc, useUI } = window.__app
      const shapes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
      useUI.getState().select({ nodeIds: called === null ? [] : [shapes.find((one) => one.label === called)!.id], edgeIds: [] })
    }, label)
  await pick(name)
  await page.keyboard.press('Alt+p')
  await pick(null)
}

test('at a breakpoint the page reports the stop that its line says, with the same count and the rows of the watch window; once the run goes on it reports none; on a plain diagram it reports the sentence of the data flow alone', async ({ page }) => {
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  expect(await reportedStop(page)).toBeUndefined()
  await breakpointOn(page, 'Review agent')
  await toNextStop(page, () => play(page))

  // At the stop: the words of the chip and its count, and the rows of the watch window once it is asked for.
  const chipSays = async (): Promise<string> => `${await page.locator(STOP_WORDS).innerText()} ${await page.locator(STOP_COUNT).innerText()}`
  expect((await reportedStop(page))?.words).toBe(await chipSays())
  await page.evaluate((id) => window.__app.runCommand(id), WATCH[0])
  await expect(page.locator(WATCH_ROWS).first()).toBeVisible()
  const rows = await page.locator(WATCH_ROWS).allInnerTexts()
  expect(rows.length).toBeGreaterThan(2)
  expect((await reportedStop(page))?.rows).toEqual(rows)

  // After the jump: the count of the chip, and the rows of the window as it follows the stop.
  await toNextStop(page, () => jump(page))
  const [which, stops] = await counted(page)
  expect(which).toBe(2)
  const second = await reportedStop(page)
  expect(second?.words).toBe(await chipSays())
  expect(second?.words.endsWith(` Breakpoint 2 of ${stops}.`)).toBe(true)
  expect(second?.rows).toEqual(await page.locator(WATCH_ROWS).allInnerTexts())

  // The breakpoint cleared at the stop: none, though the run stands there; set again: the same stop.
  await turnBreakpoint(page, 'Review agent')
  await expect.poll(() => reportedStop(page)).toBeUndefined()
  expect(await plays(page)).toBe(false)
  await turnBreakpoint(page, 'Review agent')
  await expect.poll(async () => (await reportedStop(page))?.words).toBe(second?.words)

  // Once the run goes on: none.
  await play(page)
  await expect.poll(async () => (await plays(page)) && (await reportedStop(page)) === undefined).toBe(true)

  // A plain diagram: the sentence of the data flow, and no row.
  await opened(page, PLAIN, false)
  await breakpointOn(page, 'Analytics')
  await play(page)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)).toBe(true)
  await page.waitForFunction(() => !window.__app.sim.useSim.getState().playing, null, { timeout: 75_000 })
  await expect(page.locator(STOP_WORDS)).toHaveText(/^Paused at Analytics: .+\.$/)
  expect(await reportedStop(page)).toMatchObject({ words: await page.locator(STOP_WORDS).innerText(), rows: [] })

  expect(errors).toEqual([])
})

const BUILD = 'sample=ai-software-factory&view=build&mode=2d'
/** A shape on the path of the scenario that Build and Story of that drawing play: work arrives at it in both. */
const ON_THE_PATH = 'Orchestrator'
const TO_STORY = 'factory.view.story'
const WATCH_WINDOW = '.watch-window'
/** The panel under the drawing of the open place, and the row that keeps it, which is there only while that panel stands. */
const PANEL_UNDER = 'factory.dock'
const KEEPS_PANEL = 'view.shell.keepUnder'
const titleOf = async (page: Page, id: string) => (await registered(page, id)).title
/** The words of the rows of the small list that stands, in their order. */
const inSmallList = async (page: Page) => (await rowsOpen(page, smallList(page))).map((row) => row.words)

test('in Build and in Story More holds one row that opens the small list of breakpoints, as in Observe: the jump and the clearing of all once a breakpoint is set, and at a stop Watch this stop, whose press brings the watch window; with none set and no stop More has no such row, and it has as many hairlines with the row as without', async ({ page }) => {
  const errors = await openApp(page, `${BUILD}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await watchRegion(page)
  const toJump = await titleOf(page, TO_NEXT)
  const toClear = await titleOf(page, CLEAR_ALL)
  /** The rows of "More" itself and its hairlines, counted. */
  const counted = async () => ({ rows: (await rowsOpen(page)).length, hairlines: await page.locator(LIST).first().locator('.k-menu__sep').count() })

  // No breakpoint and no stop: "More" of Build has no row of the five commands and none that opens their list.
  await expect(await breakpointRow(page, TO_NEXT)).toHaveCount(0)
  for (const id of OF_A_BREAKPOINT) await expect(page.locator(`${LIST} .k-menu__item[data-menu-command~="${id}"]`), id).toHaveCount(0)
  const without = await counted()
  await closeList(page)

  // One set: one row more and no hairline more; its small list is the jump and the clearing, each with a key that is no function key.
  await breakpointOn(page, ON_THE_PATH)
  await expect(await breakpointRow(page, TO_NEXT)).toHaveCount(1)
  expect(await counted()).toEqual({ rows: without.rows + 1, hairlines: without.hairlines })
  const set = await rowsOpen(page, smallList(page))
  expect(set.map((row) => row.words)).toEqual([toJump, toClear])
  for (const { words, key } of set) expect(key, words).toMatch(/^(?!.*F\d).+$/)
  await closeList(page)

  // Play by its key: the run stands at the breakpoint and the chip says so. The small list now ends in the row of the watch window.
  await toNextStop(page, () => play(page))
  await expect(page.locator(CHIP)).toBeVisible()
  const watch = await breakpointRow(page, WATCH[0])
  await expect(watch).toHaveCount(1)
  expect(await inSmallList(page)).toEqual([toJump, toClear, await titleOf(page, WATCH[0])])

  // A press on it: the lists close and the watch window stands; the small list then holds the row that puts it away in that row's place.
  await press(page, watch)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(WATCH_WINDOW)).toBeVisible()
  await expect(await breakpointRow(page, WATCH[1])).toHaveCount(1)
  expect(await inSmallList(page)).toEqual([toJump, toClear, await titleOf(page, WATCH[1])])
  await closeList(page)

  // Story, by its key, in the same page: the breakpoint stands. From the start of the run Play stands it at the breakpoint again.
  await page.keyboard.press((await registered(page, TO_STORY)).key)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().factoryView as string)).toBe('story')
  await viewAtRest(page)
  await page.keyboard.press((await registered(page, TO_START)).key)
  await expect.poll(() => time(page)).toBe(0)
  await toNextStop(page, () => play(page))
  await expect(page.locator(CHIP)).toBeVisible()

  // "More" of Story holds the same small list in the same order: the jump, the clearing, then the one row of the watch window that can run.
  await expect(await breakpointRow(page, TO_NEXT)).toHaveCount(1)
  const inOrder = await Promise.all(OF_A_BREAKPOINT.map((id) => titleOf(page, id)))
  const inStory = await inSmallList(page)
  expect(inStory).toEqual(inOrder.filter((words) => inStory.includes(words)))
  expect(inStory.slice(0, 2)).toEqual([toJump, toClear])
  expect(inStory.filter((words) => words === inOrder[2] || words === inOrder[3])).toHaveLength(1)
  await closeList(page)

  expect(errors).toEqual([])
})

test('at 1024 x 640, at a stop in Observe with the record standing, More and its small list of breakpoints stand inside the window as they open, with every row of the small list and the last row of More in sight', async ({ page }) => {
  const WINDOW = { width: 1024, height: 640 }
  await page.setViewportSize(WINDOW)
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await runIsReady(page)
  await watchRegion(page)
  type Box = { x: number; y: number; width: number; height: number }
  const boxOf = async (on: Locator): Promise<Box> => (await on.boundingBox())!
  /** Whether a box lies whole inside another. */
  const within = (inner: Box, outer: Box): boolean => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5
  const WHOLE_WINDOW: Box = { x: 0, y: 0, ...WINDOW }

  // The record under the drawing, by its row of "More": from then on the row that keeps it is in the list.
  await press(page, page.locator(MORE_BUTTON))
  await press(page, page.locator(`${LIST} .k-menu__item[data-menu-command="${PANEL_UNDER}"]`))
  await expect(page.locator(LIST)).toHaveCount(0)
  await viewAtRest(page)

  await breakpointOn(page, 'Review agent')
  await toNextStop(page, () => play(page))
  await expect(page.locator(CHIP)).toBeVisible()

  // "More" and, after the press on its row of breakpoints, the small list: no scroll is made.
  await expect(await breakpointRow(page, TO_NEXT)).toHaveCount(1)
  const more = page.locator(LIST).first()
  await expect(more.locator(`.k-menu__item[data-menu-command="${KEEPS_PANEL}"]`)).toHaveCount(1)
  const [moreBox, smallBox] = [await boxOf(more), await boxOf(smallList(page))]
  expect([within(moreBox, WHOLE_WINDOW), within(smallBox, WHOLE_WINDOW)]).toEqual([true, true])

  // Every row of the small list lies whole inside its list: the jump, the clearing of all, Watch this stop.
  expect(await inSmallList(page)).toEqual([await titleOf(page, TO_NEXT), await titleOf(page, CLEAR_ALL), await titleOf(page, WATCH[0])])
  for (const row of await smallList(page).locator('.k-menu__item').all()) expect(within(await boxOf(row), smallBox), await row.innerText()).toBe(true)

  // The row of breakpoints is the last before the hairline of the last rows, in sight, and so is the last row of the list.
  const beforeLast = more.locator('.k-menu__scroll .k-menu__item').last()
  await expect(beforeLast).toHaveAttribute('aria-haspopup', 'menu')
  expect(await beforeLast.getAttribute('data-menu-command')).toContain(TO_NEXT)
  expect([within(await boxOf(beforeLast), moreBox), within(await boxOf(more.locator('.k-menu__item').last()), moreBox)]).toEqual([true, true])
  await closeList(page)

  expect(errors).toEqual([])
})
