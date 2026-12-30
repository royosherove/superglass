import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SHEET_NAMES } from '../src/factory/words/leanLines.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { DRAWINGS_OWN_LOOK, TAB_LOOK, TEXT_SIZES_IN_DRAWING, THIS_DRAWING } from '../src/ui/settings/words.ts'
import { openApp, settled } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The row of the list of commands that leads to the text sizes of a drawing, by real keys, in the classic and in
 * the simple interface: where it stands with "text size" typed, what Settings shows when it runs, and that the
 * row's title and the last line of the tab "Look" are whole at the largest text of the interface.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The address names the interface: a browser that keeps nothing of the app would open in the simple one. */
const INTERFACES = { classic: 'sample=tiny&mode=2d&shell=full', simple: 'sample=tiny&mode=2d&shell=lean' }
/** The row that leads with "text size" typed, and the row of this file right under it. */
const INTERFACE_TEXT_SIZE = 'settings.textSize'
const DRAWING_TEXT_SIZES = 'settings.drawingTextSizes'
/** The first three parts behind the heading, by the ids Settings gives them: the look of the drawing, the size on shapes, and the size on lines under it. */
const LOOK_OF_DRAWING = '[data-settings-part="drawingLook"]'
const ON_LINES = '[data-settings-part="lineTextSize"]'
const ON_SHAPES = '[data-settings-part="shapeTextSize"]'
/** Where the browser keeps the size of the interface's text. */
const KEPT_SIZE = 'superglass.textSize'
/** The largest of the sizes. */
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

/** The last line of "Look" as the interface in use says it: the simple one names its own page in place of the Design tab. */
const lastLineIn = (name: string): string => (name === 'simple' ? DRAWINGS_OWN_LOOK.replace('the Design tab', SHEET_NAMES.properties) : DRAWINGS_OWN_LOOK)

/** The drawing as it is kept, and how many steps of Undo it has. */
const drawingAndSteps = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { drawing: JSON.stringify(doc), steps: past.length }
  })

/** Opens the list of commands by its chord, types "text size" and waits for the two rows that lead. */
async function typeTextSize(page: Page): Promise<void> {
  await pressChord(page, 'Mod+K', 'windows')
  await page.keyboard.type('text size')
  await expect(page.locator('[role="option"]').nth(0)).toHaveAttribute('data-command', INTERFACE_TEXT_SIZE)
  await expect(page.locator('[role="option"]').nth(1)).toHaveAttribute('data-command', DRAWING_TEXT_SIZES)
}

/** Settings once it has come to rest: its box, read twice a frame apart, is the same. */
async function settingsAtRest(page: Page): Promise<void> {
  const settings = page.locator('.k-dialog.settings')
  await expect(settings).toBeVisible()
  await expect
    .poll(async () => {
      const before = await settings.boundingBox()
      await settled(page)
      return JSON.stringify(before) === JSON.stringify(await settings.boundingBox())
    })
    .toBe(true)
}

/** True for each of these parts of the page that lies whole inside the box of another. */
const wholeInside = (page: Page, box: string, parts: string[]): Promise<boolean[]> =>
  page.evaluate(
    ([around, inner]) => {
      const outer = document.querySelector(around as string)!.getBoundingClientRect()
      return (inner as string[]).map((part) => {
        const own = document.querySelector(part)!.getBoundingClientRect()
        return own.width > 0 && own.top >= outer.top - 1 && own.bottom <= outer.bottom + 1 && own.left >= outer.left - 1 && own.right <= outer.right + 1
      })
    },
    [box, parts] as const,
  )

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('typed text size offers the text sizes of the drawing right under the interface text size; the row opens Settings on Look with its heading open and the keyboard in the field of lines; the last line of Look names the canvas, the grid and the icon set', async ({ page }) => {
      const errors = await openApp(page, query)
      const before = await drawingAndSteps(page)

      await typeTextSize(page)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await settingsAtRest(page)

      const settings = page.locator('.k-dialog.settings')
      await expect(settings.getByRole('tab', { name: TAB_LOOK, exact: true })).toHaveAttribute('aria-selected', 'true')
      await expect(settings.getByRole('button', { name: THIS_DRAWING, exact: true })).toHaveAttribute('aria-expanded', 'true')
      await expect(settings.locator(ON_LINES)).toHaveAttribute('aria-label', 'Text size on lines')
      await expect(settings.locator(`${ON_LINES} input`)).toBeFocused()
      // The field of lines stands under the field of shapes, and both are in sight, with the choices of the drawing's look over them.
      expect(await wholeInside(page, '.settings__panel:not([hidden])', [`${ON_LINES} input`, `${ON_SHAPES} input`, `${LOOK_OF_DRAWING} [role="radiogroup"]`])).toEqual([true, true, true])
      const [lines, shapes] = [await settings.locator(`${ON_LINES} input`).boundingBox(), await settings.locator(`${ON_SHAPES} input`).boundingBox()]
      expect(lines!.y).toBeGreaterThan(shapes!.y)
      await expect(settings.locator('.settings__panel:not([hidden]) > :last-child')).toHaveText(lastLineIn(name))

      await page.keyboard.press('Escape')
      await expect(settings).toHaveCount(0)
      expect(await drawingAndSteps(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('at the largest text the row of the text sizes of the drawing shows its title whole and keeps its second line whole for a pointer that rests on it, and the last line of Look is whole inside the dialog', async ({ page }) => {
      await page.addInitScript(([key, size]) => window.localStorage.setItem(key, JSON.stringify({ step: size })), [KEPT_SIZE, LARGEST] as const)
      const errors = await openApp(page, query)
      await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(LARGEST)

      await typeTextSize(page)
      // The second line gives way to the title where the list has no room for both: the row keeps it whole for a pointer that rests on it.
      const row = page.locator(`[role="option"][data-command="${DRAWING_TEXT_SIZES}"]`)
      expect(await row.locator('.palette__title').evaluate((title) => ({ said: title.textContent, cut: title.scrollWidth > title.clientWidth + 1 }))).toEqual({ said: `${TEXT_SIZES_IN_DRAWING}…`, cut: false })
      await expect(row.locator('.palette__hint')).toHaveAttribute('title', 'How large the text on lines, shapes and layers is, in Settings')

      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await settingsAtRest(page)
      const last = page.locator('.k-dialog.settings .settings__panel:not([hidden]) > :last-child')
      await expect(last).toHaveText(lastLineIn(name))
      await last.scrollIntoViewIfNeeded()
      await settingsAtRest(page)
      expect(await wholeInside(page, '.k-dialog.settings', ['.k-dialog.settings .settings__panel:not([hidden]) > :last-child'])).toEqual([true])
      expect(errors).toEqual([])
    })
  })
}
