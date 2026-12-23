import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { BASIC, CLASSIC_BARS_HERE, CONNECT, EXAMPLE_IN_FRONT, landsConnected, landsInTheMiddle, MORE_ROWS, NOTHING_TO_PLAY, PLACE_SAYS, PLAY, scenarioIs, SHAPE, TEXT, TOOLS, TYPE_ADDS_A_SHAPE, typeItsName } from '../src/factory/words/leanLines.ts'
import { TO_CLASSIC, TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { shippedPacks } from '../src/testing/packFolders.ts'
import { ALONE_KEY, byCategory, drag, edgeCount, ENTER_WORD, gridStep, lastNodeIds, nodeCount, nodePosition, onDrawing, openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { STEP_CARD } from '../src/ui/runDebug/ids.ts'
import { PLAY_KEY, pressChord, pressOrRun } from './keys.ts'

/*
 * THE TOOL LINE OF THE SIMPLE UI (UI-v2; the owner's request 122, step 6 of its design): one line of worded
 * buttons above the foot line, in the status bar's cell, in the seven places and in Basic, at one height. Its
 * first button is "Shape…", which opens the list of shapes: a field; with nothing typed the library's families,
 * their names at the left and one family's kinds at the right; under typed letters the kinds of shape that the
 * list of commands gives for them; Return lands the lit one, connected from the selected shape, and with Option
 * held on its own; a row carried onto the drawing lands where it is let go. Beside it stand "Connect" and "Text",
 * each lit while its tool is in the hand and put down by a second press. In Build a fourth stands apart from the
 * three, "Play", grey until a piece of work can be played; with it there, Build's run bar is not on the drawing
 * while no run is in hand. Where the line stands, the sentences
 * and the two cards of an empty drawing that named the shapes on the left name "Shape…". The simple UI has no rail
 * of tools and shapes at the left: the drawing has the window's width, and is 40 px less high than it was. The
 * classic UI has no such line and is what it was. By real keys and a real pointer, at 1280 x 720. What is
 * pinned in px: the status bar's cell (66: the tool line's 40 over the foot line), the two lines in it, and the
 * stage (1280 x 544 with nothing under the drawing). The line's words are read from their file, never typed here.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the size of the interface's text (src/ui/settings). */
const TEXT_KEY = 'superglass.textSize'
const BUILD = 'sample=ai-software-factory&mode=2d'
const LEAN = `shell=lean&${BUILD}`
const TOP = '[data-testid="lean-top"]'
const STAGE = '[data-testid="stage"]'
/**
 * The status bar's cell, and in it the tool line over the foot line: its three tools, their words in the line's
 * order, and "Shape…" by its word. "Play", which stands apart from the three in Build alone, is none of them,
 * nor is the scenario's picker, which stands before "Play" once it was asked for: they have cases of their own,
 * near the file's end.
 */
const CELL = '.app__status'
const LINE = '[data-testid="lean-tools"]'
const PLAY_BUTTON = `${LINE} button.lean-tools__play`
const BUTTONS = `${LINE} button.lean-tools__button:not(.lean-tools__play)`
const WORDS = `${BUTTONS} .k-btn__label`
const SHAPE_BUTTON = `${BUTTONS}:has(.k-btn__label:text-is("${SHAPE}"))`
/** Where the name of a shape is typed on the drawing. */
const NAME_FIELD = '.so-editor__input'
/** On an empty drawing: Build's card with its sentence and its filled button, the first line of a plain diagram's words, and the sentence in the cell's foot (the foot line's, and the classic status bar's). */
const CARD = '[data-testid="build-start"]'
const CARD_SAYS = `${CARD} .build-start__hint`
const CARD_ADDS = `${CARD} button[data-command="help.palette"]`
const PLAIN_SAYS = '[data-testid="first-run-hints"] li:first-child'
const SENTENCE = `${CELL} .chrome-status__hint`
/** A factory and a plain diagram as the page opens them, before the drawing is emptied. */
const FACTORY = 'app=factory&view=build&mode=2d'
const PLAIN = 'app=basic&mode=2d'
const FOOT = '[data-testid="lean-foot"]'
/** The list of shapes that “Shape…” opens: its field, its rows, and the line under the field that says where a press lands. */
const LIST = '.lean-shapes'
const FIELD = `${LIST} input`
const ROWS = `${LIST} [role="option"]`
const LANDS = `${LIST} .lean-shapes__lands`
/** The line under the field while Return would connect the lit kind from the selected shape, `name`. */
const connectsFrom = (name: string): string => landsConnected(name, ALONE_KEY, ENTER_WORD)
/** In the list: the families' names at its left, AWS's door under those that roll, the cloud makers' names under the door, and the strip under the rows. */
/** The column in which the names roll. */
const COLUMN = `${LIST} .lean-shapes__groups`
/** Every name: those that roll, then the cloud makers'. The door is no name. */
const NAMES = `${LIST} .lean-shapes__names .lean-shapes__group:not(.lean-shapes__door)`
const DOOR = `${LIST} .lean-shapes__door`
const STRIP = `${LIST} .lean-shapes__strip`
/** The field of a shape's name while it is open on the drawing. */
const NAME = '[data-testid="label-editor"] textarea'
/** A plain diagram in the simple UI, with a few shapes on it. */
const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
/** In the foot line: the red button of work that would be lost, the way back to the classic UI, and the distraction-free build's own button. */
const WARNING = `${FOOT} .lean-foot__kept .chrome-keeping`
const SWITCH = 'button.chrome-status__shell'
const MODE_BACK = `${CELL} .modes-status__back`
/** The boxes of the cell and its two lines while the tool line stands, and the height the page then computes for the cell. */
const CELL_BOX = [0, 654, 1280, 66]
const LINE_BOX = [0, 655, 1280, 40]
const FOOT_BOX = [0, 695, 1280, 25]
/** A file of the lines' folder by its address: under its folder on the development server, a chunk of its name on a built copy. */
const OF_FOLDER = /\/src\/ui\/lean\/|\/assets\/lean-[\w-]+\.(js|css)/
/** The seven places, by the name each sentence begins with, in the top line's order. */
const SEVEN = Object.entries(PLACE_SAYS).map(([view, says]) => ({ view, name: says.slice(0, says.indexOf(':')) }))

const root = (page: Page) => page.locator('.app')
const hasTheClass = (page: Page): Promise<boolean> => root(page).evaluate((app) => app.classList.contains('app--tool-line'))
const place = (page: Page, name: string) => page.locator(TOP).getByRole('tab', { name, exact: true })
const listIsOpen = (page: Page, open: boolean) => expect(page.locator(LIST)).toHaveCount(open ? 1 : 0)
/** The list of commands, which the card's button opens in the classic UI. */
const commandsAreOpen = (page: Page, open: boolean) => page.waitForFunction((wanted) => (window.__app.useUI.getState().dialog === 'palette') === wanted, open)
const box = async (locator: Locator): Promise<number[]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map((n) => Math.round(n * 10) / 10)
}

/** The height that every part of the page reads for the status bar's cell (--statusbar-h), as the page computes it. */
const cellHeight = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'))
    probe.style.cssText = 'position: fixed; left: -9px; width: 1px; height: var(--statusbar-h)'
    const { height } = probe.getBoundingClientRect()
    probe.remove()
    return height
  })

/** A tool of the line by its word; which of the line's buttons are lit, in its order; and the tool in the hand. */
const tool = (page: Page, word: string) => page.locator(LINE).getByRole('button', { name: word, exact: true })
const lit = (page: Page): Promise<boolean[]> => page.locator(BUTTONS).evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-pressed') === 'true'))
const inHand = (page: Page) => ui<string>(page, 'tool')
/** Whether the keyboard is on a button of the tool line. */
const keyboardOnLine = (page: Page): Promise<boolean> => page.evaluate((line) => document.activeElement?.closest(line) != null, LINE)

/** The cell, the tool line, the foot line and the height the page computes for the cell. */
const twoLines = async (page: Page) => [await box(page.locator(CELL)), await box(page.locator(LINE)), await box(page.locator(FOOT)), await cellHeight(page)]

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

/** A new, empty drawing in the page that is open, by the command's own key. */
async function emptied(page: Page): Promise<void> {
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page), { message: 'the drawing is empty' }).toBe(0)
  await viewAtRest(page)
}

/** The sentences of an empty drawing, classic and where the tool line stands, around the key that the page prints for the list of commands. */
const emptySays = (key: string) => ({
  classic: {
    card: `Press ${key} and type what you want: person, AI agent, queue. Or pick a part on the left, or double-click the stage and type.`,
    build: `Press ${key} to add a shape by its name, or double-click the stage and type.`,
    plainCard: /, to add a box and type its name, or drag a shape in from the left$/,
    plain: 'Double-click anywhere to add a box. Pick other shapes from the rail on the left.',
  },
  byToolLine: {
    card: `Press ${key} and type what you want: person, AI agent, queue. Or pick one from “${SHAPE}” under the drawing, or double-click the stage and type.`,
    build: `${TYPE_ADDS_A_SHAPE}, or double-click the stage and type.`,
    plainCard: TYPE_ADDS_A_SHAPE,
    plain: `Double-click anywhere to add a box. Pick other shapes from “${SHAPE}”.`,
  },
})

/** One press of the pointer on what the locator finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, on: Locator): Promise<void> {
  const [x, y, width, height] = await box(on)
  const at = { x: x + width / 2, y: y + height / 2 }
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

test('“Shape…” stands on a line of its own above the foot line, in the seven places and in Basic: the line is 40 px high in a cell of 66, the foot line under it has the height it had, the stage is 1280 by 544 with nothing under the drawing, and neither line moves at a press on a place’s name', async ({ page }) => {
  const errors = await opened(page, LEAN)
  expect(await hasTheClass(page)).toBe(true)
  await expect(page.locator(LINE)).toHaveAttribute('aria-label', TOOLS)
  await expect(page.locator(SHAPE_BUTTON)).toHaveCount(1)
  await expect(page.locator(`${SHAPE_BUTTON} .k-btn__label`)).toHaveText(SHAPE)
  expect(await twoLines(page), 'the cell, the tool line, the foot line, and the height the page computes for the cell').toEqual([CELL_BOX, LINE_BOX, FOOT_BOX, 66])
  expect(await box(page.locator(STAGE)), 'the stage in Build').toEqual([0, 110, 1280, 544])
  const button = await box(page.locator(SHAPE_BUTTON))
  expect([button[1] >= LINE_BOX[1], button[1] + button[3] <= LINE_BOX[1] + LINE_BOX[3]], '“Shape…” is whole on its line').toEqual([true, true])
  for (const { view, name } of SEVEN) {
    await press(page, place(page, name))
    await page.waitForFunction((open) => window.__app.useUI.getState().factoryView === open, view)
    await viewAtRest(page)
    expect([await twoLines(page), await box(page.locator(SHAPE_BUTTON))], `${name}: the two lines and “Shape…”`).toEqual([[CELL_BOX, LINE_BOX, FOOT_BOX, 66], button])
    const stage = await box(page.locator(STAGE))
    const under = await page.locator('.app__dock').evaluateAll((docks) => docks.reduce((sum, dock) => sum + dock.getBoundingClientRect().height, 0))
    expect([stage.slice(0, 3), Math.round((stage[1] + stage[3] + under) * 10) / 10], `${name}: the stage begins where it began, and it or the panel under it reaches down to the cell`).toEqual([[0, 110, 1280], CELL_BOX[1]])
  }
  await press(page, place(page, BASIC))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode !== 'factory')
  await viewAtRest(page)
  expect([await twoLines(page), await box(page.locator(SHAPE_BUTTON)), await box(page.locator(STAGE))], 'Basic: the two lines, “Shape…” and the stage').toEqual([[CELL_BOX, LINE_BOX, FOOT_BOX, 66], button, [0, 110, 1280, 544]])
  expect(errors).toEqual([])
})

/** Where a shape of the drawing is, held against the stage's box: true where its middle is in sight. */
async function inSight(page: Page, id: string): Promise<boolean> {
  const at = await shapeOnPage(page, id)
  const [x, y, width, height] = await box(page.locator(STAGE))
  return at.x > x && at.x < x + width && at.y > y && at.y < y + height
}

const label = (page: Page, id: string): Promise<string> => page.evaluate((node) => window.__app.useDoc.getState().doc.nodes[node].label as string, id)
const handAndMenus = (page: Page) => page.evaluate(() => [window.__app.useUI.getState().tool, window.__app.useUI.getState().placing, window.__app.useUI.getState().dialog, document.querySelectorAll('[role="menu"]').length])
/** How many lines the words of an element stand on. */
const linesOf = (locator: Locator): Promise<number> =>
  locator.evaluate((element) => {
    const words = document.createRange()
    words.selectNodeContents(element)
    return new Set([...words.getClientRects()].map((one) => Math.round(one.top))).size
  })
