import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { APPLY, RAW_TABLE, SHOWN_AS, START_AGAIN } from '../src/ui/sankeySheet/sankeyRawWords.ts'
import { openApp, settled } from './helpers.ts'

/**
 * The whole Sankey as one table of text, in the options of a bar, by real keys and a real clipboard. Held:
 * the switch “Raw table” stands in “Whole Sankey”; typing writes nothing and a line that does not read keeps
 * Apply dark; a table copied from a sheet (tagged cells beside a plain text that is no table) is pasted into
 * the field as rows and lays nothing on the drawing; the chord of Apply lays it in one step, and one Undo
 * takes it back. Every name and amount is made up.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const BUDGET = [
  ['Salary', 'Budget', '$80'],
  ['Other', 'Budget', '$20'],
  ['Budget', 'Rent', '$30'],
  ['Budget', 'Food', '$10'],
]
const PARCELS = [
  ['Orders', 'Packing', '120'],
  ['Returns', 'Packing', '14'],
  ['Packing', 'Vans', '90'],
  ['Packing', 'Bikes', '44'],
]

/** What the drawing holds: the names of its bars in their order by name, how many Sankeys its bands name, and how many steps Undo has. */
const held = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    const bars = new Set<string>()
    const named = new Set<string>()
    for (const edge of Object.values(doc.edges) as Array<{ sankey?: string; source: { nodeId: string }; target: { nodeId: string } }>) {
      if (edge.sankey === undefined) continue
      named.add(edge.sankey)
      bars.add(doc.nodes[edge.source.nodeId].label as string)
      bars.add(doc.nodes[edge.target.nodeId].label as string)
    }
    return { bars: [...bars].sort(), drawn: named.size, steps: past.length }
  })

/** The choice of the sheet that shows the whole Sankey (src/ui/sankeySheet/words.ts, whose imports a browser case cannot follow). */
const WHOLE = 'Whole Sankey'

/** Lays the budget by a paste on the drawing and opens the options of its bar Budget on the raw table of the whole Sankey. */
async function openRawTable(page: Page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((table) => navigator.clipboard.writeText(table), BUDGET.map((row) => row.join(TAB)).join('\n'))
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(async () => (await held(page)).drawn).toBe(1)
  await page.evaluate((options) => {
    const { useDoc, useUI, runCommand } = window.__app
    const bar = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Budget')!
    useUI.getState().select({ nodeIds: [bar.id], edgeIds: [] })
    runCommand(options)
  }, 'edit.options')
  await settled(page)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: WHOLE }).click()
  await dialog.getByRole('radio', { name: SHOWN_AS.raw }).click()
  return dialog
}

test('the whole Sankey as a raw table: typing writes nothing, a pasted table of a sheet becomes rows of the field, and Apply is one step of Undo', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const dialog = await openRawTable(page)
  const field = dialog.getByRole('textbox', { name: RAW_TABLE })
  const apply = dialog.getByRole('button', { name: APPLY })
  const line = dialog.getByRole('status').first()
  const before = await held(page)

  await expect(field).toHaveValue(['From, To, Amount', ...BUDGET.map((row) => row.join(', '))].join('\n'))
  await expect(apply).toBeDisabled()
  await expect(line).toHaveText('4 rows, the same as the Sankey.')

  // A line that does not read: said by its number, the field marked, Apply dark, nothing written.
  await field.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('\nBudget, Pets, lots')
  await expect(line).toHaveText('Line 6 does not read: no amount. A row is a from, a to and an amount, like Rent, Bills, 40.')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await page.keyboard.press('ControlOrMeta+Enter')
  expect(await held(page)).toEqual(before)
  await dialog.getByRole('button', { name: START_AGAIN }).click()
  await expect(line).toHaveText('4 rows, the same as the Sankey.')

  // The cells of a sheet on the clipboard, tagged, beside a plain text that is no table: pasted over the whole text.
  await page.evaluate(async (rows) => {
    const tagged = `<table>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>`
    const flavour = (kind: string, text: string) => new Blob([text], { type: kind })
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': flavour('text/plain', rows.flat().join(' ')), 'text/html': flavour('text/html', tagged) })])
  }, PARCELS)
  await field.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(field).toHaveValue(['From, To, Amount', ...PARCELS.map((row) => row.join(', '))].join('\n'))
  expect(await held(page)).toEqual(before)
  await expect(apply).toBeEnabled()

  // The chord of Apply: the Sankey holds the rows of the table alone, in one step.
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(async () => (await held(page)).bars).toEqual(['Bikes', 'Orders', 'Packing', 'Returns', 'Vans'])
  expect(await held(page)).toMatchObject({ drawn: 1, steps: before.steps + 1 })
  await expect(apply).toBeDisabled()

  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await held(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a Sankey with a locked bar takes no typed table: Apply says to unlock the bar and changes nothing', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const dialog = await openRawTable(page)
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const rent = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Rent')!
    useDoc.getState().updateNode(rent.id, { locked: true })
  })
  const before = await held(page)
  await dialog.getByRole('textbox', { name: RAW_TABLE }).fill(['From, To, Amount', 'Salary, Budget, $95', ...BUDGET.slice(1).map((row) => row.join(', '))].join('\n'))
  await dialog.getByRole('button', { name: APPLY }).click()
  await expect(dialog.getByRole('status').first()).toHaveText('This Sankey has a locked bar. Unlock it to apply this table.')
  expect(await held(page)).toEqual(before)
  if (process.env.LOOK_OUT) await page.screenshot({ path: `${process.env.LOOK_OUT}/sheet-locked-bar.png` })
  expect(errors).toEqual([])
})
