import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { EMBED_WORDS } from '../src/export/dialog/embed/embedWords.ts'
import { openApp } from './helpers.ts'
import { pressChord } from './keys.ts'

/** The command Embed in HTML, taken from the list of commands: the Export window opens on its row. */

const COMMAND = 'file.embed'
const INTERFACES = { full: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const SHAPES = ['Tide gauge', 'Harbour light']

/** Two shapes of this file's own, laid on the open drawing. */
const twoShapes = (page: Page) =>
  page.evaluate((labels) => {
    const store = window.__app.useDoc.getState()
    const layerId = window.__app.useUI.getState().activeLayerId as string
    labels.forEach((label, at) => store.addNode({ layerId, kind: 'box', x: at * 320, z: 420, label }))
  }, SHAPES)

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`the title typed into the list of commands and Return open the Export window on Embed in HTML, the block in its field and the keyboard on the button that copies it; Export then opens the window on a format (the ${name} interface)`, async ({ page }) => {
    const errors = await openApp(page, query)
    await twoShapes(page)

    await page.keyboard.press('ControlOrMeta+K')
    await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
    await page.keyboard.type(EMBED_WORDS.row.toLowerCase())
    await expect(page.locator(`.palette__row[data-command="${COMMAND}"]`)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Enter')

    await expect(page.getByRole('dialog')).toHaveCount(1)
    const dialog = page.getByRole('dialog', { name: 'Export' })
    const row = dialog.getByRole('option', { name: new RegExp(`^${EMBED_WORDS.row}`) })
    const field = dialog.getByRole('textbox', { name: EMBED_WORDS.field })
    await expect(row).toHaveAttribute('aria-selected', 'true')
    await expect(field).toContainText(`class="${BLOCK_CLASS.written}"`)
    for (const label of SHAPES) await expect(field).toContainText(label)
    await expect(dialog.getByRole('button', { name: EMBED_WORDS.copyBlock, exact: true })).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await pressChord(page, 'Mod+E', 'windows')
    await expect(row).toHaveAttribute('aria-selected', 'false')
    await expect(field).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