const connectors = (page: Page, from: string, to: string): Promise<number> =>
  page.evaluate(([source, target]) => Object.values(window.__app.useDoc.getState().doc.edges as Record<string, { source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => edge.source.nodeId === source && edge.target.nodeId === target).length, [from, to])

/** One shape by the list: a press on “Shape…”, the letters, Return (or `key` in its place), its name, Return. Answers the line that stood under the field before the Return, and the new shape's id. */
async function addByTheList(page: Page, letters: string, name: string, key = 'Enter'): Promise<{ said: string; id: string }> {
  const shapes = await nodeCount(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type(letters)
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
  const said = await page.locator(LANDS).innerText()
  await page.keyboard.press(key)
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect(page.locator(NAME)).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect.poll(() => label(page, id)).toBe(name)
  return { said, id }
}

test('a press on “Shape…” opens the list of shapes upward from the tool line, the keyboard in its field: “agent” typed lights an AI agent, the line under the field says where it will land, and one Return puts it in the middle of what is in sight with its name open; the name typed is the shape’s; Esc closes the list and adds nothing', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const shapes = await nodeCount(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await listIsOpen(page, true)
  await expect(page.locator(FIELD)).toBeFocused()
  expect(await page.evaluate(() => window.__app.useUI.getState().dialog), 'the list of commands stays closed').toBeNull()
  // The list stands over the drawing at the window's left, once it has come: its foot on the tool line, its head no higher than the drawing's.
  await page.locator(LIST).evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
  const list = await box(page.locator(LIST))
  expect([list[0] >= 0, list[0] + list[2] <= 1280, list[1] >= 110, list[1] + list[3] <= LINE_BOX[1]], 'the list is whole between the drawing’s head and the tool line').toEqual([true, true, true, true])
  await expect(page.locator(LANDS)).toHaveText(landsInTheMiddle(ENTER_WORD))
  await page.keyboard.type('agent')
  await expect(page.locator(ROWS).first()).toHaveAttribute('data-command', 'insert.concept.agent')
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
  expect(await box(page.locator(LIST)), 'the list keeps its box as rows come').toEqual(list)
  await page.keyboard.press('Enter')
  await listIsOpen(page, false)
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect(page.locator(NAME)).toBeFocused()
  const [added] = await lastNodeIds(page, 1)
  await page.keyboard.type('Planner')
  await page.keyboard.press('Enter')
  await expect.poll(() => label(page, added)).toBe('Planner')
  await viewAtRest(page)
  expect([await inSight(page, added), await handAndMenus(page)], 'the shape is in sight, the tool is Select, nothing is in the hand and no menu is open').toEqual([true, ['select', null, null, 0]])

  await page.keyboard.press('Escape')
  await press(page, page.locator(SHAPE_BUTTON))
  await listIsOpen(page, true)
  await page.keyboard.type('queue')
  await expect(page.locator(ROWS).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)
  expect([await nodeCount(page), await handAndMenus(page)]).toEqual([shapes + 1, ['select', null, null, 0]])
  expect(errors).toEqual([])
})

test('on a plain diagram: “box” typed into “Shape…” and Return put a box in the middle of what is in sight, its name open, joined to nothing; the next kind lands at that box’s right, connected from it, and the line under the field said so before the Return', async ({ page }) => {
  const errors = await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  expect(await page.evaluate(() => window.__app.useUI.getState().appMode)).toBe('basic')
  const lines = await edgeCount(page)
  const first = await addByTheList(page, 'box', 'Till')
  expect([first.said, await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].kind, first.id), await edgeCount(page)]).toEqual([landsInTheMiddle(ENTER_WORD), 'box', lines])
  await viewAtRest(page)
  expect(await inSight(page, first.id), 'the box is in sight').toBe(true)
  const second = await addByTheList(page, 'queue', 'Orders')
  expect([second.said, await connectors(page, first.id, second.id), await edgeCount(page)]).toEqual([connectsFrom('Till'), 1, lines + 1])
  const [box1, box2] = [await shapeOnPage(page, first.id), await shapeOnPage(page, second.id)]
  expect([box2.x > box1.x, Math.round(box2.y - box1.y)], 'at its right, level with it').toEqual([true, 0])
  expect(errors).toEqual([])
})

test('six named, connected shapes with no tool chosen and no menu opened: for each a press on “Shape…”, a few letters, Return, its name, Return; from the second on each lands at the right of the one before, connected from it, as the line said before the Return; one Undo takes the last shape with its name and its connector together', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const before = { shapes: await nodeCount(page), lines: await edgeCount(page) }
  const six = [
    ['agent', 'One'],
    ['queue', 'Two'],
    ['db', 'Three'],
    ['pr', 'Four'],
    ['person', 'Five'],
    ['agent', 'Six'],
  ]
  const made: Array<{ said: string; id: string }> = []
  for (const [letters, name] of six) {
    made.push(await addByTheList(page, letters, name))
    expect(await handAndMenus(page), `after “${name}”: the tool is Select, nothing is in the hand, no menu is open`).toEqual(['select', null, null, 0])
  }
  expect(made.map((one) => one.said)).toEqual([landsInTheMiddle(ENTER_WORD), ...six.slice(0, 5).map(([, name]) => connectsFrom(name))])
  for (let n = 1; n < made.length; n++) expect(await connectors(page, made[n - 1].id, made[n].id), `a connector from “${six[n - 1][1]}” to “${six[n][1]}”`).toBe(1)
  expect([await nodeCount(page), await edgeCount(page)]).toEqual([before.shapes + 6, before.lines + 5])
  // One Undo: the sixth shape, with its name and its connector, is gone together, and nothing else.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => [await nodeCount(page), await edgeCount(page)]).toEqual([before.shapes + 5, before.lines + 4])
  expect(await label(page, made[4].id)).toBe('Five')
  expect(errors).toEqual([])
})

for (const [where, query] of [
  ['Basic', `shell=lean&${PLAIN}`],
  ['Build', `shell=lean&${FACTORY}`],
] as const) {
  test(`in ${where}, a shape added by typing leaves at one Undo with the name first typed for it and the connector it came by, and one Redo brings them back together: the first shape of an empty drawing, a shape that landed connected, and a shape that landed on its own with Option held, its name ended by a click elsewhere`, async ({ page }) => {
    const errors = await opened(page, query)
    await emptied(page)
    const drawn = async () => [await nodeCount(page), await edgeCount(page)]
    const undo = () => page.keyboard.press('ControlOrMeta+z')
    const redo = () => page.keyboard.press('ControlOrMeta+Shift+z')

    const first = await addByTheList(page, 'agent', 'One')
    await undo()
    await expect.poll(drawn, { message: 'one Undo: the first shape is gone with its name' }).toEqual([0, 0])
    await redo()
    await expect.poll(async () => [await drawn(), await label(page, first.id)], { message: 'one Redo: the shape is back under the name typed for it' }).toEqual([[1, 0], 'One'])

    const at = await shapeOnPage(page, first.id)
    await page.mouse.click(at.x, at.y)
    await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([first.id])
    const second = await addByTheList(page, 'queue', 'Two')
    expect([second.said, await connectors(page, first.id, second.id)], 'the second shape landed connected from the first').toEqual([connectsFrom('One'), 1])
    await undo()
    await expect.poll(drawn, { message: 'one Undo: the shape, its name and its connector are gone together' }).toEqual([1, 0])
    expect(await label(page, first.id)).toBe('One')
    await redo()
    await expect.poll(async () => [await drawn(), await label(page, second.id), await connectors(page, first.id, second.id)], { message: 'one Redo: all three are back' }).toEqual([[2, 1], 'Two', 1])

    await press(page, page.locator(SHAPE_BUTTON))
    await expect(page.locator(FIELD)).toBeFocused()
    await page.keyboard.type('db')
    await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Alt+Enter')
    await expect.poll(() => nodeCount(page)).toBe(3)
    await expect(page.locator(NAME)).toBeFocused()
    const [third] = await lastNodeIds(page, 1)
    await page.keyboard.type('Three')
    const [x, y, width] = await box(page.locator(STAGE))
    await page.mouse.click(x + width - 40, y + 20)
    await expect(page.locator(NAME)).toHaveCount(0)
    expect([await label(page, third), await drawn()], 'the click elsewhere kept the name; the shape stands on its own').toEqual(['Three', [3, 1]])
    await undo()
    await expect.poll(drawn, { message: 'one Undo: the shape that landed on its own is gone with its name' }).toEqual([2, 1])
    await redo()
    await expect.poll(async () => [await drawn(), await label(page, third)], { message: 'one Redo: it is back under its name' }).toEqual([[3, 1], 'Three'])
    expect(errors).toEqual([])
  })
}

test('in Build, with a shape selected, Return with Option held lands the lit kind on its own: the line under the field named that key before, on one line; the kind stands in sight with its name open, connected to nothing, alone selected, nothing in the hand, and the page did not go to the whole screen; Return alone then lands the next kind connected; with nothing selected the line names no key, and Return with Option held lands the kind by itself', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  const first = await addByTheList(page, 'agent', 'Planner', 'Alt+Enter')
  expect([first.said, first.said.includes(ALONE_KEY), await nodeCount(page), await edgeCount(page)], 'nothing was selected: no key in the line, and no connector').toEqual([landsInTheMiddle(ENTER_WORD), false, 1, 0])

  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type('queue')
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(LANDS)).toHaveText(connectsFrom('Planner'))
  expect(await linesOf(page.locator(LANDS)), 'the line stands on one line').toBe(1)
  await page.keyboard.press('Alt+Enter')
  await listIsOpen(page, false)
  await expect.poll(() => nodeCount(page)).toBe(2)
  await expect(page.locator(NAME)).toBeFocused()
  const [alone] = await lastNodeIds(page, 1)
  await page.keyboard.type('Orders')
  await page.keyboard.press('Enter')
  await expect.poll(() => label(page, alone)).toBe('Orders')
  await viewAtRest(page)
  expect([await connectors(page, first.id, alone), await edgeCount(page), (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds, await inSight(page, alone)], 'no connector; “Planner” is let go and the new shape alone is selected, in sight').toEqual([0, 0, [alone], true])
  expect([await handAndMenus(page), await page.evaluate(() => document.fullscreenElement === null)], 'the tool is Select, nothing is in the hand, no menu is open; the key was the field’s: the page is not on the whole screen').toEqual([['select', null, null, 0], true])

  const joined = await addByTheList(page, 'db', 'Store')
  expect([joined.said, await connectors(page, alone, joined.id), await nodeCount(page), await edgeCount(page)], 'Return alone connects, as it did').toEqual([connectsFrom('Orders'), 1, 3, 1])
  expect(errors).toEqual([])
})

test('at 130 per cent at 1,024 px, with a shape of a short name selected, the line under the field names the key that lands the kind on its own and stands on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  const errors = await opened(page, LEAN)
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ step: '130' })), TEXT_KEY)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  await addByTheList(page, 'agent', 'Planner')
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type('queue')
  await expect(page.locator(LANDS)).toHaveText(connectsFrom('Planner'))
  expect(await linesOf(page.locator(LANDS)), 'the line stands on one line').toBe(1)
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)
  expect(errors).toEqual([])
})

test('at 130 per cent at 1,024 px the list of shapes stands whole in the window above the tool line, with its field, its line and its first row inside it; “Shape…” is whole on its line', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  const errors = await opened(page, LEAN)
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ step: '130' })), TEXT_KEY)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  const line = await box(page.locator(LINE))
  const button = await box(page.locator(SHAPE_BUTTON))
  expect([button[0] >= 0, button[0] + button[2] <= 1024, button[1] >= line[1], button[1] + button[3] <= line[1] + line[3]], '“Shape…” is whole on its line').toEqual([true, true, true, true])
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type('agent')
  await expect(page.locator(ROWS).first()).toBeVisible()
  // The list stands still before it and its parts are read: while it grows into its place every part of it is drawn smaller.
  await page.locator(LIST).evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
  const list = await box(page.locator(LIST))
  expect([list[0] >= 0, list[0] + list[2] <= 1024, list[1] >= 0, list[1] + list[3] <= line[1]], 'the list is whole in the window, above the tool line').toEqual([true, true, true, true])
  expect(list[2], 'the larger text does not widen the list: it keeps the 520 px of the usual text, about half of this window').toBeLessThanOrEqual(Math.max(520, 1024 / 2))
  for (const part of [FIELD, LANDS, `${ROWS} >> nth=0`]) {
    const [x, y, width, height] = await box(page.locator(part))
    expect([x >= list[0], x + width <= list[0] + list[2], y >= list[1], y + height <= list[1] + list[3]], `${part} is inside the list`).toEqual([true, true, true, true])
  }
  const sliced = await page.locator(STRIP).evaluate((strip) => [...strip.children].map((line) => line.getBoundingClientRect().bottom > strip.getBoundingClientRect().bottom))
  expect(sliced, 'each of the strip’s three lines is whole: none is sliced at the strip’s foot').toEqual([false, false, false])
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)
  expect(errors).toEqual([])
})

/**
 * In the page: each of `names` as it is heard, with its count and its box. A name is heard as the words that it
 * draws; a name that says more than it draws (a cloud maker's pack) as what it says, less its count.
 */
const heard = (names: Element[]) =>
  names.map((name) => {
    const { x, y, width, height } = name.getBoundingClientRect()
    const count = name.querySelector('.lean-shapes__count')?.textContent ?? ''
    const says = name.getAttribute('aria-label')
    return [says === null ? name.querySelector('.lean-shapes__group-name')?.textContent : says.slice(0, -count.length).trimEnd(), Number(count), ...[x, y, width, height].map((n) => Math.round(n * 10) / 10)]
  })
/** The families' names as they stand in the list: each name's words, its count and its box. */
const namesNow = (page: Page) => page.locator(NAMES).evaluateAll(heard)
const litName = async (page: Page) => {
  const lit = page.locator(`${NAMES}[aria-current="true"]`)
  await lit.waitFor()
  return (await lit.evaluateAll(heard))[0][0] as string
}
const wholeIn = (inner: number[], outer: number[]): boolean => inner[0] >= outer[0] && inner[1] >= outer[1] && inner[0] + inner[2] <= outer[0] + outer[2] && inner[1] + inner[3] <= outer[1] + outer[3]

