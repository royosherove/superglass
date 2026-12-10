import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * File, Recent diagrams (a list in the File menu from which a diagram that was open lately is easily chosen
 * again): a diagram is on the list from the moment it is opened, the one on the stage first, each with
 * where it lives and when it was open, and choosing a row puts its diagram on the stage.
 */

/** The diagram on the stage as the text of a file of its own, under another name. */
const asFile = (page: Page, name: string) =>
  page.evaluate((as) => JSON.stringify({ ...window.__app.useDoc.getState().doc, id: `d_${as.toLowerCase()}`, name: as }), name)

const onStage = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name)

/** "Open diagram" from the File menu with a real pointer, answered with a file of that name. */
async function openFile(page: Page, name: string, text: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  // "Open diagram" alone: File has "Open diagram in a new tab" under it (the diagrams' tabs).
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: `${name}.superglass.json`, mimeType: 'application/json', buffer: Buffer.from(text) })
  await expect.poll(() => onStage(page)).toBe(name)
}

/** Opens File and rests on "Recent diagrams": the rows of the list as a person reads them. */
async function recentRows(page: Page) {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  const rows = page.getByRole('menu').last().getByRole('menuitem')
  // The last row says under its name what stays on the list.
  await expect(rows.last()).toHaveText(/^Clear this list\s*Work that was never saved to a file stays$/)
  return rows
}

test('diagrams opened from files are on File, Recent diagrams, the open one first, and choosing the older one puts it on the stage', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page)
  const [alpha, beta] = [await asFile(page, 'Alpha'), await asFile(page, 'Beta')]
  await openFile(page, 'Alpha', alpha)
  await openFile(page, 'Beta', beta)

  // The one on the stage stands first and does nothing; under it the one opened before, which stands in a tab of
  // its own. This browser was given no handle to its file, so the row names the copy the browser keeps of it.
  const rows = await recentRows(page)
  await expect(rows.nth(0)).toHaveText(/^Beta\s*Beta\.superglass\.json · open now$/)
  await expect(rows.nth(0)).toHaveAttribute('aria-disabled', 'true')
  await expect(rows.nth(1)).toHaveText(/^Alpha\s*copy of Alpha\.superglass\.json · (just now|\d\d:\d\d)$/)

  await rows.nth(1).click()
  await expect.poll(() => onStage(page)).toBe('Alpha')
  const after = await recentRows(page)
  // Alpha never left the window: its tab came to the front, and the open row names its file as it did when it was opened.
  await expect(after.nth(0)).toHaveText(/^Alpha\s*Alpha\.superglass\.json · open now$/)
  await expect(after.nth(1)).toHaveText(/^Beta\s*copy of Beta\.superglass\.json · /)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  // By the list of commands, under the diagram's own name.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('Beta')
  await expect(page.getByRole('option').first()).toHaveText(/^Reopen recent diagram 1\s*Beta, copy of Beta\.superglass\.json · /)
  await page.keyboard.press('Enter')
  await expect.poll(() => onStage(page)).toBe('Beta')
  expect(errors).toEqual([])
})
