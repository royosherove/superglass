import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NAME, TECH } from '../src/name.mjs'
import { openApp } from './helpers.ts'

/*
 * The app's name at the top left of the window, before the menus: the mark and the name as a word, in the classic
 * top bar and in the simple UI's top line, on the reference drawing. The name is no control, and it is the first
 * thing to give way: in a window too narrow for it the word is gone (in the simple UI the mark with it) and the
 * bar's controls stand as they do without it. The widths at which it goes are held from the sheets' text
 * (src/ui/chrome/chromeGivesWay.css.test.ts, src/ui/lean/lean.css.test.ts).
 */

const REFERENCE = 'sample=agent-platform-2027&theme=dark'
const WORD = '.chrome-app__name'
const MARK = '.chrome-mark'
/** What a control is made of: none of it may stand in the app's name. */
const CONTROLS = 'button, a, input, [tabindex], [title], [data-command]'
/** The key under which the browser keeps which of the two interfaces of the window is in use, and the simple one's word. */
const SHELL_KEY = `${TECH.browserPrefix.written}shell`

/** Two frames: a bar is laid out again after a change of width, before the browser paints. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.waitForFunction((w) => window.innerWidth === w, width)
  await settled(page)
}

type Box = { left: number; right: number; middle: number; height: number }

/** Where the first thing that a selector finds is drawn, in whole px; null where nothing of it is drawn. */
const boxOf = (page: Page, selector: string): Promise<Box | null> =>
  page.evaluate((found) => {
    const element = document.querySelector(found)
    if (!element || element.getClientRects().length === 0) return null
    const { left, right, top, height } = element.getBoundingClientRect()
    return { left: Math.round(left), right: Math.round(right), middle: Math.round(top + height / 2), height: Math.round(height) }
  }, selector)

/** Whether the words of what a selector finds are cut short. */
const cut = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => element.scrollWidth > element.clientWidth)

/** The app's name as it is to a person who cannot see it and to the keyboard: one picture named by the name, with no control in it. */
async function expectNoControl(page: Page, top: string): Promise<void> {
  await expect(page.locator(top).getByRole('img', { name: NAME.display, exact: true })).toHaveCount(1)
  await expect(page.locator(`${top} .chrome-app`).locator(CONTROLS)).toHaveCount(0)
  // No pointer hand over the word, and a screen reader is told the name by the picture alone.
  const [pointer, hidden] = await page.locator(`${top} ${WORD}`).evaluate((word) => [getComputedStyle(word).cursor, word.getAttribute('aria-hidden')])
  expect(['auto', 'default']).toContain(pointer)
  expect(hidden).toBe('true')
}

