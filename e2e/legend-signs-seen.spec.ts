import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chordOf, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * The legend lists a sign for waiting work only once one has been on the board in this run. Before, it listed
 * signs that were not on the board: work that waits (blocked), the shape that holds work up, and the small
 * arrow of what a wait is for, in the simple UI and in the classic one alike, which made a person look for
 * signs that were not there. By real keys and a real pointer at 1280 by 720, in the classic UI and in the
 * simple one: what the legend lists is held against what the stage says of the signs on it, and every wait is for
 * a thing the page shows.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const THREE = ['waits (blocked)', 'holds work up (blocking)', 'waits for']
/** The three as the block's short form names them, where the stage leaves the legend no room for the whole block. */
const SHORT = ['waits', 'holds work up', 'waits for']
/** The switch between the classic UI and the simple one, in the status bar. */
const SWITCH = 'button.chrome-status__shell'

/**
 * The legend's room goes with how the drawing is fitted to the stage, not with the window's height alone. In a
 * window 750 px high the reference in Simulate leaves the legend no room for the line of the signs over the
 * sentence's two rows; in one 775 px high it leaves that line one row.
 */
const NO_ROOM_FOR_THE_SIGNS = { width: 1280, height: 750 }
const ONE_ROW_FOR_THE_SIGNS = { width: 1280, height: 775 }

const legend = (page: Page) => page.getByTestId('legend')
/** The signs for waiting work that the legend's line lists, as it says them. */
const listed = (page: Page) => page.locator('[data-testid="legend-signs"] [data-sign]')
/** The eye that turns the signs off and on, where it is in sight (the block lays its other drawing out unseen, with an eye of its own). */
const eye = (page: Page) => page.locator('[data-testid="legend"] button[data-eye]:visible')
/** Whether the stage shows a sign for waiting work at this moment. */
const signOnStage = (page: Page) => page.evaluate(() => window.__app.factory.stage.stageWaits().any as boolean)

const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )

/** What the page said in red of a part that fell: the legend must never be one. */
function fallen(page: Page): string[] {
  const said: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /crashed|Maximum update depth/.test(message.text())) said.push(message.text().split('\n')[0])
  })
  return said
}

/** A real press on the switch: the simple interface. */
async function toSimple(page: Page): Promise<void> {
  const box = (await page.locator(SWITCH).boundingBox())!
  await page.mouse.move(box.x + box.width / 2 - 60, box.y - 40, { steps: 4 })
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
}

/** Opens the example in Observe, in the interface asked for. */
async function open(page: Page, shell: 'classic' | 'simple', sample: string): Promise<string[]> {
  const errors = await openApp(page, `sample=${sample}&mode=2d&view=observe`)
  if (shell === 'simple') await toSimple(page)
  await runIsReady(page)
  await expect(legend(page)).toBeVisible()
  return errors
}

