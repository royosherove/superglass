import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { deletedSays } from '../src/factory/words/deleted.ts'
import { CLASSIC_BARS_HERE, classicBarsAre, CONNECT, LINE_LOOK_HOLDS, LOOK_HOLDS, MORE, moreOf, PLAY, SHAPE, TEXT, WHAT_IT_DOES, WHAT_IT_IS } from '../src/factory/words/leanLines.ts'
import { BREAKPOINT } from '../src/ui/breakpoints/ids.ts'
import { PART, PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { chordOf, edgeCount, nodeCount, openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord, tellPlatform } from './keys.ts'

/*
 * A PRESSED SHAPE IN THE SIMPLE UI (UI-v2): a press on one shape lays the bar of tools over it, as in the
 * advanced UI, and the shape's first words stand at the right end of the tool line, in a holder of their own: "Rename",
 * "Look", "Delete" and "More" in Build and on a plain diagram, the button that sets or clears a breakpoint and
 * "More" where a run is read; in Build "What
 * it does" too, for a shape that has rows of a run. "What it does" and "Look" each open a part of what the page
 * Properties holds for the shape, in a panel above the line. The line's own buttons do not
 * move when the words come. "More" opens a list under the shape's name, which for one shape that something
 * usually goes with holds the command that adds it; with "Advanced bars here" the bar
 * stands alone and the line holds no word of the shape. A pressed connector has its bar too: "What it is", "Look",
 * "Delete" and "More" stand on the line for it. Several shapes have theirs, and so do shapes with connectors: "Put
 * in…", "What it does", "Look", "Delete" and "More" for shapes, "Put in…", "Delete" and "More" for a mix. By
 * real keys and a real pointer, at 1280 x 720. Words are read from their file, a command's title from the app.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the size of the interface's text (src/ui/settings). */
const TEXT_KEY = 'superglass.textSize'
const EXAMPLE = 'sample=ai-software-factory&mode=2d'
const LEAN = `shell=lean&${EXAMPLE}`
const TOP = '[data-testid="lean-top"]'
/** The tool line: its three tools, "Play", and the holder of the words of what is pressed with its words. */
const LINE = '[data-testid="lean-tools"]'
const PLAY_BUTTON = `${LINE} button.lean-tools__play`
const BUTTONS = `${LINE} button.lean-tools__button:not(.lean-tools__play)`
const PRESSED = `${LINE} [data-testid="lean-pressed"]`
const WORDS = `${PRESSED} button`
/** The word that opens the pressed shape's colours: on it stands the title of that part of the page Properties. */
const LOOK = PART_TITLE.colours
/** The panel that a word of what is pressed opens. */
const PANEL = '.lean-part'
/** The bar of tools that the classic UI lays over a selection. */
const BAR = '[data-testid="selection-toolbar"]'
/** What the place line says at its right: its words, and the button "Undo" beside what can be taken back. */
const SAYING = '[data-testid="lean-place"] [data-testid="lean-said"]'
const SAID = `${SAYING} .lean-said__words`
const UNDO = `${SAYING} button[data-command="edit.undo"]`
/** A list of the kit that is open, and the first of its headings. */
const LIST = '.k-menu'
const HEAD = `${LIST} .k-menu__heading`
/** The field of a shape's name while it is open on the drawing. */
const NAME = '[data-testid="label-editor"] textarea'
/** A shape of the example with room around it, by its name. */
const PRESSED_SHAPE = 'Review agent'
const RENAME = 'edit.text'
const DELETE = 'edit.delete'
const OPTIONS = 'edit.options'
const CLASSIC_BARS = 'view.shell.bars'
/** The chip of the place line that says where a run stopped. */
const STOP_CHIP = '[data-testid="lean-place"] [data-testid="lean-chip-stop"]'

const box = async (locator: Locator): Promise<number[]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map(Math.round)
}
/** The box of a panel of the kit once it stands still: as it opens it grows into its place over a few frames. */
const boxAtRest = async (panel: Locator): Promise<number[]> => {
  await panel.evaluate((one) => Promise.all(one.getAnimations().map((animation) => animation.finished)))
  return box(panel)
}
const boxes = (locator: Locator): Promise<number[][]> => locator.evaluateAll((all) => all.map((one) => Object.values(one.getBoundingClientRect().toJSON()).slice(0, 4).map((px) => Math.round(px as number))))
const titleOf = (page: Page, command: string) => page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).title as string, command)
const shapeCalled = (page: Page, label: string): Promise<string> => page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)
const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
const place = (page: Page, name: string) => page.locator(TOP).getByRole('tab', { name, exact: true })
const inView = (page: Page, view: string) => page.waitForFunction((name) => window.__app.useUI.getState().factoryView === name, view)
const runReady = (page: Page) => page.waitForFunction(() => window.__app.factory?.useRun?.getState().status === 'ready', null, { timeout: 30_000 })
/** How many connectors begin or end at a shape. */
const connectorsAt = (page: Page, id: string): Promise<number> =>
  page.evaluate((shape) => (Object.values(window.__app.useDoc.getState().doc.edges) as Array<{ source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => edge.source.nodeId === shape || edge.target.nodeId === shape).length, id)
/** A word of what is pressed, by what it says. */
const word = (page: Page, says: string) => page.locator(PRESSED).getByRole('button', { name: says, exact: true })
/** A row of the open list, by the command it runs. */
const rowOf = (page: Page, command: string) => page.locator(`${LIST} [data-menu-command="${command}"]`)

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
async function pressAt(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

const middle = async (locator: Locator) => {
  const [x, y, width, height] = await box(locator)
  return { x: x + width / 2, y: y + height / 2 }
}
const press = async (page: Page, on: Locator) => pressAt(page, await middle(on))

/** The shape pressed where it stands, as a person presses it: it is then the one thing selected. */
async function pressShape(page: Page, id: string): Promise<void> {
  await viewAtRest(page)
  await pressAt(page, await shapeOnPage(page, id))
  await expect.poll(() => selected(page)).toEqual([id])
}

/** The words of what is pressed, as they stand on the line. */
const wordsAre = async (page: Page, words: string[]) => {
  await expect(page.locator(WORDS)).toHaveText(words)
  for (const one of await page.locator(WORDS).all()) await expect(one).toBeVisible()
}

test('a press on a shape brings the bar over it and its words to the right end of the tool line, Play where it stood: Rename opens its name; Delete says what went and Undo brings it back; More, Options… opens the dialog, and under it the words take no press', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, LEAN)
  const [rename, remove, options] = [await titleOf(page, RENAME), await titleOf(page, DELETE), await titleOf(page, OPTIONS)]
  const shape = await shapeCalled(page, PRESSED_SHAPE)
  const count = await nodeCount(page)
  const lineOfFour = async () => [await page.locator(`${BUTTONS} .k-btn__label`).allTextContents(), await boxes(page.locator(BUTTONS)), await box(page.locator(PLAY_BUTTON))]
  const withNothingPressed = await lineOfFour()
  expect(withNothingPressed[0]).toEqual([SHAPE, CONNECT, TEXT])
  await expect(page.locator(PRESSED)).toHaveCount(0)

  // The press: the bar comes over the shape; the words stand at the line's right end, and nothing of the line has moved.
  await pressShape(page, shape)
  await wordsAre(page, [rename, WHAT_IT_DOES, LOOK, remove, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)
  expect(await lineOfFour(), 'the line’s three and “Play” with a shape pressed').toEqual(withNothingPressed)
  const [line, holder, last] = [await box(page.locator(LINE)), await box(page.locator(PRESSED)), await box(page.locator(WORDS).last())]
  const padding = await page.locator(LINE).evaluate((one) => Math.round(parseFloat(getComputedStyle(one).paddingRight)))
  expect([holder[0] + holder[2], last[0] + last[2]], 'the holder and “More” end where the line’s room ends').toEqual([line[0] + line[2] - padding, line[0] + line[2] - padding])
  await expect(page.locator(PRESSED)).toHaveAttribute('role', 'group')

  // Rename: the name opens in place, its words selected; the words stay through the typed name; Esc keeps the name.
  await press(page, word(page, rename))
  await expect(page.locator(NAME)).toBeFocused()
  expect(await page.locator(NAME).evaluate((field: HTMLTextAreaElement) => [field.value, field.selectionStart, field.selectionEnd])).toEqual([PRESSED_SHAPE, 0, PRESSED_SHAPE.length])
  await wordsAre(page, [rename, WHAT_IT_DOES, LOOK, remove, MORE])
  await page.keyboard.press('Escape')
  await expect(page.locator(NAME)).toHaveCount(0)
  expect(await selected(page)).toEqual([shape])

  // Delete: the shape goes, the place line says what went, "Undo" stands beside it, and the words go with the shape; Undo brings it back.
  const connectors = await connectorsAt(page, shape)
  await press(page, word(page, remove))
  await expect.poll(() => nodeCount(page)).toBe(count - 1)
  await expect(page.locator(SAID)).toHaveText(deletedSays({ name: PRESSED_SHAPE, shapes: 1, connectors }, '⌘Z').replace(/ ⌘Z brings (?:it|them) back\.$/, ''))
  await expect(page.locator(PRESSED)).toHaveCount(0)
  await press(page, page.locator(UNDO))
  await expect.poll(() => nodeCount(page)).toBe(count)

  // More: a list under the shape's name, whole inside the window; "Options…" opens the dialog.
  await pressShape(page, shape)
  const more = await box(word(page, MORE))
  await press(page, word(page, MORE))
  await expect(page.locator(HEAD).first()).toHaveText(moreOf(PRESSED_SHAPE))
  const list = await box(page.locator(LIST).first())
  expect([list[0] >= 0, list[1] >= 0, list[0] + list[2] <= 1280, list[1] + list[3] <= more[1]], `the list ${JSON.stringify(list)} stands inside the window, over its word ${JSON.stringify(more)}`).toEqual([true, true, true, true])
  await expect(rowOf(page, OPTIONS).locator('.k-menu__label')).toHaveText(options)
  await press(page, rowOf(page, OPTIONS))
  await expect.poll(() => ui<string | null>(page, 'dialog')).not.toBeNull()

  // Under the dialog the words rest: they are grey, and a press where "Delete" stands deletes nothing.
  await expect(page.locator(PRESSED)).toHaveAttribute('inert', '')
  const at = await middle(word(page, remove))
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="dialog"], [data-testid="lean-pressed"]') ?? null, at), 'what a press where “Delete” stands meets').toBeNull()
  await pressAt(page, at)
  expect([await nodeCount(page), await ui(page, 'editing')]).toEqual([count, null])
  expect(errors).toEqual([])
})

