import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CATEGORIES } from '../src/samples/categories.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp } from './helpers.ts'

/**
 * The browser of examples in tabs, as a person on the keyboard meets it, and its strip of tabs where it is
 * longest: every kind of example of the list with a tab, at the largest interface text, in a narrow window.
 */

const DIALOG = '.ex-dialog'
const tabs = (page: Page) => page.locator(`${DIALOG} [role="tab"]`)
const tabInFront = (page: Page) => page.locator(`${DIALOG} [role="tab"][aria-selected="true"]`)
const cardNames = (page: Page) => page.locator(`${DIALOG} .ex-card__name`).allTextContents()
/** The name on the card that has the keyboard. */
const underKeys = (page: Page) => page.evaluate(() => document.activeElement?.querySelector('.ex-card__name')?.textContent ?? null)
const drawingName = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
/** Where the strip and the card under the keyboard stand, the box the cards scroll in, the cards that are cut, and where the lowest card ends. */
const places = (page: Page) =>
  page.locator(DIALOG).evaluate((dialog) => {
    const box = (el: Element | null) => {
      const at = el?.getBoundingClientRect()
      return at ? { top: Math.round(at.top), bottom: Math.round(at.bottom) } : null
    }
    const grid = dialog.querySelector('.ex-grid')!
    return {
      strip: box(dialog.querySelector('[role="tablist"]')),
      cards: box(grid),
      scrolled: Math.round(grid.scrollTop),
      toScroll: grid.scrollHeight - grid.clientHeight,
      // A card clips what does not fit in it: one that is lower than what it holds is cut.
      cut: [...grid.querySelectorAll('.ex-card')].filter((card) => card.scrollHeight > card.clientHeight).map((card) => card.querySelector('.ex-card__name')?.textContent),
      lowest: Math.round(Math.max(...[...grid.querySelectorAll('.ex-card')].map((card) => card.getBoundingClientRect().bottom))),
      underKeys: box(document.activeElement),
    }
  })

test('the examples open on “Start here” with the keyboard on the reference; Shift+Tab reaches the strip, where Left and Right change the tab and go round; the arrow keys walk the cards of the tab in front under a strip that stays; Enter opens', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=tiny')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('Start here')
  await expect(tabs(page).last()).toHaveText('Patterns')
  const start = await cardNames(page)
  expect([start[0], start.at(-1)]).toEqual(['Agent platform 2027', 'Blank diagram'])
  expect(await underKeys(page)).toBe('Agent platform 2027')
  await page.keyboard.press('ArrowRight')
  expect(await underKeys(page)).toBe(start[1])

  // From the cards to the strip, and along it: Right to the next kind, Left round to Patterns and back.
  await page.keyboard.press('Shift+Tab')
  await expect(tabInFront(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tabInFront(page)).toHaveText('AI factories')
  await expect(tabInFront(page)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(tabInFront(page)).toHaveText('Patterns')
  await page.keyboard.press('ArrowRight')
  await expect(tabInFront(page)).toHaveText('Start here')
  await page.keyboard.press('ArrowRight')
  await expect(tabInFront(page)).toHaveText('AI factories')

  // Tab goes to the first card of the tab in front. Its twelve cards do not fit a window 720 high: none is squeezed,
  // their box scrolls, and the last card comes into sight under a strip that has not moved.
  await page.keyboard.press('Tab')
  expect(await underKeys(page)).toBe('Agent platform 2027')
  const before = await places(page)
  expect(before.cut).toEqual([])
  expect(before.toScroll).toBeGreaterThan(0)
  expect(before.scrolled).toBe(0)
  await page.keyboard.press('End')
  expect(await underKeys(page)).toBe('A line to finish')
  const after = await places(page)
  expect(after.scrolled).toBeGreaterThan(0)
  expect(after.strip).toEqual(before.strip)
  expect(after.underKeys!.top).toBeGreaterThanOrEqual(after.cards!.top)
  expect(after.underKeys!.bottom).toBeLessThanOrEqual(after.cards!.bottom)
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  expect(await underKeys(page)).toBe('Ticket to merged pull request')
  await page.keyboard.press('Enter')
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Ticket to merged pull request')

  // Until a reload the tab chosen last is in front again, the keyboard on its first card.
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('AI factories')
  expect(await underKeys(page)).toBe('Agent platform 2027')
})

test('at the largest text size in a window 800 wide, with a tab for every kind of example of the list, the strip goes on to a second row: no tab is cut or out of the dialog, Patterns ends the last row at the right, and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 720 })
  await openApp(page, 'sample=tiny')
  for (let n = 1; n < TEXT_STEPS.length; n++) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(TEXT_STEPS[TEXT_STEPS.length - 1].step)
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('Start here')

  // A kind that has no example yet has no tab: this test adds one of the strip's own form for each, where it will stand.
  const kinds = CATEGORIES.map((kind) => kind.name)
  await page.locator(`${DIALOG} [role="tablist"]`).evaluate((strip, names) => {
    const shown = [...strip.querySelectorAll('[role="tab"]')]
    const has = (name: string) => shown.some((tab) => tab.textContent === name)
    names.forEach((name, at) => {
      if (has(name)) return
      const added = shown[1].cloneNode(true) as HTMLElement
      added.querySelector('.k-tabs__label')!.textContent = name
      const next = names.slice(at + 1).find(has)
      strip.insertBefore(added, shown.find((tab) => tab.textContent === (next ?? 'Patterns'))!)
    })
  }, kinds)

  const seen = await page.locator(DIALOG).evaluate((dialog) => {
    const box = (el: Element) => {
      const at = el.getBoundingClientRect()
      return { left: Math.round(at.left), right: Math.round(at.right), top: Math.round(at.top), bottom: Math.round(at.bottom) }
    }
    const body = dialog.querySelector('.k-dialog__body')!
    const strip = dialog.querySelector('[role="tablist"]')!
    return {
      dialog: box(dialog),
      strip: box(strip),
      tabs: [...strip.querySelectorAll('[role="tab"]')].map((tab) => ({ name: tab.textContent, ...box(tab), cut: tab.scrollWidth > tab.clientWidth })),
      sideways: body.scrollWidth > body.clientWidth || strip.scrollWidth > strip.clientWidth,
    }
  })
  expect(seen.tabs.map((tab) => tab.name)).toEqual(['Start here', ...kinds, 'Patterns'])
  const rows = [...new Set(seen.tabs.map((tab) => tab.top))].toSorted((a, b) => a - b)
  expect(rows.length, 'the rows the strip stands on').toBeGreaterThan(1)
  for (const tab of seen.tabs) {
    expect(tab.cut, `“${tab.name}” is whole`).toBe(false)
    expect(tab.left, `“${tab.name}” begins inside the dialog`).toBeGreaterThanOrEqual(seen.dialog.left)
    expect(tab.right, `“${tab.name}” ends inside the dialog`).toBeLessThanOrEqual(seen.dialog.right)
    expect(tab.bottom, `“${tab.name}” stands inside the strip`).toBeLessThanOrEqual(seen.strip.bottom)
  }
  expect(seen.sideways, 'the body or the strip scrolls sideways').toBe(false)
  const patterns = seen.tabs.at(-1)!
  expect(patterns.top, 'Patterns is on the last row').toBe(rows.at(-1))
  // At the right end of its row: within the strip's own padding of the strip's right edge.
  expect(seen.strip.right - patterns.right).toBeLessThanOrEqual(8)
})

