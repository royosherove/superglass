import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_INSTEAD, ADD_INSTEAD_HINT, ENTER_ADDS_A_SHAPE, ENTER_GOES } from '../src/ui/connectTo/words.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { nodeCount, openApp, settled } from './helpers.ts'
import { ADVANCED_WITH_SHAPES, FIELD, LIST, NAME, PLAIN_WITH_SHAPES, ROWS } from './leanTyping.ts'

/**
 * The last row of the dialog "Go to" in the simple interface, "Add a shape instead…": lit where nothing on the
 * drawing matches what was typed; Enter on it adds nothing and opens the list of shapes with what was typed in
 * its field; the next Enter adds the lit kind. The advanced interface has no such list and no such row.
 */

const GO_TO = '[data-connect-to]'
const GO_TO_FIELD = '[data-connect-to-search]'
const GO_TO_ROWS = `${GO_TO} [role="option"]`
const FOOT = '.connect-to__keys > span'
/** A kind of shape that the list of shapes has and the drawing of three shapes has not. */
const KIND = 'circle'

const goTo = (page: Page) => page.evaluate(() => void window.__app.runCommand('select.byName'))
/** What has the keyboard, as a person would name it: the page itself (the drawing's keys), or a tag with its class. */
const keyboardIsOn = (page: Page): Promise<string> => page.evaluate(() => (document.activeElement === document.body ? 'the drawing' : `${document.activeElement?.tagName}.${document.activeElement?.className}`))
/** Whether every word of this part of the row stands whole on its line. */
const whole = (page: Page, part: string): Promise<boolean> =>
  page.locator(`${GO_TO_ROWS} ${part}`).last().evaluate((words) => words.scrollWidth <= words.clientWidth && words.getClientRects().length === 1)

test('at the largest text in a window of 1024 by 640 the last row of “Go to” is lit where nothing matches, stands whole on its line, opens the list of shapes with what was typed at Enter, and the next Enter adds', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  await openApp(page, PLAIN_WITH_SHAPES)
  for (let step = 1; step < TEXT_STEPS.length; step++) expect(await page.evaluate(() => window.__app.runCommand('settings.textLarger') as boolean)).toBe(true)
  await expect(page.locator(`[data-text-size="${TEXT_STEPS[TEXT_STEPS.length - 1].step}"]`)).toHaveCount(1)
  const before = await nodeCount(page)

  await goTo(page)
  await expect(page.locator(GO_TO_FIELD)).toBeFocused()
  // While shapes match, the row is the last one and is not the lit one.
  await expect(page.locator(GO_TO_ROWS).last().locator('.pick__name')).toHaveText(ADD_INSTEAD)
  await expect(page.locator(GO_TO_ROWS).last()).toHaveAttribute('aria-selected', 'false')
  await expect(page.locator(FOOT).nth(1)).toContainText(ENTER_GOES)

  await page.keyboard.type(KIND)
  await expect(page.locator(GO_TO_ROWS)).toHaveCount(1)
  const row = page.locator(GO_TO_ROWS).last()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await expect(row.locator('.pick__hint')).toHaveText(ADD_INSTEAD_HINT)
  await expect(page.locator(GO_TO_FIELD)).toHaveAttribute('aria-activedescendant', (await row.getAttribute('id')) ?? 'no id')
  await expect(page.locator(FOOT).nth(1)).toContainText(ENTER_ADDS_A_SHAPE)
  await expect(row).toBeInViewport({ ratio: 1 })
  expect([await whole(page, '.pick__name'), await whole(page, '.pick__hint')], 'the name and what it opens stand whole on their line').toEqual([true, true])
  const inItsList = await row.evaluate((one) => {
    const list = one.closest('.connect-to__list')!.getBoundingClientRect()
    const here = one.getBoundingClientRect()
    return here.top >= list.top && here.bottom <= list.bottom && here.left >= list.left && here.right <= list.right
  })
  expect(inItsList, 'the row stands whole inside its list').toBe(true)
  await settled(page)
  await page.screenshot({ path: test.info().outputPath('go-to-adds-instead.png') })

  // The first Enter adds nothing: the list of shapes opens with the word in its field and a kind lit.
  await page.keyboard.press('Enter')
  await expect(page.locator(GO_TO)).toHaveCount(0)
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue(KIND)
  expect(await nodeCount(page)).toBe(before)
  expect(await page.locator(ROWS).count(), 'the list of shapes finds the kind').toBeGreaterThan(0)

  // The second Enter adds the lit kind, its name open.
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect(page.locator(NAME)).toBeFocused()
  await expect(page.locator(LIST)).toHaveCount(0)
})

test('Escape from the list of shapes that the row opened gives the keyboard back as Escape of “Go to” does; a name with signs arrives as text; the advanced interface has no such row', async ({ page }) => {
  await openApp(page, PLAIN_WITH_SHAPES)
  const before = await nodeCount(page)
  await goTo(page)
  await expect(page.locator(GO_TO_FIELD)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(GO_TO)).toHaveCount(0)
  const afterGoTo = await keyboardIsOn(page)

  // "<b>q&" and a double quote, written by their numbers.
  const signs = String.fromCodePoint(60, 98, 62, 113, 38, 34)
  await goTo(page)
  await page.keyboard.type(signs)
  await expect(page.locator(GO_TO_ROWS)).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.locator(FIELD)).toBeFocused()
  await expect(page.locator(FIELD)).toHaveValue(signs)
  expect(await page.locator(`${LIST} b`).count()).toBe(0)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await keyboardIsOn(page)).toBe(afterGoTo)
  expect(await nodeCount(page)).toBe(before)

  await openApp(page, ADVANCED_WITH_SHAPES)
  await goTo(page)
  await expect(page.locator(GO_TO_FIELD)).toBeFocused()
  await expect(page.locator(GO_TO_ROWS).filter({ hasText: ADD_INSTEAD })).toHaveCount(0)
  await page.keyboard.type(KIND)
  await expect(page.locator(GO_TO_ROWS)).toHaveCount(0)
  await expect(page.locator('.connect-to__none')).toBeVisible()
})
