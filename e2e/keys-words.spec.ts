import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { landsInTheMiddle, layerListKeys, SHAPE } from '../src/factory/words/leanLines.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/*
 * THE NAMES OF THE KEYS, as Windows and as a Mac. A person learns a key from the sheet of keys, the status line
 * and a menu's row, and each names it as the keyboard in front of them does: Alt, Enter and Backspace in words on
 * Windows; Option and the Mac's signs on a Mac. A hint of the simple interface names the Enter key by its word:
 * Enter on Windows, Return on a Mac; the legend of a lens says Enter on both. At 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What each computer reads: two rows of the sheet's mouse part, the key on the status line, the caps of two menu rows, the Enter key in a hint of the simple interface. */
const READS: Record<Platform, { duplicates: string; orbits: string; showAll: string; delete: string[]; fullScreen: string[]; enter: string }> = {
  windows: {
    duplicates: 'Alt-drag duplicates',
    orbits: 'Right-drag, Alt-drag, middle-drag, or Shift and right-drag',
    showAll: 'Alt+Shift+Q',
    delete: ['Backspace'],
    fullScreen: ['Alt', 'Enter'],
    enter: 'Enter',
  },
  mac: {
    duplicates: 'Option-drag duplicates',
    orbits: 'Right-drag, Option-drag, middle-drag, or Shift and right-drag',
    showAll: '⌥⇧Q',
    delete: ['⌫'],
    fullScreen: ['⌥', '⏎'],
    enter: 'Return',
  },
}

const titleOf = (page: Page, id: string): Promise<string> =>
  page.evaluate((wanted) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === wanted)!.title, id)

/** Opens a menu of the bar and gives the row of a command, by the command's own title. */
async function menuRow(page: Page, menu: string, command: string): Promise<Locator> {
  const title = await titleOf(page, command)
  await page.getByRole('menubar').getByRole('menuitem', { name: menu, exact: true }).click()
  const row = page.locator('.k-menu [role^="menuitem"]').filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${title}$`) }) })
  await expect(row).toBeVisible()
  return row
}

for (const platform of ['windows', 'mac'] as const) {
  const reads = READS[platform]

  test(`on ${platform}: the mouse part of the sheet of keys, the status line under show only and the rows Delete and Full screen of the menus name the keys of that keyboard`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page)

    await page.evaluate(() => window.__app.runCommand('help.shortcuts'))
    const mouseRows = page.locator('.cheatsheet__row--pointer')
    await expect(mouseRows.filter({ hasText: reads.duplicates })).toHaveCount(1)
    await expect(mouseRows.locator('.cheatsheet__input').filter({ hasText: reads.orbits })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(mouseRows).toHaveCount(0)

    // Two shapes are shown alone and then nothing is selected: the status line says how to see the rest again.
    const two = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).slice(0, 2))
    await page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), two)
    await page.evaluate(() => window.__app.runCommand('view.showOnlySelection'))
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [] }))
    await expect(page.locator('.chrome-status__hint')).toContainText(`Press Esc or ${reads.showAll} to show everything.`)

    for (const [menu, command, caps] of [
      ['Edit', 'edit.delete', reads.delete],
      ['View', 'view.fullScreen', reads.fullScreen],
    ] as const) {
      const row = await menuRow(page, menu, command)
      expect(await row.locator('.k-kbd__key').allTextContents(), command).toEqual(caps)
      await page.keyboard.press('Escape')
      await expect(row).toBeHidden()
    }
    expect(errors).toEqual([])
  })

  test(`on ${platform}: the hints of the simple interface name the Enter key as that keyboard does, and the legend says Enter`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, 'shell=lean&sample=ai-software-factory&mode=2d&lens=record')
    await viewAtRest(page)
    const foot = page.locator('[data-testid="lean-foot"] .chrome-status__hint')

    // The legend under “What leaves a record”: the road to a record ends with the key, which is Enter on every keyboard.
    await expect(page.getByTestId('legend').locator('.factory-legend__says').last()).toHaveText(/ and press Enter\.$/)

    // One shape selected in Build: the foot line begins with the sentence that opens its name.
    const [one] = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id] }), one)
    await expect(foot).toHaveText(new RegExp(`^${reads.enter} opens its name\\. `))
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [] }))

    // The keyboard in the list of layers: the foot line is the sentence of that list.
    await page.locator('[data-testid="lean-foot"] [data-testid="lean-layer"]').click()
    await expect(foot).toHaveText(layerListKeys(reads.enter))
    await page.keyboard.press('Escape')
    await expect(page.locator('.lean-layers')).toHaveCount(0)

    // “Shape…” pressed with nothing selected: the line under the field.
    await page.locator('button.lean-tools__button', { has: page.locator(`.k-btn__label:text-is("${SHAPE}")`) }).click()
    await expect(page.locator('.lean-shapes .lean-shapes__lands')).toHaveText(landsInTheMiddle(reads.enter))
    await page.keyboard.press('Escape')
    await expect(page.locator('.lean-shapes')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
