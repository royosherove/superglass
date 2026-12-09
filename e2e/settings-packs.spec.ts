import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { NAME } from '../src/name.mjs'
import { openApp, toSettingsTab } from './helpers.ts'

/**
 * The tab "Icon packs" of the dialog "Settings": what comes with the app, by name and folder. A person opens the
 * dialog with its key in a window of 1280 x 720, in the classic and in the simple interface, and reaches and
 * reads the tab by real keys alone.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const PACKS = 'Icon packs'

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
/** The tab's rows: the panel that shows, which is the list that scrolls. */
const list = (page: Page): Locator => dialog(page).locator('[role="tabpanel"]:visible')
/** The line that folds the packs of shapes. */
const fold = (page: Page): Locator => list(page).getByRole('button', { name: /shapes? in \d+ packs?$/ })
/** The rows of a list as they read: the words of each, one space between them. */
const rowsOf = (rows: Locator): Promise<string[]> => rows.locator('.settings-packs__row').evaluateAll((all) => all.map((row) => [...row.children].map((cell) => cell.textContent).join(' ')))
const scrolled = (page: Page): Promise<number> => list(page).evaluate((panel) => panel.scrollTop)

/** Every request for the packs that the page makes from now on. */
function packRequests(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/packs')) asked.push(pathname)
  })
  return asked
}

async function openSettings(page: Page, query: string): Promise<void> {
  await openApp(page, query)
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('by keys alone to “Icon packs”: the seven icon sets that come with the app, each by its name and its folder’s name, “Done” alone in the foot, and no request for the packs', async ({ page }) => {
      const asked = packRequests(page)
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)

      await expect(list(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      expect(await rowsOf(list(page).getByRole('list', { name: 'Icon sets', exact: true }))).toEqual([
        'Icon tiles tiles/',
        'Notation notation/',
        'Schematic schematic/',
        'Slate slate/',
        'Pictograms pictograms/',
        'Factory floor factory-floor/',
        'Silhouettes silhouettes/',
      ])
      await expect(dialog(page).locator('.k-dialog__foot button')).toHaveText(['Done'])
      expect(asked).toEqual([])
    })

    test('Tab from the strip is on the list and the next Tab on the fold; Enter opens it to a row for each pack and Space closes it; while it is open, Down and Up scroll the list', async ({ page }) => {
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      await page.keyboard.press('Tab')
      await expect(list(page)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false')
      const behind = page.locator(`[id="${await fold(page).getAttribute('aria-controls')}"]`)
      await expect(behind).toBeHidden()

      await page.keyboard.press('Enter')
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'true')
      await expect(behind).toBeVisible()
      // The line's own count is what its rows hold: as many rows as packs, and their shapes sum to its shapes.
      const [, shapes, packs] = /^(\d+) shapes in (\d+) packs$/.exec((await fold(page).textContent()) ?? '') ?? []
      const rows = await rowsOf(behind)
      expect(rows).toContain('Kiro 9 shapes kiro/')
      expect(rows).toHaveLength(Number(packs))
      expect(rows.reduce((sum, row) => sum + Number(/ (\d+) shapes? /.exec(row)?.[1]), 0)).toBe(Number(shapes))

      // The open fold is longer than the dialog: the list scrolls by the keys once the keyboard is on it.
      await page.keyboard.press('Shift+Tab')
      await expect(list(page)).toBeFocused()
      expect(await scrolled(page)).toBe(0)
      for (let down = 0; down < 3; down++) await page.keyboard.press('ArrowDown')
      await expect.poll(() => scrolled(page)).toBeGreaterThan(0)
      for (let up = 0; up < 3; up++) await page.keyboard.press('ArrowUp')
      await expect.poll(() => scrolled(page)).toBe(0)

      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
      await page.keyboard.press('Space')
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false')
      await expect(behind).toBeHidden()
    })
  })
}
