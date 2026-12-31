import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { SAVED_WITH_THE_DRAWING, SETTINGS, SETTINGS_FOR_THIS_DRAWING, SETTINGS_TITLE, TAB_GENERAL, TAB_LOOK, THE_3D_VIEW, THIS_DRAWING } from '../src/ui/settings/words.ts'
import { openApp, settled } from './helpers.ts'
import { pressChord } from './keys.ts'
import { partsBehind } from './settingsLookKit.ts'

/**
 * The row of the File menu that opens Settings at what is saved with the drawing, by a real pointer and real keys:
 * where it stands in the menu of the classic and of the simple interface, what Settings shows when it runs and
 * where the keyboard is, the same from the list of commands, and that the row is one line at the largest text.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The address names the interface: a browser that keeps nothing of the app would open in the simple one. */
const INTERFACES = { classic: 'sample=tiny&mode=2d&shell=full', simple: 'sample=tiny&mode=2d&shell=lean' }
const THIS_ROW = 'settings.thisDrawing'
/** The title of the row, as its command says it: the name of the dialog's own row with the words of this one. */
const TITLE = SETTINGS_TITLE.replace(SETTINGS, SETTINGS_FOR_THIS_DRAWING)
const SECOND_LINE = 'Look and text sizes saved with this drawing: Settings opens there'
/** The tab that shows, the section of the heading, its line and the sentence that stands first behind it. */
const TAB = '.k-dialog.settings .settings__panel:not([hidden])'
const HEADING = `${TAB} [data-settings-heading="thisDrawing"]`
const LINE = `${HEADING} > .settings__part-line`
const SENTENCE = `${HEADING} .settings__flag-whose`
/** The parts behind the heading, top to bottom, and the last line of the tab. */
const BEHIND = partsBehind(THIS_DRAWING).map((part) => `${TAB} [data-settings-part="${part}"]`)
const LAST_LINE = `${TAB} > :last-child`
/** Where the browser keeps the size of the interface's text, and the largest of the sizes. */
const KEPT_SIZE = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

/** The drawing as it is kept, and how many steps of Undo it has. */
const drawingAndSteps = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { drawing: JSON.stringify(doc), steps: past.length }
  })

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

/** The rows of the File menu, opened by a press on the bar of the classic interface, or under "Menu" in the simple one. */
async function fileMenu(page: Page, name: string): Promise<Locator> {
  if (name === 'simple') {
    await page.locator('[data-testid="lean-top"] .lean-top__menu').click()
    await page.getByRole('menuitem', { name: 'File', exact: true }).hover()
    await expect(page.locator('.k-menu')).toHaveCount(2)
  } else await page.locator('[data-menu="file"]').click()
  const rows = page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]')
  await expect(rows.last()).toBeVisible()
  return rows
}

/** The row is the last but one of File, right over the row of the dialog itself, on one line: as high as the row "Export". */
async function standsOverSettings(page: Page, rows: Locator): Promise<void> {
  await expect(rows.last()).toContainText(SETTINGS_TITLE)
  const row = rows.nth((await rows.count()) - 2)
  await expect(row).toHaveAttribute('data-menu-command', THIS_ROW)
  await expect(row).toContainText(TITLE)
  const menu = page.locator('.k-menu').last()
  const [own, like] = [await row.boundingBox(), await menu.locator('[data-menu-command="file.export"]').boundingBox()]
  // A menu that is still opening is drawn a little smaller: the two rows are of one height to the pixel.
  expect(Math.abs(own!.height - like!.height)).toBeLessThan(1)
}

/** Settings shows "Look" with "This drawing" open and the keyboard on its line; "3D view" is closed; the heading and what stands behind it are whole inside the tab. */
async function opensAtThisDrawing(page: Page): Promise<void> {
  await settingsAtRest(page)
  const settings = page.locator('.k-dialog.settings')
  await expect(settings.getByRole('tab', { name: TAB_LOOK, exact: true })).toHaveAttribute('aria-selected', 'true')
  const line = settings.getByRole('button', { name: THIS_DRAWING, exact: true })
  await expect(line).toHaveAttribute('aria-expanded', 'true')
  await expect(line).toBeFocused()
  await expect(settings.getByRole('button', { name: THE_3D_VIEW, exact: true })).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator(SENTENCE).first()).toHaveText(SAVED_WITH_THE_DRAWING)
  // With the heading open the tab is longer than its room at every text size: the heading comes as near its top as the tab scrolls, so the line, its
  // sentence and the first three parts behind it are in sight. The others and the last line of the tab are a turn of the wheel away.
  expect(await wholeInside(page, TAB, [LINE, SENTENCE, ...BEHIND.slice(0, 3)])).toEqual([true, true, true, true, true])
  const top = await page.locator(TAB).evaluate((tab) => tab.scrollTop)
  await page.locator(LAST_LINE).evaluate((last) => last.scrollIntoView({ block: 'end' }))
  const under = [...BEHIND.slice(3), LAST_LINE]
  expect(await wholeInside(page, TAB, under)).toEqual(under.map(() => true))
  await page.locator(TAB).evaluate((tab, was) => tab.scrollTo({ top: was, behavior: 'instant' }), top)
}

