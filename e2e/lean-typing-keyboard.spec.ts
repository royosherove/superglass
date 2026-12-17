import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { chordOf, lastNodeIds, nodeCount, nodePosition, openApp, servedByTheServer, settled, shapeOnPage, toSettingsTab, ui, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { standInServer } from './voice/standIn.ts'
import { ADVANCED_BARS, BUILD_WITH_SHAPES, CHAT, FIELD, FIND_A_COMMAND, HIDE_THE_INTERFACE, label, LINE, LIST, NAME, OPEN_SETTINGS, run, SINGLE_KEYS, turnedByShortcuts } from './leanTyping.ts'

/*
 * WHERE A LETTER OPENS NO LIST OF SHAPES. A letter belongs to whatever had the keyboard first: the open name of a
 * shape, the chat, the list of commands, Settings, an open menu, the open list of layers, the search of the Library.
 * It does nothing while a shape is dragged, with the panels and bars hidden, with single-key shortcuts off and
 * while the lines of the simple UI have not come. Each case first sees, in its own page, that a letter on the
 * drawing opens the list: without that it would pass in a page where no letter opens a list at all. The chat's
 * server is a stand-in of the runner: nothing is sent, and no agent is asked.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The letter of these cases, and a word that begins with it. As a shortcut the letter puts a box in the hand, which `turnedByShortcuts` reads. */
const LETTER = 'r'
const WORD = 'river'
/** A drawing with several layers, and Build of AI factory in the advanced UI. */
const WITH_LAYERS = 'shell=lean&sample=ai-software-factory&mode=2d'
const ADVANCED_BUILD = 'shell=full&sample=tiny&mode=2d'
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

const undoSteps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const dragged = (page: Page) => ui<string | null>(page, 'gesture')
/** Whether the keyboard is inside what the selector finds. */
const keyboardIn = (page: Page, selector: string): Promise<boolean> => page.evaluate((within) => document.activeElement?.closest(within) != null, selector)

/** The key of a command, pressed as the page's own computer has it: the registry names the key, and no case types it. */
async function pressKeyOf(page: Page, command: string): Promise<void> {
  const mac = await page.evaluate(() => navigator.platform.startsWith('Mac'))
  await pressChord(page, await chordOf(page, command), mac ? 'mac' : 'windows')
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
  await servedByTheServer(page)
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
