import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LETTERS_RUN_SHORTCUTS, lettersRunShortcuts, lettersStartNames, noShapeFound, SHAPE, SHAPE_SAYS, SHAPE_SAYS_TYPED, TYPE_ADDS_A_SHAPE, typeItsName, underFind, MENU as MENU_WORD } from '../src/factory/words/leanLines.ts'
import { observeSaysInSimple } from '../src/factory/words/shellSwitch.ts'
import { appIsUp, edgeCount, ENTER_WORD, lastNodeIds, nodeCount, openApp, settled, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/*
 * TYPING IN THE OPEN LIST OF SHAPES OF THE SIMPLE UI, on a plain diagram with a few shapes, at 1280 x 720, by
 * real keys: a character typed while the keyboard is on one of the list's buttons goes into its field, and a
 * Return that an input method takes lands nothing. No input method can be driven here, so that one Return is a
 * key event made in the page at the list's field: a keydown named Enter that says it composes. The foot line's
 * words are read from their file, never typed here.
 *
 * AND TYPING ON THE DRAWING: in Build and on a plain diagram a small letter opens that list with the letter in its
 * field, so a word typed with no pause is a word in the field and no shortcut runs; one command gives the letters
 * back to the shortcuts, and this browser keeps that. In the advanced UI a letter is the shortcut it was.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A plain diagram in the simple UI, with a few shapes on it. */
const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
/** Build of AI factory in the simple UI, on the same drawing; and the plain diagram in the advanced UI. */
const BUILD_WITH_SHAPES = 'shell=lean&sample=tiny&mode=2d'
const ADVANCED_WITH_SHAPES = 'shell=full&app=basic&sample=tiny&mode=2d'
/** The command that gives the typed letters to the shortcuts, and back. */
const LETTERS = 'view.shell.letters'
const LINE = '[data-testid="lean-tools"]'
/** The list of shapes: its panel, its field, its rows and its names. */
const LIST = '.lean-shapes'
const FIELD = `${LIST} input`
const ROWS = `${LIST} [role="option"]`
const NAMES = `${LIST} .lean-shapes__names .lean-shapes__group:not(.lean-shapes__door)`
/** The field of a shape's name while it is open on the drawing. */
const NAME = '[data-testid="label-editor"] textarea'
/** The sentence of the foot line. */
const SENTENCE = '.app__status .chrome-status__hint'

const inHand = (page: Page) => ui<string>(page, 'tool')
const placing = (page: Page) => ui<unknown>(page, 'placing')
const label = (page: Page, id: string): Promise<string> => page.evaluate((node) => window.__app.useDoc.getState().doc.nodes[node].label as string, id)

/** The list of shapes opened by the keys alone: the round of the window's parts until the keyboard is on “Shape…”, then Return. */
async function openedByKeys(page: Page): Promise<void> {
  const onShape = () => page.evaluate((line) => (document.activeElement?.closest(line) ? document.activeElement.querySelector('.k-btn__label')?.textContent : null), LINE)
  for (let n = 0; n < 10 && (await onShape()) !== SHAPE; n++) {
    await page.keyboard.press('Alt+ControlOrMeta+.')
    await settled(page)
  }
  expect(await onShape(), 'the keyboard is on the tool line’s button').toBe(SHAPE)
  await page.keyboard.press('Enter')
  await expect(page.locator(FIELD)).toBeFocused()
}

/** Tab walks until the keyboard is on a name of the list. Answers which name it is on, counted from the first. */
async function tabbedOntoAName(page: Page): Promise<number> {
  const onName = () => page.evaluate((names) => [...document.querySelectorAll(names)].indexOf(document.activeElement as Element), NAMES)
  for (let n = 0; n < 5 && (await onName()) < 0; n++) await page.keyboard.press('Tab')
  const at = await onName()
  expect(at, 'the keyboard is on a name of the list').toBeGreaterThanOrEqual(0)
  return at
}

/** A Return that an input method takes, made in the page at the list's field: a keydown named Enter that says it composes. Answers whether anything cancelled it. */
const composedReturn = (page: Page): Promise<boolean> =>
  page.evaluate((field) => !document.querySelector(field)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, bubbles: true, cancelable: true })), FIELD)

