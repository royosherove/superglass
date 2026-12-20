import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { NOT_RESET, RESET } from '../src/ui/settings/words.ts'
import { openApp, openSettingsHeading, toSettingsTab } from './helpers.ts'

/**
 * The four folded lines of Settings that have no control beside their heading: "Mouse and track pad" and "Card of
 * a shape" on "General", "3D view" and "This drawing" on "Look". Closed, each ends in a few quiet words that say
 * what is set behind it; open, it shows its heading alone. A person opens the dialog with its key in a window of
 * 1280 x 720, in the classic and in the simple interface, and works by real keys and a real pointer.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const MOUSE = 'Mouse and track pad'
const CARD = 'Card of a shape'
const THE_3D = '3D view'
const DRAWING = 'This drawing'
/** The command that makes the words of the window one step larger. */
const TEXT_LARGER = 'settings.textLarger'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
/** The line of a heading: its button, by its exact name, which is the heading alone. */
const line = (page: Page, name: string): Locator => dialog(page).getByRole('button', { name, exact: true })
/** What a line says of the values behind it: the last words that its button is described by; null while it says none. */
const says = (page: Page, name: string): Promise<string | null> => line(page, name).evaluate((button) => document.querySelector(`.settings-fold__says[id="${(button.getAttribute('aria-describedby') ?? '').split(' ').pop()}"]`)?.textContent ?? null)
const reset = (page: Page): Locator => dialog(page).getByRole('button', { name: RESET })

async function openSettings(page: Page, query?: string): Promise<void> {
  if (query) await openApp(page, query)
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
}

/** Closes an open line by its own key. */
async function close(page: Page, name: string): Promise<void> {
  await line(page, name).press('Enter')
  await expect(line(page, name)).toHaveAttribute('aria-expanded', 'false')
}

/** Picks a value of a list behind an open line. */
async function pick(page: Page, list: string, offered: string): Promise<void> {
  await dialog(page).getByRole('combobox', { name: list }).press('Enter')
  await page.getByRole('option', { name: offered, exact: true }).click()
}

/** Types a size into the field of a part behind "This drawing". */
async function size(page: Page, part: string, typed: string): Promise<void> {
  const field = dialog(page).locator(`[data-settings-part="${part}"] input`)
  await field.fill(typed)
  await field.press('Enter')
}

/** Sets the values that make the longest line of each of the four; "Look" shows at the end. */
async function setTheLongest(page: Page): Promise<void> {
  await openSettingsHeading(page, MOUSE)
  await pick(page, 'Rotate the 3D view', 'Left-drag on empty space (now: Pan the view)')
  await pick(page, 'Scrolling on the diagram', 'Mouse zooms, track pad pans')
  await close(page, MOUSE)
  await openSettingsHeading(page, CARD)
  await pick(page, 'A shape’s card stays for', 'Until I move on to something else')
  await pick(page, 'A shape’s card appears', 'Beside the shape')
  await close(page, CARD)
  await toSettingsTab(page, 'Look')
  await openSettingsHeading(page, THE_3D)
  await dialog(page).getByRole('radio', { name: 'The whole drawing', exact: true }).click()
  await dialog(page).getByRole('radio', { name: 'The way back', exact: true }).click()
  await close(page, THE_3D)
  await openSettingsHeading(page, DRAWING)
  await size(page, 'shapeTextSize', '18')
  await size(page, 'lineTextSize', '16')
  await close(page, DRAWING)
}

/**
 * How a closed line stands, in pixels: whether its heading is on one line, whether its words have the width that
 * they need and end inside the tab, whether they stand on the heading's line and after it, and how high the line
 * is beside a line of the same tab that has a control at its end.
 */
const stands = (page: Page, name: string, withControl: string) =>
  line(page, name).evaluate((button, part) => {
    const words = document.getElementById((button.getAttribute('aria-describedby') ?? '').split(' ').pop()!)!
    const heading = document.createRange()
    // The words of the heading, without the mark before them.
    heading.selectNodeContents(button.lastChild!)
    const said = words.getBoundingClientRect()
    const head = heading.getBoundingClientRect()
    const tab = button.closest('[role="tabpanel"]')!.getBoundingClientRect()
    const high = (el: Element) => Math.round(el.getBoundingClientRect().height * 2) / 2
    return {
      headingOnOneLine: new Set([...heading.getClientRects()].map((box) => Math.round(box.top))).size === 1,
      wordsWhole: words.scrollWidth <= words.clientWidth,
      wordsInsideTheTab: said.right <= tab.right + 0.5,
      wordsAfterTheHeading: said.right > head.right && said.top < head.bottom && said.bottom > head.top,
      asHighAsALineWithAControl: high(button.closest('.settings__part-line')!) === high(document.querySelector(`[data-settings-part="${part}"] .settings__part-line`)!),
    }
  }, withControl)

const STANDS_WHOLE = { headingOnOneLine: true, wordsWhole: true, wordsInsideTheTab: true, wordsAfterTheHeading: true, asHighAsALineWithAControl: true }
/** The four lines by their tab, each tab with the part whose line has a control at its end. */
const BY_TAB = [
  { tab: 'General', lines: [MOUSE, CARD], withControl: 'textSize' },
  { tab: 'Look', lines: [THE_3D, DRAWING], withControl: 'zoneWalls' },
]