test('in Observe a pressed shape brings Set a breakpoint and More beside the bar; a right click on it opens today’s menu, whole inside the window; with Advanced bars here the bar stands alone in Build and the line holds no word of the shape', async ({ page }) => {
  /** The shape pressed and then right-clicked: the rows of the menu that opens, by their words, and its box; the menu is put away again. */
  const menuOfPressed = async (id: string) => {
    await pressShape(page, id)
    const at = await shapeOnPage(page, id)
    await page.mouse.click(at.x, at.y, { button: 'right' })
    const menu = page.getByRole('menu').first()
    await expect(menu).toBeVisible()
    expect(await selected(page)).toEqual([id])
    const read = { rows: await menu.locator(':scope > [role^="menuitem"]').allTextContents(), box: await box(menu) }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    return read
  }
  // Today's menu: what a right click on the shape opens in Observe in the classic UI, over which the bar stands.
  await opened(page, `${EXAMPLE}&view=observe`)
  await runReady(page)
  const today = await menuOfPressed(await shapeCalled(page, PRESSED_SHAPE))
  await expect(page.locator(BAR)).toHaveCount(1)
  expect(today.rows.length).toBeGreaterThan(0)

  const errors = await opened(page, `${LEAN}&view=observe`)
  await runReady(page)
  const [rename, remove] = [await titleOf(page, RENAME), await titleOf(page, DELETE)]
  const shape = await shapeCalled(page, PRESSED_SHAPE)
  await pressShape(page, shape)
  const breakpoint = await titleOf(page, BREAKPOINT)
  await wordsAre(page, [breakpoint, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)

  // A right click on the pressed shape: the same menu, row for row, whole inside the window; the bar stays.
  const { rows, box: [x, y, width, height] } = await menuOfPressed(shape)
  expect(rows).toEqual(today.rows)
  expect([x >= 0, y >= 0, x + width <= 1280, y + height <= 720], `the menu ${JSON.stringify([x, y, width, height])} is whole inside the window`).toEqual([true, true, true, true])
  await wordsAre(page, [breakpoint, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)

  // Build: the shape's words; with "Advanced bars here" of the shape's own "More" the bar stands alone, and the words leave with their list.
  await press(page, place(page, 'Build'))
  await inView(page, 'build')
  await pressShape(page, shape)
  await wordsAre(page, [rename, WHAT_IT_DOES, LOOK, remove, MORE])
  await press(page, word(page, MORE))
  await expect(page.locator(HEAD).first()).toHaveText(moreOf(PRESSED_SHAPE))
  await expect(rowOf(page, CLASSIC_BARS).locator('.k-menu__label')).toHaveText(CLASSIC_BARS_HERE)
  await press(page, rowOf(page, CLASSIC_BARS))
  await expect(page.locator(SAID)).toHaveText(classicBarsAre(true, 'Build'))
  await expect(page.locator(BAR)).toHaveAttribute('data-placed', 'true')
  await expect(page.locator(PRESSED)).toHaveCount(0)
  expect(await selected(page)).toEqual([shape])

  // In a place without its advanced bars the words stand again, beside the bar.
  await press(page, place(page, 'Observe'))
  await inView(page, 'observe')
  await pressShape(page, shape)
  await wordsAre(page, [breakpoint, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)
  expect(errors).toEqual([])
})

test('at 150 per cent in a window 1,024 px wide, with a shape pressed, the nine words stand whole on the line, each clear of the next and none cut; and the panel of Look stands whole inside the window', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 })
  const errors = await opened(page, LEAN)
  await page.evaluate(([key, kept]) => window.localStorage.setItem(key, kept), [TEXT_KEY, JSON.stringify({ step: '150' })])
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(`${BUTTONS} .k-btn__label`)).toHaveText([SHAPE, CONNECT, TEXT])
  await pressShape(page, await shapeCalled(page, PRESSED_SHAPE))
  await wordsAre(page, [await titleOf(page, RENAME), WHAT_IT_DOES, LOOK, await titleOf(page, DELETE), MORE])
  const [line] = await boxes(page.locator(LINE))
  const nine = await page.locator(`${BUTTONS}, ${PLAY_BUTTON}, ${WORDS}`).evaluateAll((buttons) =>
    buttons.map((button) => {
      const { left, top, right, bottom } = button.getBoundingClientRect()
      const says = button.querySelector('.k-btn__label') ?? button
      return { says: button.textContent ?? '', left, top, right, bottom, cut: says.scrollWidth > says.clientWidth }
    }),
  )
  expect(nine.map((one) => one.says)).toEqual([SHAPE, CONNECT, TEXT, PLAY, await titleOf(page, RENAME), WHAT_IT_DOES, LOOK, await titleOf(page, DELETE), MORE])
  for (const [n, { says, left, top, right, bottom, cut }] of nine.entries()) {
    const next = nine[n + 1]
    expect([left >= 0, right <= 1024, top >= line[1], bottom <= line[1] + line[3], cut, next === undefined || right <= next.left], `“${says}” is whole on the line, its word whole, clear of the next`).toEqual([true, true, true, true, false, true])
  }
  // What the fit of the line is reckoned on: where the line's four end, where the five of what is pressed begin and end, and the px between.
  const [fourEnd, pressedBegin, pressedEnd] = [nine[3].right, nine[4].left, nine[8].right].map(Math.round)
  test.info().annotations.push({ type: 'the px read', description: `150 per cent at 1,024 px: the line’s four end at ${fourEnd} px, the five of what is pressed stand from ${pressedBegin} to ${pressedEnd} px, ${pressedBegin - fourEnd} px between` })
  expect(pressedBegin - fourEnd).toBeGreaterThan(0)
  // The panel of “Look” at that size: whole inside the window, over its word.
  await press(page, word(page, LOOK))
  const [[x, y, width, height], over] = [await boxAtRest(page.locator(PANEL)), await box(word(page, LOOK))]
  expect([x >= 0, y >= 0, x + width <= 1024, y + height <= over[1]], `the panel ${JSON.stringify([x, y, width, height])} stands inside the window, over its word ${JSON.stringify(over)}`).toEqual([true, true, true, true])
  test.info().annotations.push({ type: 'the px read', description: `the panel of “${LOOK}” for an agent, at 150 per cent in 1,024 by 720: ${width} px wide, ${height} px high, from ${x}, ${y}` })
  expect(errors).toEqual([])
})