test('with nothing typed the list of shapes shows the families’ names at its left with their counts, the first lit and its kinds at the right; under the names that roll stand AWS’s door and then the cloud makers’ packs, whole in the list as it opens and where they stood once the names were rolled to their end; every name of the roll is reached by the wheel, under a soft edge at the roll’s foot while names follow; after ten families were looked at the names stand where they stood, each family showed as many kinds as its name counts, and the strip under the rows named the lit kind', async ({ page }) => {
  // The names are the families where the browser groups shapes by category; the cases after this one hold the list by pack.
  await byCategory(page)
  const errors = await opened(page, LEAN)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.locator(LIST).evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
  const first = await namesNow(page)
  const list = await box(page.locator(LIST))
  expect(first.length, 'the catalogue’s families and the basic shapes').toBeGreaterThan(10)
  expect([await litName(page), await page.locator(ROWS).count()], 'the first family is lit and its kinds stand at the right').toEqual([first[0][0], first[0][1]])
  expect([wholeIn(await box(page.locator(DOOR)), list), await page.locator(`${DOOR} .lean-shapes__count`).innerText()], 'AWS’s door is whole in the list, with a count').toEqual([true, expect.stringMatching(/^\d+$/)])
  expect(wholeIn(first[0].slice(2) as number[], list), `${first[0][0]} is in sight`).toBe(true)
  const makers = shippedPacks(true)
  expect(first.slice(-makers.length).map(([name, count]) => [name, count]).sort(), 'the cloud makers’ packs are the last names').toEqual([...makers].sort())
  const door = await box(page.locator(DOOR))
  // A box's top and its height are each rounded to a tenth of a px, so their sum may miss the door's true foot by a tenth: a name is under the door where its top is at that sum or under it, less half a px.
  for (const name of first.slice(-makers.length)) expect([wholeIn(name.slice(2) as number[], list), (name[3] as number) >= door[1] + door[3] - 0.5], `${name[0]} is in sight, under AWS’s door`).toEqual([true, true])
  for (let n = 1; n <= 10; n++) {
    await press(page, page.locator(NAMES).nth(n))
    expect([await litName(page), await page.locator(ROWS).count()], `${first[n][0]}`).toEqual([first[n][0], first[n][1]])
    await expect(page.locator(`${STRIP} > strong`)).toHaveText(await page.locator(`${ROWS} >> nth=0`).locator('.lean-shapes__name').innerText())
    await expect(page.locator(FIELD)).toBeFocused()
  }
  expect([await namesNow(page), await box(page.locator(LIST))], 'the names and the list stand where they stood').toEqual([first, list])
  // The names that roll are more than their room holds: its foot is soft, and the wheel brings the last of them whole into the list; the door and the makers' names stay.
  const column = await box(page.locator(COLUMN))
  const edges = () => page.locator(COLUMN).evaluate((names) => [names.hasAttribute('data-more-above'), names.hasAttribute('data-more-below'), names.scrollHeight > names.clientHeight])
  expect(await edges(), 'names follow under the fold').toEqual([false, true, true])
  await page.mouse.move(column[0] + column[2] / 2, column[1] + column[3] / 2, { steps: 3 })
  await page.mouse.wheel(0, 4 * column[3])
  await expect.poll(edges, { message: 'at the end the head alone is soft' }).toEqual([true, false, true])
  const rolled = await namesNow(page)
  expect(wholeIn(rolled.at(-1 - makers.length)!.slice(2) as number[], column), 'the last name of the roll rolled into sight').toBe(true)
  expect([rolled.slice(-makers.length), await box(page.locator(DOOR))], 'the cloud makers’ names and AWS’s door stand where they stood').toEqual([first.slice(-makers.length), door])
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)
  expect(errors).toEqual([])
})

/** The two packs that lead a plain diagram's names after the basic shapes. */
const GENERAL_PACKS = ['Flow', 'Architecture']

test('by pack, as in a browser that never chose, the list of shapes names the library’s packs from A to Z with their counts, then the basic shapes, and under the roll the cloud makers’ packs; the light begins on the pack of an agent, in sight without a roll, the agent lit among its shapes; the names under the fold come into sight by the wheel and by the arrows, a name that came into sight shows its kinds at a press, and AWS’s door and the cloud makers’ names stay where they stood, whole in the list; the column’s edge is soft where the names go on, takes no room and lets a press through; opened again, Return at once adds that agent', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.locator(LIST).evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
  const [packs, makers] = [shippedPacks(), shippedPacks(true)]
  const first = await namesNow(page)
  const [list, column, door] = [await box(page.locator(LIST)), await box(page.locator(COLUMN)), await box(page.locator(DOOR))]
  const [basics, outlines] = first[packs.length] as [string, number]
  /** The last name of the roll, the basic shapes', and the cloud makers' names under the door as they stand now. */
  const lastOfRoll = page.locator(NAMES).nth(packs.length)
  const makersNow = async () => (await namesNow(page)).slice(packs.length + 1)
  const stood = await makersNow()
  /** Whether a name stands in the column from its head to its foot, to the pixel: the column rolls by whole pixels. */
  const inSight = async (name: Locator): Promise<boolean> => {
    const [, y, , height] = await box(name)
    return y >= column[1] - 1 && y + height <= column[1] + column[3] + 1
  }
  expect(first.slice(0, packs.length).map(([name, count]) => [name, count]), 'the packs with their counts, from A to Z').toEqual(packs)
  expect(stood.map(([name, count]) => [name, count]).sort(), 'after the basic shapes the cloud makers’ packs, and no name more').toEqual([...makers].sort())
  // The light begins on the pack of the kind that leads by category: its name in sight with the names at their head, its shapes at the right, an agent lit.
  const led = page.locator(`${ROWS}[aria-selected="true"]`)
  const [pack, command, kind] = [await litName(page), await led.getAttribute('data-command'), await led.locator('.lean-shapes__name').innerText()]
  expect([await inSight(page.locator(`${NAMES}[aria-current="true"]`)), await page.locator(COLUMN).evaluate((names) => names.scrollTop), await page.locator(ROWS).count(), kind], `${pack} is lit, in sight without a roll`).toEqual([true, 0, packs.find(([name]) => name === pack)?.[1], expect.stringMatching(/agent/i)])
  expect([await inSight(page.locator(NAMES).first()), await inSight(lastOfRoll), wholeIn(door, list), stood.map((name) => wholeIn(name.slice(2) as number[], list))], 'the first name is in sight, the last of the roll stands under the fold, and AWS’s door and the cloud makers’ names are whole in the list').toEqual([true, false, true, makers.map(() => true)])

  // The column's edge is soft where the names go on: at its foot now. The soft edge is paint: a press on the last name that is whole in sight, under it, shows that name's kinds.
  /** Which edges of the column are soft, [its head, its foot], and how high its names stand in all. */
  const edges = () => page.locator(COLUMN).evaluate((names) => [names.hasAttribute('data-more-above'), names.hasAttribute('data-more-below'), names.scrollHeight])
  const [, , namesHeight] = await edges()
  expect(await edges()).toEqual([false, true, namesHeight])
  const whole = (await Promise.all(first.map((_, n) => inSight(page.locator(NAMES).nth(n))))).lastIndexOf(true)
  await press(page, page.locator(NAMES).nth(whole))
  expect([await litName(page), await page.locator(ROWS).count()], 'the name under the soft edge was pressed').toEqual([first[whole][0], first[whole][1]])

  // The wheel over the names rolls them: both edges are soft on the way, the last name of the roll comes into sight, and a press on it shows the basic shapes' kinds.
  await page.mouse.move(column[0] + column[2] / 2, column[1] + column[3] / 2, { steps: 3 })
  await page.mouse.wheel(0, 12)
  await expect.poll(edges, { message: 'on the way both edges are soft, and the names are as high as they were' }).toEqual([true, true, namesHeight])
  await page.mouse.wheel(0, 4 * column[3])
  await expect.poll(() => inSight(lastOfRoll), { message: 'the last name of the roll rolled into sight' }).toBe(true)
  await expect.poll(edges, { message: 'at the end the head alone is soft' }).toEqual([true, false, namesHeight])
  const commands = () => page.locator(ROWS).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-command') ?? ''))
  await press(page, page.locator(NAMES).last())
  const [last, shapesOfLast] = first.at(-1) as [string, number]
  expect([await litName(page), (await commands()).filter((command) => command.startsWith('insert.concept.')).length], 'the last name, under the door: a cloud maker’s pack, as many shapes as the name counts').toEqual([last, shapesOfLast])
  await press(page, lastOfRoll)
  const kinds = await commands()
  expect([await litName(page), kinds.length, kinds.filter((command) => command.startsWith('insert.concept.'))], 'the basic shapes: outlines, as many as the name counts').toEqual([basics, outlines, []])

  // Left steps back to the first name and Right on to the last of the roll: the lit name is in sight at both ends. Right goes on through the cloud makers' names to the last, past the door.
  await expect(page.locator(FIELD)).toBeFocused()
  for (let n = 1; n < first.length; n++) await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => [await litName(page), await inSight(page.locator(`${NAMES}[aria-current="true"]`))]).toEqual([packs[0][0], true])
  for (let n = 0; n < packs.length; n++) await page.keyboard.press('ArrowRight')
  await expect.poll(async () => [await litName(page), await inSight(page.locator(`${NAMES}[aria-current="true"]`))]).toEqual([basics, true])
  for (let n = 0; n < makers.length + 1; n++) await page.keyboard.press('ArrowRight')
  await expect.poll(() => litName(page)).toBe(last)
  expect([await box(page.locator(DOOR)), await makersNow(), await box(page.locator(LIST))], 'AWS’s door, the cloud makers’ names and the list stand where they stood').toEqual([door, stood, list])
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)

  // Opened again with nothing used: Return at once adds the kind that the light began on.
  const shapes = await nodeCount(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  const [added] = await lastNodeIds(page, 1)
  expect(await page.evaluate((id) => `insert.concept.${window.__app.useDoc.getState().doc.nodes[id].concept}`, added), `${kind} stands on the drawing`).toBe(command)
  expect(errors).toEqual([])
})

test('by pack on a plain diagram the names are the basic shapes, then Flow and Architecture, then the other packs from A to Z, and last the cloud makers’ packs, each with its count', async ({ page }) => {
  const errors = await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  const packs = shippedPacks()
  const names = (await namesNow(page)).map(([name, count]) => [name, count])
  expect(names.slice(1, 1 + packs.length)).toEqual([...GENERAL_PACKS.map((name) => packs.find(([pack]) => pack === name)), ...packs.filter(([pack]) => !GENERAL_PACKS.includes(pack))])
  expect(names.slice(1 + packs.length).sort()).toEqual([...shippedPacks(true)].sort())
  expect(await litName(page), 'the basic shapes lead, lit').toBe(names[0][0])
  expect(errors).toEqual([])
})

test('a first kind of a family is three presses: “Shape…”, the family’s name, the kind: it stands on the drawing with its name open', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const shapes = await nodeCount(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await press(page, page.locator(NAMES).nth(2))
  const kind = page.locator(ROWS).nth(1)
  const [command, name] = [await kind.getAttribute('data-command'), await kind.locator('.lean-shapes__name').innerText()]
  await press(page, kind)
  await listIsOpen(page, false)
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect(page.locator(NAME)).toBeFocused()
  const [added] = await lastNodeIds(page, 1)
  expect(await page.evaluate((id) => `insert.concept.${window.__app.useDoc.getState().doc.nodes[id].concept}`, added), `${name} stands on the drawing`).toBe(command)
  expect(errors).toEqual([])
})

test('on a plain diagram the first name is the basic shapes’: it is lit as the list opens, its kinds are the outlines and no kind of the catalogue, as many as the name counts, and Return lands the first of them', async ({ page }) => {
  const errors = await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  const shapes = await nodeCount(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  const names = await namesNow(page)
  const commands = await page.locator(ROWS).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-command') ?? ''))
  expect([await litName(page), commands.length, commands.filter((command) => !command.startsWith('insert.') || command.startsWith('insert.concept.'))]).toEqual([names[0][0], names[0][1], []])
  const [command] = commands
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect(page.locator(NAME)).toBeFocused()
  const [added] = await lastNodeIds(page, 1)
  expect(await page.evaluate((id) => `insert.${window.__app.useDoc.getState().doc.nodes[id].kind}`, added)).toBe(command)
  expect(errors).toEqual([])
})

test('opening the list of shapes, looking through every family and typing a word that finds services of AWS make no request; the door’s row then opens AWS’s door where it stands, on “Shape…”, and the list is closed', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const asked: string[] = []
  page.on('request', (request) => asked.push(new URL(request.url()).pathname))
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  const families = await page.locator(NAMES).count()
  for (let n = 0; n < families; n++) {
    // A name under the fold is rolled into sight before its press, as a hand rolls the names.
    await page.locator(NAMES).nth(n).scrollIntoViewIfNeeded()
    await press(page, page.locator(NAMES).nth(n))
    await expect(page.locator(ROWS).first()).toBeVisible()
  }
  await page.keyboard.type('lambda')
  await expect(page.locator(ROWS).first()).toHaveAttribute('data-command', 'insert.concept.aws-lambda')
  await settled(page)
  expect(asked, 'requests while the list was open').toEqual([])
  const found = Number(await page.locator(`${DOOR} .lean-shapes__count`).innerText())
  expect(found, 'the door counts what AWS’s own search finds for the letters').toBeGreaterThan(0)
  await press(page, page.locator(DOOR))
  await listIsOpen(page, false)
  await expect(page.getByRole('combobox', { name: 'Search AWS services' })).toBeFocused()
  await expect(page.locator('.app__rail'), 'no rail is in the page').toHaveCount(0)
  await expect(page.locator('.k-flyout .rail-library--aws'), 'the door’s panel, on “Shape…”').toBeVisible()
  expect(errors).toEqual([])
})