/** Holds that each of the four closed lines says these words and stands whole on the line of its heading; "Look" shows at the end and does not scroll. */
async function standWhole(page: Page, words: Record<string, string>, where: string): Promise<void> {
  for (const { tab, lines, withControl } of BY_TAB) {
    await dialog(page).getByRole('tab', { name: tab, exact: true }).click()
    for (const name of lines) {
      await expect.poll(() => says(page, name), `${where}: ${name}`).toBe(words[name])
      expect(await stands(page, name, withControl), `${where}: ${name}: ${words[name]}`).toEqual(STANDS_WHOLE)
    }
  }
  expect(await dialog(page).locator('[role="tabpanel"]:visible').evaluate((panel) => panel.scrollHeight <= panel.clientHeight), `${where}: “Look” does not scroll`).toBe(true)
}

const USUAL: Record<string, string> = { [MOUSE]: 'Drag pans, scroll zooms', [CARD]: '1 second, in the corner', [THE_3D]: 'Layer names shown, sheets fit their shapes', [DRAWING]: 'As drawn, text on shapes 15' }
const LONGEST: Record<string, string> = { [MOUSE]: 'Drag rotates, track pad pans', [CARD]: 'Until I move on, beside the shape', [THE_3D]: 'Sheets fit the drawing, arch on the way back', [DRAWING]: 'Text on shapes 18, text on lines 16' }

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('each of the four folded lines of Settings says its values while it is closed and its heading alone while it is open; the words follow a choice behind the line, Reset this tab to defaults and Undo; a press on the words opens the line', async ({ page }) => {
      await openSettings(page, query)
      // Every browser case opens with the card beside its shape (./helpers.ts): the one value that differs comes first.
      const opensWith: Record<string, string> = { [MOUSE]: USUAL[MOUSE], [CARD]: 'Beside the shape, 1 second' }
      for (const one of [MOUSE, CARD]) {
        await expect.poll(() => says(page, one)).toBe(opensWith[one])
        // The button is named by its heading alone and described by its words.
        await expect(line(page, one)).toHaveAccessibleDescription(opensWith[one])
      }

      // A choice behind the line: open, the line says nothing; closed again, what differs from the usual.
      await openSettingsHeading(page, MOUSE)
      expect(await says(page, MOUSE)).toBeNull()
      await expect(line(page, MOUSE)).toHaveAccessibleDescription('')
      await pick(page, 'Select with a box', 'Left-drag on empty space (now: Pan the view)')
      await pick(page, 'Scrolling on the diagram', 'Pans, as on a track pad')
      await close(page, MOUSE)
      await expect.poll(() => says(page, MOUSE)).toBe('Drag selects, scroll pans')

      // The reset of the tab, with both lines closed.
      await reset(page).press('Enter')
      for (const one of [MOUSE, CARD]) await expect.poll(() => says(page, one)).toBe(USUAL[one])

      // A press of the pointer on the words opens the line, which takes the keyboard.
      await dialog(page).locator('.settings-fold__says', { hasText: USUAL[CARD] }).click()
      await expect(line(page, CARD)).toHaveAttribute('aria-expanded', 'true')
      await expect(line(page, CARD)).toBeFocused()
      expect(await says(page, CARD)).toBeNull()
      await close(page, CARD)

      await toSettingsTab(page, 'Look')
      for (const one of [THE_3D, DRAWING]) {
        await expect.poll(() => says(page, one)).toBe(USUAL[one])
        // “This drawing” is described first by the words of its own that stay on its line.
        await expect(line(page, one)).toHaveAccessibleDescription(one === DRAWING ? `${NOT_RESET} ${USUAL[one]}` : USUAL[one])
      }

      // The look of the drawing, chosen behind its line; then Undo with Settings closed.
      await openSettingsHeading(page, DRAWING)
      await dialog(page).getByRole('radio', { name: 'Dark', exact: true }).click()
      await close(page, DRAWING)
      await expect.poll(() => says(page, DRAWING)).toBe('Dark, text on shapes 15')
      await dialog(page).getByRole('button', { name: 'Done', exact: true }).click()
      await expect(dialog(page)).toHaveCount(0)
      await page.keyboard.press('ControlOrMeta+z')
      await openSettings(page)
      await toSettingsTab(page, 'Look')
      await expect.poll(() => says(page, DRAWING)).toBe(USUAL[DRAWING])
    })

    test('the words of the four lines stand whole on the line of their heading at the usual interface text size and at 150%, with the usual values and with the longest, and at 150% in a window of 1024 by 640; each line is as high as a line with a control', async ({ page }) => {
      await openSettings(page, query)
      // Every browser case opens with the card beside its shape (./helpers.ts): the reset brings the usual place back.
      await reset(page).press('Enter')
      await standWhole(page, USUAL, 'usual values, usual size')
      await dialog(page).getByRole('tab', { name: 'General', exact: true }).click()
      await setTheLongest(page)
      await standWhole(page, LONGEST, 'longest values, usual size')

      for (let step = 1; step < TEXT_STEPS.length; step++) await page.evaluate((larger) => window.__app.runCommand(larger), TEXT_LARGER)
      await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(LARGEST)
      await standWhole(page, LONGEST, 'longest values, 150%')
      await page.setViewportSize({ width: 1024, height: 640 })
      await standWhole(page, LONGEST, 'longest values, 150%, 1024 by 640')

      // Back to the usual values: the reset of each tab, and the two sizes that the drawing keeps typed again.
      await dialog(page).getByRole('tab', { name: 'General', exact: true }).click()
      await reset(page).press('Enter')
      await dialog(page).getByRole('tab', { name: 'Look', exact: true }).click()
      await reset(page).press('Enter')
      await openSettingsHeading(page, DRAWING)
      await size(page, 'shapeTextSize', '15')
      await size(page, 'lineTextSize', '13')
      await close(page, DRAWING)
      await standWhole(page, USUAL, 'usual values, 150%, 1024 by 640')
      await page.setViewportSize({ width: 1280, height: 720 })
      await standWhole(page, USUAL, 'usual values, 150%')
    })
  })
}
