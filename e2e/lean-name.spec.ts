import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { MORE, SHAPE, WHAT_IT_DOES, WHAT_IT_IS } from '../src/factory/words/leanLines.ts'
import { TO_CLASSIC, TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/*
 * RETURN AND A DOUBLE PRESS IN THE SIMPLE UI (UI-v2): where a drawing is made, in Build and on a plain diagram,
 * Return on the one pressed thing opens its name in place; a double press on a shape opens its options, as in
 * the classic UI, and on a connector its label. With several things pressed, where a run is read, and in the
 * classic UI, both open the options as they did. What the page says and prints of the key follows: there the foot line and the stage's sentence for a screen
 * reader say Return for the name, and "Options…" wears no key. By real keys and a real pointer, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ai-software-factory&mode=2d'
const LEAN = `shell=lean&${EXAMPLE}`
const PLAIN = 'app=basic&sample=tiny&mode=2d'
/** The field of a name that stands open in place: a shape's name, a connector's label. */
const NAME = '[data-testid="label-editor"] textarea'
/** The dialog of "Options…", as the interface's store names it. */
const OPTIONS = 'shapeOptions'
const FIRST = 'Review agent'
const SECOND = 'Infra agent'
/** The sentence at the foot of the window: the foot line's in the simple UI, the status bar's in the classic one. */
const FOOT_SAYS = '.chrome-status__hint'
/** The stage's sentence of its keys, for a screen reader. */
const STAGE_KEYS = '#app-stage-keys'
/** The words of what is pressed, at the right end of the simple UI's tool line. */
const PRESSED_WORDS = '[data-testid="lean-tools"] [data-testid="lean-pressed"]'
const OPTIONS_COMMAND = 'edit.options'

interface Shape {
  id: string
  label: string
}
interface Connector {
  id: string
  source: { nodeId: string }
  target: { nodeId: string }
}

const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
const shapes = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[])
const connectors = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.edges) as Connector[])
const shapeCalled = async (page: Page, label: string) => (await shapes(page)).find((shape) => shape.label === label)!.id
const labelOf = async (page: Page, id: string) => (await shapes(page)).find((shape) => shape.id === id)!.label
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const pressed = (page: Page) => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
const runReady = (page: Page) => page.waitForFunction(() => window.__app.factory?.useRun?.getState().status === 'ready', null, { timeout: 30_000 })
/** What stands open: the thing whose name is open in place, and the dialog. */
const open = async (page: Page) => ({ name: await ui<{ type: string; id: string } | null>(page, 'editing'), dialog: await ui<string | null>(page, 'dialog') })
/** The name of that shape, open in place and nothing else. */
const nameOf = (id: string) => ({ name: { type: 'node', id }, dialog: null })
const THE_OPTIONS = { name: null, dialog: OPTIONS }

const titleOf = (page: Page, command: string) => page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).title as string, command)
const oneLine = (words: string | null): string => (words ?? '').replace(/\s+/g, ' ').trim()
/** Whether a row wears a key cap. */
const wearsAKey = async (row: Locator): Promise<boolean> => (await row.locator('kbd').count()) > 0

/** The page as it starts, once every view has said what it puts in its places and the view is at rest. */
async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await viewAtRest(page)
  return errors
}

/** One press of the pointer at a point of the page: it travels there, as a hand's does, and presses where it rests. */
async function pressAt(page: Page, at: { x: number; y: number }, modifiers: Array<'Shift'> = []): Promise<void> {
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  for (const key of modifiers) await page.keyboard.down(key)
  await page.mouse.down()
  await page.mouse.up()
  for (const key of modifiers) await page.keyboard.up(key)
  await settled(page)
}

/** The shape pressed where it stands, as a person presses it: it is then the one thing pressed. */
async function pressShape(page: Page, id: string): Promise<void> {
  await viewAtRest(page)
  await pressAt(page, await shapeOnPage(page, id))
  await expect.poll(() => pressed(page)).toEqual({ nodeIds: [id], edgeIds: [] })
}

/**
 * One press on a connector, where the stage says the pointer is on it: the pointer goes from the connector's
 * first shape towards its second until the connector is lit, and presses there. Answers whether it met the
 * connector on that way.
 */