test('the strip stands where it stood whichever of the examples’ tabs comes in front, in a dialog that is lower for one card than for twelve; with Patterns in front it is lower by the line of Patterns’ sentence and no more', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=tiny')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('Start here')
  // Once the dialog has come up: it grows into its place.
  await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
  const seen = async () => {
    const [strip, dialog, sentence] = await Promise.all([
      page.locator(`${DIALOG} [role="tablist"]`).boundingBox(),
      page.locator(DIALOG).boundingBox(),
      // The sentence under the dialog's title: Patterns has one, the examples' tabs have none.
      page.locator(`${DIALOG} .k-dialog__desc`).evaluateAll((all) => all.reduce((sum, one) => sum + one.getBoundingClientRect().height, 0)),
    ])
    return { stripTop: Math.round(strip!.y), height: Math.round(dialog!.height), sentence: Math.round(sentence) }
  }
  const first = await seen()
  expect(first.sentence).toBe(0)
  const heights = [first.height]
  for (const name of (await tabs(page).allTextContents()).slice(1)) {
    await page.locator(DIALOG).getByRole('tab', { name, exact: true }).click()
    await expect(tabInFront(page)).toHaveText(name)
    const now = await seen()
    expect(now.sentence > 0, `a sentence under the title with “${name}” in front`).toBe(name === 'Patterns')
    expect(now.stripTop, `the strip’s top with “${name}” in front`).toBe(first.stripTop + now.sentence)
    heights.push(now.height)
  }
  // The case holds something only while the tabs differ in height.
  expect(Math.min(...heights)).toBeLessThan(Math.max(...heights))
})

/** A page of each of the app's two interfaces. */
const INTERFACES = [
  { ui: 'classic', query: 'sample=tiny' },
  { ui: 'simple', query: 'sample=tiny&shell=lean' },
] as const

for (const { ui, query } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720, at the text size the app starts with, “Start here” shows every card whole: the lowest card ends inside the box of the cards, and the box has nothing to scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await expect(tabInFront(page)).toHaveText('Start here')
    // Once the dialog has come up: it grows into its place.
    await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
    const seen = await places(page)
    expect(seen.cut).toEqual([])
    expect(seen.lowest, 'where the lowest card ends').toBeLessThanOrEqual(seen.cards!.bottom)
    expect(seen.toScroll, 'what the box of the cards has to scroll, px').toBe(0)
  })
}