test('in the open list of shapes a letter typed while the keyboard is on a name goes into the field, once, and runs no shortcut; the keyboard is then in the field and the next letters follow it', async ({ page }) => {
  await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  const before = [await nodeCount(page), await inHand(page), await placing(page)]
  await openedByKeys(page)
  await tabbedOntoAName(page)

  // R is the key of a shape for the hand: on a name of the list it is the first letter of a word.
  await page.keyboard.press('r')
  await expect(page.locator(FIELD)).toHaveValue('r')
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(`${NAMES}[aria-current="true"]`)).toHaveCount(0)
  expect([await nodeCount(page), await inHand(page), await placing(page)]).toEqual(before)

  // The next letters follow it in the field, in their order.
  await page.keyboard.type('ec')
  await expect(page.locator(FIELD)).toHaveValue('rec')
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
  expect([await nodeCount(page), await inHand(page), await placing(page)]).toEqual(before)

  // Space on a name presses it: its kinds stand at the right, the field is empty and holds no space.
  const at = await tabbedOntoAName(page)
  await page.keyboard.press('Space')
  await expect(page.locator(NAMES).nth(at)).toHaveAttribute('aria-current', 'true')
  await expect(page.locator(FIELD)).toHaveValue('')
  await expect(page.locator(LIST)).toBeVisible()
  expect([await nodeCount(page), await inHand(page), await placing(page)]).toEqual(before)
})

test('while an input method puts a word together Return accepts the candidate and puts no shape on the drawing; the next Return lands the shape with its name open, the one after it is passed over once and the foot says so, and one more keeps the name: one shape', async ({ page }) => {
  await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  const before = await nodeCount(page)
  await openedByKeys(page)
  await page.keyboard.type('person')
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')

  // The Return of an input method: nothing cancels it, the list stays open, no shape lands and no name opens.
  expect(await composedReturn(page)).toBe(false)
  await settled(page)
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue('person')
  await expect(page.locator(NAME)).toHaveCount(0)
  expect([await nodeCount(page), await inHand(page), await placing(page)]).toEqual([before, 'select', null])

  // The first Return that is the list's own lands the lit kind with its name open.
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect(page.locator(NAME)).toBeFocused()
  await expect(page.locator(LIST)).toHaveCount(0)
  const [id] = await lastNodeIds(page, 1)
  const cameWith = await label(page, id)

  // The next one is passed over once, and the foot line says what the one after it does.
  await page.keyboard.press('Enter')
  await expect(page.locator(SENTENCE)).toHaveText(typeItsName(ENTER_WORD, cameWith))
  await expect(page.locator(NAME)).toBeFocused()

  // One more keeps the name: one shape more than at the start, named as it came.
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  expect([await nodeCount(page), await label(page, id)]).toEqual([before + 1, cameWith])
})

/* ------------------------------------------------------------ a letter typed on the drawing */

/** What the letters of a word would turn if they ran as shortcuts: the tool in the hand, the kind in it, the view, the drawing's settings, a run that plays. */
const turnedByShortcuts = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { tool, placing, viewMode } = window.__app.useUI.getState()
    return JSON.stringify([tool, placing, viewMode, window.__app.useDoc.getState().doc.settings, window.__app.factory.useRun.getState().playing])
  })
const plays = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)
const ticked = (page: Page): Promise<boolean> => page.evaluate((id) => window.__app.allCommands().find((command: { id: string }) => command.id === id).checked() as boolean, LETTERS)
/** The ends of the newest connector. */
const newestEdge = (page: Page): Promise<[string, string]> =>
  page.evaluate(() => {
    const edge = Object.values(window.__app.useDoc.getState().doc.edges).at(-1) as { source: { nodeId: string }; target: { nodeId: string } }
    return [edge.source.nodeId, edge.target.nodeId]
  })

/** A word typed on the drawing with no pause, Return, a name, Return: the id of the shape that came. */
async function addedByTyping(page: Page, word: string, name: string): Promise<string> {
  const before = await nodeCount(page)
  await page.keyboard.type(word)
  await expect(page.locator(FIELD)).toHaveValue(word)
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect(page.locator(NAME)).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  const [id] = await lastNodeIds(page, 1)
  expect(await label(page, id)).toBe(name)
  return id
}

test('in Build the word agent typed on the drawing with no pause opens the list of shapes with the word in its field and runs no shortcut; Return lands the shape with its name open, and a name and Return name it', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  const [before, shapes] = [await turnedByShortcuts(page), await nodeCount(page)]

  await page.keyboard.type('agent')
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue('agent')
  await expect(page.locator(ROWS).first()).toHaveAttribute('aria-selected', 'true')
  expect([await turnedByShortcuts(page), await nodeCount(page)]).toEqual([before, shapes])

  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(NAME)).toBeFocused()
  await page.keyboard.type('Planner')
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  expect(await label(page, (await lastNodeIds(page, 1))[0])).toBe('Planner')
  expect(await nodeCount(page)).toBe(shapes + 1)
})

