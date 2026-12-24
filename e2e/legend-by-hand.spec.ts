import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { LEGEND_COMMAND, LEGEND_HINT, LEGEND_TITLE, legendAdded, NO_LINE_TO_LIST } from '../src/commands/defs/legendOfLinesWords.ts'
import { openApp } from './helpers.ts'

/**
 * “Add a legend of the lines” in the list of commands: the row lays a zone named Legend with a row for each kind
 * of line of the drawing, in one step of Undo, and selects it. Run again after a restyle it makes that legend
 * anew, and its second line says so before the press. On a drawing with no connector it is greyed with its reason.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where a run keeps the pictures of the row and of the stage, when it is asked for them. */
const SHOTS = process.env.LEGEND_BY_HAND_SHOTS

interface Item {
  id: string
  kind: string
  label: string
}

const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** The legend of the page: the zones named Legend, the texts of its rows and what is selected. */
const legend = (page: Page) =>
  page.evaluate(() => {
    const shapes = Object.values(window.__app.useDoc.getState().doc.nodes) as Item[]
    return {
      zones: shapes.filter((shape) => shape.kind === 'zone' && shape.label === 'Legend').map((shape) => shape.id),
      rows: shapes.filter((shape) => /^legend-\d+-text-\d+$/.test(shape.id)).length,
      selected: window.__app.useUI.getState().selection.nodeIds as string[],
    }
  })

/**
 * A drawing of this file's own in the place of the example: three sheds in a row, joined by so many ropes, each
 * rope in a style of its own. The sheds and the ropes are copies of a shape and of a connector of the example.
 */
const layYard = (page: Page, ropes: 0 | 3) =>
  page.evaluate((count) => {
    const store = window.__app.useDoc.getState()
    const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
    const shape = copy(Object.values(store.doc.nodes).find((one) => (one as { explodesTo?: string }).explodesTo === undefined)) as Record<string, unknown>
    const rope = copy(Object.values(store.doc.edges)[0]) as Record<string, unknown> & { source: { nodeId: string }; target: { nodeId: string }; style: Record<string, unknown> }
    const sheds = ['Smokery', 'Net loft', 'Slipway']
    const styles = [{ dash: 'solid', width: 2 }, { dash: 'dashed', width: 2 }, { dash: 'dotted', width: 4 }]
    store.apply((draft: { nodes: Record<string, unknown>; edges: Record<string, unknown> }) => {
      for (const id of Object.keys(draft.nodes)) delete draft.nodes[id]
      for (const id of Object.keys(draft.edges)) delete draft.edges[id]
      sheds.forEach((label, at) => (draft.nodes[`shed-${at}`] = { ...copy(shape), id: `shed-${at}`, kind: 'box', label, position: { x: 260 * at - 260, z: 0 } }))
      for (let at = 0; at < count; at++) {
        const made = copy(rope)
        draft.edges[`rope-${at}`] = { ...made, id: `rope-${at}`, label: '', source: { ...made.source, nodeId: `shed-${at}` }, target: { ...made.target, nodeId: `shed-${(at + 1) % 3}` }, style: { ...made.style, ...styles[at] } }
      }
    })
  }, ropes)

/** Opens the list of commands, types the title of the command whole and gives its row, which leads. */
async function leadingRow(page: Page): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(LEGEND_TITLE.toLowerCase())
  const row = page.locator(`.palette__row[data-command="${LEGEND_COMMAND}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}

test('the row lays a legend in one step of Undo, makes it anew after a restyle, and Undo takes each back', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&theme=light')
  await layYard(page, 3)
  const before = await steps(page)

  const first = await leadingRow(page)
  await expect(first).not.toHaveAttribute('aria-disabled', 'true')
  await expect(first).toContainText(LEGEND_HINT.first)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await legend(page)).rows).toBe(3)
  const laid = await legend(page)
  expect(laid.zones).toHaveLength(1)
  expect(laid.selected).toEqual(laid.zones)
  expect(await steps(page)).toBe(before + 1)
  await expect(page.getByText(legendAdded({ rows: 3, unlisted: 0 }))).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stage-legend.png` })

  // The dotted rope is restyled as the dashed one is: two kinds of line are left. It is a step of its own.
  await page.evaluate(() =>
    window.__app.useDoc.getState().apply((draft: { edges: Record<string, { style: unknown }> }) => {
      draft.edges['rope-2'].style = JSON.parse(JSON.stringify(draft.edges['rope-1'].style))
    }),
  )
  const again = await leadingRow(page)
  await expect(again).toContainText(LEGEND_HINT.again)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-again.png` })
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await legend(page)).rows).toBe(2)
  const anew = await legend(page)
  expect(anew.zones).toHaveLength(1)
  expect(anew.zones).not.toEqual(laid.zones)
  expect(await steps(page)).toBe(before + 3)

  // Undo takes back the legend made anew, then the restyle, then the first legend.
  const undo = () => page.evaluate(() => window.__app.useDoc.getState().undo())
  await undo()
  expect(await legend(page)).toMatchObject({ zones: laid.zones, rows: 3 })
  await undo()
  await undo()
  expect(await legend(page)).toMatchObject({ zones: [], rows: 0 })
  expect(await steps(page)).toBe(before)
  expect(errors).toEqual([])
})

test('the row is greyed and says why on a drawing with no connector, and a press files no step', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await layYard(page, 0)
  const before = await steps(page)

  const row = await leadingRow(page)
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row).toContainText(NO_LINE_TO_LIST.none)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  expect(await steps(page)).toBe(before)
  expect((await legend(page)).zones).toEqual([])
  expect(errors).toEqual([])
})
