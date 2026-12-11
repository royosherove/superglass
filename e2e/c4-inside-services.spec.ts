import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * The example "A bike share in three levels", as a person opens it from its card: among the containers the
 * gateway and the payments service wear the badge of a shape that opens, each opens its components, and the path
 * above the stage says where the person is.
 */

const DIALOG = '.ex-dialog'
const EXAMPLE = 'A bike share in three levels'
const CONTAINERS = 'Containers of the bike share'

/** The path above the stage, from the whole drawing to the diagram that is open. */
const path = (page: Page) => page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__trail button').allTextContents()
/** The shapes of the open diagram by the first line of their words, as they were drawn. */
const names = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label.split('\n')[0]))

/** The badges on the stage: for each, the shape of the open diagram that it stands on, and where it is on the page. */
const badges = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const { camera, scene, gl } = bridge.root!
    const nodes = Object.values(useDoc.getState().doc.nodes as Record<string, { label: string; position: { x: number; z: number } }>)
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

/** The id of a shape of the open diagram, by the first line of its words. */
const idOf = (page: Page, name: string) =>
  page.evaluate((called) => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; label: string }>).find((node) => node.label.split('\n')[0] === called)!.id, name)

/** Opens the diagram inside a shape as the keyboard does: a press on the shape, then the key of “Open the diagram inside”. */
async function openByKey(page: Page, name: string): Promise<void> {
  const at = await shapeOnPage(page, await idOf(page, name))
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ControlOrMeta+Enter')
  await viewAtRest(page)
}

test('in “A bike share in three levels” the gateway and the payments service wear the badge of a shape that opens, each opens its four components, and the path above the stage names the way back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, EXAMPLE)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await viewAtRest(page)

  await openByKey(page, 'Bike share')
  await expect.poll(() => path(page)).toEqual([EXAMPLE, CONTAINERS])
  // Every container opens on this sheet, and each says so by its badge.
  await expect
    .poll(async () => (await badges(page)).map((badge) => badge.on).sort())
    .toEqual(['Dock', 'Dock events', 'Gateway', 'Payments', 'Rentals', 'Rentals database', "Rider's app", 'Workshop page'])

  // The gateway by a press on its badge.
  const onGateway = (await badges(page)).find((badge) => badge.on === 'Gateway')!
  await page.mouse.click(onGateway.x, onGateway.y)
  await expect.poll(() => path(page)).toEqual([EXAMPLE, CONTAINERS, 'Components of the gateway'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Authentication', 'Rate limiter', 'Router', 'Report writer'])
  // A component opens nothing more: no badge stands inside.
  expect(await badges(page)).toEqual([])

  // Back to the containers by the path, then the payments service by the keyboard.
  await page.locator('[data-testid="diagram-breadcrumb"]').getByRole('button', { name: CONTAINERS, exact: true }).click()
  await expect.poll(() => path(page)).toEqual([EXAMPLE, CONTAINERS])
  await viewAtRest(page)
  await openByKey(page, 'Payments')
  await expect.poll(() => path(page)).toEqual([EXAMPLE, CONTAINERS, 'Components of Payments'])
  expect(await names(page)).toEqual(['Charges', 'Refunds', 'Provider client', 'Receipts'])
  expect(await badges(page)).toEqual([])

  expect(errors).toEqual([])
})
