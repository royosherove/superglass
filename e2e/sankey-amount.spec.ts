import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NO_AMOUNT } from '../src/commands/defs/sankeyWords.ts'
import { openApp, settled, viewAtRest } from './helpers.ts'

/**
 * The amount of a band of a Sankey typed in place. The case pastes the budget as a table by the key of the page
 * (eight amounts in dollars, nine bars in three columns), tilted on a staircase and flat. Held in both: Enter on the picked band opens a field
 * on the plate that says its amount, the number whole selected and the dollar sign beside it; a number typed
 * and Enter change the amount and the bars follow, and one Undo takes both back; two clicks on the band open
 * the field too; a text that is no amount stays in the field with the reason under it, and Escape changes nothing.
 * The right-click menu of a band has the row “Amount” directly above “Edit label”: it opens the same field, and
 * what is typed there is the same one step of Undo.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const BUDGET = [
  ['Salary', 'Budget', '$80'],
  ['Other', 'Budget', '$20'],
  ['Budget', 'Rent', '$30'],
  ['Budget', 'Food', '$10'],
  ['Budget', 'Travel', '$15'],
  ['Budget', 'Savings', '$25'],
  ['Budget', 'Fun', '$15'],
  ['Budget', 'Spending', '$5'],
]

/**
 * Pastes the budget by the key of the page, lets each column stand `fall` lower than the one before it, and
 * fits the view to the drawing.
 * @returns the id of the band from Salary to Budget
 */
async function layBudget(page: Page, fall: number): Promise<string> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((table) => navigator.clipboard.writeText(table), BUDGET.map((row) => row.join(TAB)).join('\n'))
  await page.keyboard.press('ControlOrMeta+v')
  const band = () =>
    page.evaluate(() => {
      const { nodes, edges } = window.__app.useDoc.getState().doc
      const named = (id: string) => nodes[id]?.label as string | undefined
      return (Object.values(edges) as Array<{ id: string; source: { nodeId: string }; target: { nodeId: string } }>).find((edge) => named(edge.source.nodeId) === 'Salary' && named(edge.target.nodeId) === 'Budget')?.id ?? null
    })
  await expect.poll(band).not.toBeNull()
  const id = (await band())!
  await page.evaluate(
    ({ id, fall }) => {
      const { useDoc, bridge } = window.__app
      useDoc.getState().setSankeyLook([useDoc.getState().doc.edges[id].sankey], { fall })
      bridge.camera?.fit('all', { animate: false })
    },
    { id, fall },
  )
  await viewAtRest(page)
  await settled(page)
  return id
}

/** The plate with the amount of a picked band: where its middle is on the page, and whether it is drawn. */
const plateOf = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { root, store } = window.__app.bridge
    const plate = store!.getState().scene.getObjectByName(`sankey-amount:${id}`)
    if (!plate) return null
    const camera = root!.camera
    camera.updateMatrixWorld()
    const rect = root!.gl.domElement.getBoundingClientRect()
    const at = plate.getWorldPosition(camera.position.clone()).project(camera)
    return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height, drawn: plate.parent!.visible }
  }, id)

/** What the drawing holds of a band and of the bar it leaves: the amount, and how long the bar is across the flow. */
const held = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { edges, nodes } = window.__app.useDoc.getState().doc
    return { amount: edges[id].value as number, bar: nodes[edges[id].source.nodeId].size.depth as number }
  }, id)

async function pick(page: Page, edgeIds: string[]): Promise<void> {
  await page.evaluate((edgeIds) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds }), edgeIds)
  await settled(page)
}

