import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { marksOfShapesThatOpen } from './openMarks.ts'

/**
 * The two other C4 examples of the bike share, as a person opens them from their cards: a container of “Where a
 * bike share runs” and one of “A bike share in layers” opens the diagram that it opens in “A bike share in three
 * levels”, one by a press on its mark and one by the key, and the path above the stage says where the person is.
 */

const DIALOG = '.ex-dialog'
const DEPLOYMENT = 'Where a bike share runs'
const IN_LAYERS = 'A bike share in layers'

/** The path above the stage, from the whole drawing to the diagram that is open. */
const path = (page: Page) => page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__trail button').allTextContents()
/** The shapes of the open diagram by the first line of their words, as they were drawn. */
const names = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label.split('\n')[0]))

/** The example of the tab C4 with this name, opened from its card and at rest. */
async function openCard(page: Page, name: string): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, name)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await viewAtRest(page)
  return errors
}

test('in “Where a bike share runs” the payments service wears the mark of a shape that opens; a press on the mark opens its four components, and the path above the stage names the way back', async ({ page }) => {
  const errors = await openCard(page, DEPLOYMENT)
  await expect.poll(async () => (await marksOfShapesThatOpen(page)).map((mark) => mark.on)).toContain('Payments')

  // The payments server round the service wears a mark that is named for the same shape: the service's own is the nearer one.
  const [service, marks] = [await shapeOnPage(page, 'n_payments'), await marksOfShapesThatOpen(page)]
  const far = (mark: { x: number; y: number }): number => Math.hypot(mark.x - service.x, mark.y - service.y)
  const onPayments = marks.filter((mark) => mark.on === 'Payments').reduce((best, one) => (far(one) < far(best) ? one : best))
  await page.mouse.click(onPayments.x, onPayments.y)
  await expect.poll(() => path(page)).toEqual([DEPLOYMENT, 'Components of Payments'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Charges', 'Refunds', 'Provider client', 'Receipts'])

  // Back by the path: the sheet of the machines again, where no path is shown.
  await page.locator('[data-testid="diagram-breadcrumb"]').getByRole('button', { name: DEPLOYMENT, exact: true }).click()
  await expect.poll(() => path(page)).toEqual([])
  expect(await names(page)).toContain('Payments server')

  expect(errors).toEqual([])
})

test('in “A bike share in layers” the rentals service of the middle layer wears the mark of a shape that opens; selected, the key opens its five components, and the path above the stage names the way back', async ({ page }) => {
  const errors = await openCard(page, IN_LAYERS)
  await expect.poll(async () => (await marksOfShapesThatOpen(page)).map((mark) => mark.on)).toContain('Rentals')

  // The container, not its copy in the service cluster: a press on it, then the key of “Open the diagram inside”.
  const at = await shapeOnPage(page, 'n_rentals')
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => path(page)).toEqual([IN_LAYERS, 'Components of Rentals'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Unlocking', 'Dock reports', 'Rides', 'Fares', 'Fleet'])

  // Back by the path: the three layers again, where no path is shown.
  await page.locator('[data-testid="diagram-breadcrumb"]').getByRole('button', { name: IN_LAYERS, exact: true }).click()
  await expect.poll(() => path(page)).toEqual([])
  expect(await names(page)).toContain('Rider')

  expect(errors).toEqual([])
})