test('on a plain diagram s3 typed with no pause stands in the field once, and the view stays flat', async ({ page }) => {
  await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  const before = await turnedByShortcuts(page)
  await page.keyboard.type('s3')
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue('s3')
  expect(await turnedByShortcuts(page)).toBe(before)
  expect(await ui<string>(page, 'viewMode')).toBe('2d')
})

test('a second word typed after the first shape was named lands the next shape connected to it, the hands never leaving the keys', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  const [shapes, connectors] = [await nodeCount(page), await edgeCount(page)]
  const first = await addedByTyping(page, 'agent', 'Planner')
  const second = await addedByTyping(page, 'queue', 'Jobs')
  expect([await nodeCount(page), await edgeCount(page)]).toEqual([shapes + 2, connectors + 1])
  expect(await newestEdge(page)).toEqual([first, second])
})

test('Escape in the list that a letter opened gives the keyboard back to the drawing: Space then plays, and a second letter opens the list again', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await page.keyboard.press('a')
  await expect(page.locator(FIELD)).toHaveValue('a')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(false)

  await page.keyboard.press('q')
  await expect(page.locator(FIELD)).toHaveValue('q')
})

test('the command that gives the typed letters to the shortcuts says what a letter does now and is ticked; R then puts a box in the hand and opens no list, and a reload keeps it', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  expect(await page.evaluate((id) => window.__app.allCommands().find((command: { id: string }) => command.id === id).title as string, LETTERS)).toBe(LETTERS_RUN_SHORTCUTS)
  expect(await ticked(page)).toBe(false)
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  await expect(page.getByText(lettersRunShortcuts(undefined), { exact: false }).first()).toBeVisible()
  expect(await ticked(page)).toBe(true)

  for (const when of ['at once', 'after a reload']) {
    await page.keyboard.press('r')
    await expect.poll(() => inHand(page), when).toBe('place')
    expect(await placing(page), when).not.toBeNull()
    await expect(page.locator(LIST), when).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => inHand(page), when).toBe('select')
    if (when === 'at once') {
      await page.reload()
      await appIsUp(page)
      await viewAtRest(page)
      expect(await ticked(page)).toBe(true)
    }
  }
})

test('in the advanced UI R puts a box in the hand, to the letter of today, and no list of the simple UI is in the page', async ({ page }) => {
  await openApp(page, ADVANCED_WITH_SHAPES)
  await viewAtRest(page)
  const shapes = await nodeCount(page)
  await page.keyboard.press('r')
  await expect.poll(() => inHand(page)).toBe('place')
  expect(await placing(page)).not.toBeNull()
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(LINE)).toHaveCount(0)
  expect(await nodeCount(page)).toBe(shapes)
})

/* ------------------------------------------------------------ where a typed letter stays with what has the keyboard */

/*
 * WHERE A LETTER OPENS NO LIST OF SHAPES. A letter belongs to whatever had the keyboard first: the open name of a
 * shape, the chat, the list of commands, Settings, an open menu, the open list of layers, the search of the Library.
 * It does nothing while a shape is dragged, with the panels and bars hidden, with single-key shortcuts off and
 * while the lines of the simple UI have not come. Each case first sees, in its own page, that a letter on the
 * drawing opens the list: without that it would pass in a page where no letter opens a list at all. The chat's
 * server is a stand-in of the runner: nothing is sent, and no agent is asked.
 */
import type { Locator } from '@playwright/test'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { chordOf, nodePosition, shapeOnPage, toSettingsTab } from './helpers.ts'
import { pressChord } from './keys.ts'
import { standInServer } from './voice/standIn.ts'