for (const [view, mode, fall] of [
  ['on a staircase in the tilted view', '3d', 70],
  ['in the flat view', '2d', 0],
] as const) {
  test(`Enter or two clicks on a band ${view} open its amount on its plate, and a number typed there lays the Sankey anew`, async ({ page }) => {
    const errors = await openApp(page, `app=basic&sample=tiny&mode=${mode}`)
    const SALARY = await layBudget(page, fall)
    const field = page.getByTestId('label-editor')
    const input = field.getByRole('textbox', { name: 'Amount' })
    const before = await held(page, SALARY)
    expect(before.amount).toBe(80)

    // Enter on the picked band: the field stands where the plate stood, with the number selected and the unit beside it.
    await pick(page, [SALARY])
    const plate = (await plateOf(page, SALARY))!
    expect(plate.drawn).toBe(true)
    await page.keyboard.press('Enter')
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('80')
    expect(await input.evaluate((area: HTMLTextAreaElement) => [area.selectionStart, area.selectionEnd])).toEqual([0, 2])
    await expect(field.locator('.so-editor__unit')).toHaveText('$')
    await settled(page)
    const box = (await field.boundingBox())!
    expect(Math.abs(box.x + box.width / 2 - plate.x)).toBeLessThanOrEqual(4)
    expect(Math.abs(box.y + box.height / 2 - plate.y)).toBeLessThanOrEqual(4)
    expect((await plateOf(page, SALARY))!.drawn).toBe(false)

    // A number typed over it, and Enter: the amount is written, the bar it leaves is shorter, and the plate is back.
    await page.keyboard.type('40')
    await page.keyboard.press('Enter')
    await expect(field).toHaveCount(0)
    const after = await held(page, SALARY)
    expect(after.amount).toBe(40)
    expect(after.bar).not.toBe(before.bar)
    await settled(page)
    expect((await plateOf(page, SALARY))!.drawn).toBe(true)

    // One Undo takes the amount and the places back.
    await page.keyboard.press('ControlOrMeta+z')
    expect(await held(page, SALARY)).toEqual(before)

    // Two clicks on the band open the field too. What is no amount stays in the field with the reason under it.
    await pick(page, [SALARY])
    const spot = (await plateOf(page, SALARY))!
    await pick(page, [])
    await page.mouse.dblclick(spot.x, spot.y)
    await expect(input).toBeFocused()
    await page.keyboard.type('a lot')
    await page.keyboard.press('Enter')
    await expect(field.getByRole('alert')).toHaveText(NO_AMOUNT)
    await expect(input).toBeFocused()

    // Escape closes the field and changes nothing.
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    expect(await held(page, SALARY)).toEqual(before)
    expect(errors).toEqual([])
  })
}

test('the row “Amount” in the right-click menu of a band opens its amount on its plate, and one Undo takes back what was typed', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const SALARY = await layBudget(page, 0)
  const field = page.getByTestId('label-editor')
  const input = field.getByRole('textbox', { name: 'Amount' })
  const before = await held(page, SALARY)
  await pick(page, [SALARY])
  const spot = (await plateOf(page, SALARY))!
  await pick(page, [])

  // A right click on the band picks it: the row stands directly above “Edit label”.
  await page.mouse.click(spot.x, spot.y, { button: 'right' })
  const menu = page.getByRole('menu').first()
  await menu.waitFor()
  const rows = (await menu.getByRole('menuitem').allInnerTexts()).map((row) => row.split('\n')[0].trim())
  expect(rows.slice(rows.indexOf('Amount'), rows.indexOf('Amount') + 2)).toEqual(['Amount', 'Edit label'])

  // The row opens the field that Enter opens: the number whole selected, so that typing replaces it.
  await menu.getByRole('menuitem', { name: /^Amount/ }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('80')
  expect(await input.evaluate((area: HTMLTextAreaElement) => [area.selectionStart, area.selectionEnd])).toEqual([0, 2])
  await page.keyboard.type('40')
  await page.keyboard.press('Enter')
  await expect(field).toHaveCount(0)
  expect((await held(page, SALARY)).amount).toBe(40)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await held(page, SALARY)).toEqual(before)
  expect(errors).toEqual([])
})
