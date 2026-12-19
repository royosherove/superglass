import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A table pasted by the key of the page while a Sankey is picked is laid onto that Sankey: its amounts change,
 * what is new is added, one sentence says it and one Undo takes it back. The table comes by either flavour of
 * the clipboard of the browser: the plain text, or the table of a page where the plain text is none. A table of
 * which a line does not read changes nothing and names the line, and a table that names no bar of the picked
 * Sankey makes a second one, and a Sankey with a locked bar takes no table. Copied bars with the bands between
 * them paste as a second Sankey and duplicate as a third, drawn as meshes of their own, and the first stays as
 * it was.
 */

test.use({ viewport: { width: 1280, height: 720 } })

type Row = readonly [string, string, number | string]
const TAB = String.fromCodePoint(0x09)
const LESS = String.fromCodePoint(0x3c)
const BUDGET: readonly Row[] = [
  ['Salary', 'Budget', 80],
  ['Other', 'Budget', 20],
  ['Budget', 'Rent', 30],
  ['Budget', 'Food', 10],
  ['Budget', 'Travel', 15],
  ['Budget', 'Savings', 25],
  ['Budget', 'Fun', 15],
  ['Budget', 'Spending', 5],
]
/** Three amounts of the budget changed and one pair that it does not hold. */
const CHANGES: readonly Row[] = [
  ['Salary', 'Budget', 90],
  ['Other', 'Budget', 25],
  ['Budget', 'Rent', 35],
  ['Budget', 'Pets', 5],
]
const CHANGED: readonly Row[] = [...CHANGES.slice(0, 3), ...BUDGET.slice(3), CHANGES[3]]
const tableOf = (rows: readonly Row[]): string => rows.map((row) => row.join(TAB)).join('\n')
const tag = (name: string, words: string, said = ''): string => `${LESS}${name}${said}>${words}${LESS}/${name}>`
const tableInTags = (rows: readonly Row[]): string => tag('table', rows.map((row) => tag('tr', row.map((cell) => tag('td', String(cell))).join(''))).join(''))
const bandsSaid = (sankey: string, rows: readonly Row[]): string[] => rows.map(([from, to, value]) => `${sankey} ${from} > ${to} ${value}`)

/** A text put on the clipboard of the browser, with the tagged flavour beside it where one is given, and pasted by its key. */
async function paste(page: Page, text: string, tagged: string | null = null): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(
    ([plain, html]) =>
      html === null
        ? navigator.clipboard.writeText(plain)
        : navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([plain], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]),
    [text, tagged] as const,
  )
  await page.keyboard.press('ControlOrMeta+v')
}

/** The bands of the drawing, each as its Sankey, its two bars and its amount; the meshes that draw bands; and whether an element of a pasted page stands in this page. */
const standing = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { nodes, edges } = useDoc.getState().doc as { nodes: Record<string, { label: string }>; edges: Record<string, { sankey?: string; value?: number; source: { nodeId: string }; target: { nodeId: string } }> }
    const scene = bridge.store!.getState().scene
    return {
      bands: Object.values(edges).flatMap((edge) => (edge.sankey === undefined ? [] : [`${edge.sankey} ${nodes[edge.source.nodeId].label} > ${nodes[edge.target.nodeId].label} ${edge.value}`])),
      drawn: [...new Set((scene.getObjectByName('sankeys')?.children ?? []).flatMap((mesh: { name: string }) => (mesh.name.startsWith('sankey-bands:') ? [mesh.name.split(':')[1]] : [])))].sort(),
      ofAPage: document.querySelector('#pasted-mark') !== null,
    }
  })

/** The id of the bar of this name. */
const barNamed = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; label: string }>).find((node) => node.label === label)!.id, name)

/** A new page with the budget pasted as a Sankey, which the paste leaves picked. */
async function withTheBudget(page: Page): Promise<void> {
  await openApp(page, 'sample=tiny&mode=2d')
  await paste(page, tableOf(BUDGET))
  await expect(page.getByText('Made a Sankey from 8 rows.')).toBeVisible()
}