/** The letter of these cases, and a word that begins with it. As a shortcut the letter puts a box in the hand, which `turnedByShortcuts` reads. */
const LETTER = 'r'
const WORD = 'river'
/** A drawing with several layers, and Build of AI factory in the advanced UI. */
const WITH_LAYERS = 'shell=lean&sample=ai-software-factory&mode=2d'
const ADVANCED_BUILD = 'shell=full&sample=tiny&mode=2d'
/** Commands by their ids: the chat (src/ui/agent), the list of commands (src/commands/defs/help.ts), Settings (src/ui/settings/commands.ts), the interface hidden and shown, single-key shortcuts, the advanced bars in the simple UI (src/ui/lean/leanCommands.ts). */
const CHAT = 'agent.chat'
const FIND_A_COMMAND = 'help.palette'
const OPEN_SETTINGS = 'file.settings'
const HIDE_THE_INTERFACE = 'view.ui'
const SINGLE_KEYS = 'help.singleKeys'
const ADVANCED_BARS = 'view.shell.bars'
/** The chat's panel and its message box; the field of the list of commands; Settings. */
const CHAT_PANEL = '[data-agent-panel]'
const MESSAGE_BOX = '[data-agent-message]'
const COMMANDS_FIELD = '.palette input'
const SETTINGS = '.k-dialog.settings'
/** The button of More with its menu, and the button of the layer in hand with its list. */
const MORE_BUTTON = '[data-testid="lean-more"] button'
const MENU = '.k-menu'
const LAYER_BUTTON = '[data-testid="lean-layer"]'
const LAYERS = '.lean-layers'
/** The Library's button on the rail of the advanced bars, and its search. */
const LIBRARY_BUTTON = '.app__rail [data-rail="library"]'
const LIBRARY_SEARCH = '.rail-flyout__head input'
/** The switch of the status bar, and a file of the simple UI's lines by its address: under its folder on the development server, a chunk of its name in a build. */
const SWITCH = 'button.chrome-status__shell'
const OF_FOLDER = /\/src\/ui\/lean\/|\/assets\/lean-[\w-]+\.(js|css)/

const run = (page: Page, command: string): Promise<boolean> => page.evaluate((id) => window.__app.runCommand(id) as boolean, command)
const undoSteps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const dragged = (page: Page) => ui<string | null>(page, 'gesture')
/** Whether the keyboard is inside what the selector finds. */
const keyboardIn = (page: Page, selector: string): Promise<boolean> => page.evaluate((within) => document.activeElement?.closest(within) != null, selector)

/** The key of a command, pressed as the page's own computer has it: the registry names the key, and no case types it. */
async function pressKeyOf(page: Page, command: string): Promise<void> {
  const mac = await page.evaluate(() => navigator.platform.startsWith('Mac'))
  await pressChord(page, await chordOf(page, command), mac ? 'mac' : 'windows')
}

/** The page as a Superglass server hands it out: with the mark that tells the app a server stands behind it, so that the chat asks for one. */
async function servedByAServer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-server" content="1">') })
    },
  )
}

/** One letter typed on the drawing opens the list of shapes with the letter in its field. */
async function letterOpensTheList(page: Page, when: string): Promise<void> {
  await page.keyboard.press(LETTER)
  await expect(page.locator(FIELD), when).toHaveValue(LETTER)
}

/** The control of a case: a letter on the drawing opens the list, and Escape closes it. */
async function letterOpensAndEscapeCloses(page: Page, when = 'before anything is in the way'): Promise<void> {
  await letterOpensTheList(page, when)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST), when).toHaveCount(0)
}

/** What a letter would change if it opened the list or ran as a shortcut. */
const asItStands = async (page: Page): Promise<[string, number]> => [await turnedByShortcuts(page), await nodeCount(page)]

/** After a letter with something in the way: once the page has had two frames no list of shapes is in it, no shortcut ran and no shape came or went. */
async function nothingOpenedAndNothingRan(page: Page, before: [string, number], where: string): Promise<void> {
  await settled(page)
  expect(await page.locator(LIST).count(), `${where}: no list of shapes`).toBe(0)
  expect(await asItStands(page), `${where}: no shortcut ran`).toEqual(before)
}

test('a letter typed into the open name of a shape is a letter of the name, and no list of shapes opens', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)

  const [shape] = await lastNodeIds(page, 1)
  const at = await shapeOnPage(page, shape)
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toBeFocused()
  const before = await asItStands(page)
  await page.keyboard.type(WORD)
  await nothingOpenedAndNothingRan(page, before, 'in the open name')
  await expect(page.locator(NAME)).toHaveValue(WORD)

  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toHaveCount(0)
  expect(await label(page, shape)).toBe(WORD)
})

test('a letter typed in the message box of the chat, or with the keyboard on a button of the chat panel, goes into the message box', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  await servedByAServer(page)
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)

  expect(await run(page, CHAT)).toBe(true)
  await expect(page.locator(MESSAGE_BOX)).toBeFocused()
  const before = await asItStands(page)
  await page.keyboard.type(WORD)
  await nothingOpenedAndNothingRan(page, before, 'in the message box')
  await expect(page.locator(MESSAGE_BOX)).toHaveValue(WORD)

  // Tab walks onto a button of the panel: a control that types nothing for itself.
  const onAButton = () => page.evaluate((panel) => document.activeElement?.closest(panel) != null && document.activeElement.tagName === 'BUTTON' && document.activeElement.closest('[role="combobox"]') === null, CHAT_PANEL)
  for (let n = 0; n < 12 && !(await onAButton()); n++) await page.keyboard.press('Tab')
  expect(await onAButton(), 'the keyboard is on a button of the chat panel').toBe(true)
  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'on a button of the chat panel')
  await expect(page.locator(MESSAGE_BOX)).toHaveValue(`${WORD}${LETTER}`)
  await expect(page.locator(MESSAGE_BOX)).toBeFocused()
})

