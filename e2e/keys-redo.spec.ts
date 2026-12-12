import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/*
 * REDO'S KEYS, as Windows and as a Mac. Windows people know Ctrl+Y, so there it is the key that is shown, with
 * Ctrl+Shift+Z after it; a Mac shows Shift+Cmd+Z first, as it always did. Both keys redo on both. Each is shown
 * as it is pressed on that computer: in the Edit menu and on the sheet of keys. By real keys, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Redo's two chords in the order each computer shows them, with the caps it prints for each. */
const REDO: Record<Platform, Array<{ chord: string; caps: string[] }>> = {
  windows: [
    { chord: 'Mod+Y', caps: ['Ctrl', 'Y'] },
    { chord: 'Shift+Mod+Z', caps: ['Ctrl', 'Shift', 'Z'] },
  ],
  mac: [
    { chord: 'Shift+Mod+Z', caps: ['⇧', '⌘', 'Z'] },
    { chord: 'Mod+Y', caps: ['⌘', 'Y'] },
  ],
}

const redoTitle = (page: Page): Promise<string> =>
  page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'edit.redo')!.title)

/** Where the first shape stands and how many steps Redo has. */
const drawing = (page: Page): Promise<{ x: number; redo: number }> =>
  page.evaluate(() => {
    const { doc, future } = window.__app.useDoc.getState()
    return { x: (Object.values(doc.nodes)[0] as { position: { x: number } }).position.x, redo: future.length }
  })

for (const platform of ['windows', 'mac'] as const) {
  const [shown, second] = REDO[platform]

  test(`on ${platform}: the Edit menu shows ${shown.caps.join(' ')} for Redo, the sheet of keys shows it first and ${second.caps.join(' ')} after it, and both keys redo`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page)
    const title = await redoTitle(page)

    // Every shape moves one step to the right; Undo takes the move back, so that Redo has a step.
    const start = await drawing(page)
    await pressChord(page, 'Mod+A', platform)
    await page.keyboard.press('ArrowRight')
    const moved = await drawing(page)
    expect(moved.x).toBeGreaterThan(start.x)
    await pressChord(page, 'Mod+Z', platform)
    expect(await drawing(page)).toEqual({ x: start.x, redo: 1 })

    await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click()
    const row = page.locator('.k-menu [role="menuitem"]').filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${title}$`) }) })
    await expect(row).toBeVisible()
    expect(await row.locator('.k-kbd__key').allTextContents()).toEqual(shown.caps)
    await page.keyboard.press('Escape')
    await expect(row).toBeHidden()

    for (const { chord } of [shown, second]) {
      await pressChord(page, chord, platform)
      expect(await drawing(page), chord).toEqual({ x: moved.x, redo: 0 })
      await pressChord(page, 'Mod+Z', platform)
      expect(await drawing(page), chord).toEqual({ x: start.x, redo: 1 })
    }

    await page.evaluate(() => window.__app.runCommand('help.shortcuts'))
    const onSheet = page.locator('.cheatsheet__row[data-row="edit.redo"] .k-kbd')
    await expect(onSheet.first()).toBeVisible()
    const chords = await onSheet.evaluateAll((all) => all.map((chord) => [...chord.querySelectorAll('.k-kbd__key')].map((cap) => cap.textContent)))
    expect(chords).toEqual([shown.caps, second.caps])
    expect(errors).toEqual([])
  })
}