/*
 * “WHAT IT DOES”: the word that opens, in a panel above the line, the pressed shape's rows of a run, which are
 * the rows that the page Properties shows under “In a run”.
 */

/** The rows of a run in the page Properties. */
const IN_A_RUN = '.side [data-build-run]'
/** The fields of two of those rows, by the names that the Build view gives its rows: “At once” and “Takes”. */
const AT_ONCE = '[data-build-row^="workers:"] input'
const TAKES = '[data-build-row^="takes:"] input'
/** An agent of the example that does its own work: its rows of a run are an agent's, every one. (The work of “Review agent” goes into the diagram inside it: of the rows it has “At once” alone.) */
const AGENT = 'Claude Code'
/** A zone of the example: it takes no part in a run. */
const ZONE = 'Loaded on demand'
/** A place of the drawing at the left of every shape of the example. */
const EMPTY = { x: 250, y: 300 }
const TEXT_IN_HAND = 'insert.text'
const PROPERTIES = 'view.panel.inspector'

/** What the drawing says under a shape: the line of its numbers. */
const saidUnder = (page: Page, id: string) => page.evaluate((shape) => window.__app.factory.stage.stationLook(shape)?.badge?.text as string | undefined, id)
/** How many the shape works on at once, as the drawing holds it. */
const atOnce = (page: Page, id: string) => page.evaluate((shape) => window.__app.useDoc.getState().doc.nodes[shape].factory?.workers as number | undefined, id)
/** The rows of a run under an element, by their names. */
const runRows = (page: Page, within: string) => page.locator(`${within} [data-build-row]`).evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset.buildRow))
/** A point of a zone that no shape inside it covers: just inside its corner, where its name begins. */
const cornerOf = (page: Page, id: string) =>
  page.evaluate((zone) => {
    const { useDoc, bridge } = window.__app
    const { position, size } = useDoc.getState().doc.nodes[zone] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(position.x - size.width * 0.44, 0, position.z - size.depth * 0.38).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

test('a press on an agent, What it does, 3, Return: it works on 3 at once, as the drawing says under it and as the page Properties says after; the panel stands whole inside the window above its word and stays for a second field; Esc closes it; with the page open beside the panel a number set in one stands in both', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const agent = await shapeCalled(page, AGENT)
  await pressShape(page, agent)
  const does = word(page, WHAT_IT_DOES)
  expect(await atOnce(page, agent), 'the example’s agent does not work on 3 at once before the case sets it').not.toBe(3)
  await press(page, does)

  // The panel, under the word's name: whole inside the window, over its word; the keyboard in “At once”.
  const panel = page.locator(PANEL)
  await expect(panel).toHaveAttribute('aria-label', WHAT_IT_DOES)
  const [[x, y, width, height], over] = [await boxAtRest(panel), await box(does)]
  expect([x >= 0, y >= 0, x + width <= 1280, y + height <= over[1]], `the panel ${JSON.stringify([x, y, width, height])} stands inside the window, over its word ${JSON.stringify(over)}`).toEqual([true, true, true, true])
  test.info().annotations.push({ type: 'the px read', description: `the panel of “${WHAT_IT_DOES}” for an agent that does its own work, at 1,280 by 720: ${width} px wide, ${height} px high, from ${x}, ${y}` })
  await expect(panel.locator(AT_ONCE)).toBeFocused()
  await expect(page.locator(BAR)).toHaveCount(1)

  // 3, Return: the drawing holds it and says it under the shape at once; the panel stays, the keyboard in the field.
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')
  await expect.poll(() => atOnce(page, agent)).toBe(3)
  await expect.poll(() => saidUnder(page, agent)).toMatch(/^3 /)
  await expect(panel.locator(AT_ONCE)).toBeFocused()

  // A second field of the same panel: “Takes”.
  await press(page, panel.locator(TAKES))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('5 min')
  await page.keyboard.press('Enter')
  await expect.poll(() => saidUnder(page, agent)).toMatch(/^3 .*\b5 min$/)
  await expect(panel).toBeVisible()
  const inPanel = await runRows(page, PANEL)
  expect(inPanel.length).toBeGreaterThan(2)

  // Esc closes it: the keyboard is the drawing's, and the shape is still the one pressed.
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  expect([await page.evaluate(() => document.activeElement === document.body), await selected(page)]).toEqual([true, [agent]])

  // The page Properties says the same after, in the same rows: they are one part, drawn twice.
  await press(page, word(page, MORE))
  await press(page, rowOf(page, PROPERTIES))
  await expect(page.locator(`${IN_A_RUN} ${AT_ONCE}`)).toHaveValue('3')
  await expect(page.locator(`${IN_A_RUN} ${TAKES}`)).toHaveValue('5 min')
  expect(await runRows(page, IN_A_RUN)).toEqual(inPanel)

  // Both at once, the page and the panel over the word: a number set in the panel stands in the page too.
  await press(page, does)
  await expect(panel.locator(AT_ONCE)).toBeFocused()
  await expect(page.locator(IN_A_RUN)).toBeVisible()
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  await expect(page.locator(`${IN_A_RUN} ${AT_ONCE}`)).toHaveValue('4')
  await expect(panel.locator(AT_ONCE)).toHaveValue('4')
  expect(await atOnce(page, agent)).toBe(4)
  expect(errors).toEqual([])
})

test('a text and a zone that takes no part bring no What it does; in Observe a pressed agent brings Set a breakpoint and More', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const [rename, remove] = [await titleOf(page, RENAME), await titleOf(page, DELETE)]
  const agent = await shapeCalled(page, AGENT)
  await pressShape(page, agent)
  await wordsAre(page, [rename, WHAT_IT_DOES, LOOK, remove, MORE])

  // A zone, pressed where no shape inside it stands.
  const zone = await shapeCalled(page, ZONE)
  await viewAtRest(page)
  await pressAt(page, await cornerOf(page, zone))
  await expect.poll(() => selected(page)).toEqual([zone])
  await wordsAre(page, [rename, LOOK, remove, MORE])

  // A text, laid by the line's own “Text” on an empty place: none through its typed name, and none after.
  await page.keyboard.press('Escape')
  const count = await nodeCount(page)
  await press(page, page.locator(`${BUTTONS}[data-command="${TEXT_IN_HAND}"]`))
  await pressAt(page, EMPTY)
  await expect.poll(() => nodeCount(page)).toBe(count + 1)
  await expect(page.locator(NAME)).toBeFocused()
  await wordsAre(page, [rename, LOOK, remove, MORE])
  await page.keyboard.type('A title')
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  const [text] = await selected(page)
  expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].kind as string, text)).toBe('text')
  await wordsAre(page, [rename, LOOK, remove, MORE])

  // Where a run is read the agent brings the button of a breakpoint and “More”.
  await press(page, place(page, 'Observe'))
  await inView(page, 'observe')
  await runReady(page)
  await pressShape(page, agent)
  await wordsAre(page, [await titleOf(page, BREAKPOINT), MORE])
  expect(errors).toEqual([])
})