for (const shell of ['classic', 'simple'] as const) {
  test(`in the ${shell} UI, on a drawing where nothing waits the legend names no sign for waiting work and has no eye; "at work" comes with the first ring, and the card grows upward alone`, async ({ page }) => {
    const said = fallen(page)
    const errors = await open(page, shell, 'tiny')
    // The run rests at its end: no sign is on the stage, and the legend names none.
    expect(await signOnStage(page)).toBe(false)
    await expect(page.getByTestId('legend-waits')).toHaveCount(0)
    await expect(eye(page)).toHaveCount(0)
    for (const sign of THREE) await expect(legend(page)).not.toContainText(sign)
    await expect(legend(page)).not.toContainText('at work')
    const before = (await legend(page).boundingBox())!

    // Space plays the run from its start: a shape works, wears its ring, and the legend says what the ring means.
    await page.keyboard.press(PLAY_KEY)
    await expect(page.getByTestId('legend-work')).toHaveText('at work')
    await expect(listed(page)).toHaveCount(0)
    await expect(eye(page)).toHaveCount(0)
    for (const sign of THREE) await expect(legend(page)).not.toContainText(sign)
    // The card stands on its lower edge and is as wide as it was: the row lifted its upper edge and nothing else.
    const after = (await legend(page).boundingBox())!
    expect(after.height).toBeGreaterThan(before.height)
    expect(Math.abs(after.y + after.height - (before.y + before.height))).toBeLessThan(0.6)
    expect(Math.abs(after.x - before.x)).toBeLessThan(0.6)
    expect(Math.abs(after.width - before.width)).toBeLessThan(0.6)
    expect(await signOnStage(page)).toBe(false)
    expect(said).toEqual([])
    expect(errors).toEqual([])
  })

  test(`in the ${shell} UI a sign is listed from its first time on the stage, with the eye, and stays listed when it has gone; turned off, the line names all three and keeps the eye`, async ({ page }) => {
    const said = fallen(page)
    const errors = await open(page, shell, 'agent-platform-2027')
    // At the end of the run nothing waits: no sign on the stage, none in the legend, no eye.
    expect(await signOnStage(page)).toBe(false)
    await expect(page.getByTestId('legend-waits')).toHaveCount(0)
    await expect(eye(page)).toHaveCount(0)

    // Space plays it from the start: the legend lists a sign once the stage shows one, and only then.
    await page.keyboard.press(PLAY_KEY)
    await expect(listed(page).first()).toBeVisible({ timeout: 60_000 })
    await page.keyboard.press(PLAY_KEY)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === false)
    // The run rests: the legend lists as many signs as the stage has shown in it (it asks the stage four times a second).
    const shown = await page.evaluate(() => (window.__app.factory.stage.stageWaits().seen as string[]).filter((one) => one !== 'work').length)
    expect(shown).toBeGreaterThan(0)
    await expect(listed(page)).toHaveCount(shown)
    const seen = await listed(page).allTextContents()
    for (const sign of seen) expect([...THREE, ...SHORT]).toContain(sign)
    await expect(eye(page)).toHaveAttribute('aria-label', 'Hide the signs for waiting work')
    await expect(page.getByTestId('legend-work')).toHaveText('at work')

    // Back to the start, where nothing waits: no sign is on the stage, and the legend keeps what it listed.
    await page.keyboard.press('Shift+P')
    await page.waitForFunction(() => window.__app.factory.useRun.getState().time === 0 && !window.__app.factory.stage.stageWaits().any)
    await expect(listed(page)).toHaveText(seen)
    await expect(eye(page)).toHaveCount(1)

    // The eye turns the signs off: the line names all three, dimmed, and the eye that turns them on again stays.
    await eye(page).click()
    await expect(eye(page)).toHaveAttribute('aria-label', 'Show the signs for waiting work')
    await expect(listed(page)).toHaveCount(3)
    expect([THREE, SHORT]).toContainEqual(await listed(page).allTextContents())
    expect(await page.evaluate(() => window.__app.useUI.getState().waits)).toBe(false)
    // And on again: the signs that have been on the stage in this run, as before.
    await eye(page).click()
    await expect(eye(page)).toHaveAttribute('aria-label', 'Hide the signs for waiting work')
    await expect(listed(page)).toHaveText(seen)
    expect(said).toEqual([])
    expect(errors).toEqual([])
  })
}

/** A view's own key opens it: waits until the view is the open one. */
async function goTo(page: Page, key: 'Shift+1' | 'Shift+4', view: 'build' | 'observe'): Promise<void> {
  await page.keyboard.press(key)
  await page.waitForFunction((open) => window.__app.useUI.getState().factoryView === open, view)
}

