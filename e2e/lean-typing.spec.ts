import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LETTERS_RUN_SHORTCUTS, lettersRunShortcuts, SHAPE, typeItsName } from '../src/factory/words/leanLines.ts'
import { appIsUp, edgeCount, ENTER_WORD, lastNodeIds, nodeCount, openApp, settled, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { ADVANCED_WITH_SHAPES, BUILD_WITH_SHAPES, FIELD, inHand, label, LETTERS, LINE, LIST, NAME, NAMES, placing, PLAIN_WITH_SHAPES, plays, ROWS, SENTENCE, ticked, turnedByShortcuts } from './leanTyping.ts'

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
 *
 * AND WHERE LETTERS FIND A SHAPE (the browser keeps that choice of the line “Typing on the drawing” of Settings):
 * a letter opens the dialog “Go to” with the letter in its field, and where no shape can be gone to, the list of
 * shapes.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** “Go to”, the dialog that a letter opens where letters find a shape, and its field. */
const GO_TO = '[data-connect-to]'
const GO_TO_FIELD = '[data-connect-to-search]'
/** Before `openApp`: this browser keeps that letters find a shape, as the line of Settings writes it. */
async function lettersFind(page: Page): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem('superglass.lean.letters', 'find'))
}
/** The shapes that are selected, by their ids. */
const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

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

test('where letters find a shape a word typed on the drawing with no pause opens “Go to” with the word in its field: no letter is lost, no shortcut runs, no list of shapes opens and nothing is added; Return goes to the shape that the word names and selects it', async ({ page }) => {
  await lettersFind(page)
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  const [before, shapes] = [await turnedByShortcuts(page), await nodeCount(page)]
  // A shape of the drawing whose first three letters no other name holds, typed as a hand types them.
  const [id, word] = await page.evaluate(() => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    const begins = (node: { label: string }) => node.label.toLowerCase().slice(0, 3)
    const one = nodes.find((node) => /^[a-z]{3}$/.test(begins(node)) && nodes.filter((other) => other.label.toLowerCase().includes(begins(node))).length === 1)!
    return [one.id, begins(one)]
  })

  await page.keyboard.type(word)
  await expect(page.locator(GO_TO_FIELD)).toBeFocused()
  await expect(page.locator(GO_TO_FIELD)).toHaveValue(word)
  await expect(page.locator(LIST)).toHaveCount(0)
  expect([await turnedByShortcuts(page), await nodeCount(page), await selected(page)]).toEqual([before, shapes, []])

  await page.keyboard.press('Enter')
  await expect(page.locator(GO_TO)).toHaveCount(0)
  await expect.poll(() => selected(page)).toEqual([id])
  expect(await nodeCount(page)).toBe(shapes)
})

test('Escape in the “Go to” that a letter opened closes it with nothing selected and gives the keyboard back to the drawing; the next letter opens it again with that letter alone', async ({ page }) => {
  await lettersFind(page)
  await openApp(page, BUILD_WITH_SHAPES)
  await viewAtRest(page)
  await page.keyboard.press('q')
  await expect(page.locator(GO_TO_FIELD)).toHaveValue('q')
  await page.keyboard.press('Escape')
  await expect(page.locator(GO_TO)).toHaveCount(0)
  expect([await page.evaluate(() => document.activeElement === document.body), await selected(page)]).toEqual([true, []])

  await page.keyboard.press('w')
  await expect(page.locator(GO_TO_FIELD)).toHaveValue('w')
  await expect(page.locator(LIST)).toHaveCount(0)
})

test('where letters find a shape and every shape is on a hidden layer, a word typed with no pause opens the list of shapes with the word in its field: “Go to” does not open and nothing is said', async ({ page }) => {
  await lettersFind(page)
  await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  await page.evaluate(() => {
    const { doc, updateLayer } = window.__app.useDoc.getState()
    for (const layer of doc.layers) updateLayer(layer.id, { visible: false })
  })
  const said = (): Promise<number> => page.evaluate(() => window.__app.useUI.getState().toasts.length as number)
  const before = await said()

  await page.keyboard.type('store')
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue('store')
  await expect(page.locator(GO_TO)).toHaveCount(0)
  expect(await said()).toBe(before)
})