/*
 * “LOOK”: the word that opens, in a panel above the line, the pressed shape's colours, the size and weight of
 * its name and how see-through it is: the fields that the page Properties shows under “Look”.
 */

/** The fields of that part, in a panel and in the page Properties, by the names that stand before them. */
const COLOURS = `[data-part="${PART.colours}"]`
/** A colour's field of the kit, and the colours that it opens beside it. */
const COLOUR = '.k-colorfield'
const COLOURS_OPEN = '.k-colorpop'
/** Whether the page Properties is at the window's right. */
const pageAtRight = async (page: Page) => (await ui<{ inspector: boolean }>(page, 'panels')).inspector
const fieldNames = (page: Page, within: string) => page.locator(`${within} ${COLOURS} .k-field__label`).allTextContents()
/** A shape's fill and whether its name is bold, as the drawing holds them. */
const fillAndBold = (page: Page, id: string) =>
  page.evaluate((shape) => {
    const { fill, bold } = window.__app.useDoc.getState().doc.nodes[shape].style as { fill: string; bold: boolean }
    return [fill.toLowerCase(), bold]
  }, id)
/** One line of what a case prints: how wide and how high a panel is, and where it stands. */
const printed = (what: string, [x, y, width, height]: number[]) => test.info().annotations.push({ type: 'the px read', description: `${what}, at 1,280 by 720: ${width} px wide, ${height} px high, from ${x}, ${y}` })

test('a press on a shape, Look, Fill, Orange: the shape is orange and the panel stays; Bold; Esc closes it and the keys are the drawing’s; the panel holds the fields that the page Properties shows under Look, whole inside the window above its word; What it does and Look are never open at once; a text shows no Fill', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const agent = await shapeCalled(page, AGENT)
  await pressShape(page, agent)
  const look = word(page, LOOK)
  await expect(look).toHaveAttribute('title', LOOK_HOLDS)
  const [fillBefore] = await fillAndBold(page, agent)
  await press(page, look)

  // The panel, under the word's name: whole inside the window, over its word; the keyboard in its first field, “Fill”.
  const panel = page.locator(PANEL)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  const [at, over] = [await boxAtRest(panel), await box(look)]
  expect([at[0] >= 0, at[1] >= 0, at[0] + at[2] <= 1280, at[1] + at[3] <= over[1]], `the panel ${JSON.stringify(at)} stands inside the window, over its word ${JSON.stringify(over)}`).toEqual([true, true, true, true])
  printed(`the panel of “${LOOK}” for an agent`, at)
  const fill = panel.locator(COLOUR).first()
  await expect(fill).toBeFocused()
  await expect(page.locator(BAR)).toHaveCount(1)

  // Fill, Orange: the shape is orange at once. The colours stay open for another, as everywhere; Esc puts them away, and the panel stays.
  await press(page, fill)
  await press(page, page.locator(COLOURS_OPEN).getByRole('radio', { name: 'Orange', exact: true }))
  await expect(fill).toHaveAttribute('aria-label', /: Orange\b/)
  const [orange] = await fillAndBold(page, agent)
  expect(orange).not.toBe(fillBefore)
  await page.keyboard.press('Escape')
  await expect(page.locator(COLOURS_OPEN)).toHaveCount(0)
  await expect(panel).toBeVisible()

  // Bold, in the same panel: the name is bold at once. Esc closes the panel.
  await press(page, panel.getByRole('button', { name: /^Bold/ }))
  await expect.poll(() => fillAndBold(page, agent)).toEqual([orange, true])
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  expect([await page.evaluate(() => document.activeElement === document.body), await selected(page)]).toEqual([true, [agent]])

  // The page Properties shows the same fields under its “Look” and says the same fill: they are one part, drawn twice. The row that brought the page puts it away.
  await press(page, look)
  const ofAgent = await fieldNames(page, PANEL)
  expect(ofAgent[0]).toBe('Fill')
  await page.keyboard.press('Escape')
  await press(page, word(page, MORE))
  await press(page, rowOf(page, PROPERTIES))
  await expect(page.locator(`.side ${COLOURS} ${COLOUR}`).first()).toHaveAttribute('aria-label', /: Orange\b/)
  expect(await fieldNames(page, '.side')).toEqual(ofAgent)
  await press(page, word(page, MORE))
  await press(page, rowOf(page, PROPERTIES))
  await expect.poll(() => pageAtRight(page)).toBe(false)

  // Never both: “What it does” closes the panel of “Look”, and “Look” the panel of “What it does”.
  await press(page, look)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  await press(page, word(page, WHAT_IT_DOES))
  await expect(panel).toHaveCount(1)
  await expect(panel).toHaveAttribute('aria-label', WHAT_IT_DOES)
  await press(page, look)
  await expect(panel).toHaveCount(1)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)

  // A text, laid by the line's own “Text”: its panel has no “Fill”, and the small number beside “Border” is as narrow as the page draws it.
  await page.keyboard.press('Escape')
  const count = await nodeCount(page)
  await press(page, page.locator(`${BUTTONS}[data-command="${TEXT_IN_HAND}"]`))
  await pressAt(page, EMPTY)
  await expect.poll(() => nodeCount(page)).toBe(count + 1)
  await page.keyboard.type('A title')
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  await press(page, look)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  const ofText = await fieldNames(page, PANEL)
  // The panel is read first, once it stands still: while it grows into its place every part of it is drawn smaller, and the small number, 48 px wide, measures 47.
  printed(`the panel of “${LOOK}” for a text`, await boxAtRest(panel))
  expect([ofText.includes('Fill'), ofText.includes('Border'), (await box(panel.locator('.insp-narrow')))[2]]).toEqual([false, true, 48])
  expect(errors).toEqual([])
})

