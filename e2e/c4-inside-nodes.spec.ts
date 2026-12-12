import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { marksOfShapesThatOpen } from './openMarks.ts'

/**
 * The machines of “Where a bike share runs” that open, as a person meets them from the card of the example: the
 * three devices out in the city and the load balancer each wear the mark of a shape that opens; one opens by a
 * press on its mark and one by the key, and the path above the stage says where the person is.
 */

const DIALOG = '.ex-dialog'
const DEPLOYMENT = 'Where a bike share runs'

/** The three devices, which are zones, each with the container that stands in it: by their ids on the sheet. */
const DEVICES = [
  ['n_phone', 'n_riders_app'],
  ['n_laptop', 'n_workshop_page'],
  ['n_street', 'n_dock'],
] as const

/** The path above the stage, from the whole drawing to the diagram that is open. */
const path = (page: Page) => page.locator('[data-testid="diagram-breadcrumb"] .chrome-crumbs__trail button').allTextContents()
/** The shapes of the open diagram by the first line of their words, as they were drawn. */
const names = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label.split('\n')[0]))

/** Where the north-east corner of a shape of the open diagram is on the page: the corner that its mark is tucked into. */
const cornerOnPage = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const seen = camera.position.clone().set(node.position.x + node.size.width / 2, 0, node.position.z - node.size.depth / 2).project(camera)
    return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
  }, id)

const apart = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y)

/** The mark of a device: the one nearest its corner, and nearer to it than to the corner of the container in it. */
async function markOfDevice(page: Page, [device, container]: (typeof DEVICES)[number]) {
  const [corner, inner, marks] = [await cornerOnPage(page, device), await cornerOnPage(page, container), await marksOfShapesThatOpen(page)]
  const mark = marks.reduce((best, one) => (apart(one, corner) < apart(best, corner) ? one : best))
  expect(apart(mark, corner), `the mark of ${device} is in its own corner`).toBeLessThan(apart(corner, inner) / 2)
  return mark
}

/** The example opened from its card on the tab C4, and at rest. */
async function openCard(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, DEPLOYMENT)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await viewAtRest(page)
  return errors
}

test('in “Where a bike share runs” the rider’s phone, the mechanic’s laptop, the dock in the street and the load balancer each wear the mark of a shape that opens; a press on the mark of the phone opens “Inside the rider’s phone”, and the path above the stage names the way back', async ({ page }) => {
  const errors = await openCard(page)
  // Twelve marks: the eight containers and the four machines.
  await expect.poll(async () => (await marksOfShapesThatOpen(page)).length).toBe(12)
  await viewAtRest(page)
  const marks = await marksOfShapesThatOpen(page)
  expect(marks).toHaveLength(12)
  expect(marks.map((mark) => mark.on)).toContain('Load balancer')
  const ofDevices = [await markOfDevice(page, DEVICES[0]), await markOfDevice(page, DEVICES[1]), await markOfDevice(page, DEVICES[2])]
  expect(new Set(ofDevices.map((mark) => `${mark.x},${mark.y}`)).size).toBe(3)

  await page.mouse.click(ofDevices[0].x, ofDevices[0].y)
  await expect.poll(() => path(page)).toEqual([DEPLOYMENT, "Inside the rider's phone"])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['App sandbox', "Rider's app", 'Key store', 'Location service'])

  // Back by the path: the sheet of the machines again, where no path is shown.
  await page.locator('[data-testid="diagram-breadcrumb"]').getByRole('button', { name: DEPLOYMENT, exact: true }).click()
  await expect.poll(() => path(page)).toEqual([])
  expect(await names(page)).toHaveLength(16)

  expect(errors).toEqual([])
})

test('the load balancer, selected, opens “Inside the load balancer” by the key, with its four boxes', async ({ page }) => {
  const errors = await openCard(page)
  await expect.poll(async () => (await marksOfShapesThatOpen(page)).map((mark) => mark.on)).toContain('Load balancer')

  const at = await shapeOnPage(page, 'n_balancer')
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => path(page)).toEqual([DEPLOYMENT, 'Inside the load balancer'])
  await viewAtRest(page)
  expect(await names(page)).toEqual(['Web firewall', 'HTTPS listener', 'Health check', 'Gateway'])

  expect(errors).toEqual([])
})
