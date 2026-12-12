import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, toSettingsTab } from './helpers.ts'

/**
 * The small picture under the three rows of "Mouse and track pad" in Settings: it plays the gesture of the row
 * that a person points at or comes to with Tab, and stands still otherwise. A person opens Settings with its key
 * in a window of 1280 x 720, in the classic and in the simple interface, and uses a real pointer and real keys.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const ROWS = { pan: 'Pan the view', orbit: 'Rotate the 3D view', box: 'Select with a box' }

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
const picture = (page: Page): Locator => dialog(page).locator('canvas.settings__gesture')
const choice = (page: Page, row: string): Locator => page.getByRole('combobox', { name: row })
const painted = (page: Page): Promise<string> => picture(page).evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
const keptKeys = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(localStorage).sort())

/** Whether nothing is painted on the picture while a third of a second passes: playing, it changes with every frame. */
async function rests(page: Page): Promise<boolean> {
  const was = await painted(page)
  await page.waitForTimeout(300)
  return (await painted(page)) === was
}

/** What the picture says of itself: the row and the gesture that it shows, and whether a play runs. */
async function shows(page: Page, action: keyof typeof ROWS, gesture: string, plays: 'yes' | 'no'): Promise<void> {
  await expect(picture(page)).toHaveAttribute('data-action', action)
  await expect(picture(page)).toHaveAttribute('data-gesture', gesture)
  await expect(picture(page)).toHaveAttribute('data-plays', plays, { timeout: 10_000 })
}

const pointAt = (page: Page, row: string): Promise<void> => dialog(page).locator('.settings__row .k-field__label').getByText(row, { exact: true }).hover()
const pointAway = (page: Page): Promise<void> => dialog(page).locator('.k-dialog__title').hover()

/** Gives a row a gesture: the Enter key opens the row's list and a real pointer presses the choice. */
async function give(page: Page, row: string, offered: string): Promise<void> {
  await choice(page, row).press('Enter')
  await page.getByRole('option', { name: offered, exact: true }).click()
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface, in Settings the picture of the mouse rows stands still as the dialog opens, plays the gesture of the row that is pointed at, plays once for the row that Tab comes to and for a choice, rests while another tab shows, and stands still where less motion is asked`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(choice(page, ROWS.pan)).toBeFocused()
    const keptAsItOpens = await keptKeys(page)

    // As Settings opens nothing moves, and at the usual text size the rows of the tab are no higher than their panel.
    await shows(page, 'pan', 'drag', 'no')
    expect(await rests(page)).toBe(true)
    const still = await painted(page)
    expect(await dialog(page).locator('[role="tabpanel"]:not([hidden])').evaluate((panel) => panel.scrollHeight <= panel.clientHeight)).toBe(true)

    // The row under the pointer plays again and again; when the pointer leaves, the play ends and the picture stands.
    await pointAt(page, ROWS.orbit)
    await shows(page, 'orbit', 'rightDrag', 'yes')
    expect(await rests(page)).toBe(false)
    await pointAway(page)
    await shows(page, 'orbit', 'rightDrag', 'no')
    expect(await rests(page)).toBe(true)

    // Tab comes to a row: once.
    await choice(page, ROWS.pan).focus()
    await shows(page, 'orbit', 'rightDrag', 'no')
    await page.keyboard.press('Tab')
    await expect(choice(page, ROWS.orbit)).toBeFocused()
    await shows(page, 'orbit', 'rightDrag', 'yes')
    await shows(page, 'orbit', 'rightDrag', 'no')
    await page.keyboard.press('Shift+Tab')
    await shows(page, 'pan', 'drag', 'yes')
    await shows(page, 'pan', 'drag', 'no')
    expect(await painted(page)).toBe(still)

    // A choice: the picture shows the gesture that each row has now.
    await give(page, ROWS.box, 'Left-drag on empty space (now: Pan the view)')
    await pointAt(page, ROWS.box)
    await shows(page, 'box', 'drag', 'yes')
    await pointAt(page, ROWS.pan)
    await shows(page, 'pan', 'modDrag', 'yes')
    await give(page, ROWS.pan, 'Right-drag (now: Rotate the 3D view)')
    await pointAt(page, ROWS.pan)
    await shows(page, 'pan', 'rightDrag', 'yes')
    await pointAway(page)
    await shows(page, 'pan', 'rightDrag', 'no')

    // Another tab: it rests; back, it is painted with the row in hand.
    const stood = await painted(page)
    await toSettingsTab(page, 'Look')
    await expect(picture(page)).toBeHidden()
    expect(await rests(page)).toBe(true)
    await toSettingsTab(page, 'Mouse')
    await expect(picture(page)).toBeVisible()
    await shows(page, 'pan', 'rightDrag', 'no')
    expect(await painted(page)).toBe(stood)

    // Tab once round the tab never stops on the picture.
    const stops: string[] = []
    for (let stop = 0; stop < 24; stop++) {
      await page.keyboard.press('Tab')
      stops.push(await page.evaluate(() => document.activeElement?.tagName ?? ''))
    }
    expect(stops).not.toContain('CANVAS')
    // The picture played for each row that Tab came to; the last of those plays ends.
    await pointAway(page)
    await expect(picture(page)).toHaveAttribute('data-plays', 'no', { timeout: 10_000 })

    // Where less motion is asked it shows each row at once and never plays.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const [action, gesture] of [['orbit', 'modDrag'], ['box', 'drag'], ['pan', 'rightDrag']] as const) {
      await pointAt(page, ROWS[action])
      await shows(page, action, gesture, 'no')
      expect(await rests(page)).toBe(true)
    }

    // Nothing more is kept in the browser than the table of gestures that the choices made.
    expect((await keptKeys(page)).filter((key) => !keptAsItOpens.includes(key))).toEqual(['superglass.pointer'])
    expect(errors).toEqual([])
  })
}
