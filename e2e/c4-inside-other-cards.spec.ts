import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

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

/** The marks on the stage of a shape that opens: for each, the shape of the open diagram that it stands on (a node only holds shapes, so it is not asked), and where it is on the page. */
const marks = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const { camera, scene, gl } = bridge.root!
    const nodes = Object.values(useDoc.getState().doc.nodes as Record<string, { label: string; kind: string; position: { x: number; z: number } }>).filter((node) => node.kind !== 'zone')
    const rect = gl.domElement.getBoundingClientRect()
    camera.updateMatrixWorld()
    const found: Array<{ on: string; x: number; y: number }> = []
    scene.traverse((thing: { name: string; getWorldPosition: (target: unknown) => { x: number; z: number; project: (camera: unknown) => { x: number; y: number } } }) => {
      if (thing.name !== 'node-badge') return
      const at = thing.getWorldPosition(camera.position.clone())
      const nearest = nodes.reduce((best, node) => (Math.hypot(node.position.x - at.x, node.position.z - at.z) < Math.hypot(best.position.x - at.x, best.position.z - at.z) ? node : best))
      const seen = at.project(camera)
      found.push({ on: nearest.label.split('\n')[0], x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height })
    })
    return found
  })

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
  await expect.poll(async () => (await marks(page)).map((mark) => mark.on)).toContain('Payments')

  const onPayments = (await marks(page)).find((mark) => mark.on === 'Payments')!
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
  await expect.poll(async () => (await marks(page)).map((mark) => mark.on)).toContain('Rentals')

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
