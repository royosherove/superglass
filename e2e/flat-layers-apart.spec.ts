import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LAYERS_APART_SAYS } from '../src/store/layersApartSays.ts'
import { drag, drawnAt, edgeCount, nodeCount, openApp, ui, viewAtRest, wholeOnStage } from './helpers.ts'

/**
 * A drawing whose layers stand one over another, with the setting `layersApart` in its file: the flat view draws
 * each layer below the one above it, the 3D view and the file have the layers as they are, and in the flat view
 * no hand moves a shape. The setting is written into the drawing here.
 */
test.use({ viewport: { width: 1280, height: 720 } })

const LAYERS = ['Shop', 'Kitchen', 'Stores'] as const
const SHAPES = LAYERS.flatMap((layer) => [`${layer}1`, `${layer}2`])

/** The app with three layers of two shapes each, every shape right over its partner, joined to it. */
async function stacked(page: Page, layersApart: boolean): Promise<string[]> {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(
    ([names, apart]) => {
      const { useDoc } = window.__app
      const doc = structuredClone(useDoc.getState().doc)
      const [layer] = doc.layers
      const shape = Object.values(doc.nodes as Record<string, { id: string }>)[0]
      const connector = Object.values(doc.edges as Record<string, { id: string }>)[0]
      Object.assign(doc, { id: 'bakery', name: 'Bakery', groundLayerId: 'Stores', nodes: {}, edges: {} })
      doc.layers = [...names].reverse().map((name) => ({ ...layer, id: name, name }))
      names.forEach((name, at) => {
        for (const nth of [1, 2]) {
          const id = `${name}${nth}`
          doc.nodes[id] = { ...shape, id, layerId: name, kind: 'box', label: `${name} ${nth}`, position: { x: nth * 300, z: 0 }, size: { width: 160, depth: 120, height: 24 } }
          if (at === 0) continue
          const above = `${names[at - 1]}${nth}`
          doc.edges[`${above}-${id}`] = { ...connector, id: `${above}-${id}`, label: '', source: { nodeId: above, side: 'auto' }, target: { nodeId: id, side: 'auto' }, waypoints: undefined }
        }
      })
      doc.settings = { ...doc.settings, ...(apart && { layersApart: true }) }
      useDoc.getState().setDocument(doc)
    },
    [LAYERS, layersApart] as const,
  )
  await viewAtRest(page)
  return errors
}

const drawing = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.nodes))
const downThePage = (page: Page): Promise<(number | undefined)[]> => Promise.all(LAYERS.map(async (layer) => (await drawnAt(page, `${layer}1`))?.z))

/** The middle of a shape on the page, where the stage draws it. */
const seenAt = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((shape) => {
    const { camera, scene, gl } = window.__app.bridge.root!
    const at = (scene.getObjectByName(`node:${shape}`) as unknown as { position: typeof camera.position }).position.clone().project(camera)
    const stage = gl.domElement.getBoundingClientRect()
    return { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
  }, id)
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

test('without the setting the flat view draws the layers over one another, and a pull moves a shape', async ({ page }) => {
  await stacked(page, false)
  expect(await downThePage(page)).toEqual([0, 0, 0])
  const file = await drawing(page)
  const at = await seenAt(page, 'Shop1')
  await drag(page, at, { x: at.x, y: at.y + 120 })
  expect(await drawing(page)).not.toBe(file)
  await expect(sentences(page)).toHaveCount(0)
})

test('a press picks the shape that is drawn there; a pull, an arrow key, a copy and a new text leave the drawing as it was and say once where a shape is moved', async ({ page }) => {
  const errors = await stacked(page, true)
  const file = await drawing(page)
  const at = await seenAt(page, 'Kitchen1')
  await page.mouse.click(at.x, at.y)
  expect(await picked(page)).toEqual(['Kitchen1'])

  /** One act of a hand: nothing of the drawing changes, no step for Undo is made, and the sentence is said once. */
  const writesNothing = async (act: () => Promise<void>, stays: string[]) => {
    await page.evaluate(() => {
      const { toasts, dismissToast } = window.__app.useUI.getState() as { toasts: { id: string }[]; dismissToast: (id: string) => void }
      for (const { id } of toasts) dismissToast(id)
    })
    await expect(sentences(page)).toHaveCount(0)
    await act()
    await expect(sentences(page)).toHaveCount(1)
    expect(await drawing(page)).toBe(file)
    expect(await page.evaluate(() => window.__app.useDoc.getState().past.length)).toBe(0)
    expect(await picked(page)).toEqual(stays)
  }
  await writesNothing(() => drag(page, at, { x: at.x - 90, y: at.y + 60 }), ['Kitchen1'])
  expect(await seenAt(page, 'Kitchen1')).toEqual(at)
  await writesNothing(() => page.keyboard.press('ArrowRight'), ['Kitchen1'])
  await writesNothing(() => page.keyboard.press('ControlOrMeta+d'), ['Kitchen1'])
  await writesNothing(async () => {
    await page.keyboard.press('Escape')
    await page.keyboard.press('t')
    await page.mouse.click(at.x - 200, at.y)
  }, [])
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
