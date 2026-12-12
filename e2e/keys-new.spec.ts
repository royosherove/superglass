import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE_ROWS } from '../src/factory/words/leanLines.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/*
 * THE KEYS OF THE LAYER SHEETS, THE PAGE LAYERS AND THE PAGE PROPERTIES, in the simple UI, as Windows and as a
 * Mac: Alt+U, Alt+X and Alt+C on Windows, Option with the same letters on a Mac. Each key is shown where its
 * control is (the tip of "Sheets", the two first rows of "More") as it is pressed on that computer, and a
 * sentence that names a key names it the same way. By real keys and a real pointer, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const LEAN_3D = 'sample=ai-software-factory&mode=3d&shell=lean'
const PLACE = '[data-testid="lean-place"]'
const SAID = `${PLACE} [data-testid="lean-said"] .lean-said__words`
const MORE_BUTTON = `${PLACE} [data-testid="lean-more"] button`
const FOOT = '[data-testid="lean-foot"]'
const SHEETS = `${FOOT} button[data-command="view.sheets"]`
const FLAT_OR_3D = `${FOOT} button[data-command="view.toggleMode"]`
const PAGE_NAME = '[data-testid="lean-sheet"] .lean-sheet__name'

const SHEETS_KEY = 'Alt+U'
const LAYERS_KEY = 'Alt+X'
const PROPERTIES_KEY = 'Alt+C'
/** The held key as each computer prints it: a cap of its own in a tip and a row, and in front of the letter in a sentence. */
const HELD: Record<Platform, { cap: string; inWords: string }> = {
  windows: { cap: 'Alt', inWords: 'Alt+' },
  mac: { cap: '⌥', inWords: '⌥' },
}

/** The caps of the key that a tip or a row of a list prints. */
const caps = (page: Page, within: string): Promise<string[]> => page.locator(`${within} .k-kbd__key`).allTextContents()
const sheetsShown = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.showLayerPlanes as boolean)

for (const platform of ['windows', 'mac'] as const) {
  const held = HELD[platform]
  const letter = (chord: string) => chord.slice(-1)

  test(`on ${platform}, in 3D: the tip of “Sheets” shows its key, the key hides the layer sheets and shows them again, and the two first rows of “More” show the keys of Layers and Properties`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, LEAN_3D)
    await viewAtRest(page)

    await page.locator(SHEETS).hover()
    await expect(page.locator('.k-tooltip')).toBeVisible()
    expect(await caps(page, '.k-tooltip')).toEqual([held.cap, letter(SHEETS_KEY)])
    await page.mouse.move(640, 300)

    expect([await sheetsShown(page), await page.locator(SHEETS).getAttribute('aria-pressed')]).toEqual([true, 'true'])
    await pressChord(page, SHEETS_KEY, platform)
    await expect(page.locator(SHEETS)).toHaveAttribute('aria-pressed', 'false')
    expect(await sheetsShown(page)).toBe(false)
    await pressChord(page, SHEETS_KEY, platform)
    await expect(page.locator(SHEETS)).toHaveAttribute('aria-pressed', 'true')

    await page.locator(MORE_BUTTON).click()
    const rows = page.locator('.k-menu [role="menuitem"], .k-menu [role="menuitemcheckbox"]')
    await expect(rows.first()).toBeVisible()
    const firstTwo = await rows.evaluateAll((all) => all.slice(0, 2).map((row) => [row.querySelector('.k-menu__label')?.textContent, ...[...row.querySelectorAll('.k-kbd__key')].map((cap) => cap.textContent)]))
    expect(firstTwo).toEqual([
      [MORE_ROWS.layers, held.cap, letter(LAYERS_KEY)],
      [MORE_ROWS.properties, held.cap, letter(PROPERTIES_KEY)],
    ])
    expect(errors).toEqual([])
  })

  test(`on ${platform}: one key brings the page Layers, the other puts Properties in its place and pressed again closes it; Escape that closes Layers names the key that opens it again; in the flat view the key of the sheets says what it did`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, LEAN_3D)
    await viewAtRest(page)

    await pressChord(page, LAYERS_KEY, platform)
    await expect(page.locator(PAGE_NAME)).toHaveText('Layers')
    await pressChord(page, PROPERTIES_KEY, platform)
    await expect(page.locator(PAGE_NAME)).toHaveText('Properties')
    await pressChord(page, PROPERTIES_KEY, platform)
    await expect(page.locator(PAGE_NAME)).toBeHidden()

    await pressChord(page, LAYERS_KEY, platform)
    await expect(page.locator(PAGE_NAME)).toHaveText('Layers')
    await page.keyboard.press('Escape')
    await expect(page.locator(PAGE_NAME)).toBeHidden()
    await expect(page.locator(SAID)).toHaveText(`Closed Layers. ${held.inWords}${letter(LAYERS_KEY)} opens it again.`)

    await page.locator(FLAT_OR_3D).click()
    await viewAtRest(page)
    await pressChord(page, SHEETS_KEY, platform)
    await expect(page.locator(SAID)).toHaveText('Layer sheets off. They show in 3D.')
    await pressChord(page, SHEETS_KEY, platform)
    await expect(page.locator(SAID)).toHaveText('Layer sheets on. They show in 3D.')
    expect(await sheetsShown(page)).toBe(true)
    expect(errors).toEqual([])
  })
}