test('a word typed in the list of commands goes into its field, and with Settings open a letter opens nothing behind it', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)
  const before = await asItStands(page)

  await pressKeyOf(page, FIND_A_COMMAND)
  await expect(page.locator(COMMANDS_FIELD)).toBeFocused()
  await page.keyboard.type(WORD)
  await nothingOpenedAndNothingRan(page, before, 'in the list of commands')
  await expect(page.locator(COMMANDS_FIELD)).toHaveValue(WORD)
  await page.keyboard.press('Escape')
  await expect(page.locator(COMMANDS_FIELD)).toHaveCount(0)

  // Settings, with the keyboard on the tab that shows: in no field.
  expect(await run(page, OPEN_SETTINGS)).toBe(true)
  const tab = page.locator(SETTINGS).getByRole('tab', { selected: true })
  await toSettingsTab(page, (await tab.innerText()).trim())
  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'with Settings open')
  await expect(tab).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(SETTINGS)).toHaveCount(0)
  await letterOpensTheList(page, 'once Settings is closed')
})

test('with More open and with the list of layers open a letter opens no list of shapes and runs no shortcut; once they are closed it opens the list', async ({ page }) => {
  await openApp(page, WITH_LAYERS)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)
  const before = await asItStands(page)

  const opened: Array<[string, Locator, string]> = [
    ['More', page.locator(MORE_BUTTON), MENU],
    ['the list of layers', page.locator(LAYER_BUTTON), LAYERS],
  ]
  for (const [where, button, open] of opened) {
    await button.click()
    await expect(page.locator(open), where).toBeVisible()
    await expect.poll(() => keyboardIn(page, open), `${where} has the keyboard`).toBe(true)
    expect(await keyboardIn(page, 'input, textarea'), `${where}: the keyboard is in no field`).toBe(false)
    await page.keyboard.press(LETTER)
    await nothingOpenedAndNothingRan(page, before, `with ${where} open`)
    expect([await page.locator(open).count(), await keyboardIn(page, open)], `${where} stands, with the keyboard in it`).toEqual([1, true])
    await page.keyboard.press('Escape')
    await expect(page.locator(open), where).toHaveCount(0)
    await letterOpensAndEscapeCloses(page, `once ${where} is closed`)
  }
})

test('a letter pressed while a shape is dragged does nothing, and the shape lands where it is let go', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)

  const [shape] = await lastNodeIds(page, await nodeCount(page))
  const [from, stood, steps, before] = [await shapeOnPage(page, shape), await nodePosition(page, shape), await undoSteps(page), await asItStands(page)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 80, from.y + 45, { steps: 3 })
  await page.mouse.move(from.x + 160, from.y + 90, { steps: 3 })
  await expect.poll(() => dragged(page), 'the shape follows the pointer').not.toBeNull()
  const held = await nodePosition(page, shape)
  expect(held).not.toEqual(stood)

  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'while the shape is dragged')
  await page.mouse.up()
  await expect.poll(() => dragged(page)).toBeNull()
  expect([await nodePosition(page, shape), await undoSteps(page)], 'the shape moved once, to where it was let go').toEqual([held, steps + 1])
  await letterOpensTheList(page, 'once the pointer is let go')
})

test('with the panels and bars hidden a letter opens nothing and runs no shortcut; shown again, it opens the list of shapes', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)
  const before = await asItStands(page)

  await pressKeyOf(page, HIDE_THE_INTERFACE)
  await expect(page.locator(LINE)).toHaveCount(0)
  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'with the panels and bars hidden')
  await expect(page.locator(LINE)).toHaveCount(0)

  await pressKeyOf(page, HIDE_THE_INTERFACE)
  await expect(page.locator(LINE)).toBeVisible()
  await letterOpensTheList(page, 'once the panels and bars are shown')
})

test('with single-key shortcuts off a letter does nothing; on again, it opens the list of shapes', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page)
  const before = await asItStands(page)

  expect(await run(page, SINGLE_KEYS)).toBe(true)
  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'with single-key shortcuts off')

  expect(await run(page, SINGLE_KEYS)).toBe(true)
  await letterOpensTheList(page, 'once single-key shortcuts are on')
})