test('in the distraction-free build with work at risk the tool line stands where it stood and the foot line under it is whole inside the window; with the interface hidden nothing of the line is in the page, the stage is the window and the cell’s height is the foot line’s alone; shown again, the line stands where it stood', async ({ page }) => {
  const errors = await opened(page, LEAN)
  // One change by the keys, to a drawing that this browser keeps nowhere: every shape a step to the right.
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => window.__app.useDoc.getState().dirty === true)
  await page.keyboard.press('Escape')
  await expect(page.locator(WARNING)).toHaveText(EXAMPLE_IN_FRONT.changed.label)
  const button = await box(page.locator(SHAPE_BUTTON))

  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(MODE_BACK)).toBeVisible()
  await viewAtRest(page)
  expect([await twoLines(page), await box(page.locator(SHAPE_BUTTON))], 'in the mode: the two lines and “Shape…”').toEqual([[CELL_BOX, LINE_BOX, FOOT_BOX, 66], button])
  expect(await box(page.locator(STAGE)), 'in the mode: the stage has the window’s height less the cell').toEqual([0, 0, 1280, 654])
  for (const part of [WARNING, SWITCH, MODE_BACK]) {
    const [x, y, width, height] = await box(page.locator(part))
    expect([x >= 0, x + width <= 1280, y >= FOOT_BOX[1], y + height <= 720], `in the mode: ${part} is whole in the foot line`).toEqual([true, true, true, true])
  }
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeVisible()

  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(LINE)).toHaveCount(0)
  await expect.poll(() => box(page.locator(STAGE)), { message: 'hidden: the stage is the window' }).toEqual([0, 0, 1280, 720])
  expect([await hasTheClass(page), await cellHeight(page)], 'hidden: the class is off, and the cell’s height is the foot line’s').toEqual([false, 26])
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(TOP)).toBeVisible()
  await viewAtRest(page)
  expect([await twoLines(page), await box(page.locator(SHAPE_BUTTON)), await hasTheClass(page)], 'shown again').toEqual([[CELL_BOX, LINE_BOX, FOOT_BOX, 66], button, true])
  expect(errors).toEqual([])
})

test('the round of the window’s parts reaches “Shape…”: the foot of the window is the round’s last part, the keyboard lands on the line’s button there, and Return opens the list', async ({ page }) => {
  const errors = await opened(page, LEAN)
  /** The cell of the window the keyboard is in, or the drawing. */
  const where = () =>
    page.evaluate(() => {
      const active = document.activeElement
      if (!active || active === document.body) return 'the drawing'
      const cell = active.closest('.app__top, .app__strip, .app__rail, .app__overlay, .app__dock, .app__side, .app__status')
      return cell ? String(cell.className).split(' ')[0] : 'elsewhere'
    })
  const stops: string[] = []
  for (let n = 0; n < 10 && stops[stops.length - 1] !== 'app__status'; n++) {
    await page.keyboard.press('Alt+ControlOrMeta+.')
    await settled(page)
    stops.push(await where())
  }
  expect(stops[stops.length - 1], stops.join(', ')).toBe('app__status')
  expect(await page.evaluate(() => [document.activeElement?.closest('[data-testid="lean-tools"]') !== null, document.activeElement?.querySelector('.k-btn__label')?.textContent]), 'the keyboard is on the tool line’s button').toEqual([true, SHAPE])
  await page.keyboard.press('Enter')
  await listIsOpen(page, true)
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)
  // One step more, and the round is back on the drawing: the cell is its last part.
  await page.locator(SHAPE_BUTTON).focus()
  await page.keyboard.press('Alt+ControlOrMeta+.')
  await settled(page)
  expect(await where()).toBe('the drawing')
  expect(errors).toEqual([])
})

test('at the largest text, 150 per cent, both lines stand as they stand at 100: the cell is 66 px, “Shape…” is whole on its line and inside the window, and the stage is 1280 by 544', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const usual = await box(page.locator(SHAPE_BUTTON))
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ step: '150' })), TEXT_KEY)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  expect([await twoLines(page), await box(page.locator(STAGE))], 'the two lines and the stage').toEqual([[CELL_BOX, LINE_BOX, FOOT_BOX, 66], [0, 110, 1280, 544]])
  const [x, y, width, height] = await box(page.locator(SHAPE_BUTTON))
  expect([width > usual[2], x >= 0, x + width <= 1280, y >= LINE_BOX[1], y + height <= LINE_BOX[1] + LINE_BOX[3]], 'its letters are larger, and it is whole on its line').toEqual([true, true, true, true, true])
  expect(errors).toEqual([])
})

test('at a page’s first switch from the classic UI the tool line’s place stands before the line: while the folder of the simple UI’s lines is on its way the cell is 66 px high with the status bar in its foot, the stage has the height it keeps, and nothing moves when the lines come', async ({ page }) => {
  const errors = await opened(page, BUILD)
  let letThrough = (): void => {}
  const held = new Promise<void>((done) => (letThrough = done))
  await page.route(OF_FOLDER, async (route) => {
    await held
    await route.continue()
  })
  await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
  await press(page, page.locator(SWITCH))
  await expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
  await settled(page)
  // The folder is on its way: no line of it is in the page, and the classic status bar stands in the cell's foot.
  expect([await page.locator(`${LINE}, ${FOOT}`).count(), await hasTheClass(page)], 'no line yet, and the class stands').toEqual([0, true])
  expect([await box(page.locator(CELL)), await box(page.locator(`${CELL} .chrome-status`)), await cellHeight(page), await box(page.locator(STAGE))], 'while the folder is on its way: the cell, the status bar, the cell’s height and the stage').toEqual([CELL_BOX, FOOT_BOX, 66, [0, 110, 1280, 544]])
  letThrough()
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  expect([await twoLines(page), await box(page.locator(STAGE))], 'the lines have come, and nothing moved').toEqual([[CELL_BOX, LINE_BOX, FOOT_BOX, 66], [0, 110, 1280, 544]])
  expect(errors).toEqual([])
})

test('“Connect” is lit while in the hand and a second press puts it down: by the pointer in Build, in the distraction-free build and on a plain diagram, and by its command with Esc; lit, the button wears another colour, and the keyboard is not left on it; with the interface hidden none of the three is in the page', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(WORDS)).toHaveText([SHAPE, CONNECT, TEXT])
  const connect = tool(page, CONNECT)
  /** The button's colour with the pointer away from it. */
  const colour = async () => {
    await page.mouse.move(640, 300, { steps: 2 })
    await settled(page)
    return connect.evaluate((button) => getComputedStyle(button).backgroundColor)
  }
  const unlit = await colour()
  const litAndPutDown = async (where: string) => {
    await press(page, connect)
    await expect.poll(() => inHand(page), { message: `${where}: the Connect tool is in the hand` }).toBe('connect')
    expect([await lit(page), await keyboardOnLine(page)], `${where}: “Connect” alone is lit, and the keyboard is not on the line`).toEqual([[false, true, false], false])
    await expect.poll(colour, { message: `${where}: lit, it wears another colour` }).not.toBe(unlit)
    await press(page, connect)
    await expect.poll(() => inHand(page), { message: `${where}: the second press puts it down` }).toBe('select')
    expect(await lit(page), `${where}: none is lit`).toEqual([false, false, false])
    await expect.poll(colour, { message: `${where}: put down, it wears its own colour` }).toBe(unlit)
  }
  await litAndPutDown('Build')
  // By its command: a letter typed on the drawing here starts the name of a shape.
  await pressOrRun(page, 'tool.connect')
  await expect.poll(() => lit(page), { message: 'by its command' }).toEqual([false, true, false])
  await page.keyboard.press('Escape')
  await expect.poll(() => lit(page), { message: 'Esc puts it down' }).toEqual([false, false, false])

  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(MODE_BACK)).toBeVisible()
  await expect(page.locator(WORDS)).toHaveText([SHAPE, CONNECT, TEXT])
  await litAndPutDown('the distraction-free build')
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeVisible()

  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(BUTTONS)).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(WORDS)).toHaveText([SHAPE, CONNECT, TEXT])

  await press(page, place(page, BASIC))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode !== 'factory')
  await viewAtRest(page)
  await expect(page.locator(WORDS)).toHaveText([SHAPE, CONNECT, TEXT])
  await litAndPutDown('a plain diagram')
  expect(errors).toEqual([])
})

test('“Text”: a press lights it and puts a text in the hand, a click on the drawing lands the text at that spot with its name open for typing, and the button is lit no longer; a press on the lit button puts the text down and adds nothing', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const shapes = await nodeCount(page)
  const text = tool(page, TEXT)
  const placing = () => ui<{ kind?: string } | null>(page, 'placing')
  await press(page, text)
  await expect.poll(placing, { message: 'a text is in the hand' }).toEqual({ kind: 'text' })
  expect([await lit(page), await keyboardOnLine(page)], '“Text” alone is lit, and the keyboard is not on the line').toEqual([[false, false, true], false])
  await press(page, text)
  await expect.poll(placing, { message: 'the second press puts it down' }).toBeNull()
  expect([await lit(page), await inHand(page), await nodeCount(page)]).toEqual([[false, false, false], 'select', shapes])

  // A spot of the drawing where nothing of the window lies over the stage, looked for from the stage's corner inwards.
  const spot = await page.locator(STAGE).evaluate((stage) => {
    const canvas = stage.querySelector('canvas')
    const { left, top } = stage.getBoundingClientRect()
    for (let in_ = 40; in_ < 240; in_ += 20) if (document.elementFromPoint(left + in_, top + in_) === canvas) return { x: left + in_, y: top + in_ }
    return null
  })
  expect(spot, 'a free spot of the drawing').not.toBeNull()
  await press(page, text)
  await expect.poll(() => lit(page)).toEqual([false, false, true])
  await page.mouse.move(spot!.x, spot!.y, { steps: 5 })
  // The landing is read on the drawing, against the ground under the spot before the click: a text that lands near the
  // stage's edge is then brought clear of it, so the view glides and the text's place on the page moves.
  const [ground, step] = [await onDrawing(page, spot!), await gridStep(page)]
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => nodeCount(page), { message: 'the click lands one shape' }).toBe(shapes + 1)
  const [landed] = await lastNodeIds(page, 1)
  await expect(page.locator(NAME_FIELD)).toBeFocused()
  const at = await nodePosition(page, landed)
  expect(
    [await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].kind as string, landed), (await ui<{ id: string } | null>(page, 'editing'))?.id, Math.abs(at.x - ground.x) <= step && Math.abs(at.z - ground.z) <= step, await lit(page), await inHand(page)],
    'a text, its name open, where the click was; no button is lit and the hand is empty',
  ).toEqual(['text', landed, true, [false, false, false], 'select'])
  expect(errors).toEqual([])
})

test('at 130 and at 150 per cent in a window 1,024 px wide the three stand whole on the line and inside the window, in their order, each clear of the next and none with its word cut: nothing gives way, the cell is 66 px high and the foot line under it has its height', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 })
  const errors = await opened(page, LEAN)
  const read: string[] = []
  for (const step of ['130', '150']) {
    await page.evaluate(([key, kept]) => window.localStorage.setItem(key, kept), [TEXT_KEY, JSON.stringify({ step })])
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator(WORDS)).toHaveText([SHAPE, CONNECT, TEXT])
    await viewAtRest(page)
    const three = await page.locator(BUTTONS).evaluateAll((buttons) =>
      buttons.map((button) => {
        const { left, top, right, bottom } = button.getBoundingClientRect()
        const word = button.querySelector('.k-btn__label')!
        return { left, top, right, bottom, cut: word.scrollWidth > word.clientWidth }
      }),
    )
    read.push(`${step} per cent: the three end at ${Math.round(three[2].right)} px of 1,024`)
    expect([await box(page.locator(CELL)), await box(page.locator(LINE)), await box(page.locator(FOOT)), await cellHeight(page)], `${step} per cent: the cell and its two lines`).toEqual([[0, 654, 1024, 66], [0, 655, 1024, 40], [0, 695, 1024, 25], 66])
    for (const [n, { left, top, right, bottom, cut }] of three.entries()) {
      const next = three[n + 1]
      expect([left >= 0, right <= 1024, top >= LINE_BOX[1], bottom <= LINE_BOX[1] + LINE_BOX[3], cut, next === undefined || right <= next.left], `${step} per cent: button ${n + 1} is whole on the line, its word whole, clear of the next`).toEqual([true, true, true, true, false, true])
    }
  }
  test.info().annotations.push({ type: 'the px read', description: read.join(' | ') })
  expect(errors).toEqual([])
})

