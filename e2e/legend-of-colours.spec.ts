import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { COLOURS_COMMAND, COLOURS_HINT, COLOURS_TITLE } from '../src/commands/defs/legendOfLinesWords.ts'
import { ADD, CHANGE, WINDOW_TITLE } from '../src/ui/legendColours/legendColoursWords.ts'
import { openApp } from './helpers.ts'

/**
 * “Add a legend of the colours…” in the list of commands: its window has a row for each fill in use, the words that
 * a person types there stand beside their colours in a zone named Legend, and the window opens with them again.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where a run keeps the picture of the window, when it is asked for it. */
const SHOTS = process.env.LEGEND_OF_COLOURS_SHOTS

const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** The words of the legend of the page beside its colours, in the order of the rows. */
const said = (page: Page) =>
  page.evaluate(() => {
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; style: { fill: string } }>
    return Object.keys(nodes)
      .filter((id) => /^legend-\d+-colour-\d+$/.test(id))
      .map((id) => ({ fill: nodes[id].style.fill, words: nodes[id.replace('-colour-', '-text-')].label }))
  })

async function openWindow(page: Page, hint: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(COLOURS_TITLE.toLowerCase())
  const row = page.locator(`.palette__row[data-command="${COLOURS_COMMAND}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await expect(row).toContainText(hint)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: WINDOW_TITLE })).toBeVisible()
}

test('a person says what two fills mean, the legend stands in one step of Undo, and the window opens with their words again', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&theme=light')
  const before = await steps(page)
  await openWindow(page, COLOURS_HINT.first)
  const window = page.getByRole('dialog', { name: WINDOW_TITLE })
  const fields = window.getByRole('textbox')
  await expect(fields.first()).toBeFocused()
  await expect(window.getByRole('button', { name: ADD })).toBeDisabled()
  await page.keyboard.type('We bake it')
  await page.keyboard.press('Tab')
  await page.keyboard.type('We buy it')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/window.png` })
  await page.keyboard.press('Enter')
  await expect(window).toBeHidden()
  await expect.poll(async () => (await said(page)).map((row) => row.words)).toEqual(['We bake it', 'We buy it'])
  expect(await steps(page)).toBe(before + 1)

  await openWindow(page, COLOURS_HINT.again)
  await expect(fields.nth(0)).toHaveValue('We bake it')
  await expect(fields.nth(1)).toHaveValue('We buy it')
  await fields.nth(1).fill('')
  await window.getByRole('button', { name: CHANGE }).click()
  await expect.poll(async () => (await said(page)).map((row) => row.words)).toEqual(['We bake it'])
  expect(await steps(page)).toBe(before + 2)
  expect(errors).toEqual([])
})
