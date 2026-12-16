import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SHAPE, typeItsName } from '../src/factory/words/leanLines.ts'
import { ENTER_WORD, lastNodeIds, nodeCount, openApp, settled, ui, viewAtRest } from './helpers.ts'

/*
 * TYPING IN THE OPEN LIST OF SHAPES OF THE SIMPLE UI, on a plain diagram with a few shapes, at 1280 x 720, by
 * real keys: a character typed while the keyboard is on one of the list's buttons goes into its field, and a
 * Return that an input method takes lands nothing. No input method can be driven here, so that one Return is a
 * key event made in the page at the list's field: a keydown named Enter that says it composes. The foot line's
 * words are read from their file, never typed here.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A plain diagram in the simple UI, with a few shapes on it. */
const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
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