test('an empty factory and an empty plain diagram: the card says “Shape…” and the foot that typing adds a shape, and “Add a shape” opens what “Shape…” opens, the list of shapes: “agent” typed and one Return put a shape on the drawing, and the card is gone; with the Hand in the hand the foot names the tool and Esc as its way back', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  await expect(page.locator(CARD)).toBeVisible()
  const { byToolLine } = emptySays((await page.locator(`${CARD_SAYS} .k-kbd`).textContent())!)
  await expect(page.locator(CARD_SAYS)).toHaveText(byToolLine.card)
  await expect(page.locator(SENTENCE)).toHaveText(byToolLine.build)
  await press(page, page.locator(CARD_ADDS))
  // The card's button opens the list of shapes through the tool line's door, the keyboard in its field: one Return lands the lit kind.
  await listIsOpen(page, true)
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type('agent')
  await expect(page.locator(ROWS).first()).toHaveAttribute('data-command', 'insert.concept.agent')
  await page.keyboard.press('Enter')
  await listIsOpen(page, false)
  await expect.poll(() => nodeCount(page)).toBe(1)
  await expect(page.locator(CARD)).toHaveCount(0)
  await page.keyboard.press('Escape')

  await press(page, place(page, BASIC))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode !== 'factory')
  await emptied(page)
  await expect(page.locator(PLAIN_SAYS)).toHaveText(byToolLine.plainCard)
  await expect(page.locator(SENTENCE)).toHaveText(byToolLine.plain)
  // The Hand has no button on the line: its sentence names it by its command's own title, and Esc puts it down.
  const hand = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'tool.hand')!.title)
  await pressOrRun(page, 'tool.hand')
  await expect(page.locator(SENTENCE)).toHaveText(new RegExp(`^${hand}: drag to pan\\. .+ to zoom\\. Esc goes back to selecting\\.$`))
  await page.keyboard.press('Escape')
  await expect(page.locator(SENTENCE)).toHaveText(byToolLine.plain)
  expect(errors).toEqual([])
})

test('there and back (a guard): on an empty factory and on an empty plain diagram the classic UI’s card and its status bar say what they said, to the letter; after the switch to the simple UI the card says “Shape…” and the foot that typing adds a shape; back in the classic UI they are the classic sentences again and “Add a shape” opens the list of commands', async ({ page }) => {
  const errors = await opened(page, FACTORY)
  await emptied(page)
  await expect(page.locator(CARD)).toBeVisible()
  const { classic, byToolLine } = emptySays((await page.locator(`${CARD_SAYS} .k-kbd`).textContent())!)
  /** To the other interface by the switch in the cell's foot, and the view at rest there. */
  const switched = async (to: string) => {
    await expect(page.locator(SWITCH)).toHaveText(to)
    await press(page, page.locator(SWITCH))
    await expect(page.locator(SWITCH)).not.toHaveText(to)
    await viewAtRest(page)
  }
  await expect(page.locator(CARD_SAYS)).toHaveText(classic.card)
  await expect(page.locator(SENTENCE)).toHaveText(classic.build)
  await switched(TO_SIMPLE)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await expect(page.locator(CARD_SAYS)).toHaveText(byToolLine.card)
  await expect(page.locator(SENTENCE)).toHaveText(byToolLine.build)
  await switched(TO_CLASSIC)
  await expect(page.locator(LINE)).toHaveCount(0)
  await expect(page.locator(CARD_SAYS)).toHaveText(classic.card)
  await expect(page.locator(SENTENCE)).toHaveText(classic.build)
  await press(page, page.locator(CARD_ADDS))
  await commandsAreOpen(page, true)
  await page.keyboard.press('Escape')
  await commandsAreOpen(page, false)

  errors.push(...(await opened(page, PLAIN)))
  await emptied(page)
  await expect(page.locator(PLAIN_SAYS)).toHaveText(classic.plainCard)
  await expect(page.locator(SENTENCE)).toHaveText(classic.plain)
  await switched(TO_SIMPLE)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await expect(page.locator(PLAIN_SAYS)).toHaveText(byToolLine.plainCard)
  await expect(page.locator(SENTENCE)).toHaveText(byToolLine.plain)
  await switched(TO_CLASSIC)
  await expect(page.locator(PLAIN_SAYS)).toHaveText(classic.plainCard)
  await expect(page.locator(SENTENCE)).toHaveText(classic.plain)
  expect(errors).toEqual([])
})

test('the classic UI is what it was (a guard): no tool line, the class never on the window’s root, the status bar’s cell 26 px high; after the switch to the simple UI and back the cell is 26 px again, nothing of the line is in the page, and the stage and the rail are where they stood', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const classic = async () => [await hasTheClass(page), await page.locator(LINE).count(), await box(page.locator(CELL)), await cellHeight(page), await box(page.locator(STAGE)), await box(page.locator('.app__rail'))]
  const was = await classic()
  expect(was.slice(0, 4)).toEqual([false, 0, [0, 694, 1280, 26], 26])
  await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
  await press(page, page.locator(SWITCH))
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  expect(await twoLines(page), 'in the simple UI').toEqual([CELL_BOX, LINE_BOX, FOOT_BOX, 66])
  await expect(page.locator(SWITCH)).toHaveText(TO_CLASSIC)
  await press(page, page.locator(SWITCH))
  await expect(page.locator(LINE)).toHaveCount(0)
  await expect(page.locator(FOOT)).toHaveCount(0)
  await viewAtRest(page)
  expect(await classic(), 'back in the classic UI').toEqual(was)
  expect(errors).toEqual([])
})

/*
 * "PLAY" ON THE TOOL LINE, AND BUILD's RUN BAR. In Build the line's fourth button plays one piece of work, by the
 * command of the key Space: grey, and saying why, until a connector that work travels along leads on from the shape
 * at which the work would start. With it there the classic run bar is not on Build's drawing while no run is in
 * hand: before the first Play and again after "Back to the start"; where Build has its classic bars, and in the classic UI, the bar stands at rest as it did.
 */

const RUN_BAR = '[data-testid="playback-bar"]'
/** What the place line last said, at its right; and the button of "More" at the line's end, with a row of its list by its words. */
const SAID = '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words'
const MORE_BUTTON = '[data-testid="lean-place"] [data-testid="lean-more"] button'
const moreRow = (page: Page, words: string) => page.locator('.k-menu .k-menu__item').filter({ has: page.locator('.k-menu__label', { hasText: words }) })
/** Whether a run is on the stage, and whether it plays. */
const runNow = (page: Page): Promise<boolean[]> => page.evaluate(() => [window.__app.factory.useRun.getState().run !== null, window.__app.factory.useRun.getState().playing as boolean])
const playIsGrey = (page: Page): Promise<boolean> => page.locator(PLAY_BUTTON).evaluate((button) => button.getAttribute('aria-disabled') === 'true')
/** The buttons of the run bar that are in sight, by their commands. */
const runBarHolds = (page: Page): Promise<(string | null)[]> => page.locator(`${RUN_BAR} button:visible`).evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-command')))

test('“Play” is grey on an empty drawing, with one shape and with two that nothing connects, and a press says why at the right of the place line and makes no run; with two connected it is live, and a press makes a run that has a step and brings the run bar onto the drawing', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  await expect(page.locator(`${LINE} .k-btn__label`)).toHaveText([SHAPE, CONNECT, TEXT, PLAY])
  const play = page.locator(PLAY_BUTTON)
  const selected = async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
  const greyAndSaysWhy = async (where: string) => {
    expect(await playIsGrey(page), `${where}: “Play” is grey`).toBe(true)
    await press(page, play)
    await expect(page.locator(SAID), `${where}: a press says why`).toHaveText(NOTHING_TO_PLAY)
    expect([await runNow(page), await page.locator(RUN_BAR).count()], `${where}: no run was made, and no run bar is on the drawing`).toEqual([[false, false], 0])
  }
  await greyAndSaysWhy('an empty drawing')
  const planner = await addByTheList(page, 'agent', 'Planner')
  await page.keyboard.press('Escape')
  await expect.poll(selected, { message: 'nothing is selected' }).toEqual([])
  await greyAndSaysWhy('one shape')
  const coder = await addByTheList(page, 'agent', 'Coder')
  expect([coder.said, await edgeCount(page)], 'the second shape lands joined to nothing').toEqual([landsInTheMiddle(ENTER_WORD), 0])
  await greyAndSaysWhy('two shapes that nothing connects')

  // Two shapes, connected: the first is deleted, and the next lands at the right of the one that is left, connected from it.
  await viewAtRest(page)
  const first = await shapeOnPage(page, planner.id)
  await page.mouse.click(first.x, first.y)
  await expect.poll(selected).toEqual([planner.id])
  await page.keyboard.press('Delete')
  await expect.poll(() => nodeCount(page)).toBe(1)
  await viewAtRest(page)
  const left = await shapeOnPage(page, coder.id)
  await page.mouse.click(left.x, left.y)
  await expect.poll(selected).toEqual([coder.id])
  const tests = await addByTheList(page, 'test', 'Tests')
  expect([tests.said, await nodeCount(page), await edgeCount(page)], 'the next shape lands connected').toEqual([connectsFrom('Coder'), 2, 1])
  await expect.poll(() => playIsGrey(page), { message: 'two shapes are connected: “Play” is live' }).toBe(false)
  await press(page, play)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null && window.__app.factory.useRun.getState().beats >= 1)
  await expect(page.locator(RUN_BAR)).toBeVisible()
  await expect(play.locator('.k-btn__label')).toHaveText(PLAY)
  expect(errors).toEqual([])
})

test('“Play” is live where the one piece of work would start at a shape that leads nowhere while a connector carries data: a first shape alone and two others connected: a press plays the flows as dots, lights the button, makes no run and says nothing, and a second press ends them; once the first shape is connected to one of them a press makes a run that has a step and brings the run bar onto the drawing', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  const play = page.locator(PLAY_BUTTON)
  const planner = await addByTheList(page, 'agent', 'Planner')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds, { message: 'nothing is selected' }).toEqual([])
  const coder = await addByTheList(page, 'agent', 'Coder')
  const tests = await addByTheList(page, 'test', 'Tests')
  expect([coder.said, tests.said, await nodeCount(page), await edgeCount(page)], 'the second shape lands joined to nothing, and the third connected from it').toEqual([landsInTheMiddle(ENTER_WORD), connectsFrom('Coder'), 3, 1])

  const dots = (): Promise<number> => page.evaluate(() => window.__app.sim.flowEngine.packets.length)
  const messages = (): Promise<Array<{ id: number; message: string }>> => page.evaluate(() => window.__app.useUI.getState().toasts.map(({ id, message }: { id: number; message: string }) => ({ id, message })))
  expect(await playIsGrey(page), 'the work would start at the first shape, which nothing leaves, and a dot would travel from the second to the third: “Play” is live').toBe(false)
  // A message of a step before the press may still be on the page (it stays for some seconds): what the press says is what was not there before it.
  const stood = (await messages()).map((one) => one.id)
  const said = async (): Promise<string[]> => (await messages()).filter((one) => !stood.includes(one.id)).map((one) => one.message)
  await press(page, play)
  await expect.poll(dots, { message: 'a press plays the flows: a dot is on the connector' }).toBeGreaterThan(0)
  await expect(play, 'the button is lit while they play').toHaveAttribute('aria-pressed', 'true')
  expect([await runNow(page), await page.locator(RUN_BAR).count(), await said()], 'no run was made, no run bar is on the drawing, and the press said nothing').toEqual([[false, false], 0, []])
  await press(page, play)
  await expect.poll(dots, { message: 'a second press ends them' }).toBe(0)
  await expect(play).toHaveAttribute('aria-pressed', 'false')
  expect(await runNow(page), 'and still no run was made').toEqual([false, false])

  await viewAtRest(page)
  await press(page, tool(page, CONNECT))
  await expect.poll(() => inHand(page), { message: 'the Connect tool is in the hand' }).toBe('connect')
  await drag(page, await shapeOnPage(page, planner.id), await shapeOnPage(page, coder.id))
  await expect.poll(() => connectors(page, planner.id, coder.id), { message: 'the first shape is connected to the second' }).toBe(1)
  await expect.poll(() => playIsGrey(page), { message: 'a hand-off leaves the shape at which the work starts: “Play” is live' }).toBe(false)
  await press(page, play)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null && window.__app.factory.useRun.getState().beats >= 1)
  await expect(page.locator(RUN_BAR)).toBeVisible()
  expect(errors).toEqual([])
})

test('“Play” is live once a connector that one change of the drawing brought, with no drag, has drawn itself in between two shapes that stay out of a run: a press sends a dot along it and says nothing; the connector deleted and brought back by Undo, “Play” is live again', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  const play = page.locator(PLAY_BUTTON)
  // A kiln and a shelf, laid by calls of the store: two shapes of the threats pack, and a run goes through neither.
  const [kiln, shelf] = await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id as string
    return [store.addNode({ layerId, x: 0, z: 0, label: 'Kiln', concept: 'threat-process' }), store.addNode({ layerId, x: 240, z: 0, label: 'Shelf', concept: 'threat-data-store' })] as string[]
  })
  await expect.poll(() => playIsGrey(page), { message: 'two shapes that nothing connects: “Play” is grey' }).toBe(true)
  /** How far the connector has drawn itself in, by the stage's own account of what arrives: 1 once it stands. */
  const arrival = (id: string): Promise<number> => page.evaluate(async (edge) => (await import('/src/scene/liveChanges.ts' as string)).edgeArrival(edge) as number, id)
  const drawnIn = (id: string) => expect.poll(() => arrival(id), { message: 'the connector has drawn itself in' }).toBeGreaterThanOrEqual(1)
  const dots = (): Promise<number> => page.evaluate(() => window.__app.sim.flowEngine.packets.length)
  const messages = (): Promise<Array<{ id: number; message: string }>> => page.evaluate(() => window.__app.useUI.getState().toasts.map(({ id, message }: { id: number; message: string }) => ({ id, message })))

  // The connector comes by ONE call of the store, as an agent, a paste or an Undo brings one: it draws itself in.
  const fires = await page.evaluate(([source, target]) => window.__app.useDoc.getState().addEdge({ source, target }) as string, [kiln, shelf])
  await drawnIn(fires)
  expect(await playIsGrey(page), 'the connector has drawn itself in and nothing else was touched: “Play” is live').toBe(false)
  // What the press says is what was not on the page before it: the message of the new drawing may still stand there.
  const stood = (await messages()).map((one) => one.id)
  await press(page, play)
  await expect.poll(dots, { message: 'a press sends a dot along the connector' }).toBeGreaterThan(0)
  const said = (await messages()).filter((one) => !stood.includes(one.id)).map((one) => one.message)
  expect([await runNow(page), said], 'no run was made and the press said nothing').toEqual([[false, false], []])
  await press(page, play)
  await expect.poll(dots, { message: 'a second press ends them' }).toBe(0)

  await page.evaluate((id) => window.__app.useDoc.getState().removeEdges([id]), fires)
  await expect.poll(() => playIsGrey(page), { message: 'the connector is deleted: “Play” is grey' }).toBe(true)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => edgeCount(page), { message: 'Undo brings the connector back' }).toBe(1)
  await drawnIn(fires)
  expect(await playIsGrey(page), 'the connector that Undo brought back has drawn itself in: “Play” is live').toBe(false)
  expect(errors).toEqual([])
})