async function pressConnector(page: Page, { id, source, target }: Connector): Promise<boolean> {
  const [from, to] = [await shapeOnPage(page, source.nodeId), await shapeOnPage(page, target.nodeId)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  for (let step = 1; step < steps; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    if ((await ui<string | null>(page, 'hoveredEdgeId')) !== id) continue
    await page.mouse.down()
    await page.mouse.up()
    return true
  }
  return false
}

/** Closes the dialog of the options: the first Escape may only leave its field. */
async function closeOptions(page: Page): Promise<void> {
  for (let press = 0; press < 3 && (await ui<string | null>(page, 'dialog')) !== null; press++) await page.keyboard.press('Escape')
  await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()
}

/** A double press on a shape, where it stands. */
async function doublePress(page: Page, id: string): Promise<void> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  await page.mouse.dblclick(at.x, at.y)
}

test('Return on a pressed shape opens its name in place, and a word and Return rename it in one step of Undo; a double press on another opens its options; Return on a pressed connector opens its label; with two shapes pressed Return opens Options; in Observe Return opens Options', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const [first, second] = [await shapeCalled(page, FIRST), await shapeCalled(page, SECOND)]

  // Return: the name opens in place, its words selected; a word and Return rename the shape, and one Undo takes the word back.
  await pressShape(page, first)
  const steps = await undoSteps(page)
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toBeFocused()
  expect(await page.locator(NAME).evaluate((field: HTMLTextAreaElement) => [field.value, field.selectionStart, field.selectionEnd])).toEqual([FIRST, 0, FIRST.length])
  expect(await open(page)).toEqual(nameOf(first))
  await page.keyboard.type('Reviewer')
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  expect([await labelOf(page, first), await undoSteps(page), await pressed(page)]).toEqual(['Reviewer', steps + 1, { nodeIds: [first], edgeIds: [] }])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => labelOf(page, first)).toBe(FIRST)
  expect(await undoSteps(page)).toBe(steps)

  // A double press on another shape: its options, as in the classic UI, and no name in place.
  await doublePress(page, second)
  await expect.poll(() => open(page), { message: 'a double press' }).toEqual(THE_OPTIONS)
  expect([await page.locator(NAME).count(), await pressed(page)]).toEqual([0, { nodeIds: [second], edgeIds: [] }])
  await closeOptions(page)
  await expect(page.locator(NAME)).toHaveCount(0)

  // A connector, pressed where the pointer meets it between its two shapes: Return opens its label in place.
  let line: Connector | undefined
  for (const one of await connectors(page)) {
    if (!(await pressConnector(page, one))) continue
    line = one
    break
  }
  expect(line, 'a connector that the pointer meets between its two shapes').toBeDefined()
  await expect.poll(() => pressed(page)).toEqual({ nodeIds: [], edgeIds: [line!.id] })
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toBeFocused()
  expect(await open(page)).toEqual({ name: { type: 'edge', id: line!.id }, dialog: null })
  await page.keyboard.press('Escape')
  await expect(page.locator(NAME)).toHaveCount(0)

  // Two shapes pressed: Return opens the options of both, as it did.
  await pressShape(page, first)
  await pressAt(page, await shapeOnPage(page, second), ['Shift'])
  await expect.poll(async () => (await pressed(page)).nodeIds.toSorted()).toEqual([first, second].toSorted())
  await page.keyboard.press('Enter')
  await expect.poll(() => open(page)).toEqual(THE_OPTIONS)
  await closeOptions(page)
  expect(errors).toEqual([])

  // Where a run is read, in Observe, Return opens the options of the one pressed shape, as it did.
  const inObserve = await opened(page, `${LEAN}&view=observe`)
  await runReady(page)
  await pressShape(page, await shapeCalled(page, FIRST))
  await page.keyboard.press('Enter')
  await expect.poll(() => open(page)).toEqual(THE_OPTIONS)
  expect(inObserve).toEqual([])
})