test('Background and text colours… in the list of commands opens Look for the pressed shape, the keyboard in its first field, and Esc gives the keys back to the drawing; where a run is read it opens the page Properties', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const chooser = await titleOf(page, 'shape.colours')
  const agent = await shapeCalled(page, AGENT)
  /** The command, found in the list of commands by its own title and run by Return. */
  const byTheList = async () => {
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.getByRole('listbox', { name: 'Commands' })).toBeVisible()
    await page.keyboard.type(chooser.replace('…', ''))
    await expect(page.getByRole('option').first()).toContainText(chooser)
    await page.keyboard.press('Enter')
  }
  await pressShape(page, agent)
  await byTheList()
  const panel = page.locator(PANEL)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  await expect(panel.locator(COLOUR).first()).toBeFocused()
  expect(await pageAtRight(page)).toBe(false)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  expect([await page.evaluate(() => document.activeElement === document.body), await selected(page)]).toEqual([true, [agent]])

  // Over the open rows of a run it opens the colours in their place.
  await press(page, word(page, WHAT_IT_DOES))
  await expect(panel).toHaveAttribute('aria-label', WHAT_IT_DOES)
  await byTheList()
  await expect(panel).toHaveCount(1)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  await page.keyboard.press('Escape')

  // Where a run is read the line holds no “Look”, and the command opens the page Properties.
  await press(page, place(page, 'Observe'))
  await inView(page, 'observe')
  await runReady(page)
  await pressShape(page, agent)
  await wordsAre(page, [await titleOf(page, BREAKPOINT), MORE])
  expect(await pageAtRight(page)).toBe(false)
  await byTheList()
  await expect.poll(() => pageAtRight(page)).toBe(true)
  await expect(page.locator(`.side ${COLOURS}`)).toHaveCount(1)
  await expect(panel).toHaveCount(0)
  expect(errors).toEqual([])
})

/*
 * A PRESSED CONNECTOR: its bar comes over it. “What it is”, “Look”, “Delete” and “More” stand at the right end of
 * the tool line; the first two open, above the line, a part of what the page Properties holds for a connector.
 * No “Rename” stands there: Return opens its label. Reverse and the rest of its tools stay a right click.
 */

/** A connector of the example that hands work on, from “Chat message” to “Slack”: a pointer meets it between its two shapes. */
const HANDS_ON = 'e_chat_message_to_slack'
const REVERSE = 'style.reverse'

interface Connector {
  id: string
  source: { nodeId: string }
  target: { nodeId: string }
  style: { dash: string }
  factory?: { role?: string }
}

const connector = (page: Page, id: string) => page.evaluate((line) => window.__app.useDoc.getState().doc.edges[line] as Connector, id)
const pressedNow = (page: Page) => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
/** The names of the fields of an open panel, in their order. */
const fieldsOf = (panel: Locator) => panel.locator('.k-field__label').allTextContents()
/** Whether a panel stands whole inside the window, over its word. */
const wholeOver = ([x, y, width, height]: number[], over: number[]) => [x >= 0, y >= 0, x + width <= 1280, y + height <= over[1]]

/**
 * Where a pointer meets a connector: it goes from the connector's first shape towards its second until the stage
 * says that it is on the connector, and rests there.
 */
async function pointerOn(page: Page, { id, source, target }: Connector): Promise<{ x: number; y: number }> {
  const [from, to] = [await shapeOnPage(page, source.nodeId), await shapeOnPage(page, target.nodeId)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  for (let step = 1; step < steps; step++) {
    const at = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps }
    await page.mouse.move(at.x, at.y)
    if ((await ui<string | null>(page, 'hoveredEdgeId')) === id) return at
  }
  throw new Error(`the pointer met no connector ${id} between its two shapes`)
}

