import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * In the C4 model of the bike share the two systems that others build open what the bike share uses of them:
 * each wears the sign of a shape that opens, and the path above the stage says where a person is.
 */

const DIALOG = '.ex-dialog'
const EXAMPLE = 'A bike share in three levels'

const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)
/** The path above the stage, from the whole drawing to the diagram that is open. */
const path = (page: Page) => page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__trail button').allTextContents()
/** The shapes on the stage by the first line of their names, as they were drawn: the id of each and the diagram it opens, if any. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string; explodesTo?: string }>
    return Object.fromEntries(nodes.map((node) => [node.label.split('\n')[0], { id: node.id, opens: node.explodesTo ?? null }]))
  })

/** The signs of a shape that opens on the stage: for each, the shape that it stands on, and where it is on the page. */
const signs = (page: Page) =>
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

test('in “A bike share in three levels” the payment provider and the map service each wear the sign of a shape that opens; a press on the sign of the payment provider opens what the bike share uses of it, and Ctrl or Cmd with Enter on the map service the same, each two steps deep in the path above the stage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, EXAMPLE)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(EXAMPLE)
  await viewAtRest(page)

  // On the system context the two systems of others are among the shapes that wear the sign.
  const context = await onStage(page)
  expect([context['Payment provider'].opens, context['Map service'].opens]).toEqual(['g_x_payments', 'g_x_maps'])
  await expect.poll(async () => (await signs(page)).map((sign) => sign.on)).toEqual(expect.arrayContaining(['Payment provider', 'Map service']))

  // A press on the sign of the payment provider.
  const sign = (await signs(page)).find((one) => one.on === 'Payment provider')!
  await page.mouse.click(sign.x, sign.y)
  await expect.poll(() => openDiagram(page)).toBe('g_x_payments')
  await viewAtRest(page)
  expect(await path(page)).toEqual([EXAMPLE, 'The payment provider, seen from outside'])
  const provider = await onStage(page)
  expect(Object.keys(provider)).toEqual(['Payment provider', 'Card form', 'Charges', 'Refunds', 'Callbacks', "Rider's app", 'Payments'])
  // A box of this diagram opens no further: none wears the sign.
  expect(Object.values(provider).map((shape) => shape.opens)).toEqual(Array.from({ length: 7 }, () => null))
  expect(await signs(page)).toEqual([])

  // Back to the system context by the path, then the map service by the key of the command that opens the diagram inside.
  await page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__trail button', { hasText: EXAMPLE }).click()
  await expect.poll(() => openDiagram(page)).toBe(null)
  await viewAtRest(page)
  const maps = await shapeOnPage(page, context['Map service'].id)
  await page.mouse.click(maps.x, maps.y)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => openDiagram(page)).toBe('g_x_maps')
  await viewAtRest(page)
  expect(await path(page)).toEqual([EXAMPLE, 'The map service, seen from outside'])
  const service = await onStage(page)
  expect(Object.keys(service)).toEqual(['Map service', 'Map tiles', 'Place search', 'Walking routes', "Rider's app"])
  expect(Object.values(service).map((shape) => shape.opens)).toEqual(Array.from({ length: 5 }, () => null))
  expect(await signs(page)).toEqual([])
  expect(errors).toEqual([])
})
