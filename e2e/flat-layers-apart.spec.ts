import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LAYERS_APART_SAYS } from '../src/store/layersApartSays.ts'
import { drag, drawnAt, edgeCount, nodeCount, ui, viewAtRest, wholeOnStage } from './helpers.ts'
import { nameAtRest, names } from './layerNameOnStage.ts'
import { LAYERS, seenAt, SHAPES, stacked } from './stackedLayers.ts'

/**
 * A drawing whose layers stand one over another, with the setting `layersApart` in its file: the flat view draws
 * each layer below the one above it, and the 3D view and the file have the layers as they are. A hand that moves or
 * drops a shape there is held by flat-layers-hands.spec.ts. The setting is written into the drawing here.
 */
test.use({ viewport: { width: 1280, height: 720 } })

const drawing = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.nodes))
const downThePage = (page: Page): Promise<(number | undefined)[]> => Promise.all(LAYERS.map(async (layer) => (await drawnAt(page, `${layer}1`))?.z))

const picked = async (page: Page): Promise<string[]> => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
const sentences = (page: Page) => page.locator('.chrome-toast', { hasText: LAYERS_APART_SAYS })

test('with the setting the flat view draws each layer below the one above it, all of them on the stage; the 3D view and the file have the layers as they are', async ({ page }) => {
  const errors = await stacked(page, true)
  const file = await drawing(page)
  const [shop, kitchen, stores] = (await downThePage(page)) as number[]
  expect(shop).toBe(0)
  expect(kitchen).toBeGreaterThan(shop + 120)
  expect(stores).toBeGreaterThan(kitchen + 120)
  for (const id of SHAPES) expect(await wholeOnStage(page, id)).toBe(true)

  await page.keyboard.press('3')
  await viewAtRest(page)
  expect(await downThePage(page)).toEqual([0, 0, 0])
  await page.keyboard.press('2')
  await viewAtRest(page)
  expect(await downThePage(page)).toEqual([shop, kitchen, stores])
  for (const id of SHAPES) expect(await wholeOnStage(page, id)).toBe(true)
  expect(await drawing(page)).toBe(file)
  expect(errors).toEqual([])
})

test('the page names each layer left of its row, seen whole and seen from far off; a shape in the hand has the bar name the layer that it is over; without the setting it names none', async ({ page }) => {
  const errors = await stacked(page, true)
  const besideItsRow = async (): Promise<void> => {
    for (const layer of LAYERS) {
      const name = await nameAtRest(page, layer)
      const shape = await seenAt(page, `${layer}1`)
      expect(name.x).toBeLessThan(shape.x)
      expect(Math.abs(name.y - shape.y)).toBeLessThan(2)
      expect(name.x).toBeGreaterThan(0)
    }
  }
  await besideItsRow()
  const bar = page.locator('.lean-foot__layer-name, .chrome-status__layer-name').first()
  await page.keyboard.press('b')
  for (const layer of LAYERS) {
    const at = await seenAt(page, `${layer}1`)
    await page.mouse.move(at.x - 60, at.y)
    await expect(bar).toHaveText(layer)
  }
  await page.keyboard.press('Escape')

  const { x, y } = await seenAt(page, 'Kitchen2')
  await page.mouse.move(x, y)
  await page.keyboard.down('Control')
  for (let turn = 0; turn < 6; turn++) await page.mouse.wheel(0, 200)
  await page.keyboard.up('Control')
  await viewAtRest(page)
  await besideItsRow()

  await page.evaluate(() => {
    const { useDoc } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    delete doc.settings.layersApart
    useDoc.getState().setDocument(doc)
  })
  await expect.poll(async () => Object.keys(await names(page))).toEqual([])
  expect(errors).toEqual([])
})

test('without the setting the flat view draws the layers over one another, and a pull moves a shape', async ({ page }) => {
  await stacked(page, false)
  expect(await downThePage(page)).toEqual([0, 0, 0])
  const file = await drawing(page)
  const at = await seenAt(page, 'Shop1')
  await drag(page, at, { x: at.x, y: at.y + 120 })
  expect(await drawing(page)).not.toBe(file)
  await expect(sentences(page)).toHaveCount(0)
})

test('a press picks the shape that is drawn there; its copy stands on its layer, and a new text on the layer that it was clicked on', async ({ page }) => {
  const errors = await stacked(page, true)
  const at = await seenAt(page, 'Kitchen1')
  await page.mouse.click(at.x, at.y)
  expect(await picked(page)).toEqual(['Kitchen1'])
  const layerInFile = (id: string): Promise<string> => page.evaluate((shape) => window.__app.useDoc.getState().doc.nodes[shape].layerId as string, id)

  await page.keyboard.press('ControlOrMeta+d')
  await viewAtRest(page)
  const [copy] = await picked(page)
  expect(copy).not.toBe('Kitchen1')
  expect(await layerInFile(copy)).toBe('Kitchen')

  await page.keyboard.press('Escape')
  await page.keyboard.press('t')
  const stores = await seenAt(page, 'Stores1')
  await page.mouse.click(stores.x - 150, stores.y)
  await page.keyboard.type('By the back door')
  await page.keyboard.press('Escape')
  await viewAtRest(page)
  const [text] = await picked(page)
  expect(await layerInFile(text)).toBe('Stores')
  expect(await nodeCount(page)).toBe(8)
  await expect(sentences(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a new name and a connector drawn between two shapes are kept, and the 3D view moves the shape', async ({ page }) => {
  const errors = await stacked(page, true)
  const at = await seenAt(page, 'Kitchen1')
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.getByRole('textbox', { name: /text|name/i }).first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Ovens')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.nodes.Kitchen1.label as string)).toBe('Ovens')

  await page.keyboard.press('Escape')
  await page.keyboard.press('c')
  await drag(page, await seenAt(page, 'Kitchen1'), await seenAt(page, 'Stores2'))
  expect(await edgeCount(page)).toBe(5)
  expect(await nodeCount(page)).toBe(6)
  await expect(sentences(page)).toHaveCount(0)

  await page.keyboard.press('Escape')
  await page.keyboard.press('3')
  await viewAtRest(page)
  const file = await drawing(page)
  const shop = await seenAt(page, 'Shop1')
  await drag(page, shop, { x: shop.x - 80, y: shop.y - 40 })
  expect(await drawing(page)).not.toBe(file)
  await expect(sentences(page)).toHaveCount(0)
  expect(errors).toEqual([])
})