test('a press on a connector brings its bar and four words; What it is, Call: it is a call; Look, the dashes; Return opens its label; a right click, Reverse turns it', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const [remove, reverse] = [await titleOf(page, DELETE), await titleOf(page, REVERSE)]
  const lineOfFour = async () => [await boxes(page.locator(BUTTONS)), await box(page.locator(PLAY_BUTTON))]
  const withNothingPressed = await lineOfFour()
  const was = await connector(page, HANDS_ON)

  // The press, where the pointer meets the connector: its bar comes onto the drawing; four words stand at the line's right end, and nothing of the line has moved.
  const at = await pointerOn(page, was)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => pressedNow(page)).toEqual({ nodeIds: [], edgeIds: [HANDS_ON] })
  await wordsAre(page, [WHAT_IT_IS, LOOK, remove, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)
  expect(await lineOfFour(), 'the line’s three and “Play” with a connector pressed').toEqual(withNothingPressed)
  expect(await word(page, WHAT_IT_IS).getAttribute('title')).toBeNull()
  await expect(word(page, LOOK)).toHaveAttribute('title', LINE_LOOK_HOLDS)

  // What it is: the panel under the word's name, whole inside the window above its word; its first row is “This is”, and a hand-off has “When”.
  const panel = page.locator(PANEL)
  const is = word(page, WHAT_IT_IS)
  await press(page, is)
  await expect(panel).toHaveAttribute('aria-label', WHAT_IT_IS)
  const ofHandOff = await boxAtRest(panel)
  expect(wholeOver(ofHandOff, await box(is)), `the panel ${JSON.stringify(ofHandOff)} stands inside the window, over its word`).toEqual([true, true, true, true])
  printed(`the panel of “${WHAT_IT_IS}” for a hand-off`, ofHandOff)
  expect((await fieldsOf(panel)).slice(0, 2)).toEqual(['This is', 'When'])
  const kinds = panel.getByRole('radiogroup', { name: 'This is', exact: true })
  await expect(kinds.getByRole('radio', { name: 'Hand-off', exact: true })).toHaveAttribute('aria-checked', 'true')

  // Call: it is a call at once, and the panel stays, with a call's rows.
  await press(page, kinds.getByRole('radio', { name: 'Call', exact: true }))
  await expect.poll(async () => (await connector(page, HANDS_ON)).factory?.role).toBe('call')
  await expect(kinds.getByRole('radio', { name: 'Call', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => fieldsOf(panel)).toContain('Times')
  const ofCall = await boxAtRest(panel)
  expect(wholeOver(ofCall, await box(is)), `the panel ${JSON.stringify(ofCall)} stands inside the window, over its word`).toEqual([true, true, true, true])
  printed(`the panel of “${WHAT_IT_IS}” for a call`, ofCall)

  // Look: the one panel, under the page's title of the line's look; the dashes take at once and the panel stays; Esc closes it and the keys are the drawing's.
  const look = word(page, LOOK)
  await press(page, look)
  await expect(panel).toHaveCount(1)
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  const ofLook = await boxAtRest(panel)
  expect(wholeOver(ofLook, await box(look)), `the panel ${JSON.stringify(ofLook)} stands inside the window, over its word`).toEqual([true, true, true, true])
  printed(`the panel of “${LOOK}” for a connector`, ofLook)
  expect((await fieldsOf(panel)).slice(0, 3)).toEqual(['Path', 'Line', 'Dashes'])
  const dashes = panel.getByRole('radiogroup', { name: 'Dashes', exact: true })
  await press(page, dashes.getByRole('radio', { checked: false }).first())
  await expect.poll(async () => (await connector(page, HANDS_ON)).style.dash).not.toBe(was.style.dash)
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  expect([await page.evaluate(() => document.activeElement === document.body), await pressedNow(page)]).toEqual([true, { nodeIds: [], edgeIds: [HANDS_ON] }])

  // Return opens its label in place; Esc puts the field away.
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toBeFocused()
  expect(await ui(page, 'editing')).toEqual({ type: 'edge', id: HANDS_ON })
  await page.keyboard.press('Escape')
  await expect(page.locator(NAME)).toHaveCount(0)

  // A right click on it opens today's menu: Reverse turns the connector, and its words stand on beside the bar.
  await page.mouse.click(at.x, at.y, { button: 'right' })
  const row = page.getByRole('menu').first().locator('[role^="menuitem"]').filter({ hasText: reverse })
  await expect(row).toHaveCount(1)
  await press(page, row)
  await expect.poll(async () => [(await connector(page, HANDS_ON)).source.nodeId, (await connector(page, HANDS_ON)).target.nodeId]).toEqual([was.target.nodeId, was.source.nodeId])
  await wordsAre(page, [WHAT_IT_IS, LOOK, remove, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)
  expect(errors).toEqual([])
})
/*
 * SEVERAL PRESSED THINGS: the bar comes over them too. Several shapes have “Put in…”, “What it does”, “Look”,
 * “Delete” and “More”: “Put in…” is the button of its command, and the two words open their part for all the
 * pressed shapes. Shapes that are caught together with connectors have “Put in…” from two shapes on, “Delete”
 * and “More”.
 */

const PUT_IN = 'shape.putIn'
/** Two shapes of the example that stand on one layer, side by side: “Put in…” draws its zone round shapes of one layer. */
const SIDE_BY_SIDE = ['Coding agent', PRESSED_SHAPE]
/** Two shapes of the example with a connector between them and room around the pair: what one box catches. */
const JOINED = ['Task', 'Pull request']
/** The menu that “Put in…” opens, by its name, and the names of its rows in their order. */
const putInMenu = (page: Page) => page.getByRole('menu', { name: 'Put in a zone' })
const putInRows = (page: Page) => putInMenu(page).locator('.k-menu__label').allTextContents()
/** How the head of “More” counts several pressed things. */
const counted = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

test('several shapes pressed: the bar of several; Put in… opens today’s menu; Look colours them all', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const [putIn, remove] = [await titleOf(page, PUT_IN), await titleOf(page, DELETE)]
  const [first, second] = [await shapeCalled(page, SIDE_BY_SIDE[0]), await shapeCalled(page, SIDE_BY_SIDE[1])]
  const lineOfFour = async () => [await boxes(page.locator(BUTTONS)), await box(page.locator(PLAY_BUTTON))]
  const withNothingPressed = await lineOfFour()
  const count = await nodeCount(page)

  // A press on one shape, then Shift and a press on a second: nothing comes onto the drawing; five words stand at the line's right end, and nothing of the line has moved.
  await pressShape(page, first)
  await page.keyboard.down('Shift')
  await pressAt(page, await shapeOnPage(page, second))
  await page.keyboard.up('Shift')
  await expect.poll(() => selected(page)).toEqual([first, second])
  await wordsAre(page, [putIn, WHAT_IT_DOES, LOOK, remove, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)
  expect(await lineOfFour(), 'the line’s three and “Play” with two shapes pressed').toEqual(withNothingPressed)

  // Look, Fill, Orange: both shapes are orange at once, and the panel stays.
  const [[fillBefore]] = [await fillAndBold(page, first)]
  const panel = page.locator(PANEL)
  await press(page, word(page, LOOK))
  await expect(panel).toHaveAttribute('aria-label', LOOK)
  const fill = panel.locator(COLOUR).first()
  await expect(fill).toBeFocused()
  await press(page, fill)
  await press(page, page.locator(COLOURS_OPEN).getByRole('radio', { name: 'Orange', exact: true }))
  await expect(fill).toHaveAttribute('aria-label', /: Orange\b/)
  const [[orange], [orangeToo]] = [await fillAndBold(page, first), await fillAndBold(page, second)]
  expect([orange !== fillBefore, orangeToo], 'both shapes wear the one colour that was chosen').toEqual([true, orange])
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator(COLOURS_OPEN)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  expect(await selected(page)).toEqual([first, second])

  // More: a list under the number of what is pressed.
  await press(page, word(page, MORE))
  await expect(page.locator(HEAD).first()).toHaveText(moreOf(counted(2, 'shape')))
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // Put in…: today's menu of the command, the one that its key opens, row for row.
  await press(page, word(page, putIn))
  await expect(putInMenu(page)).toBeVisible()
  const rows = await putInRows(page)
  expect(rows.length).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(putInMenu(page)).toHaveCount(0)
  await page.keyboard.press('Alt+i')
  await expect(putInMenu(page)).toBeVisible()
  expect(await putInRows(page)).toEqual(rows)
  await page.keyboard.press('Escape')
  await expect(putInMenu(page)).toHaveCount(0)

  // A row of it draws its zone round both shapes, and the bar stands over the zone; Undo takes the zone back.
  await press(page, word(page, putIn))
  await press(page, putInMenu(page).getByRole('menuitem').first())
  await expect.poll(() => nodeCount(page)).toBe(count + 1)
  await expect(page.locator(BAR)).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodeCount(page)).toBe(count)
  // Two shapes of two layers: no one zone goes round them. “Put in…” is greyed and still takes a press: the place line then says why, and no menu opens.
  await page.keyboard.press('Escape')
  await expect.poll(() => selected(page)).toEqual([])
  const onAnotherLayer = await shapeCalled(page, AGENT)
  await pressShape(page, onAnotherLayer)
  await page.keyboard.down('Shift')
  await pressAt(page, await shapeOnPage(page, second))
  await page.keyboard.up('Shift')
  await expect.poll(() => selected(page)).toEqual([onAnotherLayer, second])
  const resting = word(page, putIn)
  await expect(resting).toHaveAttribute('aria-disabled', 'true')
  expect(await resting.evaluate((one: HTMLButtonElement) => [one.disabled, getComputedStyle(one).opacity]), 'not disabled for the browser, and as grey as a disabled button of the kit').toEqual([false, '0.45'])
  await press(page, resting)
  await expect(page.locator(SAID)).toHaveText('These shapes stand on 2 layers: select shapes of one layer.')
  await expect(putInMenu(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('shapes and connectors caught by one Cmd-drag: Delete and More', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const [putIn, remove] = [await titleOf(page, PUT_IN), await titleOf(page, DELETE)]
  const [first, second] = [await shapeCalled(page, JOINED[0]), await shapeCalled(page, JOINED[1])]
  const [shapes, connectors] = [await nodeCount(page), await edgeCount(page)]

  // One box round the two shapes, drawn from an empty place with the key that is Cmd on a Mac: it catches the shapes and the connector between them.
  const [a, b] = [await shapeOnPage(page, first), await shapeOnPage(page, second)]
  const from = { x: Math.min(a.x, b.x) - 30, y: Math.min(a.y, b.y) - 30 }
  const to = { x: Math.max(a.x, b.x) + 30, y: Math.max(a.y, b.y) + 30 }
  await page.mouse.move(from.x, from.y, { steps: 3 })
  expect([await ui(page, 'hoveredNodeId'), await ui(page, 'hoveredEdgeId')], 'the box begins on an empty place').toEqual([null, null])
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('ControlOrMeta')
  await settled(page)
  const caught = await pressedNow(page)
  expect([caught.nodeIds.includes(first), caught.nodeIds.includes(second), caught.edgeIds.length > 0], `what the box caught: ${JSON.stringify(caught)}`).toEqual([true, true, true])

  // The bar of both kinds comes onto the drawing: “Put in…”, “Delete” and “More” stand at the line's right end, and no word that opens a part.
  await wordsAre(page, [putIn, remove, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)
  await expect(page.locator(`${PRESSED} .lean-pressed__opens`)).toHaveCount(0)

  // More: a list under the numbers of what is pressed, the shapes before the connectors.
  await press(page, word(page, MORE))
  await expect(page.locator(HEAD).first()).toHaveText(moreOf(`${counted(caught.nodeIds.length, 'shape')} and ${counted(caught.edgeIds.length, 'connector')}`))
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // Delete: all of it goes, with the connectors that ended at the shapes; the place line says what went, and Undo brings it back.
  await press(page, word(page, remove))
  await expect.poll(() => nodeCount(page)).toBe(shapes - caught.nodeIds.length)
  const went = connectors - (await edgeCount(page))
  expect(went).toBeGreaterThanOrEqual(caught.edgeIds.length)
  await expect(page.locator(SAID)).toHaveText(deletedSays({ shapes: caught.nodeIds.length, connectors: went }, '⌘Z').replace(/ ⌘Z brings (?:it|them) back\.$/, ''))
  await expect(page.locator(PRESSED)).toHaveCount(0)
  await press(page, page.locator(UNDO))
  await expect.poll(async () => [await nodeCount(page), await edgeCount(page)]).toEqual([shapes, connectors])
  expect(errors).toEqual([])
})

/** The signs of breakpoints that the stage draws: "break:0", "break:1" … for the plain ones, "break:stopped" for the one a run stands at. */
const signs = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const names: string[] = []
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean }) => {
      if (/^break:/.test(object.name) && object.visible) names.push(object.name)
    })
    return names.sort()
  })

