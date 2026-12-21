import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { marksOfShapesThatOpen } from './openMarks.ts'

/**
 * “A bike share in layers”, as a person opens it from its card: the two people and the two systems of others on
 * its top layer open the diagram that each opens in “A bike share in three levels”, one by a press on its mark
 * and one by the key, and the path above the stage leads back to the three layers. The machines of its bottom
 * layer and the load balancer open the diagram that each opens in “Where a bike share runs”.
 */

const DIALOG = '.ex-dialog'
const IN_LAYERS = 'A bike share in layers'
/** The shapes of the top layer that open a diagram, by their ids. */
const AROUND = ['n_rider', 'n_mechanic', 'n_payment_provider', 'n_maps']
/** The machines of the bottom layer, which are zones that open a diagram: by their ids. */
const MACHINES = ['n_phone', 'n_street', 'n_laptop', 'n_region', 'n_cluster', 'n_database_server', 'n_payments_server']

/** The path above the stage, from the whole drawing to the diagram that is open. */
const path = (page: Page) => page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__trail button').allTextContents()
/** The shapes of the open diagram by the first line of their words, as they were drawn. */
const names = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label.split('\n')[0]))

/** The marks of the shapes that open, read once their count has stood still for a while. */
async function marksAtRest(page: Page) {
  let before = -1
  await expect
    .poll(async () => {
      const now = (await marksOfShapesThatOpen(page)).length
      const still = now === before
      before = now
      return still && now > 0
    })
    .toBe(true)
  return marksOfShapesThatOpen(page)
}

/**
 * Where the middle of a shape that wears a mark is on the page, at the height of its mark: a shape of an upper
 * layer stands over the ground, so its place on the plan is not where it is seen.
 */
const shapeUnderItsMark = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const { camera, scene, gl } = bridge.root!
    const { x, z } = (useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }).position
    camera.updateMatrixWorld()
    let height = 0
    let nearest = Infinity
    scene.traverse((thing: { name: string; getWorldPosition: (target: unknown) => { x: number; y: number; z: number } }) => {
      if (thing.name !== 'node-badge') return
      const at = thing.getWorldPosition(camera.position.clone())
      const far = Math.hypot(at.x - x, at.z - z)
      if (far < nearest) [nearest, height] = [far, at.y]
    })
    const rect = gl.domElement.getBoundingClientRect()
    const seen = camera.position.clone().set(x, height, z).project(camera)
    return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
  }, id)

/**
 * The mark that a machine wears, which is a zone: where it is on the page, at its own height, and whether it
 * stands in the north-east quarter of its zone on the plan. Null where the zone wears no mark.
 */
const markOfMachine = (page: Page, id: string) =>
  page.evaluate((zoneId) => {
    const { useDoc, bridge } = window.__app
    const { camera, scene, gl } = bridge.root!
    const { position, size } = useDoc.getState().doc.nodes[zoneId] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    const mark = scene.getObjectByName(`node:${zoneId}`)?.getObjectByName('node-badge')
    if (!mark) return null
    camera.updateMatrixWorld()
    const at = mark.getWorldPosition(camera.position.clone())
    const inQuarter = at.x > position.x && at.x < position.x + size.width / 2 && at.z < position.z && at.z > position.z - size.depth / 2
    const rect = gl.domElement.getBoundingClientRect()
    const seen = at.project(camera)
    return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height, inQuarter }
  }, id)

/** The example opened from its card on the tab C4, in the 3D view on its saved view of the whole, at rest. */
async function openCard(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, IN_LAYERS)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await viewAtRest(page)
  return errors
}

test('in “A bike share in layers” the Rider, the Mechanic, the Payment provider and the Map service each wear the mark of a shape that opens; a press on the mark of the Rider opens “A rider takes a bike”, and the path above the stage names the way back', async ({ page }) => {
  const errors = await openCard(page)

  // Twenty marks: the eight containers of the middle layer, the four shapes of the top layer, and on the bottom layer the seven machines and the load balancer.
  const marks = await marksAtRest(page)
  expect(marks).toHaveLength(20)
  expect(marks.map((mark) => mark.id)).toEqual(expect.arrayContaining(AROUND))

  const onRider = marks.find((mark) => mark.id === 'n_rider')!
  await page.mouse.click(onRider.x, onRider.y)
  await expect.poll(() => path(page)).toEqual([IN_LAYERS, 'A rider takes a bike'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Rider', "Rider's app", 'Gateway', 'Rentals', 'Dock'])

  // Back by the path: the three layers again with their 28 shapes, where no path is shown.
  await page.locator('[data-testid="diagram-breadcrumb"]').getByRole('button', { name: IN_LAYERS, exact: true }).click()
  await expect.poll(() => path(page)).toEqual([])
  expect(await names(page)).toHaveLength(28)

  expect(errors).toEqual([])
})

test('the Payment provider, selected, opens “The payment provider, seen from outside” by the key, with its seven shapes', async ({ page }) => {
  const errors = await openCard(page)
  await marksAtRest(page)

  const at = await shapeUnderItsMark(page, 'n_payment_provider')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual(['n_payment_provider'])
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => path(page)).toEqual([IN_LAYERS, 'The payment provider, seen from outside'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Payment provider', 'Card form', 'Charges', 'Refunds', 'Callbacks', "Rider's app", 'Payments'])

  expect(errors).toEqual([])
})

test('in “A bike share in layers” the seven machines of the bottom layer and the load balancer each wear the mark of a shape that opens; a press on the mark of the service cluster opens “Inside the service cluster”, and the path above the stage names the way back', async ({ page }) => {
  const errors = await openCard(page)
  const marks = await marksAtRest(page)
  expect(marks.map((mark) => mark.id)).toContain('n_balancer')

  // Each machine wears a mark of its own, in the north-east quarter of its zone.
  const onMachines = await Promise.all(MACHINES.map((id) => markOfMachine(page, id)))
  expect(onMachines.map((mark) => mark?.inQuarter)).toEqual(MACHINES.map(() => true))

  const onCluster = onMachines[MACHINES.indexOf('n_cluster')]!
  await page.mouse.click(onCluster.x, onCluster.y)
  await expect.poll(() => path(page)).toEqual([IN_LAYERS, 'Inside the service cluster'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Ingress', 'Gateway pods', 'Gateway', 'Queue pod', 'Dock events', 'Rentals pods', 'Rentals'])

  // Back by the path: the three layers again with their 28 shapes, where no path is shown.
  await page.locator('[data-testid="diagram-breadcrumb"]').getByRole('button', { name: IN_LAYERS, exact: true }).click()
  await expect.poll(() => path(page)).toEqual([])
  expect(await names(page)).toHaveLength(28)

  expect(errors).toEqual([])
})