test('while the lines of the simple UI are on their way a letter opens nothing and runs no shortcut; once they have come it opens the list of shapes', async ({ page }) => {
  await openApp(page, ADVANCED_BUILD)
  await viewAtRest(page)
  let letThrough = (): void => {}
  const held = new Promise<void>((done) => (letThrough = done))
  await page.route(OF_FOLDER, async (route) => {
    await held
    await route.continue()
  })
  const before = await asItStands(page)
  await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
  await page.locator(SWITCH).click()
  const inSimpleUI = () => page.evaluate(() => document.querySelector('.app')!.classList.contains('app--lean'))
  await expect.poll(inSimpleUI).toBe(true)

  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'while the lines are on their way')
  expect([await inSimpleUI(), await page.locator(LINE).count()], 'the simple UI is on, and its tool line has not come').toEqual([true, 0])

  letThrough()
  await expect(page.locator(LINE)).toBeVisible()
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page, 'once the lines have come')
})

test('with the advanced bars in use here a letter on the drawing still opens the list of shapes, and a letter typed in the search of the Library goes into that search alone', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  expect(await run(page, ADVANCED_BARS)).toBe(true)
  await expect(page.locator(LIBRARY_BUTTON)).toBeVisible()
  await viewAtRest(page)
  await letterOpensAndEscapeCloses(page, 'with the advanced bars in use')
  const before = await asItStands(page)

  await page.locator(LIBRARY_BUTTON).click()
  await expect(page.locator(LIBRARY_SEARCH)).toBeFocused()
  await page.keyboard.press(LETTER)
  await nothingOpenedAndNothingRan(page, before, 'in the search of the Library')
  await expect(page.locator(LIBRARY_SEARCH)).toHaveValue(LETTER)
})

/** Build of AI factory in the simple UI as the page opens it, before the drawing is emptied. */
const BUILD = 'shell=lean&app=factory&view=build&mode=2d'
/** The tool line's first button, whose tip says how a shape is added; and the list's sentence where no shape is found. */
const SHAPE_BUTTON = `${LINE} button:has(.k-btn__label:text-is("${SHAPE}"))`
const NONE = `${LIST} .lean-shapes__none`
/** A word that finds no shape. */
const NO_SHAPE = 'zzqx'
/** Under which key the browser keeps the size of the interface's text. */
const TEXT_SIZE = 'superglass.textSize'

const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)
/** The key of the list of commands as the foot's button “Find” prints it, its caps joined as a sentence joins them. */
const findKey = async (page: Page): Promise<string> => (await page.locator('.lean-foot__find .k-kbd__key').allTextContents()).join(process.platform === 'darwin' ? '' : '+')
/** Whether the foot's sentence stands whole: no box of it holds more words than it shows. */
const footIsWhole = (page: Page): Promise<boolean> => page.evaluate((sentence) => [document.querySelector(sentence)!, ...document.querySelector(sentence)!.children].every((box) => box.scrollWidth <= box.clientWidth), SENTENCE)

/** A new drawing with nothing on it. */
async function emptied(page: Page): Promise<void> {
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await viewAtRest(page)
}

test('where a typed letter starts the name of a shape the foot of an empty drawing, the tip of “Shape…” and the list that finds no shape say so; after the command that gives the letters to the shortcuts each says what it said before; at 1280 by 720 at the usual text the foot’s sentence stands whole, and at the largest text in a window of 1,024 px a rest of the pointer says it whole', async ({ page }) => {
  await openApp(page, BUILD)
  await emptied(page)
  const typed = `${TYPE_ADDS_A_SHAPE}, or double-click the stage and type.`
  const none = noShapeFound(NO_SHAPE, await titleOf(page, 'insert.aws'))
  const key = await findKey(page)
  expect(key, 'the foot’s button prints a key').not.toBe('')
  // The sentence of an empty drawing where a letter starts no name, around the key that the card over it prints for a new shape.
  const byKey = `Press “${SHAPE}” or ${await page.locator('[data-testid="build-start"] .build-start__hint .k-kbd').textContent()} to add a shape by its name, or double-click the stage and type.`

  await expect(page.locator(SENTENCE)).toHaveText(typed)
  await expect.poll(() => footIsWhole(page), 'the sentence stands whole in its box').toBe(true)
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('title', SHAPE_SAYS_TYPED)
  await page.keyboard.type(NO_SHAPE)
  await expect(page.locator(FIELD)).toHaveValue(NO_SHAPE)
  await expect(page.locator(NONE)).toHaveText(`${none} ${underFind(key)}`)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // The letters are the shortcuts': each says what it said before, with no reload.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  await expect(page.locator(SENTENCE)).toHaveText(byKey)
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('title', SHAPE_SAYS)
  await page.locator(SHAPE_BUTTON).click()
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type(NO_SHAPE)
  await expect(page.locator(NONE)).toHaveText(none)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // Given back to the names of shapes.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  await expect(page.locator(SENTENCE)).toHaveText(typed)
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('title', SHAPE_SAYS_TYPED)

  // The largest text in a narrow window: the foot's room may end the sentence early, and a rest of the pointer says it whole.
  await page.setViewportSize({ width: 1024, height: 720 })
  await page.evaluate((size) => window.localStorage.setItem(size, JSON.stringify({ step: '150' })), TEXT_SIZE)
  await page.reload()
  await appIsUp(page)
  await emptied(page)
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe('150')
  await expect(page.locator(SENTENCE)).toHaveText(typed)
  await page.locator(SENTENCE).hover()
  await expect(page.getByRole('tooltip')).toHaveText(typed)
})