test('on a plain diagram of the simple UI Return opens a shape’s name in place and a double press opens its options', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${PLAIN}`)
  const [first, second] = await shapes(page)
  await pressShape(page, first.id)
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toBeFocused()
  expect([await page.locator(NAME).inputValue(), await open(page)]).toEqual([first.label, nameOf(first.id)])
  await page.keyboard.press('Escape')
  await expect(page.locator(NAME)).toHaveCount(0)
  await doublePress(page, second.id)
  await expect.poll(() => open(page), { message: 'a double press' }).toEqual(THE_OPTIONS)
  await expect(page.locator(NAME)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('in the classic UI Return and a double press open Options, on a plain diagram too (a guard)', async ({ page }) => {
  for (const query of [EXAMPLE, PLAIN]) {
    const errors = await opened(page, query)
    const [first, second] = query === EXAMPLE ? [await shapeCalled(page, FIRST), await shapeCalled(page, SECOND)] : (await shapes(page)).map((shape) => shape.id)
    await pressShape(page, first)
    await page.keyboard.press('Enter')
    await expect.poll(() => open(page), { message: `Return, ${query}` }).toEqual(THE_OPTIONS)
    await closeOptions(page)
    await doublePress(page, second)
    await expect.poll(() => open(page), { message: `a double press, ${query}` }).toEqual(THE_OPTIONS)
    await closeOptions(page)
    await expect(page.locator(NAME)).toHaveCount(0)
    expect(errors, query).toEqual([])
  }
})

test('with a shape pressed in Build the foot line begins “Return opens its name.” and the stage’s sentence for a screen reader says Return; the foot line says the key that edits what a shape does in a run exactly where the tool line holds no word that opens it; “Options…” wears no key in More, in a right click and in the list of commands, and the sheet of keys has no row of it and says that a double press opens the name; after a switch to the classic UI and back, and in Observe, each is as its interface and place say it', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const options = await titleOf(page, OPTIONS_COMMAND)
  const closeTheTop = async (what: string) => {
    for (let press = 0; press < 3 && (await ui<string | null>(page, what)) !== null; press++) await page.keyboard.press('Escape')
    await expect.poll(() => ui<string | null>(page, what)).toBeNull()
  }
  /** What the page says and prints of Return and of “Options…” with that shape pressed: the two sentences, and whether each row of “Options…” wears a key. */
  const read = async (label: string) => {
    await pressShape(page, await shapeCalled(page, label))
    const says = { foot: oneLine(await page.locator(FOOT_SAYS).first().innerText()), stage: oneLine(await page.locator(STAGE_KEYS).textContent()) }
    // “More” of the pressed shape, where the simple UI's tool line holds its words.
    let more: boolean | null = null
    if ((await page.locator(PRESSED_WORDS).count()) > 0) {
      await page.locator(PRESSED_WORDS).getByRole('button', { name: MORE, exact: true }).click()
      const row = page.locator(`.k-menu [data-menu-command="${OPTIONS_COMMAND}"]`)
      await expect(row.locator('.k-menu__label')).toHaveText(options)
      more = await wearsAKey(row)
      await page.keyboard.press('Escape')
      await expect(page.locator('.k-menu')).toHaveCount(0)
    }
    // A right click on it.
    const at = await shapeOnPage(page, await shapeCalled(page, label))
    await page.mouse.click(at.x, at.y, { button: 'right' })
    const menu = page.getByRole('menu').first()
    const inMenu = menu.locator('[role^="menuitem"]').filter({ hasText: options })
    await expect(inMenu).toHaveCount(1)
    const rightClick = await wearsAKey(inMenu)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    // The list of commands, under the command's own word.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('options')
    const inList = page.locator(`.palette__row[data-command="${OPTIONS_COMMAND}"]`)
    await expect(inList).toHaveCount(1)
    const list = await wearsAKey(inList)
    await page.keyboard.press('Escape')
    await expect(page.locator('.palette__row')).toHaveCount(0)
    // The sheet of keys: its row of the command, and what it says of a double press.
    await page.keyboard.press('Shift+Slash')
    await expect.poll(() => ui<string | null>(page, 'dialog')).toBe('shortcuts')
    const sheet = page.getByRole('dialog')
    const onSheet = { rows: await sheet.getByText(options, { exact: true }).count(), doublePress: oneLine(await sheet.locator('.cheatsheet__row--pointer', { hasText: 'Double-click a shape or connector' }).locator('.cheatsheet__result').innerText()) }
    await closeTheTop('dialog')
    return { ...says, more, rightClick, list, ...onSheet }
  }
  const WHERE_THE_NAME_LEADS = { more: false, rightClick: false, list: false, rows: 0, doublePress: "Opens a shape's options, and a connector's label in place as Return does." }
  const AS_IT_WAS = { rightClick: true, list: true, rows: 1, doublePress: 'Opens its options.' }
  const STAGE_SAYS_RETURN = /Return for a shape's name, and the question mark/
  const STAGE_SAYS_ENTER = /Enter for a shape's options, \S+ to rename it/

  // Build of the simple UI: the name leads.
  const inBuild = await read(SECOND)
  expect(inBuild).toMatchObject(WHERE_THE_NAME_LEADS)
  expect(inBuild.foot.startsWith(`Return opens its name. “${SHAPE}” or `), inBuild.foot).toBe(true)
  expect(inBuild.foot).toMatch(/ adds the next shape, joined to this one\./)
  expect(inBuild.stage).toMatch(STAGE_SAYS_RETURN)

  // The key of what a thing does in a run: with one shape pressed the tool line holds the word “What it does”, with one connector “What it is”, with two shapes
  // “What it does” again, and the foot's sentence does not say the key.
  const ofTheRun = async (word = WHAT_IT_DOES) => ({ word: (await page.locator(PRESSED_WORDS).getByRole('button', { name: word, exact: true }).count()) > 0, key: / edits what it does in a run\./.test(oneLine(await page.locator(FOOT_SAYS).first().innerText())) })
  await pressShape(page, await shapeCalled(page, SECOND))
  expect([await ofTheRun(), oneLine(await page.locator(FOOT_SAYS).first().innerText()).endsWith(' adds the next shape, joined to this one.')], 'one shape').toEqual([{ word: true, key: false }, true])
  let line: Connector | undefined
  for (const one of await connectors(page)) {
    if (!(await pressConnector(page, one))) continue
    line = one
    break
  }
  await expect.poll(() => pressed(page)).toEqual({ nodeIds: [], edgeIds: [line?.id] })
  expect(await ofTheRun(WHAT_IT_IS), 'one connector').toEqual({ word: true, key: false })
  await pressShape(page, await shapeCalled(page, FIRST))
  await pressAt(page, await shapeOnPage(page, await shapeCalled(page, SECOND)), ['Shift'])
  await expect.poll(async () => (await pressed(page)).nodeIds.length).toBe(2)
  expect(await ofTheRun(), 'two shapes').toEqual({ word: true, key: false })

  // The classic UI, by the foot line's button, in the same place: every word and every key as it was. And back: the name leads again, on the sheet too.
  await page.locator('[data-testid="lean-foot"] button', { hasText: TO_CLASSIC }).click()
  await expect(page.locator(PRESSED_WORDS)).toHaveCount(0)
  const inClassic = await read(SECOND)
  expect(inClassic).toMatchObject({ ...AS_IT_WAS, more: null })
  expect(inClassic.foot).toMatch(/ adds the next shape, joined to this one\. Enter opens its options\. \S+ edits what it does in a run\.$/)
  expect(inClassic.stage).toMatch(STAGE_SAYS_ENTER)
  await page.locator('button', { hasText: TO_SIMPLE }).first().click()
  await expect(page.locator('[data-testid="lean-foot"]')).toHaveCount(1)
  const back = await read(SECOND)
  expect(back).toEqual(inBuild)
  expect(errors).toEqual([])

  // Observe of the simple UI, where a run is read: Return opens the options, and the page says and prints so.
  const inObserve = await opened(page, `${LEAN}&view=observe`)
  await runReady(page)
  const where = await read(SECOND)
  expect(where).toMatchObject({ ...AS_IT_WAS, more: true })
  expect(where.foot).not.toMatch(/Return opens/)
  expect(where.stage).toMatch(STAGE_SAYS_ENTER)
  expect(inObserve).toEqual([])
})
