import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, drawnAt, viewAtRest } from './helpers.ts'
import { seenAt, SHAPES, stacked } from './stackedLayers.ts'

/**
 * Hands at work on a drawing whose layers stand one over another, in the flat view that draws each layer below the
 * one above it: what is dragged there lands where it is let go, the file has that step on the shape's own layer, and
 * the 3D view shows it.
 */
test.use({ viewport: { width: 1280, height: 720 } })

interface Kept {
  layerId: string
  position: { x: number; z: number }
}
const inFile = (page: Page, id: string): Promise<Kept> => page.evaluate((shape) => window.__app.useDoc.getState().doc.nodes[shape] as Kept, id)
const drawing = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.nodes))
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const toasts = (page: Page) => page.locator('.chrome-toast')

/** Drags a shape by so many pixels, and expects it there when it is let go. */
async function dragTo(page: Page, id: string, by: { x: number; y: number }): Promise<void> {
  const from = await seenAt(page, id)
  await drag(page, from, { x: from.x + by.x, y: from.y + by.y })
  await viewAtRest(page)
  const now = await seenAt(page, id)
  // A step of the grid is a few pixels here: the shape is snapped to it.
  expect(Math.abs(now.x - from.x - by.x)).toBeLessThan(8)
  expect(Math.abs(now.y - from.y - by.y)).toBeLessThan(8)
}

test('shapes of two layers are dragged and a new one is dropped where they are seen, each on its layer; the 3D view has them so, and Undo takes all back', async ({ page }) => {
  const errors = await stacked(page, true)
  const before = await drawing(page)

  await dragTo(page, 'Kitchen1', { x: -120, y: 0 })
  const kitchen = await inFile(page, 'Kitchen1')
  expect(kitchen).toMatchObject({ layerId: 'Kitchen', position: { z: 0 } })
  expect(kitchen.position.x).toBeLessThan(300)

  // Up over the part of the kitchen: the layer of the shape stays, and the shape stays under the pointer.
  await dragTo(page, 'Stores2', { x: 130, y: -110 })
  const stores = await inFile(page, 'Stores2')
  expect(stores.layerId).toBe('Stores')
  expect(stores.position.x).toBeGreaterThan(600)
  expect(stores.position.z).toBeLessThan(0)
  expect(await steps(page)).toBe(2)

  // A new box by a double click in the part of the shop, while the stores are in hand. The view went along with the last shape.
  await page.keyboard.press('Escape')
  await page.keyboard.press('1')
  await viewAtRest(page)
  const shop = await seenAt(page, 'Shop1')
  const spot = { x: shop.x - 150, y: shop.y }
  await page.mouse.dblclick(spot.x, spot.y)
  await page.keyboard.press('Escape')
  await viewAtRest(page)
  const [made] = await page.evaluate((known) => Object.keys(window.__app.useDoc.getState().doc.nodes).filter((id) => !known.includes(id)), SHAPES)
  const dropped = await inFile(page, made)
  expect([dropped.layerId, Math.abs(dropped.position.z)]).toEqual(['Shop', 0])
  const seen = await seenAt(page, made)
  expect(Math.abs(seen.x - spot.x)).toBeLessThan(8)
  expect(Math.abs(seen.y - spot.y)).toBeLessThan(8)
  expect(await steps(page)).toBe(3)
  await expect(toasts(page)).toHaveCount(0)

  await page.keyboard.press('3')
  await viewAtRest(page)
  expect(await drawnAt(page, 'Kitchen1')).toEqual(kitchen.position)
  expect(await drawnAt(page, 'Stores2')).toEqual(stores.position)
  expect(await drawnAt(page, made)).toMatchObject({ x: dropped.position.x })

  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  expect(await drawing(page)).toBe(before)
  expect(errors).toEqual([])
})

test('the arrow keys move the shape that is selected, and no shape of another layer', async ({ page }) => {
  const errors = await stacked(page, true)
  const at = await seenAt(page, 'Stores1')
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await viewAtRest(page)
  const places = await Promise.all(SHAPES.map(async (id) => [id, (await inFile(page, id)).position]))
  const moved = places.filter(([, place]) => (place as Kept['position']).z !== 0).map(([id]) => id)
  expect(moved).toEqual(['Stores1'])
  expect((await inFile(page, 'Stores1')).position.x).toBeGreaterThan(300)
  await expect(toasts(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a connector between two layers is bent by hand; the bend goes along with its layer, the 3D view keeps its own way, and Undo takes it back', async ({ page }) => {
  const errors = await stacked(page, true)
  const kept = (): Promise<{ waypoints?: unknown; waypointsApart?: unknown[] }> => page.evaluate(() => window.__app.useDoc.getState().doc.edges['Shop1-Kitchen1'] as object)
  const [above, below] = [await seenAt(page, 'Shop1'), await seenAt(page, 'Kitchen1')]
  const middle = { x: (above.x + below.x) / 2, y: (above.y + below.y) / 2 }
  await page.mouse.click(middle.x, middle.y)
  await viewAtRest(page)
  await drag(page, middle, { x: middle.x + 70, y: middle.y })
  await viewAtRest(page)

  const bent = await kept()
  expect(bent.waypointsApart?.length).toBeGreaterThan(0)
  expect(bent.waypoints).toBeUndefined()
  expect(await steps(page)).toBe(1)
  await expect(toasts(page)).toHaveCount(0)

  await page.keyboard.press('Escape')
  await page.keyboard.press('3')
  await viewAtRest(page)
  expect(await kept()).toEqual(bent)
  await page.keyboard.press('ControlOrMeta+z')
  await viewAtRest(page)
  expect((await kept()).waypointsApart).toBeUndefined()
  expect(errors).toEqual([])
})
