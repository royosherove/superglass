import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { layerCount, openApp } from './helpers.ts'

/**
 * In the 3D view, Shift and a drag of a shape up or down the screen carries it to another layer: real drags with
 * a real pointer on "Layered system" (bottom to top Data, Services and Experience, 240 apart; "API gateway" stands
 * on Services with five connectors, "Web app" on Experience, the top layer).
 */

const EXAMPLE = 'sample=layered-system&mode=3d'

/**
 * How far up the page the pointer goes for one layer, in pixels. At every zoom the layer changes at 68 px or
 * before, and a second time at 80 px or after (the carry's rungs stand 48 px apart or more, src/scene/layerCarry).
 */
const ONE_LAYER_PX = 70

interface Place {
  layer: string
  x: number
  z: number
}

/** What these tests read of the drawing on the page. */
interface Drawing {
  nodes: Record<string, { id: string; label: string; layerId: string; position: { x: number; z: number }; size: { height: number } }>
  edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }>
  layers: Array<{ id: string; name: string }>
  settings: { layerSpacing: number }
}

/** The layer a shape stands on, by name, and its place on it. */
const placeOf = (page: Page, label: string) =>
  page.evaluate((label) => {
    const doc: Drawing = window.__arch3d.useDoc.getState().doc
    const node = Object.values(doc.nodes).find((one) => one.label === label)!
    return { layer: doc.layers.find((layer) => layer.id === node.layerId)!.name, x: node.position.x, z: node.position.z }
  }, label) as Promise<Place>

const layerNames = (page: Page) => page.evaluate(() => (window.__arch3d.useDoc.getState().doc as Drawing).layers.map((layer) => layer.name))
const undoSteps = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().past.length) as Promise<number>
const statusBar = (page: Page) => page.locator('.chrome-status__hint')
const carryWords = (page: Page) => page.getByTestId('layer-carry-says')

/**
 * Where the middle of a shape's body is on the page, or where it would be so many layers up. The scene says
 * where the shape stands on its sheet.
 */
const middleOf = (page: Page, label: string, layersUp = 0) =>
  page.evaluate(
    ([label, layersUp]) => {
      const { bridge, useDoc } = window.__arch3d
      const doc: Drawing = useDoc.getState().doc
      const node = Object.values(doc.nodes).find((one) => one.label === label)!
      const { camera, gl, scene } = bridge.root
      const p = scene.getObjectByName(`node:${node.id}`).getWorldPosition(camera.position.clone())
      p.y += node.size.height / 2 + layersUp * doc.settings.layerSpacing
      p.project(camera)
      const box = gl.domElement.getBoundingClientRect()
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    },
    [label, layersUp] as const,
  ) as Promise<{ x: number; y: number }>

interface DrawnEnd {
  /** The height at which the connector meets the shape. */
  atShape: number
  /** Where its other end is. */
  other: { x: number; y: number; z: number }
}

/** Each connector of a shape as the stage draws it (the app's own router, served by the page's dev server). */
const connectorsOf = (page: Page, label: string) =>
  page.evaluate(
    async ([label, router]) => {
      const { getRoutes } = await import(/* @vite-ignore */ router)
      const doc: Drawing = window.__arch3d.useDoc.getState().doc
      const id = Object.values(doc.nodes).find((one) => one.label === label)!.id
      const routes = getRoutes(doc)
      return Object.values(doc.edges)
        .filter((edge) => edge.source.nodeId === id || edge.target.nodeId === id)
        .map((edge) => {
          const points = routes.get(edge.id).points
          const [first, last] = [points[0], points[points.length - 1]]
          return edge.source.nodeId === id ? { atShape: first.y, other: last } : { atShape: last.y, other: first }
        })
    },
    [label, '/src/geometry/routing.ts'],
  ) as Promise<DrawnEnd[]>

/** Selects a shape with a click, then presses it with Shift held. The button and Shift stay down. */
async function pressOn(page: Page, label: string, withShift = true): Promise<{ x: number; y: number }> {
  const at = await middleOf(page, label)
  await page.mouse.click(at.x, at.y)
  await page.waitForTimeout(300)
  if (withShift) await page.keyboard.down('Shift')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  return at
}

/** Presses a shape and walks up the page, one layer's way. The button and Shift stay down. */
async function carryUp(page: Page, label: string, withShift = true): Promise<void> {
  const at = await pressOn(page, label, withShift)
  await page.mouse.move(at.x, at.y - ONE_LAYER_PX, { steps: 14 })
}

/**
 * Presses a shape and walks to where it would stand on the sheet of the layer above. The button and Shift stay
 * down. Answers how far that was, in pixels.
 */