test('a table pasted while a Sankey is picked changes its amounts and adds what is new: one sentence, and one Undo takes it back', async ({ page }) => {
  await withTheBudget(page)
  await paste(page, tableOf(CHANGES))
  await expect(page.getByText('Changed 3 amounts and added 1 band and 1 bar.')).toBeVisible()
  await expect.poll(() => standing(page)).toMatchObject({ bands: bandsSaid('sk1', CHANGED), drawn: ['sk1'] })

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => standing(page)).toMatchObject({ bands: bandsSaid('sk1', BUDGET), drawn: ['sk1'] })
})

test('the table of a page, where the plain text of the clipboard is no table, is laid onto the picked Sankey, and nothing of the page that was copied stands in this page', async ({ page }) => {
  await withTheBudget(page)
  await paste(page, 'June', tag('p', 'June', ' id="pasted-mark"') + tableInTags(CHANGES))
  await expect(page.getByText('Changed 3 amounts and added 1 band and 1 bar.')).toBeVisible()
  await expect.poll(() => standing(page)).toEqual({ bands: bandsSaid('sk1', CHANGED), drawn: ['sk1'], ofAPage: false })
})

test('a table of which a line does not read changes nothing of the picked Sankey and names the line', async ({ page }) => {
  await withTheBudget(page)
  await paste(page, tableOf([CHANGES[0], ['Budget', 'Rent', 'much'], CHANGES[3]]))
  await expect(page.getByText('Line 2 does not read: no amount. Nothing of the Sankey was changed.')).toBeVisible()
  expect(await standing(page)).toMatchObject({ bands: bandsSaid('sk1', BUDGET) })
})

test('a table of other names pasted while a Sankey is picked makes a second Sankey, and the first stays as it was', async ({ page }) => {
  await withTheBudget(page)
  const other: readonly Row[] = [
    ['Wind', 'Grid', 40],
    ['Sun', 'Grid', 25],
    ['Grid', 'Homes', 65],
  ]
  await paste(page, tableOf(other))
  await expect(page.getByText('Made a Sankey from 3 rows.')).toBeVisible()
  await expect.poll(() => standing(page)).toMatchObject({ bands: [...bandsSaid('sk1', BUDGET), ...bandsSaid('sk2', other)], drawn: ['sk1', 'sk2'] })
})

test('copied bars with the bands between them paste as a second Sankey and duplicate as a third, and the first stays as it was', async ({ page }) => {
  await withTheBudget(page)
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(() => standing(page)).toMatchObject({ bands: [...bandsSaid('sk1', BUDGET), ...bandsSaid('sk2', BUDGET)], drawn: ['sk1', 'sk2'] })

  await page.keyboard.press('ControlOrMeta+d')
  await expect.poll(() => standing(page)).toMatchObject({ bands: ['sk1', 'sk2', 'sk3'].flatMap((sankey) => bandsSaid(sankey, BUDGET)), drawn: ['sk1', 'sk2', 'sk3'] })
})

test('a table pasted onto a Sankey with a locked bar changes nothing, and one sentence says to unlock it', async ({ page }) => {
  await withTheBudget(page)
  const rent = await barNamed(page, 'Rent')
  await page.evaluate((id) => window.__app.useDoc.getState().updateNode(id, { locked: true }), rent)
  await paste(page, tableOf(CHANGES))
  await expect(page.getByText('This Sankey has a locked bar. Unlock it to paste a table onto it.')).toBeVisible()
  expect(await standing(page)).toMatchObject({ bands: bandsSaid('sk1', BUDGET), drawn: ['sk1'] })
})

test('while presenting a paste lays nothing: the key is kept off the drawing, and the Paste command says one sentence', async ({ page }) => {
  await withTheBudget(page)
  const before = await standing(page)
  await page.evaluate(() => window.__app.useUI.setState({ presenting: true }))
  await paste(page, tableOf([['Ore', 'Mill', 3], ['Mill', 'Shop', 2]]))
  await page.evaluate((command) => window.__app.runCommand(command), 'edit.paste')
  await expect.poll(() => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))).toContain('Nothing is pasted while presenting.')
  expect(await standing(page)).toEqual(before)
})