test('“Play” pressed while a connector that one change of the drawing brought still draws itself in is kept: the button is lit at once, no run is made, nothing is said, and a dot travels along the connector once it stands', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  const play = page.locator(PLAY_BUTTON)
  // A lathe and a rack, laid by calls of the store: two shapes of the threats pack, and a run goes through neither.
  const [lathe, rack] = await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id as string
    return [store.addNode({ layerId, x: 0, z: 0, label: 'Lathe', concept: 'threat-process' }), store.addNode({ layerId, x: 240, z: 0, label: 'Rack', concept: 'threat-data-store' })] as string[]
  })
  await expect.poll(() => playIsGrey(page), { message: 'two shapes that nothing connects: “Play” is grey' }).toBe(true)
  const messages = (): Promise<Array<{ id: number; message: string }>> => page.evaluate(() => window.__app.useUI.getState().toasts.map(({ id, message }: { id: number; message: string }) => ({ id, message })))
  const stood = (await messages()).map((one) => one.id)

  // The connector comes and Play is pressed in one task of the page, so the press falls inside the arrival
  // whatever the machine does meanwhile: the graph that plays has no shape that sends yet.
  const sendingAtPress = await page.evaluate(([source, target]) => {
    window.__app.useDoc.getState().addEdge({ source, target })
    window.__app.runCommand('run.toggle')
    return window.__app.sim.flowEngine.topology.sources.length as number
  }, [lathe, rack])
  expect(sendingAtPress, 'no shape sends yet at the press: the connector still draws itself in').toBe(0)
  await expect(play, 'the button is lit from the press on').toHaveAttribute('aria-pressed', 'true')
  // The dot is on its way for a moment only: the page looks in every frame for it.
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 0)
  await expect(play, 'and stays lit while the dot travels').toHaveAttribute('aria-pressed', 'true')
  const said = (await messages()).filter((one) => !stood.includes(one.id)).map((one) => one.message)
  expect([await runNow(page), said], 'no run was made and the press said nothing').toEqual([[false, false], []])
  expect(errors).toEqual([])
})

test('the place line says no “Nothing to run yet” over a live “Play”: over two shapes that stay out of a run it says the words until a connector that carries data joins them, and nothing from then on: before a press, while the dot travels and once it has arrived', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  const play = page.locator(PLAY_BUTTON)
  const words = page.locator(`${PLACE_LINE} [data-testid="run-chip-headline"]`)
  // A press and a rack, laid by calls of the store: two shapes of the threats pack, and a run goes through neither.
  const [source, target] = await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id as string
    return [store.addNode({ layerId, x: 0, z: 0, label: 'Press', concept: 'threat-process' }), store.addNode({ layerId, x: 240, z: 0, label: 'Rack', concept: 'threat-data-store' })] as string[]
  })
  await expect(words, 'nothing could move: the line says so').toHaveText('Nothing to run yet')
  expect(await playIsGrey(page), 'and “Play” is grey').toBe(true)

  await page.evaluate(([from, to]) => void window.__app.useDoc.getState().addEdge({ source: from, target: to }), [source, target])
  await expect.poll(() => playIsGrey(page), { message: 'a connector that carries data: “Play” is live' }).toBe(false)
  await expect(words, 'and the line no longer says that there is nothing to run').toHaveCount(0)
  await press(page, play)
  // The dot is on its way for a moment only: the page looks in every frame for it.
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 0)
  await expect(words, 'nor while the dot travels').toHaveCount(0)
  await expect(play, 'the dot arrives and the button is no longer lit').toHaveAttribute('aria-pressed', 'false')
  await expect(words, 'nor once the dot has arrived').toHaveCount(0)
  expect(errors).toEqual([])
})