async function carryOntoTheSheetAbove(page: Page, label: string): Promise<number> {
  const at = await pressOn(page, label)
  const sheet = await middleOf(page, label, 1)
  await page.mouse.move(sheet.x, sheet.y, { steps: 40 })
  return Math.hypot(sheet.x - at.x, sheet.y - at.y)
}

async function letGo(page: Page): Promise<void> {
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await page.waitForTimeout(250)
}

test.describe('a shape carried to another layer with Shift and a drag, in the 3D view', () => {
  test('lands one layer up where it stood, its connectors drawn to it there, as one undo step', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const before = await placeOf(page, 'API gateway')
    const drawnBefore = await connectorsOf(page, 'API gateway')
    expect(before.layer).toBe('Services')
    expect(drawnBefore).toHaveLength(5)

    await carryUp(page, 'API gateway')
    await letGo(page)

    expect(await placeOf(page, 'API gateway')).toEqual({ ...before, layer: 'Experience' })
    const drawn = await connectorsOf(page, 'API gateway')
    expect(drawn.map((end) => end.atShape)).toEqual(drawnBefore.map((end) => end.atShape + 240))
    expect(drawn.map((end) => end.other)).toEqual(drawnBefore.map((end) => end.other))
    expect(await undoSteps(page)).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => placeOf(page, 'API gateway')).toEqual(before)
    expect(errors).toEqual([])
  })

  test('says beside the shape and in the status bar what letting go will do, and writes nothing until then', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const before = await placeOf(page, 'API gateway')

    await carryUp(page, 'API gateway')

    await expect(carryWords(page)).toHaveText('Moves to Experience')
    await expect(statusBar(page)).toHaveText('Moves to “Experience”. Let go to do it. Esc puts it back.')
    await expect(statusBar(page)).not.toContainText('stay on one axis')
    expect(await placeOf(page, 'API gateway')).toEqual(before)
    expect(await undoSteps(page)).toBe(0)

    await letGo(page)
    await expect(carryWords(page)).toHaveCount(0)
  })

  test('past the top layer makes one layer for the shape, and one undo takes both back', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const before = await placeOf(page, 'Web app')
    expect(before.layer).toBe('Experience')

    await carryUp(page, 'Web app')
    await expect(carryWords(page)).toHaveText('A new layer will be created here')
    expect(await layerCount(page)).toBe(3)
    await letGo(page)

    expect(await layerNames(page)).toEqual(['Data', 'Services', 'Experience', 'Layer 4'])
    expect(await placeOf(page, 'Web app')).toEqual({ ...before, layer: 'Layer 4' })
    await expect(page.locator('.chrome-toast', { hasText: 'Made the layer “Layer 4” and moved 1 shape to it.' })).toBeVisible()

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => layerNames(page)).toEqual(['Data', 'Services', 'Experience'])
    expect(await placeOf(page, 'Web app')).toEqual(before)
  })

  test('lands nothing when Escape is pressed while the button is down', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const before = await placeOf(page, 'API gateway')

    await carryUp(page, 'API gateway')
    await expect(carryWords(page)).toHaveText('Moves to Experience')
    await page.keyboard.press('Escape')
    await expect(carryWords(page)).toHaveCount(0)
    await letGo(page)

    expect(await placeOf(page, 'API gateway')).toEqual(before)
    expect(await undoSteps(page)).toBe(0)
  })

  test('changes no layer without Shift: the same drag moves the shape on its layer', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const before = await placeOf(page, 'API gateway')

    await carryUp(page, 'API gateway', false)
    await expect(carryWords(page)).toHaveCount(0)
    await letGo(page)

    const after = await placeOf(page, 'API gateway')
    expect(after.layer).toBe('Services')
    expect({ x: after.x, z: after.z }).not.toEqual({ x: before.x, z: before.z })
    expect(await layerCount(page)).toBe(3)
  })

  test('lands on the layer whose sheet the pointer is on, also where the sheets stand far apart: no layer is made past it', async ({ page }) => {
    // "Tiny example" opens zoomed in, on one layer: the sheet of a second layer stands more than 200 px up the page.
    await openApp(page, 'sample=tiny&mode=3d')
    await carryUp(page, 'Client')
    await letGo(page)
    expect(await layerNames(page)).toEqual(['Layer 1', 'Layer 2'])
    // The view may step back for the new layer: it is at rest before the sheet is looked for.
    await page.waitForTimeout(800)

    expect(await carryOntoTheSheetAbove(page, 'Route')).toBeGreaterThan(200)
    await expect(carryWords(page)).toHaveText('Moves to Layer 2')
    await letGo(page)

    expect((await placeOf(page, 'Route')).layer).toBe('Layer 2')
    expect(await layerNames(page)).toEqual(['Layer 1', 'Layer 2'])
  })
})