test('in the classic UI, after a visit to Observe where a sign stood, the legend in Build names no sign that is not on Build’s board; back in Observe it names what it named', async ({ page }) => {
  const said = fallen(page)
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
  // Shift+4 opens Observe with the story's run at its end, where work waits: the sign stands, and the legend names it.
  await goTo(page, 'Shift+4', 'observe')
  await runIsReady(page)
  await expect(listed(page).first()).toBeVisible()
  expect(await signOnStage(page)).toBe(true)
  const seen = await listed(page).allTextContents()

  // Back to the start, where nothing waits, and Shift+1 for Build: no sign stands on its board, so its legend names none and has no eye.
  await page.keyboard.press('Shift+P')
  await page.waitForFunction(() => window.__app.factory.useRun.getState().time === 0 && !window.__app.factory.stage.stageWaits().any)
  await goTo(page, 'Shift+1', 'build')
  expect(await signOnStage(page)).toBe(false)
  await expect(listed(page)).toHaveCount(0)
  await expect(eye(page)).toHaveCount(0)
  for (const sign of THREE) await expect(legend(page)).not.toContainText(sign)

  // Shift+4 opens Observe again, at the start still: no sign stands there, and its legend names what its board showed.
  await goTo(page, 'Shift+4', 'observe')
  expect(await signOnStage(page)).toBe(false)
  await expect(listed(page)).toHaveText(seen)
  await expect(eye(page)).toHaveCount(1)
  expect(said).toEqual([])
  expect(errors).toEqual([])
})

/** The diagram inside a shape that is open; null on the main diagram. */
const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)
/** The signs for waiting work that the stage has shown in this run on the diagram that is open. */
const signsShown = (page: Page) => page.evaluate(() => (window.__app.factory.stage.stageWaits().seen as string[]).filter((one) => one !== 'work'))

test('in the simple UI, inside a shape the legend names no sign that only the diagram above showed, and back above it names what it named', async ({ page }) => {
  const said = fallen(page)
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
  await toSimple(page)
  // The simple UI keeps the legend off the drawing while its shapes show nothing: the key of "Shapes show: the next one" brings it.
  await pressChord(page, await chordOf(page, 'factory.lens.next'), 'windows')
  await expect(legend(page)).toBeVisible()
  await expect(listed(page)).toHaveCount(0)

  // Space plays the story, and the key of "Faster", three times, plays it at eight times its pace: the legend lists a
  // sign once one stands on the main diagram, with its eye.
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true, null, { timeout: 30_000 })
  for (let press = 0; press < 3; press++) await pressChord(page, await chordOf(page, 'run.faster'), 'windows')
  await expect(listed(page).first()).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === false)
  expect(await openDiagram(page)).toBeNull()
  const shown = (await signsShown(page)).length
  expect(shown).toBeGreaterThan(0)
  await expect(listed(page)).toHaveCount(shown)
  const seen = await listed(page).allTextContents()
  await expect(eye(page)).toHaveCount(1)

  // Back to the start, where nothing waits; a press on "CI pipeline" and the key of "Open the diagram inside".
  await pressChord(page, await chordOf(page, 'run.restart'), 'windows')
  await page.waitForFunction(() => window.__app.factory.useRun.getState().time === 0 && !window.__app.factory.stage.stageWaits().any)
  const pipeline = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === 'CI pipeline')!.id)
  const at = await shapeOnPage(page, pipeline)
  await page.mouse.click(at.x, at.y)
  await pressChord(page, await chordOf(page, 'diagram.open'), 'windows')
  await expect.poll(() => openDiagram(page)).not.toBeNull()
  await viewAtRest(page)
  // The run in there is the run of the whole drawing, and this diagram has shown no sign: none is on the stage, and
  // the legend lists none and has no eye for them.
  expect(await page.evaluate(() => window.__app.factory.useRun.getState().alone)).toBe(false)
  expect(await signOnStage(page)).toBe(false)
  expect(await signsShown(page)).toEqual([])
  await expect(legend(page)).toBeVisible()
  await expect(listed(page)).toHaveCount(0)
  await expect(eye(page)).toHaveCount(0)
  for (const sign of [...THREE, ...SHORT]) await expect(legend(page)).not.toContainText(sign)

  // The key of "Back to the diagram above": the legend lists what it listed there, with its eye.
  await pressChord(page, await chordOf(page, 'diagram.close'), 'windows')
  await expect.poll(() => openDiagram(page)).toBeNull()
  await viewAtRest(page)
  await expect(listed(page)).toHaveText(seen)
  await expect(eye(page)).toHaveCount(1)
  expect(said).toEqual([])
  expect(errors).toEqual([])
})