test('in the classic top bar the app’s name stands as a word after the mark and before the first menu, on the bar’s own line, and is no control; in a window of 1,280 px the word is gone, the mark stays, and the menus, the drawing’s name and the bar’s buttons stand on the one line as before', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const errors = await openApp(page, REFERENCE)
  const FIRST_MENU = '.chrome-top .chrome-menus button'
  const word = page.locator(`.chrome-top ${WORD}`)
  await expect(word).toBeVisible()
  await expect(word).toHaveText(NAME.display)
  const [bar, mark, name, menu] = [await boxOf(page, '.chrome-top'), await boxOf(page, `.chrome-top ${MARK}`), await boxOf(page, `.chrome-top ${WORD}`), await boxOf(page, FIRST_MENU)]
  expect(mark!.right, 'the word begins after the mark').toBeLessThanOrEqual(name!.left)
  expect(name!.right, 'the word ends before the first menu').toBeLessThan(menu!.left)
  expect(Math.abs(name!.middle - menu!.middle), 'the word stands on the line of the menus').toBeLessThanOrEqual(1)
  await expectNoControl(page, '.chrome-top')

  await resize(page, 1280, 720)
  await expect(word).toBeHidden()
  const [shortBar, shortMark, shortMenu] = [await boxOf(page, '.chrome-top'), await boxOf(page, `.chrome-top ${MARK}`), await boxOf(page, FIRST_MENU)]
  expect([shortBar!.height, shortMark!.left], 'the bar is as high, and the mark stands where it stood').toEqual([bar!.height, mark!.left])
  const sideGap = await page.locator('.chrome-top__side--left').evaluate((side) => parseFloat(getComputedStyle(side).columnGap))
  expect(shortMenu!.left, 'the first menu follows the mark at the side’s own gap').toBe(shortMark!.right + sideGap)
  // The bar as it is in a window of 1,280 px without the word: the menus in words, the drawing's name, and four actions that still say their words.
  await expect(page.locator('.chrome-top .chrome-menus')).toBeVisible()
  await expect(page.locator('.chrome-top .chrome-menus-folded')).toBeHidden()
  await expect(page.locator('.chrome-top .chrome-title__name')).toBeVisible()
  const inWords = await page.locator('.chrome-top button.chrome-top__action').evaluateAll((actions) => actions.filter((action) => [...action.children].some((part) => part.getAttribute('aria-hidden') !== 'true' && part.getClientRects().length > 0)).length)
  expect(inWords, 'the actions that say their words').toBe(4)
  await expect(page.locator('.chrome-top').getByRole('img', { name: NAME.display, exact: true })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('in the simple UI’s top line the app’s mark and name stand before “Menu”, on the line’s own row, in a window of 1,280 px, and are no control; in a window of 1,000 px the two are gone together and “Menu” begins the line, the drawing’s name whole and the places, “Present” and “Agent” where the line ends; in Basic, whose line is shorter, they stand at 1,000 px too', async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, 'lean'), SHELL_KEY)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, REFERENCE)
  const LINE = '[data-testid="lean-top"]'
  const MENU = `${LINE} .lean-top__menu button`
  const word = page.locator(`${LINE} ${WORD}`)
  await expect(word).toBeVisible()
  await expect(word).toHaveText(NAME.display)
  const [line, mark, name, menu] = [await boxOf(page, LINE), await boxOf(page, `${LINE} ${MARK}`), await boxOf(page, `${LINE} ${WORD}`), await boxOf(page, MENU)]
  const padding = await page.locator(LINE).evaluate((top) => parseFloat(getComputedStyle(top).paddingLeft))
  expect(mark!.left, 'the mark begins the line').toBe(line!.left + padding)
  expect(mark!.right, 'the word begins after the mark').toBeLessThanOrEqual(name!.left)
  expect(name!.right, 'the word ends before “Menu”').toBeLessThan(menu!.left)
  expect(Math.abs(name!.middle - menu!.middle), 'the word stands on the row of “Menu”').toBeLessThanOrEqual(1)
  await expectNoControl(page, LINE)

  await resize(page, 1000, 720)
  await expect(page.locator(`${LINE} .lean-top__app`)).toBeHidden()
  const [shortLine, shortMenu, ends] = [await boxOf(page, LINE), await boxOf(page, MENU), await boxOf(page, `${LINE} .lean-top__ends`)]
  expect([shortLine!.height, shortMenu!.left], 'the line is as high, and “Menu” begins it').toEqual([line!.height, shortLine!.left + padding])
  expect(ends!.right, '“Present” and “Agent” end the line').toBe(shortLine!.right - padding)
  expect(await cut(page, `${LINE} .lean-name__button`), 'the drawing’s name is whole').toBe(false)
  expect(await cut(page, `${LINE} .lean-top__places`), 'the places do not roll').toBe(false)

  await page.evaluate(() => window.__app.runCommand('factory.interface.basic'))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await settled(page)
  await expect(word).toBeVisible()
  expect(await cut(page, `${LINE} .lean-name__button`), 'in Basic the drawing’s name is whole beside the app’s name').toBe(false)
  expect(errors).toEqual([])
})