for (const app of ['basic', 'factory'] as const) {
  test(`in the classic interface, ${app}: the row of File over Settings opens Settings on Look with This drawing open and the keyboard on its line; the drawing is as it was`, async ({ page }) => {
    const errors = await openApp(page, `app=${app}&${INTERFACES.classic}`)
    const before = await drawingAndSteps(page)

    const rows = await fileMenu(page, 'classic')
    await standsOverSettings(page, rows)
    await rows.nth((await rows.count()) - 2).click()
    await opensAtThisDrawing(page)

    // The next stop is the first choice behind the heading: no arrow key changed the drawing before a person went there.
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('[data-settings-part]')?.getAttribute('data-settings-part'))).toBe('drawingLook')
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-dialog.settings')).toHaveCount(0)
    expect(await drawingAndSteps(page)).toEqual(before)

    // Opened again by its key, Settings opens where it always does.
    await pressChord(page, 'Mod+,', 'windows')
    await settingsAtRest(page)
    await expect(page.locator('.k-dialog.settings').getByRole('tab', { name: TAB_GENERAL, exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(errors).toEqual([])
  })
}

test('in the simple interface, under Menu: the same two rows end File, and a press on the row opens the same place', async ({ page }) => {
  const errors = await openApp(page, INTERFACES.simple)
  const before = await drawingAndSteps(page)

  const rows = await fileMenu(page, 'simple')
  await standsOverSettings(page, rows)
  await rows.nth((await rows.count()) - 2).click()
  await opensAtThisDrawing(page)

  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog.settings')).toHaveCount(0)
  expect(await drawingAndSteps(page)).toEqual(before)
  expect(errors).toEqual([])
})

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface: the title typed whole into the list of commands leads with the row, and Enter opens the same place`, async ({ page }) => {
    const errors = await openApp(page, query)

    await pressChord(page, 'Mod+K', 'windows')
    await page.keyboard.type(SETTINGS_FOR_THIS_DRAWING)
    await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', THIS_ROW)
    await page.keyboard.press('Enter')
    await opensAtThisDrawing(page)
    expect(errors).toEqual([])
  })

  test(`in the ${name} interface at the largest text: the row of the list shows its title whole and keeps its second line whole for a pointer that rests on it`, async ({ page }) => {
    await page.addInitScript(([key, size]) => window.localStorage.setItem(key, JSON.stringify({ step: size })), [KEPT_SIZE, LARGEST] as const)
    const errors = await openApp(page, query)
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(LARGEST)

    await pressChord(page, 'Mod+K', 'windows')
    await page.keyboard.type(SETTINGS_FOR_THIS_DRAWING)
    const row = page.locator('[role="option"]').first()
    await expect(row).toHaveAttribute('data-command', THIS_ROW)
    expect(await row.locator('.palette__title').evaluate((title) => ({ said: title.textContent, cut: title.scrollWidth > title.clientWidth + 1 }))).toEqual({ said: TITLE, cut: false })
    await expect(row.locator('.palette__hint')).toHaveAttribute('title', SECOND_LINE)
    await page.keyboard.press('Enter')
    await opensAtThisDrawing(page)
    expect(errors).toEqual([])
  })
}

test('in the classic interface at the largest text: from the one button of the menus the row is one line, whole inside File, and opens the heading with what stands behind it whole inside the tab', async ({ page }) => {
  await page.addInitScript(([key, size]) => window.localStorage.setItem(key, JSON.stringify({ step: size })), [KEPT_SIZE, LARGEST] as const)
  const errors = await openApp(page, INTERFACES.classic)
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(LARGEST)

  await page.locator('.chrome-menus-folded button').first().click()
  await page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]', { hasText: /^File/ }).first().hover()
  await expect(page.locator('.k-menu')).toHaveCount(2)
  const rows = page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]')
  await standsOverSettings(page, rows)
  const row = rows.nth((await rows.count()) - 2)
  await row.scrollIntoViewIfNeeded()
  await settled(page)
  expect(
    await row.evaluate((item) => {
      const [own, menu] = [item.getBoundingClientRect(), item.closest('.k-menu')!.getBoundingClientRect()]
      return own.top >= menu.top - 1 && own.bottom <= menu.bottom + 1 && own.left >= menu.left - 1 && own.right <= menu.right + 1 && own.bottom <= window.innerHeight
    }),
  ).toBe(true)

  await row.click()
  await opensAtThisDrawing(page)
  expect(errors).toEqual([])
})
