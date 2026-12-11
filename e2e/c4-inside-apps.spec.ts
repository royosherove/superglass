import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * The three apps of "A bike share in three levels" open their components: the rider's app, the workshop page and
 * the dock. A person gets there from the card on the tab C4, sees on an app the mark of a shape that opens,
 * opens it by that mark or by the key, and reads above the stage where they are.
 */

const MODEL = 'A bike share in three levels'
const CONTAINERS = 'Containers of the bike share'
const OPEN_KEY = 'ControlOrMeta+Enter'

interface Shape {
  id: string
  /** Its place on the plan and its size there. */
  x: number
  z: number
  width: number
  depth: number
}

/** The shapes of the diagram on the stage by the first line of their names. */
const shapesByName = (page: Page): Promise<Record<string, Shape>> =>
  page.evaluate(() => {
    type Node = { id: string; label: string; position: { x: number; z: number }; size: { width: number; depth: number } }
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Node[]
    return Object.fromEntries(nodes.map((node) => [node.label.split('\n')[0], { id: node.id, ...node.position, ...node.size }]))
  })

/** Where on the page the mark of a shape that opens stands on this shape, or null where the shape wears none. */
const markOn = (page: Page, shape: Shape): Promise<{ x: number; y: number } | null> =>
  page.evaluate(({ x, z, width, depth }) => {
    const { scene, camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    let at: { x: number; y: number } | null = null
    scene.traverse((mark: { name: string; getWorldPosition: (to: unknown) => { x: number; z: number; project: (c: unknown) => { x: number; y: number } } }) => {
      if (mark.name !== 'node-badge') return
      const place = mark.getWorldPosition(camera.position.clone())
      if (Math.abs(place.x - x) > width / 2 || Math.abs(place.z - z) > depth / 2) return
      const seen = place.project(camera)
      at = { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
    })
    return at
  }, shape)

/** The path above the stage, as a person reads it from left to right. */
const path = (page: Page) => page.locator('.chrome-crumbs__trail')

/** One press of the pointer at a place of the page, come to as a hand comes. */
async function press(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 30, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
}

/** Selects a shape of the diagram on the stage by a press on its middle. */
const select = async (page: Page, shape: Shape): Promise<void> => press(page, await shapeOnPage(page, shape.id))

/** The card of the model on the tab C4, opened; then its bike share opened by the key, so that the containers are on the stage. */
async function atTheContainers(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator('.ex-dialog').getByRole('tab', { name: 'C4', exact: true }).click()
  await (await exampleCard(page, MODEL)).click()
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)).toBe(MODEL)
  await viewAtRest(page)
  await select(page, (await shapesByName(page))['Bike share'])
  await page.keyboard.press(OPEN_KEY)
  await expect(path(page)).toContainText(CONTAINERS)
  await viewAtRest(page)
  return errors
}

test('the rider’s app of the bike share wears the mark of a shape that opens; a press on the mark opens its components, and the path above the stage ends with their diagram', async ({ page }) => {
  const errors = await atTheContainers(page)
  const app = (await shapesByName(page))["Rider's app"]
  const mark = await markOn(page, app)
  expect(mark, 'the mark on the rider’s app').not.toBeNull()
  await press(page, mark!)
  await expect(path(page)).toContainText("Components of the rider's app")
  await viewAtRest(page)
  expect(Object.keys(await shapesByName(page))).toEqual(['Wallet', 'Map screen', 'Ride screen', 'Gateway client'])
  await expect(path(page)).toHaveText(new RegExp(`^${MODEL}.*Components of the rider's app$`))
  expect(errors).toEqual([])
})

for (const { app, inside, first } of [
  { app: 'Workshop page', inside: 'Components of the workshop page', first: 'Repair list' },
  { app: 'Dock', inside: 'Components of the dock', first: 'Code check' },
]) {
  test(`the ${app} of the bike share wears the mark of a shape that opens; selected, the key opens its components, and the path above the stage ends with “${inside}”`, async ({ page }) => {
    const errors = await atTheContainers(page)
    const shape = (await shapesByName(page))[app]
    expect(await markOn(page, shape), `the mark on ${app}`).not.toBeNull()
    await select(page, shape)
    await page.keyboard.press(OPEN_KEY)
    await expect(path(page)).toContainText(inside)
    await viewAtRest(page)
    expect(Object.keys(await shapesByName(page))[0]).toBe(first)
    // A component opens nothing: it wears no mark.
    expect(await markOn(page, (await shapesByName(page))[first])).toBeNull()
    await expect(path(page)).toHaveText(new RegExp(`^${MODEL}.*${inside}$`))
    expect(errors).toEqual([])
  })
}