test('in Observe a pressed shape brings Set a breakpoint beside More: a press sets it, the sign stands over the shape and the word reads Clear the breakpoint; Play stops the run there and the chip says so; a second press clears it; over a zone the word is grey and says why; in Build and on a plain diagram it is a row of More', async ({ page }) => {
  test.slow()
  const errors = await opened(page, `${LEAN}&view=observe`)
  await runReady(page)
  const shape = await shapeCalled(page, PRESSED_SHAPE)
  await pressShape(page, shape)
  const toSet = await titleOf(page, BREAKPOINT)
  await wordsAre(page, [toSet, MORE])
  await expect(page.locator(BAR)).toHaveCount(1)

  // At a rest of the pointer: the title, the second line, and the caps of the command's first key that is no function key.
  const keys = await page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).keys as string[], BREAKPOINT)
  const onNoFunctionKey = keys.find((chord) => !/^F\d+$/.test(chord.split('+').at(-1)!))!.split('+')
  const rest = await middle(word(page, toSet))
  await page.mouse.move(rest.x, rest.y, { steps: 4 })
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  const tipSays = await tip.evaluate((one) => one.firstElementChild?.textContent ?? '')
  expect([tipSays.startsWith(`${toSet}. `), /\S\.$/.test(tipSays.slice(toSet.length + 2))], `the tip “${tipSays}”: the title, then a second sentence`).toEqual([true, true])
  const caps = await tip.locator('kbd kbd').allTextContents()
  expect([caps.length, caps.at(-1), caps.filter((cap) => /^F\d+$/.test(cap))], `the caps ${JSON.stringify(caps)} of ${onNoFunctionKey.join('+')}`).toEqual([onNoFunctionKey.length, onNoFunctionKey.at(-1), []])

  // A press: the sign stands over the shape and says it, no message does; the shape is still pressed, and the word says what the next press does.
  await press(page, word(page, toSet))
  await expect.poll(() => signs(page)).toEqual(['break:0'])
  const toClear = await titleOf(page, BREAKPOINT)
  expect(toClear).not.toBe(toSet)
  await wordsAre(page, [toClear, MORE])
  expect([await ui(page, 'toasts'), await selected(page)]).toEqual([[], [shape]])

  // Play: the run stops at the shape, and the chip of the place line says so.
  await page.keyboard.press(PLAY_KEY)
  await expect(page.locator(`${STOP_CHIP} .lean-chip__words`)).toContainText(PRESSED_SHAPE, { timeout: 100_000 })
  await expect.poll(() => signs(page)).toEqual(['break:stopped'])
  await wordsAre(page, [toClear, MORE])

  // A second press clears it: no sign, the place line says so, and the word reads its first title.
  await press(page, word(page, toClear))
  await expect.poll(() => signs(page)).toEqual([])
  await expect(page.locator(SAID)).toHaveText(/\S/)
  const clearSays = await page.locator(SAID).innerText()
  expect((await ui<Array<{ message: string }>>(page, 'toasts')).map((one) => one.message), 'what the command said of the clear').toContain(clearSays)
  await wordsAre(page, [toSet, MORE])

  // A zone takes no breakpoint: the word is grey, and a press says the command's own reason and sets nothing.
  const zone = await shapeCalled(page, ZONE)
  await viewAtRest(page)
  await pressAt(page, await cornerOf(page, zone))
  await expect.poll(() => selected(page)).toEqual([zone])
  const overZone = word(page, await titleOf(page, BREAKPOINT))
  await expect(overZone).toHaveAttribute('aria-disabled', 'true')
  await press(page, overZone)
  await expect(page.locator(SAID)).not.toHaveText(clearSays)
  const why = await page.locator(SAID).innerText()
  expect(await signs(page)).toEqual([])
  // The reason is the command's: the tip of the grey word ends in it.
  const grey = await middle(overZone)
  await page.mouse.move(grey.x - 60, grey.y - 40, { steps: 2 })
  await page.mouse.move(grey.x, grey.y, { steps: 4 })
  await expect(tip).toBeVisible()
  expect((await tip.evaluate((one) => one.firstElementChild?.textContent ?? '')).endsWith(why), `the tip ends in “${why}”`).toBe(true)

  // Build: the line holds the words of drawing, and the same command is a row of “More” of the pressed shape, with its key.
  await press(page, place(page, 'Build'))
  await inView(page, 'build')
  await pressShape(page, shape)
  await expect(word(page, await titleOf(page, BREAKPOINT))).toHaveCount(0)
  await press(page, word(page, MORE))
  await expect(rowOf(page, BREAKPOINT).locator('.k-menu__label')).toHaveText(await titleOf(page, BREAKPOINT))
  const rowCaps = await rowOf(page, BREAKPOINT).locator('kbd kbd').allTextContents()
  expect([rowCaps.length, rowCaps.at(-1)], `the caps ${JSON.stringify(rowCaps)} of the row`).toEqual([onNoFunctionKey.length, onNoFunctionKey.at(-1)])
  await press(page, rowOf(page, BREAKPOINT))
  await expect.poll(async () => (await signs(page)).length).toBe(1)

  // A plain diagram: the row is there too.
  errors.push(...(await openApp(page, `${LEAN}&app=basic`)))
  await pressShape(page, await shapeCalled(page, PRESSED_SHAPE))
  await press(page, word(page, MORE))
  await expect(rowOf(page, BREAKPOINT).locator('.k-menu__label')).toHaveText(await titleOf(page, BREAKPOINT))
  expect(errors).toEqual([])
})

