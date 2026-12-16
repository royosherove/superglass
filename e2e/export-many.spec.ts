import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Download } from '@playwright/test'
import { openApp } from './helpers.ts'
import { pressChord } from './keys.ts'

/** First bytes every file of a format starts with. */
const BEGINS = { png: /^\x89PNG/, svg: /^<svg|^<\?xml/ }

test('two formats ticked by keys alone are exported by one press, each as its own file under the name of the drawing; what was ticked is there when the window opens again', async ({ page }) => {
  const errors = await openApp(page, 'sample=kitchen&mode=3d')
  const downloads: Download[] = []
  page.on('download', (download) => downloads.push(download))

  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  const button = dialog.getByRole('button', { name: /^Export/ })
  const foot = dialog.locator('.xd__file')

  // As it opens: the keyboard is on PNG, its box alone is ticked, and the button names it.
  await expect(row('png')).toBeFocused()
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(1)
  await expect(row('png')).toHaveAttribute('aria-checked', 'true')
  await expect(button).toHaveText(/^Export PNG/)

  // The arrow keys move the hand and turn no box; Space turns the box of the row in hand.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(row('svg')).toBeFocused()
  await expect(row('svg')).toHaveAttribute('aria-checked', 'false')
  await expect(button).toHaveText(/^Export PNG/)
  await page.keyboard.press('Space')
  await expect(row('svg')).toHaveAttribute('aria-checked', 'true')
  await expect(row('png')).toHaveAttribute('aria-checked', 'true')
  await expect(button).toHaveText(/^Export 2 files/)
  const names = (await foot.locator('.xd__file-name').innerText()).split(', ')
  expect(names).toHaveLength(2)
  expect(names.map((name) => name.split('.').pop())).toEqual(['png', 'svg'])
  await expect(foot).toContainText('Your browser may ask to allow several downloads.')

  // One press: both files come, in the order of the list, each under the name the foot said.
  await page.keyboard.press('Enter')
  await expect.poll(() => downloads.length, { timeout: 60_000 }).toBe(2)
  expect(downloads.map((download) => download.suggestedFilename())).toEqual(names)
  for (const [at, format] of (['png', 'svg'] as const).entries()) expect(readFileSync(await downloads[at].path(), 'latin1').slice(0, 16)).toMatch(BEGINS[format])
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Exported 2 files: PNG and SVG', { exact: true })).toBeVisible()
  await expect(page.locator('.chrome-toast__text').filter({ hasText: /^Exported/ })).toHaveCount(1)

  // The window opens again with what was ticked; Space on the row in hand takes its tick off, and the button names the one that is left.
  await pressChord(page, 'Mod+E', 'windows')
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(2)
  await expect(row('svg')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(row('svg')).toHaveAttribute('aria-checked', 'false')
  await expect(button).toHaveText(/^Export PNG/)
  await expect(foot).not.toContainText('several downloads')

  // With no box ticked Export rests and the window says why; a tick brings it back.
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(0)
  await expect(button).toBeDisabled()
  await expect(dialog.getByRole('alert')).toHaveText('Tick a format to export.')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await expect(button).toBeEnabled()
  await expect(button).toHaveText(/^Export PNG/)
  expect(downloads).toHaveLength(2)
  expect(errors).toEqual([])
})