/** What the place line says at its right; and under which key the browser keeps that the sentence of the letters was said. */
const SAID = '[data-testid="lean-said"]'
const LETTERS_SAID = 'superglass.lean.lettersSaid'
/** Every message that the page holds at this moment. */
const messages = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message) as string[])

test('one letter typed on the drawing and Escape: the line says once how typed letters run shortcuts again; a word of two letters, or a press beside the list, says nothing; after a reload it is not said again', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  const said = lettersStartNames(await findKey(page))

  // A word of two letters, taken back.
  await page.keyboard.type('va')
  await expect(page.locator(FIELD)).toHaveValue('va')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await messages(page)).not.toContain(said)

  // One letter, and a press beside the list.
  await page.keyboard.press('v')
  await expect(page.locator(FIELD)).toHaveValue('v')
  const list = (await page.locator(LIST).boundingBox())!
  await page.mouse.click(list.x + list.width + 60, list.y + 20)
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await messages(page)).not.toContain(said)

  // One letter and Escape: said at the right of the place line, and the keyboard is the drawing's.
  await page.keyboard.press('v')
  await expect(page.locator(FIELD)).toHaveValue('v')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(SAID)).toHaveText(said)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => plays(page)).toBe(false)

  // Kept once the message has lived its life; after a reload it is not said again.
  await expect.poll(() => page.evaluate((key) => window.localStorage.getItem(key), LETTERS_SAID), { timeout: 60_000 }).not.toBeNull()
  await page.reload()
  await appIsUp(page)
  await viewAtRest(page)
  await page.keyboard.press('v')
  await expect(page.locator(FIELD)).toHaveValue('v')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await messages(page)).not.toContain(said)
})

/** “Show grid”, on a letter alone; the chat, on a letter and on a chord; the sheet of keys. */
const GRID = 'view.grid'
const SHEET = 'help.shortcuts'
const EVERY_COMMAND = 'Every command, with or without a shortcut, is in the list of commands: '
const TURN_OFF = 'Turn off if you dictate or keys get pressed by accident'
const SHEET_CHORDS = '.cheatsheet .cheatsheet__keys .k-kbd'
const isLetter = (cap: string): boolean => /^\p{L}$/u.test(cap)

/** The key that the row of “Show grid” shows in the menu View, under Canvas, opened by the pointer and closed again: its caps, none where it shows no key. */
async function gridKeyInMenu(page: Page): Promise<string[]> {
  if (await page.locator('.app--lean').count()) {
    await page.getByTestId('lean-top').getByRole('button', { name: MENU_WORD, exact: true }).click()
    await page.getByRole('menuitem', { name: 'View', exact: true }).hover()
  } else await page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Canvas', exact: true }).hover()
  const row = page.locator(`.k-menu [data-menu-command="${GRID}"]`)
  await expect(row).toBeVisible()
  const caps = await row.locator('.k-kbd__key').allTextContents()
  for (let n = 0; n < 3 && (await page.locator('.k-menu').count()) > 0; n++) await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
  return caps
}

/** The sheet of keys, opened by its command and closed again: every key it shows, each as its caps, and the sentence beside its filter. */
async function theSheet(page: Page): Promise<{ keys: string[][]; line: string }> {
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, SHEET)).toBe(true)
  await expect(page.locator(SHEET_CHORDS).first()).toBeVisible()
  const keys = await page.locator(SHEET_CHORDS).evaluateAll((chords) => chords.map((chord) => [...chord.querySelectorAll('.k-kbd__key')].map((cap) => cap.textContent ?? '')))
  const line = await page.locator('.cheatsheet__note').evaluate((note) => note.firstChild?.textContent ?? '')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cheatsheet')).toHaveCount(0)
  return { keys, line }
}