/** The command that opens the menu of what goes with a shape, and the first row of that menu for an agent, as the table of what goes with a shape names it (src/model/goesWith.ts). */
const GOES_WITH = 'suggest.open'
const MEMORY = 'Memory'
const UNDO_KEY = 'edit.undo'

test('in Build More of a pressed agent holds the command that adds what goes with it: a press opens the menu of what goes with the shape, whole inside the window and over the tool line; Memory adds a memory joined to the agent, the agent still pressed, and one Undo takes it back; the key of the command opens the same menu; a zone has no such row, and in Observe the agent has none', async ({ page }) => {
  test.slow()
  await tellPlatform(page, 'windows')
  const errors = await opened(page, LEAN)
  const [title, shape] = [await titleOf(page, GOES_WITH), await shapeCalled(page, PRESSED_SHAPE)]
  const row = rowOf(page, GOES_WITH)
  const menu = page.getByRole('menu')
  /** “More” of what is pressed, open under its head. */
  const openMore = async (name: string) => {
    await press(page, word(page, MORE))
    await expect(page.locator(HEAD).first()).toHaveText(moreOf(name))
  }

  // More of the agent: the row says its command's own title and can run; the line holds no word of it.
  await pressShape(page, shape)
  expect(await page.locator(WORDS).allTextContents()).not.toContain(title)
  await openMore(PRESSED_SHAPE)
  await expect(row.locator('.k-menu__label')).toHaveText(title)
  await expect(row).not.toHaveAttribute('aria-disabled', 'true')

  // A press: the list goes and the menu of the command stands, whole inside the window and over the tool line.
  const [shapes, connectors, joined] = [await nodeCount(page), await edgeCount(page), await connectorsAt(page, shape)]
  await press(page, row)
  await expect(page.locator(HEAD)).toHaveCount(0)
  await expect(menu).toHaveCount(1)
  const name = (await menu.getAttribute('aria-label'))!
  const [x, y, width, height] = await boxAtRest(menu)
  const line = await box(page.locator(LINE))
  expect([x >= 0, y >= 0, x + width <= 1280, y + height <= line[1]], `the menu ${JSON.stringify([x, y, width, height])} stands inside the window, over the tool line ${JSON.stringify(line)}`).toEqual([true, true, true, true])

  // Memory: one shape and one connector more, at the agent, which is still pressed; no name is open, and the place line names both.
  await press(page, menu.getByRole('menuitem').filter({ has: page.locator('.k-menu__label').getByText(MEMORY, { exact: true }) }))
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect.poll(() => edgeCount(page)).toBe(connectors + 1)
  expect([await connectorsAt(page, shape), await selected(page), await ui(page, 'editing')]).toEqual([joined + 1, [shape], null])
  const made = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string }>).at(-1)!.label)
  await expect(page.locator(SAID)).toContainText(made)
  await expect(page.locator(SAID)).toContainText(PRESSED_SHAPE)

  // One Undo takes both back.
  await pressChord(page, await chordOf(page, UNDO_KEY), 'windows')
  await expect.poll(() => nodeCount(page)).toBe(shapes)
  await expect.poll(() => edgeCount(page)).toBe(connectors)

  // The key of the command opens the same menu; Escape closes it.
  await pressShape(page, shape)
  await pressChord(page, await chordOf(page, GOES_WITH), 'windows')
  await expect(menu).toHaveAttribute('aria-label', name)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  // A zone has nothing that goes with it: its list has the rows of every shape and no such row.
  const zone = await shapeCalled(page, ZONE)
  await viewAtRest(page)
  await pressAt(page, await cornerOf(page, zone))
  await expect.poll(() => selected(page)).toEqual([zone])
  await openMore(ZONE)
  await expect(rowOf(page, OPTIONS)).toHaveCount(1)
  await expect(row).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Where a run is read the list of the agent has no such row.
  await press(page, place(page, 'Observe'))
  await inView(page, 'observe')
  await runReady(page)
  await pressShape(page, shape)
  await openMore(PRESSED_SHAPE)
  await expect(rowOf(page, OPTIONS)).toHaveCount(1)
  await expect(row).toHaveCount(0)
  expect(errors).toEqual([])
})
