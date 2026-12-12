import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * The small 3D model of the diagram inside a shape: in the 3D view a pointer at rest on such a shape raises it
 * over the shape, and it goes when the pointer leaves the shape.
 * On "AI software factory", where "Orchestrator" holds "Inside an agent", by a real pointer.
 */

const SAMPLE = 'sample=ai-software-factory&mode=3d'
const AGENT = 'Orchestrator'
/** How long the page may take to raise the model or to take it away, in milliseconds. */
const SOON = 10_000

/** The id of the shape with this name, and the shape under the pointer as the scene has it. */
const shapeNamed = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === label)!.id, name)
const underTheHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)

/** How many models stand on the stage. */
const models = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const holder = window.__app.bridge.root!.scene.getObjectByName('miniature')
    return holder && holder.visible ? holder.children.length : 0
  })

/** The box on the page of everything the model draws. */
const modelOnPage = (page: Page) =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const holder = root.scene.getObjectByName('miniature')!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    holder.updateMatrixWorld(true)
    holder.traverse((part: any) => {
      if (!part.geometry) return
      part.geometry.computeBoundingBox()
      const { min, max } = part.geometry.boundingBox
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const seen = holder.position.clone().set(x, y, z).applyMatrix4(part.matrixWorld).project(root.camera)
            const at = { x: canvas.left + ((seen.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - seen.y) / 2) * canvas.height }
            box.left = Math.min(box.left, at.x)
            box.right = Math.max(box.right, at.x)
            box.top = Math.min(box.top, at.y)
            box.bottom = Math.max(box.bottom, at.y)
          }
    })
    return { ...box, canvas: { left: canvas.left, top: canvas.top, right: canvas.right, bottom: canvas.bottom } }
  })

/**
 * The hand finds the shape in 3D: a shape stands on its layer there, above the ground its place is reckoned on,
 * so the pointer goes straight up from that place until the scene says it is on the shape, and a little further.
 */
async function restOn(page: Page, name: string): Promise<{ x: number; y: number }> {
  const id = await shapeNamed(page, name)
  const ground = await shapeOnPage(page, id)
  for (let up = 0; up <= 200; up += 8) {
    await page.mouse.move(ground.x, ground.y - up)
    await page.waitForTimeout(60)
    if ((await underTheHand(page)) !== id) continue
    const at = { x: ground.x, y: ground.y - up - 4 }
    await page.mouse.move(at.x, at.y)
    return at
  }
  throw new Error(`The pointer did not find the shape "${name}" above its place on the ground.`)
}

test('a pointer at rest on an agent raises the small model of the diagram inside it over the shape, and leaving the shape takes it away', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await viewAtRest(page)
  expect(await models(page)).toBe(0)

  const hand = await restOn(page, AGENT)
  await expect.poll(() => models(page), { timeout: SOON }).toBe(1)

  // It stands whole inside the stage, as wide as a small thing beside its shape, and near it.
  const model = await modelOnPage(page)
  expect(model.left).toBeGreaterThanOrEqual(model.canvas.left)
  expect(model.right).toBeLessThanOrEqual(model.canvas.right)
  expect(model.top).toBeGreaterThanOrEqual(model.canvas.top)
  expect(model.bottom).toBeLessThanOrEqual(model.canvas.bottom)
  expect(model.right - model.left).toBeGreaterThan(120)
  expect(model.right - model.left).toBeLessThan(260)
  expect(Math.min(Math.abs(model.bottom - hand.y), Math.abs(model.top - hand.y))).toBeLessThan(160)
  // It does not cover its shape: the pointer, which is on the shape, is outside it, and the shape is still under the pointer.
  const inside = hand.x >= model.left && hand.x <= model.right && hand.y >= model.top && hand.y <= model.bottom
  expect(inside).toBe(false)
  expect(await underTheHand(page)).toBe(await shapeNamed(page, AGENT))

  // The hand leaves for a corner of the stage where nothing is drawn.
  await page.mouse.move(model.canvas.left + 20, model.canvas.bottom - 30, { steps: 4 })
  await expect.poll(() => models(page), { timeout: SOON }).toBe(0)
  expect(errors).toEqual([])
})
