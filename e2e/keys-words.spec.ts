import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/*
 * THE NAMES OF THE KEYS, as Windows and as a Mac. A person learns a key from the sheet of keys, the status line
 * and a menu's row, and each names it as the keyboard in front of them does: Alt, Enter and Backspace in words on
 * Windows; Option and the Mac's signs on a Mac. At 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What each computer reads: two rows of the sheet's mouse part, the key on the status line, the caps of two menu rows. */
const READS: Record<Platform, { duplicates: string; orbits: string; showAll: string; delete: string[]; fullScreen: string[] }> = {
  windows: {
    duplicates: 'Alt-drag duplicates',
    orbits: 'Right-drag, Alt-drag, middle-drag, or Shift and right-drag',
    showAll: 'Alt+Shift+Q',
    delete: ['Backspace'],
    fullScreen: ['Alt', 'Enter'],
  },
  mac: {
    duplicates: 'Option-drag duplicates',
    orbits: 'Right-drag, Option-drag, middle-drag, or Shift and right-drag',
    showAll: '⌥⇧Q',
    delete: ['⌫'],
    fullScreen: ['⌥', '⏎'],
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
}