test('“Play” is live once a person has joined two shapes that stay out of a run by one drag of the Connect tool: a press sends a dot along the connector, makes no run and says nothing, and a second press ends it', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${FACTORY}`)
  await emptied(page)
  const play = page.locator(PLAY_BUTTON)
  // A gauge and a vault, laid by calls of the store: two shapes of the threats pack, and a run goes through neither.
  const [gauge, vault] = await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id as string
    return [store.addNode({ layerId, x: 0, z: 0, label: 'Gauge', concept: 'threat-process' }), store.addNode({ layerId, x: 240, z: 0, label: 'Vault', concept: 'threat-data-store' })] as string[]
  })
  await expect.poll(() => playIsGrey(page), { message: 'two shapes that nothing connects: “Play” is grey' }).toBe(true)
  const dots = (): Promise<number> => page.evaluate(() => window.__app.sim.flowEngine.packets.length)
  const messages = (): Promise<Array<{ id: number; message: string }>> => page.evaluate(() => window.__app.useUI.getState().toasts.map(({ id, message }: { id: number; message: string }) => ({ id, message })))

  await viewAtRest(page)
  await press(page, tool(page, CONNECT))
  await expect.poll(() => inHand(page), { message: 'the Connect tool is in the hand' }).toBe('connect')
  await drag(page, await shapeOnPage(page, gauge), await shapeOnPage(page, vault))
  await expect.poll(() => connectors(page, gauge, vault), { message: 'one drag joins the first shape to the second' }).toBe(1)
  await expect.poll(() => playIsGrey(page), { message: 'the connector that the drag made carries data: “Play” is live' }).toBe(false)
  // What the press says is what was not on the page before it: the message of the new drawing may still stand there.
  const stood = (await messages()).map((one) => one.id)
  await press(page, play)
  // The dot is on its way for a moment only: the page looks in every frame for it.
  await page.waitForFunction(() => window.__app.sim.flowEngine.packets.length > 0)
  const said = (await messages()).filter((one) => !stood.includes(one.id)).map((one) => one.message)
  expect([await runNow(page), said], 'no run was made and the press said nothing').toEqual([[false, false], []])
  await press(page, play)
  await expect.poll(dots, { message: 'a second press ends them' }).toBe(0)
  expect(errors).toEqual([])
})

test('no run bar lies on Build’s drawing before the first Play, on the example, flat and in 3D; where Build has its classic bars the run bar stands at rest, and is gone again with them; a press on “Play” plays: the button is lit under the same word and the run bar comes; a second press pauses, and the button stands, live; the key Space does the same; “Play” is whole on the line at 150 per cent in a window 1,024 px wide', async ({ page }) => {
  const errors = await opened(page, LEAN.replace('mode=2d', 'mode=3d'))
  const atRest = async (where: string) => expect([await page.locator(RUN_BAR).count(), await runNow(page), await playIsGrey(page)], `${where}: no run bar, no run, and “Play” is live`).toEqual([0, [false, false], false])
  await atRest('the example, in 3D')
  errors.push(...(await opened(page, LEAN)))
  await atRest('the example, flat')
  const play = page.locator(PLAY_BUTTON)

  // Classic bars here, by the last row of More: the run bar stands at rest as the classic UI has it, and "Play" stays on the line.
  await press(page, page.locator(MORE_BUTTON))
  await press(page, moreRow(page, CLASSIC_BARS_HERE))
  await expect(page.locator(RUN_BAR)).toBeVisible()
  const atRestBar = await runBarHolds(page)
  expect([atRestBar.includes('run.toggle'), atRestBar.length, await runNow(page), await play.count()], `with Build’s classic bars the run bar holds ${atRestBar.join(', ')}`).toEqual([true, 4, [false, false], 1])
  await press(page, page.locator(MORE_BUTTON))
  await press(page, moreRow(page, CLASSIC_BARS_HERE))
  await expect(page.locator(RUN_BAR)).toHaveCount(0)

  // One press plays, and the run bar comes with the run; a second press pauses.
  const playing = (is: boolean) => page.waitForFunction((wanted) => window.__app.factory.useRun.getState().playing === wanted, is)
  await press(page, play)
  await playing(true)
  await expect(play).toHaveAttribute('aria-pressed', 'true')
  await expect(play.locator('.k-btn__label')).toHaveText(PLAY)
  await expect(page.locator(RUN_BAR)).toBeVisible()
  await press(page, play)
  await playing(false)
  await expect(play).toHaveAttribute('aria-pressed', 'false')
  expect([await playIsGrey(page), await play.locator('.k-btn__label').innerText(), await page.locator(RUN_BAR).count()], 'paused: the button stands under its word, live, and the run bar stays').toEqual([false, PLAY, 1])
  // The key Space does what it did, and the button follows it.
  await page.keyboard.press(PLAY_KEY)
  await playing(true)
  await expect(play).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press(PLAY_KEY)
  await playing(false)
  await expect(play).toHaveAttribute('aria-pressed', 'false')

  // At the largest text in a narrow window the fourth button is whole on the line, clear of "Text", its word whole.
  await page.setViewportSize({ width: 1024, height: 720 })
  await page.evaluate(([key, kept]) => window.localStorage.setItem(key, kept), [TEXT_KEY, JSON.stringify({ step: '150' })])
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(`${LINE} .k-btn__label`)).toHaveText([SHAPE, CONNECT, TEXT, PLAY])
  await viewAtRest(page)
  const [text, fourth] = [await box(tool(page, TEXT)), await box(play)]
  const cut = await page.locator(`${PLAY_BUTTON} .k-btn__label`).evaluate((word) => word.scrollWidth > word.clientWidth)
  expect([fourth[0] >= text[0] + text[2], fourth[0] + fourth[2] <= 1024, fourth[1] >= LINE_BOX[1], fourth[1] + fourth[3] <= LINE_BOX[1] + LINE_BOX[3], cut], `at 150 per cent at 1,024 px “Play” ends at ${Math.round(fourth[0] + fourth[2])} px`).toEqual([true, true, true, true, false])
  await expect(page.locator(RUN_BAR), 'after the reload: no run, no run bar').toHaveCount(0)
  expect(errors).toEqual([])
})

const STEP_CARD_ON_STAGE = '[data-testid="run-debug-card"]'
const BACK_TO_THE_START = 'run.restart'
const NEXT_STEP = 'run.stepForward'
/** The key of a command, as the registry of the page says it. */
const keyOf = (page: Page, id: string): Promise<string> => page.evaluate((wanted) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((command) => command.id === wanted)?.keys?.[0] ?? '', id)

test('after Back to the start no run bar lies on Build’s drawing: Play stands on the tool line and the foot says nothing of the run; Play, Space or a step brings the bar back, and a pause keeps it; a look at another place brings none; in Story, with Build’s classic bars and in the classic UI the bar stands as it did', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const play = page.locator(PLAY_BUTTON)
  const [bar, card, playhead] = [page.locator(RUN_BAR), page.locator(STEP_CARD_ON_STAGE), page.locator(`${FOOT} .chrome-status__playhead`)]
  const playing = (is: boolean) => page.waitForFunction((wanted) => window.__app.factory.useRun.getState().playing === wanted, is)
  /** The run rests on the stage before its first step, or on its first. */
  const restsOnStep = (step: number) => page.waitForFunction((wanted) => window.__app.factory.useRun.getState().run !== null && !window.__app.factory.useRun.getState().playing && window.__app.factory.useRun.getState().beat === wanted, step)
  const key = async (command: string) => pressChord(page, await keyOf(page, command), 'windows')
  const here = async (where: string) => {
    await expect(bar, `${where}: the run bar`).toBeVisible()
    await expect(card, `${where}: the stepping card`).toBeVisible()
  }
  const away = async (where: string) => {
    await expect(bar, `${where}: no run bar`).toHaveCount(0)
    await expect(card, `${where}: no stepping card`).toHaveCount(0)
    expect([await playIsGrey(page), await play.getAttribute('aria-pressed'), await playhead.count()], `${where}: “Play” is on the line, live and not lit, and the foot says nothing of the run`).toEqual([false, 'false', 0])
  }
  const backToTheStart = async (where: string) => {
    await key(BACK_TO_THE_START)
    await restsOnStep(-1)
    await away(where)
  }

  // Played and paused: a pause keeps the bar and the card.
  await press(page, play)
  await playing(true)
  await page.keyboard.press(PLAY_KEY)
  await playing(false)
  await here('paused')
  await backToTheStart('after the key of “Back to the start”')

  // Space brings both back. Then the bar's own first button, by the pointer: the keyboard is the drawing's, and the next Space plays.
  await page.keyboard.press(PLAY_KEY)
  await playing(true)
  await here('Space plays')
  await page.keyboard.press(PLAY_KEY)
  await playing(false)
  await press(page, bar.locator(`button[data-command="${BACK_TO_THE_START}"]`))
  await restsOnStep(-1)
  await away('after a press on the bar’s “Back to the start”')
  await page.keyboard.press(PLAY_KEY)
  await playing(true)
  await here('Space plays after that press')
  await page.keyboard.press(PLAY_KEY)
  await playing(false)

  // A step brings both back, and so does the command of the stepping card.
  await backToTheStart('before “Next step”')
  await key(NEXT_STEP)
  await restsOnStep(0)
  await here('after “Next step”, on the first step')
  await backToTheStart('before the stepping card’s command')
  await key(STEP_CARD)
  await here('after the stepping card’s command')
  await backToTheStart('before Build’s classic bars')

  // Build's classic bars: the bar stands at the run's start and says where the run stands; without them it is gone again.
  await press(page, page.locator(MORE_BUTTON))
  await press(page, moreRow(page, CLASSIC_BARS_HERE))
  await expect(bar).toBeVisible()
  await expect(bar.locator('[data-testid="playback-readout"]'), 'the bar says where the run stands').not.toBeEmpty()
  await expect(playhead, 'the foot does not say it too').toHaveCount(0)
  await press(page, page.locator(MORE_BUTTON))
  await press(page, moreRow(page, CLASSIC_BARS_HERE))
  await away('without Build’s classic bars')

  // A page opened afresh, and nobody plays: a look at Observe leaves a run on the stage, and Build has no bar.
  errors.push(...(await opened(page, LEAN)))
  await press(page, place(page, 'Observe'))
  await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null && !window.__app.factory.useRun.getState().playing && window.__app.factory.useRun.getState().status === 'ready')
  await viewAtRest(page)
  await press(page, place(page, 'Build'))
  await restsOnStep(-1)
  await viewAtRest(page)
  await away('back in Build from Observe, nobody played')
  await press(page, place(page, 'Story'))
  await viewAtRest(page)
  await expect(bar, 'in Story the run bar stands').toBeVisible()
  await press(page, place(page, 'Build'))
  await viewAtRest(page)
  await away('back in Build from Story')

  // The classic UI has its bar at the run's start, with the button that goes back to it; the simple UI again has none.
  await press(page, page.locator(SWITCH))
  await expect(bar, 'in the classic UI the run bar stands').toBeVisible()
  expect(await runBarHolds(page), 'the classic UI’s run bar at the start of a run').toEqual(expect.arrayContaining([BACK_TO_THE_START, 'run.toggle']))
  await press(page, page.locator(SWITCH))
  await expect(page.locator(FOOT)).toBeVisible()
  await away('in the simple UI again')
  expect(errors).toEqual([])
})

/*
 * THE SCENARIO IS A ROW OF "MORE" IN BUILD. Build's place line draws no picker; the first of Build's own rows of
 * "More" names the scenario in hand, and a press on it, the command that chooses a scenario or its key puts the
 * classic UI's own picker on the tool line, directly before "Play", its list open, until Build is left.
 */

const PLACE_LINE = '[data-testid="lean-place"]'
const PICKER = '[data-testid="scenario-picker"]'
const PICKER_BUTTON = `${PICKER} button.factory-picker__button`
/** The name of the scenario in hand. */
const scenarioNow = (page: Page): Promise<string> => page.evaluate(() => window.__app.factory.openScenario().name as string)

test('More, the scenario’s row: Build’s place line holds no picker; the first of Build’s own rows of “More” says “Scenario: ” and the scenario’s name, with its key; a press on it puts the picker on the tool line, directly before “Play”, with its list open; a scenario taken there is the one in hand, and the row then names it; the backslash opens the list again; in Observe the picker stands in the place line, and back in Build it is on neither line; with the picker standing the line is whole at 150 per cent in a window 1,024 px wide', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(PICKER), 'Build at rest: no picker in the page').toHaveCount(0)
  const name = await scenarioNow(page)
  await press(page, page.locator(MORE_BUTTON))
  const firstRows = await page.locator('.k-menu').first().locator('.k-menu__item .k-menu__label').allInnerTexts()
  expect(firstRows.slice(0, 3), 'the scenario’s row is the first of Build’s own, after the two pages').toEqual([MORE_ROWS.layers, MORE_ROWS.properties, scenarioIs(name)])
  await expect(moreRow(page, scenarioIs(name)).locator('kbd').first(), 'the row wears the key of “Choose a scenario”').toHaveText('\\')
  await press(page, moreRow(page, scenarioIs(name)))
  const picker = page.locator(`${LINE} ${PICKER}`)
  const list = page.locator(`${LINE} ${PICKER_BUTTON}`)
  await expect(list).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator(`${PLACE_LINE} ${PICKER}`)).toHaveCount(0)
  const onTheLine = async (where: string, wide = 1280) => {
    const [text, scenario, play] = [await box(tool(page, TEXT)), await box(picker), await box(page.locator(PLAY_BUTTON))]
    expect([text[0] + text[2] <= scenario[0], scenario[0] + scenario[2] <= play[0], play[0] + play[2] <= wide, scenario[1] >= LINE_BOX[1], scenario[1] + scenario[3] <= LINE_BOX[1] + LINE_BOX[3]], `${where}: the picker stands after “Text” and before “Play”, inside the line and the window; “Play” ends at ${Math.round(play[0] + play[2])} px`).toEqual([true, true, true, true, true])
  }
  await onTheLine('at the usual text')

  // The list is today's, whole: its second row is another scenario, and a press takes it.
  const other = page.locator('.k-menu').locator('.k-menu__item').nth(1)
  const taken = await other.locator('.k-menu__label').innerText()
  expect(taken).not.toBe(name)
  await press(page, other)
  await expect.poll(() => scenarioNow(page)).toBe(taken)
  await expect(page.locator('.k-menu')).toHaveCount(0)
  await expect(list).toContainText(taken)
  // The key opens the list of the picker that stands; Esc closes it and the picker stays.
  await page.keyboard.press('\\')
  await expect(list).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
  await expect(picker).toBeVisible()
  // The row names the scenario that is in hand now.
  await press(page, page.locator(MORE_BUTTON))
  await expect(moreRow(page, scenarioIs(taken))).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)

  // Build is left: Observe keeps its picker in the place line; back in Build the picker is on neither line.
  await press(page, place(page, SEVEN[1].name))
  await expect(page.locator(`${PLACE_LINE} ${PICKER}`)).toBeVisible()
  await expect(picker).toHaveCount(0)
  await press(page, place(page, SEVEN[0].name))
  await expect(place(page, SEVEN[0].name)).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(PICKER)).toHaveCount(0)

  // At the largest text in a narrow window: asked for by its key, the picker and "Play" stand whole on the line.
  await page.setViewportSize({ width: 1024, height: 720 })
  await page.evaluate(([key, kept]) => window.localStorage.setItem(key, kept), [TEXT_KEY, JSON.stringify({ step: '150' })])
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(PLAY_BUTTON)).toBeVisible()
  await viewAtRest(page)
  await page.keyboard.press('\\')
  await expect(list).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
  await onTheLine('at 150 per cent at 1,024 px', 1024)
  expect(errors).toEqual([])
})

test('there and back (a guard): in the classic UI the run bar stands at rest on Build’s drawing, with the buttons it had; in the simple UI it is not in the page; back in the classic UI it stands at rest again, the same buttons at the same place', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const bar = async () => [await runBarHolds(page), await box(page.locator(RUN_BAR)), await runNow(page)]
  const was = await bar()
  expect([(was[0] as string[]).includes('run.toggle'), (was[0] as string[]).length, was[2]], `the classic run bar at rest holds ${(was[0] as string[]).join(', ')}`).toEqual([true, 4, [false, false]])
  await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
  await press(page, page.locator(SWITCH))
  await expect(page.locator(PLAY_BUTTON)).toBeVisible()
  await expect(page.locator(RUN_BAR)).toHaveCount(0)
  await expect(page.locator(SWITCH)).toHaveText(TO_CLASSIC)
  await press(page, page.locator(SWITCH))
  await expect(page.locator(LINE)).toHaveCount(0)
  await viewAtRest(page)
  expect(await bar(), 'back in the classic UI').toEqual(was)
  expect(errors).toEqual([])
})

/*
 * A ROW OF THE LIST CARRIED ONTO THE DRAWING: a press on a kind's row that leaves the list with the button held
 * closes the list and takes the kind along, and the drawing drops it where the press ends, joined to nothing.
 * Each by a real pointer: down on the row, moves in steps, up where it is let go.
 */

const placing = (page: Page) => ui<{ concept?: string } | null>(page, 'placing')
/** The kind that a row of the list puts in the hand, read from the row's own command. */
const conceptOf = async (row: Locator): Promise<string> => ((await row.getAttribute('data-command')) ?? '').replace('insert.concept.', '')

/** A spot of the drawing by its share of the stage's width and height, where nothing of the window lies over the drawing. */
async function spotOf(page: Page, across: number, down: number): Promise<{ x: number; y: number }> {
  const [x, y, width, height] = await box(page.locator(STAGE))
  const spot = { x: Math.round(x + width * across), y: Math.round(y + height * down) }
  expect(await page.evaluate((at) => document.elementFromPoint(at.x, at.y)?.tagName, spot), 'the spot is the drawing’s own').toBe('CANVAS')
  return spot
}

/** The list opened by a press on “Shape…” with letters typed: answers its first row, which is lit. */
async function rowFor(page: Page, letters: string): Promise<Locator> {
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type(letters)
  const row = page.locator(ROWS).first()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}

/** The pointer goes down on a row and carries it to a spot in steps, the button held: by then the list is closed and the row's kind is in the hand. */
async function carried(page: Page, row: Locator, to: { x: number; y: number }): Promise<void> {
  const kind = await conceptOf(row)
  const [x, y, width, height] = await box(row)
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 })
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await listIsOpen(page, false)
  await expect.poll(async () => (await placing(page))?.concept, { message: 'the row’s kind is in the hand while it is carried' }).toBe(kind)
}

test('a row dragged lands under the pointer where it was let go, its name open, connected to nothing though a shape was selected', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await emptied(page)
  const first = await addByTheList(page, 'agent', 'Planner')
  const [shapes, lines] = [await nodeCount(page), await edgeCount(page)]
  const row = await rowFor(page, 'queue')
  await expect(page.locator(LANDS), 'a press on the row would connect it from the selected shape').toHaveText(connectsFrom('Planner'))
  const spot = await spotOf(page, 0.75, 0.3)
  await carried(page, row, spot)
  await page.mouse.up()
  await expect.poll(() => nodeCount(page), { message: 'one shape lands' }).toBe(shapes + 1)
  const [landed] = await lastNodeIds(page, 1)
  await expect(page.locator(NAME)).toBeFocused()
  await viewAtRest(page)
  const at = await shapeOnPage(page, landed)
  expect(
    [Math.abs(at.x - spot.x) < 40 && Math.abs(at.y - spot.y) < 40, (await ui<{ id: string } | null>(page, 'editing'))?.id, await edgeCount(page), await connectors(page, first.id, landed), await handAndMenus(page)],
    'under the pointer, its name open, not one connector more, and nothing is left in the hand',
  ).toEqual([true, landed, lines, 0, ['select', null, null, 0]])

  // Once more, and back over the place where the list stood: the list is closed since the press left it, so the drawing is there and takes the shape.
  await page.keyboard.press('Enter')
  const again = await rowFor(page, 'agent')
  const [left, top, wide, high] = await box(page.locator(LIST))
  const back = { x: Math.round(left + wide / 2), y: Math.round(top + high / 2) }
  await carried(page, again, spot)
  await page.mouse.move(back.x, back.y, { steps: 8 })
  expect(await page.evaluate((under) => document.elementFromPoint(under.x, under.y)?.tagName, back), 'where the list stood the drawing is under the pointer').toBe('CANVAS')
  await page.mouse.up()
  await expect.poll(() => nodeCount(page), { message: 'one more shape lands' }).toBe(shapes + 2)
  const [second] = await lastNodeIds(page, 1)
  await expect(page.locator(NAME)).toBeFocused()
  await viewAtRest(page)
  const there = await shapeOnPage(page, second)
  expect([Math.abs(there.x - back.x) < 40 && Math.abs(there.y - back.y) < 40, await edgeCount(page), await handAndMenus(page)], 'where the list stood, joined to nothing, and nothing is left in the hand').toEqual([true, lines, ['select', null, null, 0]])
  expect(errors).toEqual([])
})

test('let go inside a zone it lands in the zone', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await emptied(page)
  const zone = await addByTheList(page, 'zone', 'Team')
  expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].kind as string, zone.id)).toBe('zone')
  await viewAtRest(page)
  const row = await rowFor(page, 'agent')
  await carried(page, row, await shapeOnPage(page, zone.id))
  await page.mouse.up()
  await expect.poll(() => nodeCount(page), { message: 'one shape lands' }).toBe(2)
  const [landed] = await lastNodeIds(page, 1)
  await expect(page.locator(NAME)).toBeFocused()
  const inTheZone = await page.evaluate(
    ([around, id]) => {
      const { nodes } = window.__app.useDoc.getState().doc as { nodes: Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }> }
      const [zone, shape] = [nodes[around], nodes[id]]
      return Math.abs(shape.position.x - zone.position.x) < zone.size.width / 2 && Math.abs(shape.position.z - zone.position.z) < zone.size.depth / 2
    },
    [zone.id, landed],
  )
  expect([inTheZone, await handAndMenus(page)], 'the shape’s middle is inside the zone, and nothing is left in the hand').toEqual([true, ['select', null, null, 0]])
  expect(errors).toEqual([])
})

test('let go on the line of tools nothing lands and nothing is in the hand', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const shapes = await nodeCount(page)
  const over = (at: { x: number; y: number }, part: string) => page.evaluate(([x, y, selector]) => document.elementFromPoint(x as number, y as number)?.closest(selector as string) != null, [at.x, at.y, part])
  for (const [where, part, at] of [
    ['the line of tools', LINE, { x: 900, y: LINE_BOX[1] + 20 }],
    ['the foot', FOOT, { x: 900, y: FOOT_BOX[1] + 12 }],
  ] as const) {
    const row = await rowFor(page, 'agent')
    await carried(page, row, await spotOf(page, 0.75, 0.3))
    await page.mouse.move(at.x, at.y, { steps: 8 })
    expect(await over(at, part), `the pointer is over ${where}`).toBe(true)
    await page.mouse.up()
    await expect.poll(() => handAndMenus(page), { message: `let go on ${where}: nothing is in the hand` }).toEqual(['select', null, null, 0])
    expect(await nodeCount(page), `let go on ${where}: nothing lands`).toBe(shapes)
  }
  // Back on the list: a press that goes from one row to the next and ends there never left the list.
  const row = await rowFor(page, 'agent')
  const [from, to] = [await box(row), await box(page.locator(ROWS).nth(1))]
  await page.mouse.move(from[0] + from[2] / 2, from[1] + from[3] / 2, { steps: 4 })
  await page.mouse.down()
  await page.mouse.move(to[0] + to[2] / 2, to[1] + to[3] / 2, { steps: 6 })
  await page.mouse.up()
  await settled(page)
  await listIsOpen(page, true)
  expect([await nodeCount(page), await handAndMenus(page)], 'let go on another row: the list stays, nothing lands and nothing is in the hand').toEqual([shapes, ['select', null, null, 0]])
  await page.keyboard.press('Escape')
  await listIsOpen(page, false)
  expect(errors).toEqual([])
})

test('Shift: three of one kind by three presses on the drawing, and Esc ends it', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await emptied(page)
  await addByTheList(page, 'agent', 'Planner')
  const row = await rowFor(page, 'queue')
  const kind = await conceptOf(row)
  await page.keyboard.down('Shift')
  await press(page, row)
  await page.keyboard.up('Shift')
  await listIsOpen(page, false)
  expect([await nodeCount(page), await inHand(page), (await placing(page))?.concept], 'the list is closed, nothing landed at that press and the kind is in the hand').toEqual([1, 'place', kind])
  for (const [presses, [across, down]] of [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.75, 0.75],
  ].entries()) {
    const spot = await spotOf(page, across, down)
    await page.mouse.move(spot.x, spot.y, { steps: 6 })
    await page.mouse.down()
    await page.mouse.up()
    await expect.poll(() => nodeCount(page), { message: `press ${presses + 1} on the drawing lands one more` }).toBe(presses + 2)
  }
  const kinds = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { concept?: string }>).map((node) => node.concept))
  expect([kinds.slice(1), await edgeCount(page), await inHand(page), (await placing(page))?.concept], 'three of the kind, joined to nothing, and the kind is still in the hand').toEqual([[kind, kind, kind], 0, 'place', kind])
  await page.keyboard.press('Escape')
  await expect.poll(() => handAndMenus(page), { message: 'Esc ends it' }).toEqual(['select', null, null, 0])
  expect(await nodeCount(page)).toBe(4)
  expect(errors).toEqual([])
})

test('a row carried in 3D lands on the layer in hand', async ({ page }) => {
  const errors = await opened(page, `${LEAN.replace('mode=2d', 'mode=3d')}`)
  // The layer in hand is another than the one the page starts with.
  const layer = await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const other = (useDoc.getState().doc.layers as Array<{ id: string; visible: boolean; locked: boolean }>).find((one) => one.id !== useUI.getState().activeLayerId && one.visible && !one.locked)!
    useUI.getState().setActiveLayer(other.id)
    return other.id
  })
  await viewAtRest(page)
  const shapes = await nodeCount(page)
  const row = await rowFor(page, 'agent')
  await carried(page, row, await spotOf(page, 0.7, 0.4))
  await page.mouse.up()
  await expect.poll(() => nodeCount(page), { message: 'one shape lands' }).toBe(shapes + 1)
  const [landed] = await lastNodeIds(page, 1)
  await expect(page.locator(NAME)).toBeFocused()
  expect([await ui<string>(page, 'viewMode'), await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].layerId as string, landed), await handAndMenus(page)], 'in 3D, on the layer in hand, and nothing is left in the hand').toEqual(['3d', layer, ['select', null, null, 0]])
  expect(errors).toEqual([])
})

test('the slash, ai agent and one Return put an AI agent on the drawing with its name open; a second Return is passed over once and the foot says so; a name typed and Return name it: one shape', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await emptied(page)
  await page.keyboard.press('/')
  await commandsAreOpen(page, true)
  await page.keyboard.type('ai agent')
  await expect(page.locator('.palette__rows [role="option"][aria-selected="true"]')).toHaveAttribute('data-command', 'insert.concept.agent')
  await expect(page.locator('.palette__foot .palette__legend').nth(1)).toContainText('Put it on the drawing')

  // One Return: the shape stands on the drawing, its name open, and nothing is in the hand.
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(1)
  await expect(page.locator(NAME)).toBeFocused()
  expect([await inHand(page), await placing(page)]).toEqual(['select', null])
  const [id] = await lastNodeIds(page, 1)
  const cameWith = await label(page, id)
  // The region of the foot line that a screen reader hears: empty until a Return is passed over.
  const heard = page.locator(`${FOOT} [data-testid="lean-foot-passed"]`)
  await expect(heard).toHaveText('')

  // A second Return, by habit: it is passed over once, and the foot line says what the next one does, to the eye and to a screen reader.
  await page.keyboard.press('Enter')
  await expect(page.locator(SENTENCE)).toHaveText(typeItsName(ENTER_WORD, cameWith))
  await expect(heard).toHaveText(typeItsName(ENTER_WORD, cameWith))
  await expect(page.locator(NAME)).toBeFocused()
  expect([await nodeCount(page), await label(page, id)]).toEqual([1, cameWith])

  // A name typed and Return: the shape is named, and the foot line says its sentence no more.
  await page.keyboard.type('Planner')
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  await expect.poll(() => label(page, id)).toBe('Planner')
  await expect(page.locator(SENTENCE)).not.toHaveText(typeItsName(ENTER_WORD, cameWith))
  await expect(heard).toHaveText('')
  expect(await nodeCount(page)).toBe(1)
  expect(errors).toEqual([])
})

/*
 * A TEXT ON A DRAWING THAT IS SEEN WHOLE. A free text is nothing but its words, drawn at their size in the
 * drawing's units, and the field they are typed in is never under 11 px: so a text lands as large as its words
 * read where it is dropped (src/scene/interaction/newText.ts), and what was typed in the field stands on the
 * drawing at that size when the field closes. By “Text” and by the key T, with a real press on the drawing and
 * real keys, in a window as large as a laptop's: on the example as a first visit opens it (in 3D, the whole of
 * it in sight) and flat, and on an empty drawing flat and in 3D; and by the key in the classic UI, which drops
 * a text by the same rule.
 */
const WORDS_TYPED = 'Hello there'
/** How tall the words of a text that was just dropped stand on the page at the least, in px (`NEW_TEXT_PX` of src/scene/interaction/newText.ts). */
const NEW_TEXT_PX = 16
/** How a text comes into the hand where the tool line stands: by the button alone: there a letter typed on the drawing starts the name of a shape. */
const BY_THE_BUTTON = ['“Text”'] as const
/** One row keeps the key too: there the case first gives the typed letters back to the shortcuts, by the simple UI's own command. */
const BY_THE_KEY_TOO = ['“Text”', 'the key T'] as const
const LETTERS_RUN_SHORTCUTS = 'view.shell.letters'
/** The field of a shape's words on the drawing, around what is typed in it. */
const WORDS_FIELD = '[data-testid="label-editor"]'
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
const wordsOf = (page: Page, id: string) => page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as { label: string } | undefined)?.label ?? null, id)

/**
 * How tall the words of a text stand on the page, in px: the size of its font in the drawing's units, by the px
 * that one unit facing the reader takes where the stage draws the text.
 */
const lettersOnPage = (page: Page, id: string): Promise<number> =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId] as { style: { fontSize: number } }
    const { camera, scene, gl } = bridge.root!
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    const at = scene.getObjectByName(`node:${nodeId}`)!.getWorldPosition(camera.position.clone())
    const above = camera.position.clone().set(0, 1, 0).applyQuaternion(camera.quaternion).add(at)
    const [a, b] = [at.project(camera), above.project(camera)]
    return node.style.fontSize * Math.hypot(((b.x - a.x) / 2) * rect.width, ((b.y - a.y) / 2) * rect.height)
  }, id)

test.describe('a text on a drawing that is seen whole', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  for (const [drawing, query, empty, roads] of [
    ['the example as it opens, in 3D', 'shell=lean', false, BY_THE_BUTTON],
    ['the example, flat', 'shell=lean&mode=2d', false, BY_THE_KEY_TOO],
    ['an empty drawing, flat', 'shell=lean&mode=2d', true, BY_THE_BUTTON],
    ['an empty drawing in 3D', 'shell=lean&mode=3d', true, BY_THE_BUTTON],
    // The classic UI has no tool line: there the key alone, on the example as it opens.
    ['the example in the classic UI', 'shell=full', false, ['the key T']],
  ] as const)
    for (const road of roads)
      test(`${road} and a press on ${drawing}: one text more, alone selected, its field open; the words typed read in the field and stand as tall on the drawing after Return; two Undos take the words and then the text`, async ({ page }, testInfo) => {
        const errors = await opened(page, query)
        if (empty) await emptied(page)
        const shapes = await nodeCount(page)
        const spot = await spotOf(page, 0.22, 0.3)
        await page.mouse.move(spot.x - 60, spot.y - 40, { steps: 3 })
        if (road === 'the key T') {
          // In the simple UI T is the key of Text once the typed letters run their shortcuts again.
          if (query.startsWith('shell=lean')) expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS_RUN_SHORTCUTS)).toBe(true)
          await page.keyboard.press('t')
        } else await press(page, tool(page, TEXT))
        await expect.poll(() => ui<{ kind?: string } | null>(page, 'placing'), { message: 'a text is in the hand' }).toEqual({ kind: 'text' })

        await page.mouse.move(spot.x, spot.y, { steps: 5 })
        await page.mouse.down()
        await page.mouse.up()
        await expect.poll(() => nodeCount(page), { message: 'the press lands one shape' }).toBe(shapes + 1)
        const [landed] = await lastNodeIds(page, 1)
        await expect(page.locator(NAME)).toBeFocused()
        expect(
          [await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].kind as string, landed), await selected(page), (await ui<{ id: string } | null>(page, 'editing'))?.id, await inHand(page)],
          'a text, alone selected, its field open, and the hand is empty',
        ).toEqual(['text', [landed], landed, 'select'])

        await page.keyboard.type(WORDS_TYPED)
        await expect(page.locator(NAME)).toHaveValue(WORDS_TYPED)
        await viewAtRest(page)
        const field = await page.locator(WORDS_FIELD).evaluate((box) => ({ small: box.hasAttribute('data-cramped'), px: Number.parseFloat(getComputedStyle(box).fontSize) }))
        // The three sizes are read to the end, so that a failure says all of them.
        expect.soft(field.small, 'the field is the text’s own size, not a small field that stands in for it').toBe(false)
        expect.soft(field.px, 'the letters of the field, in px').toBeGreaterThanOrEqual(NEW_TEXT_PX)

        await page.keyboard.press('Enter')
        await expect.poll(() => wordsOf(page, landed), { message: 'Return keeps the words' }).toBe(WORDS_TYPED)
        await viewAtRest(page)
        expect.soft(await lettersOnPage(page, landed), 'the letters on the drawing, in px').toBeGreaterThanOrEqual(NEW_TEXT_PX)
        expect([await selected(page), await ui<unknown>(page, 'editing')], 'the text is still selected and its field is closed').toEqual([[landed], null])
        await page.screenshot({ path: testInfo.outputPath(`text-landed-${road === 'the key T' ? 'by-key' : 'by-button'}-${drawing.replace(/[^a-z0-9]+/gi, '-')}.png`) })

        await page.keyboard.press('ControlOrMeta+z')
        await expect.poll(() => wordsOf(page, landed), { message: 'the first Undo takes the words' }).not.toBe(WORDS_TYPED)
        expect(await nodeCount(page)).toBe(shapes + 1)
        await page.keyboard.press('ControlOrMeta+z')
        await expect.poll(() => nodeCount(page), { message: 'the second Undo takes the text' }).toBe(shapes)
        expect(errors).toEqual([])
      })

  test('Esc with a text in the hand puts it down: no button of the line is lit, and a press on the drawing lands nothing', async ({ page }) => {
    const errors = await opened(page, 'shell=lean')
    const shapes = await nodeCount(page)
    const spot = await spotOf(page, 0.22, 0.3)
    await page.mouse.move(spot.x - 60, spot.y - 40, { steps: 3 })
    await pressOrRun(page, 'insert.text')
    await expect.poll(() => lit(page), { message: 'a text in the hand lights “Text”' }).toEqual([false, false, true])
    await page.keyboard.press('Escape')
    await expect.poll(() => handAndMenus(page), { message: 'Esc puts the text down' }).toEqual(['select', null, null, 0])
    expect(await lit(page)).toEqual([false, false, false])
    await page.mouse.move(spot.x, spot.y, { steps: 5 })
    await page.mouse.down()
    await page.mouse.up()
    await settled(page)
    expect([await nodeCount(page), await ui<unknown>(page, 'editing')], 'nothing landed and no field is open').toEqual([shapes, null])
    expect(errors).toEqual([])
  })
})
