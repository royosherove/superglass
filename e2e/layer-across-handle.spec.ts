import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { handle, onPage, openApp, settled, ui } from './helpers.ts'

/**
 * A zone that the arrow of the 3D handle moves onto the sheet of the layer beside joins that layer with what stands
 * in it, as under a drag by the body (src/scene/handles/nodeDrags.ts asks src/scene/layerAcross): one flow on the
 * layered example with its middle layer split in two, by a real pointer.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
/** The middle layer of the example, and the two shapes of its near row that go to the new layer beside it. */
const HOME = 'l_services'
const SPLIT_OFF = ['n_catalog', 'n_orders']
/** The zone of that layer and the one shape that stands in it. */
const ZONE = 'n_payments_boundary'
const THINGS = [ZONE, 'n_payments']

interface Split {
  /** The layer beside, made by the split. */
  beside: string
  /** Where the zone stands, and how far along x the middle of the sheet beside lies from it. */
  at: { x: number; z: number }
  travel: number
}

/** Splits the middle layer in two side by side. The zone stays on the layer that was split, in line with the sheet beside. */
const splitInTwo = (page: Page) =>
  page.evaluate(
    ({ home, off, zone }) => {
      const { useDoc } = window.__app
      const beside: string = useDoc.getState().splitLayer(home, off)
      const { doc } = useDoc.getState()
      const mate = doc.layers.find((layer: { id: string }) => layer.id === beside)
      const { x, z } = doc.nodes[zone].position
      return { beside, at: { x, z }, travel: mate.sheetX - x }
    },
    { home: HOME, off: SPLIT_OFF, zone: ZONE },
  ) as Promise<Split>

/** What the flow holds of the drawing and the window. */
const seen = (page: Page) =>
  page.evaluate(
    ({ things, zone }) => {
      const { useDoc, useUI } = window.__app
      const { doc, past } = useDoc.getState()
      return {
        layers: things.map((id) => doc.nodes[id].layerId as string),
        z: doc.nodes[zone].position.z as number,
        undo: past.length as number,
        drawing: JSON.stringify(doc),
        inHand: useUI.getState().activeLayerId as string,
      }
    },
    { things: THINGS, zone: ZONE },
  )

/**
 * Selects the zone, presses the arrow of its handle that moves along x and carries it until the middle of the zone
 * is over the sheet beside, where it is held. With `key` that key goes down half way.
 */
async function carryByTheArrow(page: Page, { at, travel }: Split, key?: string): Promise<void> {
  await page.evaluate((zone) => window.__app.useUI.getState().select({ nodeIds: [zone], edgeIds: [] }), ZONE)
  await settled(page)
  await expect.poll(() => handle(page, 'axis:x'), { message: 'the arrow along x is drawn' }).not.toBeNull()
  const arrow = (await handle(page, 'axis:x'))!
  const from = await onPage(page, at)
  const to = await onPage(page, { x: at.x + travel, z: at.z })
  const over = { x: arrow.x + to.x - from.x, y: arrow.y + to.y - from.y }
  await page.mouse.move(arrow.x, arrow.y)
  await page.mouse.down()
  await page.mouse.move((arrow.x + over.x) / 2, (arrow.y + over.y) / 2, { steps: 4 })
  if (key) await page.keyboard.down(key)
  await page.mouse.move(over.x, over.y, { steps: 4 })
}

test('a zone moved by the arrow of the 3D handle onto the sheet of the layer beside joins it with its shape; Escape, Undo and the key that keeps the layer', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const made = await splitInTwo(page)
  await settled(page)
  const before = await seen(page)
  expect(before.layers).toEqual([HOME, HOME])

  // Held over the other sheet: the zone and what stands in it are on that layer, in the row they were in, with no step of Undo yet.
  await carryByTheArrow(page, made)
  await expect.poll(async () => (await seen(page)).layers, { message: 'the zone and its shape are on the layer beside while held' }).toEqual([made.beside, made.beside])
  const held = await seen(page)
  expect([held.z, held.undo, held.inHand]).toEqual([before.z, before.undo, before.inHand])

  // Escape puts places and layers back.
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(async () => (await seen(page)).drawing, { message: 'Escape: the drawing of before' }).toBe(before.drawing)

  // Let go there: one step of Undo, the layer beside is the one in hand, and the Layers pane or one sentence says it.
  await carryByTheArrow(page, made)
  await page.mouse.up()
  await expect.poll(async () => (await seen(page)).undo).toBe(before.undo + 1)
  const landed = await seen(page)
  expect([landed.layers, landed.inHand]).toEqual([[made.beside, made.beside], made.beside])
  const paneShows = (await ui<boolean>(page, 'showUI')) && (await ui<{ layers: boolean }>(page, 'panels')).layers
  const sentence = page.getByText('Moved 2 shapes to “Services 2”.', { exact: true })
  if (paneShows) await expect(sentence).toHaveCount(0)
  else await expect(sentence).toBeVisible()

  // One Undo takes it back whole.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await seen(page)).drawing, { message: 'one Undo: the drawing of before' }).toBe(before.drawing)

  // With the key that turns snapping off held, the zone goes as far and stays on its layer, and the layer in hand is left as it is.
  const inHand = (await seen(page)).inHand
  await carryByTheArrow(page, made, MOD)
  await page.mouse.up()
  await page.keyboard.up(MOD)
  await expect.poll(async () => (await seen(page)).undo).toBe(before.undo + 1)
  const kept = await seen(page)
  expect([kept.layers, kept.inHand]).toEqual([[HOME, HOME], inHand])
  expect(kept.drawing).not.toBe(before.drawing)
  expect(errors).toEqual([])
})