/** A row of the list of commands, found by its title typed: the caps of its key and its second line, whole; the list is closed again. */
async function rowInList(page: Page, command: string): Promise<{ caps: string[]; secondLine: string | null }> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.locator('.palette input').fill(await titleOf(page, command))
  const row = page.locator(`.palette [data-command="${command}"]`)
  await expect(row).toBeVisible()
  const caps = await row.locator('.palette__keys .k-kbd__key').allTextContents()
  const secondLine = await row.locator('.palette__hint').getAttribute('title')
  await page.keyboard.press('Escape')
  await expect(page.locator('.palette')).toHaveCount(0)
  return { caps, secondLine }
}

test('where a typed letter starts a name no menu, key cap or row of the sheet of keys shows a single letter as a shortcut; after the command that gives the letters to the shortcuts they are shown again', async ({ page }) => {
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  // A letter starts a name here: it opens the list of shapes.
  await page.keyboard.press('g')
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  expect(await gridKeyInMenu(page), 'the menu: “Show grid” shows no key').toEqual([])
  const chat = (await rowInList(page, CHAT)).caps
  expect(chat.length, 'the list of commands: the chat shows a chord').toBeGreaterThan(1)
  expect(chat.at(-1)).toBe('J')
  const { keys: sheet, line } = await theSheet(page)
  expect(sheet.filter((caps) => caps.length === 1 && isLetter(caps[0])), 'the sheet: no key that is a single letter').toEqual([])
  expect(sheet.some((caps) => caps.length === 1 && /^\d$/.test(caps[0])), 'the sheet: a digit stands').toBe(true)
  expect(sheet.some((caps) => caps.length === 2 && isLetter(caps[1]) && !isLetter(caps[0]) && caps[0] !== 'Ctrl' && caps[0] !== 'Alt'), 'the sheet: Shift with a letter stands').toBe(true)
  expect(line, 'the sheet says what a letter does and what turns it back').toBe(`A letter starts a shape’s name. “${await titleOf(page, LETTERS)}” turns the letters back into shortcuts. `)
  expect((await rowInList(page, SINGLE_KEYS)).secondLine, 'the switch of single keys says what a letter does').toBe(`On. A letter opens the list of shapes. ${TURN_OFF}`)

  // The letters given back to the shortcuts: each is shown again at once.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  expect(await ticked(page)).toBe(true)
  expect(await gridKeyInMenu(page), 'the menu, the letters given back').toEqual(['G'])
  expect((await rowInList(page, CHAT)).caps, 'the list of commands, the letters given back').toEqual(['J'])
  expect((await rowInList(page, SINGLE_KEYS)).secondLine, 'the switch of single keys, the letters given back').toBe(`On. ${TURN_OFF}`)
  const back = await theSheet(page)
  expect(back.keys.some((caps) => caps.length === 1 && isLetter(caps[0])), 'the sheet, the letters given back').toBe(true)
  expect(back.line, 'the sheet, the letters given back').toBe(EVERY_COMMAND)

  // And taken again by the same command: gone at once.
  expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)).toBe(true)
  expect(await ticked(page)).toBe(false)
  expect(await gridKeyInMenu(page), 'the menu, the letters with the names again').toEqual([])

  // The advanced UI shows the letter, as it always did.
  await openApp(page, ADVANCED_WITH_SHAPES)
  await viewAtRest(page)
  expect(await gridKeyInMenu(page), 'the advanced UI').toEqual(['G'])
})

/*
 * AND WHERE A RUN IS READ: in Observe, Story, Simulate, Bottleneck, Phases and Movie of the simple UI a small letter
 * opens the same list and no letter runs a shortcut, on the example that has a run, each read once the view rests.
 */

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
/** The first key of a command, as the page's own registry has it. */
const keyOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === command)!.keys![0], id)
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
  const [step, at] = [await keyOf(page, NEXT_STEP), await time(page)]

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
  const [work, record, send] = [await sent(page), await keyOf(page, RECORD), await keyOf(page, SEND_ONE)]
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
  const [work, send] = [await sent(page), await keyOf(page, SEND_ONE)]
  await page.keyboard.press(send.toLowerCase())
  await expect.poll(() => sent(page)).toBe(work + 1)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(LINE)).toHaveCount(0)
})
