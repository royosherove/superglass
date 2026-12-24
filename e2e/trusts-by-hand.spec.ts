import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/**
 * A person says by hand that the shape at the start of a connector trusts the shape at its end, and takes it
 * back: the row of the connector's look with its switch, in the right bar and in the dialog of the connector's
 * options, and the line of the connector's card that names the two shapes. On a drawing of its own: two shapes
 * and one connector.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const LINE = 'e_ab'
const ROW = 'Trusts'
const READS = 'Its start trusts its end.'

/** Two shapes side by side on one row and the one connector between them, which runs straight. */
async function nightFerry(page: Page): Promise<void> {
  await page.evaluate((line) => {
    const { useDoc, bridge } = window.__app
    const { doc } = useDoc.getState()
    const made: Record<string, { label: string; x: number }> = { n_a: { label: 'Harbour office', x: 0 }, n_b: { label: 'Ferry crew', x: 480 } }
    const nodes = Object.fromEntries(Object.entries(made).map(([id, { label, x }]) => [id, { ...doc.nodes[id], label, position: { x, z: 0 } }]))
    useDoc.getState().setDocument({ ...doc, name: 'Night ferry', nodes, edges: { [line]: doc.edges[line] } })
    bridge.camera!.fit('all', { animate: false })
  }, LINE)
}

const select = (page: Page, edgeIds: string[]) => page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ids }), edgeIds)
const means = (page: Page, id = LINE) => page.evaluate((edgeId) => (window.__app.useDoc.getState().doc.edges[edgeId] as { means?: string }).means ?? null, id)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const bar = (page: Page): Locator => page.getByTestId('inspector')
/** The row of a view, its switch as the page names it, and the place a pointer presses. */
const row = (view: Locator): Locator => view.locator('[data-part~="line"] .k-field').filter({ has: view.page().locator('.k-field__label', { hasText: new RegExp(`^${ROW}$`) }) })
const toggle = (view: Locator): Locator => view.getByRole('switch', { name: ROW, exact: true })
const press = (view: Locator) => row(view).locator('.k-switch__track').click()
const hint = (view: Locator): Locator => row(view).locator('.k-field__hint')

test('the switch of the row in the right bar lays the word and Undo takes it back; Space and Enter do what a press does; over a mixed selection it keeps its name', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&app=basic')
  await nightFerry(page)
  await select(page, [LINE])
  await expect(row(bar(page))).toHaveCount(1)
  await expect(toggle(bar(page))).not.toBeChecked()
  await expect(hint(bar(page))).toHaveCount(0)
  const steps = await undoSteps(page)

  await press(bar(page))
  await expect(toggle(bar(page))).toBeChecked()
  await expect(hint(bar(page))).toHaveText(READS)
  expect([await means(page), await undoSteps(page)]).toEqual(['trusts', steps + 1])

  await page.evaluate(() => window.__app.useDoc.getState().undo())
  await expect(toggle(bar(page))).not.toBeChecked()
  await expect(hint(bar(page))).toHaveCount(0)
  expect(await means(page)).toBeNull()

  await toggle(bar(page)).focus()
  await page.keyboard.press('Space')
  await expect(toggle(bar(page))).toBeChecked()
  expect(await means(page)).toBe('trusts')
  await page.keyboard.press('Enter')
  await expect(toggle(bar(page))).not.toBeChecked()
  expect(await means(page)).toBeNull()

  // A second connector that says the word beside the first that does not: the switch is the row's by its name still.
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    store.addEdge({ id: 'back', source: 'n_b', target: 'n_a' })
    store.apply((draft: { edges: Record<string, { means?: string }> }) => void (draft.edges.back.means = 'trusts'))
  })
  expect([await means(page), await means(page, 'back')]).toEqual([null, 'trusts'])
  await select(page, [LINE, 'back'])
  await expect(toggle(bar(page))).not.toBeChecked()
  await expect(toggle(bar(page))).toHaveAccessibleDescription('Mixed')
  await press(bar(page))
  expect([await means(page), await means(page, 'back')]).toEqual(['trusts', 'trusts'])
  expect(errors).toEqual([])
})

test('the dialog of a connector’s options shows the same row under Look, and its switch lays the word', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&app=basic')
  await nightFerry(page)
  await select(page, [LINE])
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByTestId('shape-options')).toBeVisible()
  await dialog.getByRole('tab', { name: 'Look' }).click()
  const labels = (view: Locator) => view.locator('[data-part~="line"] .k-field__label').allTextContents()
  expect(await labels(dialog)).toEqual(await labels(bar(page)))
  const names = await labels(dialog)
  expect(names.slice(names.indexOf('Dashes'), names.indexOf('Dashes') + 2)).toEqual(['Dashes', ROW])

  await press(dialog)
  await expect(toggle(dialog)).toBeChecked()
  await expect(hint(dialog)).toHaveText(READS)
  expect(await means(page)).toBe('trusts')
  expect(errors).toEqual([])
})

test('in AI factory the row adds that nothing travels in a run, and the card of the connector names who trusts whom', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await nightFerry(page)
  await select(page, [LINE])
  // In AI factory the look of a connector is a fold of the right bar that opens shut.
  await bar(page).getByRole('region', { name: 'Look' }).getByRole('button', { name: 'Look', exact: true }).click()
  await press(bar(page))
  await expect(hint(bar(page))).toHaveText(`${READS} In a run nothing travels along it.`)

  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const [from, to] = [await shapeOnPage(page, 'n_a'), await shapeOnPage(page, 'n_b')]
  await page.mouse.move(from.x, from.y + 160)
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 8 })
  await expect.poll(() => ui(page, 'hoveredEdgeId')).toBe(LINE)
  const says = page.locator('.whatis .line-says > .whatis__sentence')
  await expect(says.first()).toHaveAttribute('data-line', 'means')
  await expect(says.first()).toHaveText('Harbour office trusts Ferry crew.')
  expect(errors).toEqual([])
})
