import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LETTERS_RUN_SHORTCUTS, lettersRunShortcuts, SHAPE, typeItsName } from '../src/factory/words/leanLines.ts'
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
