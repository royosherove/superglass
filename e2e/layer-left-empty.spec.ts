import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/**
 * A layer whose last item is removed is deleted by itself, and an undo brings the layer back, empty.
 * The layer goes right after the edit that took its last thing,
 * as a step of its own (src/model/layersLeft.ts, the two doors of history in src/store/docStore.ts,
 * src/ui/layers/leftEmpty.ts for what is said).
 */

const SAMPLE = 'sample=agent-platform-2027'

interface LayerSeen {
  id: string
  name: string
  shapes: string[]
}

/** What the walk reads of the open diagram. */
interface OnDrawing {
  layers: { id: string; name: string }[]
  nodes: Record<string, { id: string; layerId: string }>
}

const layersSeen = (page: Page): Promise<LayerSeen[]> =>
  page.evaluate(() => {
    const doc: OnDrawing = window.__arch3d.useDoc.getState().doc
    return doc.layers.map((l) => ({ id: l.id, name: l.name, shapes: Object.values(doc.nodes).filter((n) => n.layerId === l.id).map((n) => n.id) }))
  })

const layerSeen = async (page: Page, id: string): Promise<LayerSeen | undefined> => (await layersSeen(page)).find((l) => l.id === id)

const said = (page: Page): Promise<string[]> => page.evaluate(() => window.__arch3d.useUI.getState().toasts.map((t: { message: string }) => t.message))

const row = (page: Page, layerId: string) => page.locator(`[data-layer-row="${layerId}"]`)

/** Deletes a shape as a person does: a click on it, then Backspace. */
async function deleteShape(page: Page, id: string): Promise<void> {
  const shape = await shapeOnPage(page, id)
  await page.mouse.click(shape.x, shape.y)
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds, { message: `the click selects ${id}` }).toEqual([id])
  await page.keyboard.press('Backspace')
}

/** Deletes shapes wherever they stand on the page (under a panel too): selected by the app, then the real key. */
async function deleteSelected(page: Page, ids: string[]): Promise<void> {
  await page.evaluate((nodeIds) => window.__arch3d.useUI.getState().select({ nodeIds }), ids)
  await page.keyboard.press('Backspace')
}

test('the last shape of a layer deleted: the layer goes by itself; Undo brings it back empty, Undo again brings the shape back', async ({ page }) => {
  // Flat, where a shape is under the pointer wherever its layer stands in the stack.
  const errors = await openApp(page, `${SAMPLE}&mode=2d`)
  const before = await layersSeen(page)
  const active = await ui<string>(page, 'activeLayerId')
  const layer = before.findLast((l) => l.id !== active && l.shapes.length > 1)!
  const last = layer.shapes[0]

  // While a shape is left on it the layer stays, and nothing is said of it.
  await deleteSelected(page, layer.shapes.slice(1))
  await expect.poll(async () => (await layerSeen(page, layer.id))?.shapes).toEqual([last])
  expect((await said(page)).filter((message) => message.includes('nothing left'))).toEqual([])

  await deleteShape(page, last)
  await expect.poll(async () => (await layersSeen(page)).map((l) => l.id)).toEqual(before.filter((l) => l.id !== layer.id).map((l) => l.id))
  await expect(row(page, layer.id)).toHaveCount(0)
  expect(await said(page)).toContain(`The layer “${layer.name}” had nothing left on it and was removed. Undo brings it back.`)
  expect(await ui<string>(page, 'activeLayerId')).not.toBe(layer.id)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await layerSeen(page, layer.id))?.shapes, { message: 'one Undo: the layer is back, empty' }).toEqual([])
  await expect(row(page, layer.id)).toHaveCount(1)
  expect((await layersSeen(page)).map((l) => l.id)).toEqual(before.map((l) => l.id))

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await layerSeen(page, layer.id))?.shapes, { message: 'a second Undo: its last shape is back' }).toEqual([last])

  // Redo goes the same two steps forward: the shape first, then the layer.
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(async () => (await layerSeen(page, layer.id))?.shapes).toEqual([])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(async () => layerSeen(page, layer.id)).toBeUndefined()
  expect(errors).toEqual([])
})

test('a layer that was just added and holds nothing yet stays while the drawing is edited', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&mode=2d`)
  const before = await layersSeen(page)
  await page.evaluate(() => window.__arch3d.runCommand('layer.addAbove'))
  await expect.poll(async () => (await layersSeen(page)).length).toBe(before.length + 1)
  const full = before.find((l) => l.shapes.length > 1)!
  await deleteSelected(page, [full.shapes[0]])
  await expect.poll(async () => (await layerSeen(page, full.id))?.shapes).toEqual(full.shapes.slice(1))
  expect((await layersSeen(page)).length).toBe(before.length + 1)
  expect((await said(page)).filter((message) => message.includes('nothing left'))).toEqual([])
  expect(errors).toEqual([])
})