/**
 * Where the stage leaves the legend no room for the whole block as it may come to be (the classic UI at 1280 by
 * 720 with the table open under the drawing; Simulate under its card), the block is in its short form from the
 * run's first drawing: the line of the signs that have been on the stage, and the sentence under it. So nothing
 * the legend has named goes while the run plays, and no sign stands on the board unnamed.
 */

/** The legend as one frame shows it. */
interface Frame {
  top: number
  bottom: number
  /** What its line names: each sign by its kind, and "work" for the ring's "at work". */
  named: string[]
  /** The block is there, and whether it is in its short form. */
  short: boolean | null
}

/** Reads the legend in every frame from now on (a row comes and goes between two looks a quarter second apart). */
const readEveryFrame = (page: Page) =>
  page.evaluate(() => {
    const frames: Frame[] = []
    ;(window as unknown as { legendFrames: Frame[] }).legendFrames = frames
    const read = () => {
      const card = document.querySelector('[data-testid="legend"]')
      if (card) {
        const box = card.getBoundingClientRect()
        const block = card.querySelector('[data-testid="legend-waits"]')
        const line = [...card.querySelectorAll<HTMLElement>('[data-testid="legend-signs"] [role="listitem"]')]
        frames.push({ top: box.top, bottom: box.bottom, named: line.map((el) => el.dataset.sign ?? 'work'), short: block ? block.hasAttribute('data-fold') : null })
      }
      requestAnimationFrame(read)
    }
    requestAnimationFrame(read)
  })

const framesRead = (page: Page) => page.evaluate(() => (window as unknown as { legendFrames: Frame[] }).legendFrames)

/** What a person would see go wrong in those frames: a name that went, an upper edge that fell, a lower edge that moved. */
function stumbles(frames: Frame[]): string[] {
  const found: string[] = []
  const named = new Set<string>()
  let top = frames[0].top
  for (const [at, frame] of frames.entries()) {
    for (const name of named) if (!frame.named.includes(name)) found.push(`frame ${at}: "${name}" was named and is gone`)
    for (const name of frame.named) named.add(name)
    if (frame.top > top + 0.6) found.push(`frame ${at}: the upper edge fell from ${top} to ${frame.top}`)
    top = Math.min(top, frame.top)
    if (Math.abs(frame.bottom - frames[0].bottom) > 0.6) found.push(`frame ${at}: the lower edge moved from ${frames[0].bottom} to ${frame.bottom}`)
  }
  return found.slice(0, 6)
}

test('in the classic UI with the table open the legend is in its short form from the first drawing of a play: nothing it names goes, its upper edge never falls, and every sign the stage has shown is named', async ({ page }) => {
  const said = fallen(page)
  const errors = await open(page, 'classic', 'agent-platform-2027')
  await expect(page.getByTestId('legend-waits')).toHaveCount(0)

  await readEveryFrame(page)
  await page.keyboard.press(PLAY_KEY)
  // Until all three signs have been on the stage, and the legend has asked the stage once more.
  await page.waitForFunction(() => (window.__app.factory.stage.stageWaits().seen as string[]).length === 4, null, { timeout: 100_000 })
  await expect(listed(page)).toHaveText(SHORT)
  await expect(page.getByTestId('legend-work')).toHaveText('at work')
  await page.keyboard.press(PLAY_KEY)
  const frames = await framesRead(page)

  expect(stumbles(frames)).toEqual([])
  // Short from the first frame in which the block is there: no sign's coming folded it.
  expect(frames.filter((frame) => frame.short === false)).toEqual([])
  expect(frames.some((frame) => frame.short === true)).toBe(true)
  // The sentence stands under the line, and the eye at its end turns the signs off and on from here.
  await expect(page.getByTestId('legend-waits-says')).toBeVisible()
  await eye(page).click()
  await expect(eye(page)).toHaveAttribute('aria-label', 'Show the signs for waiting work')
  await eye(page).click()
  await expect(eye(page)).toHaveAttribute('aria-label', 'Hide the signs for waiting work')
  expect(said).toEqual([])
  expect(errors).toEqual([])
})

test('in Simulate, where the stage leaves the legend its title’s line and three rows, "at work" stays when the first sign comes, and the sentence stands whole under the line', async ({ page }) => {
  const said = fallen(page)
  const errors = await openApp(page, 'sample=review-bottleneck&mode=2d&view=simulate')
  await runIsReady(page)
  await expect(page.getByTestId('legend-work')).toHaveText('at work')
  await expect(listed(page)).toHaveCount(0)

  await readEveryFrame(page)
  await page.keyboard.press(PLAY_KEY)
  await expect(listed(page).first()).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press(PLAY_KEY)
  const frames = await framesRead(page)

  expect(stumbles(frames)).toEqual([])
  await expect(page.getByTestId('legend-work')).toHaveText('at work')
  // The sentence is not cut to the rows that fit: it has its own.
  const says = page.getByTestId('legend-waits-says')
  await expect(says).toBeVisible()
  await expect(says).not.toHaveAttribute('data-rows')
  expect(said).toEqual([])
  expect(errors).toEqual([])
})

test('in Simulate on the reference in a window 750 px high, where the room does not hold the line of the signs over the sentence’s two rows, the sentence is whole on its two rows from the first sign', async ({ page }) => {
  await page.setViewportSize(NO_ROOM_FOR_THE_SIGNS)
  const said = fallen(page)
  const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d&view=simulate')
  await runIsReady(page)
  await page.keyboard.press(PLAY_KEY)
  const says = page.getByTestId('legend-waits-says')
  await expect(says).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press(PLAY_KEY)
  // Whole: not cut to the rows that fit, and two rows tall.
  await expect(says).not.toHaveAttribute('data-rows')
  const box = (await says.boundingBox())!
  const row = await says.evaluate((el) => Number.parseFloat(getComputedStyle(el).lineHeight))
  expect(Math.round(box.height / row)).toBe(2)
  // The line of the signs gives way to it in this room, as on main: no sign is named beside the sentence.
  await expect(listed(page)).toHaveCount(0)
  expect(said).toEqual([])
  expect(errors).toEqual([])
})

test('in Simulate on the reference in a window 775 px high, where the room leaves the line of the signs one row, the sentence stays whole on its two rows once every sign has been on the stage, and no name it showed goes', async ({ page }) => {
  await page.setViewportSize(ONE_ROW_FOR_THE_SIGNS)
  const said = fallen(page)
  const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d&view=simulate')
  await runIsReady(page)
  await page.keyboard.press(PLAY_KEY)
  const says = page.getByTestId('legend-waits-says')
  await expect(says).toBeVisible({ timeout: 60_000 })
  const names = page.locator('[data-testid="legend-signs"] [role="listitem"]')
  const first = await names.allTextContents()
  expect(first.length).toBeGreaterThan(0)
  // Until all three signs have been on the stage, and the legend has said another sentence since: it has asked the stage again.
  await page.waitForFunction(() => (window.__app.factory.stage.stageWaits().seen as string[]).length === 4, null, { timeout: 100_000 })
  const then = (await says.textContent())!
  await expect(says).not.toHaveText(then, { timeout: 60_000 })
  await page.keyboard.press(PLAY_KEY)
  // Whole: not cut to one row under two rows of names, as the app itself says it there.
  await expect(says).not.toHaveAttribute('data-rows')
  const box = (await says.boundingBox())!
  const row = await says.evaluate((el) => Number.parseFloat(getComputedStyle(el).lineHeight))
  expect(Math.round(box.height / row)).toBe(2)
  // The names have the one row that the room leaves over it: those it showed with the first sentence stand there still.
  const now = await names.allTextContents()
  for (const name of first) expect(now).toContain(name)
  const tops = await names.evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)
  expect(said).toEqual([])
  expect(errors).toEqual([])
})
