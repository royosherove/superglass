import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { BICYCLE, LEGO_PERSON } from '../src/solid/testing/figures.ts'
import { drag, handle, openApp, shapeOnPage } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * A shape of parts: an agent asked for a diagram with a custom shape, such as a toy figure or a bicycle, can
 * really make one, and such a shape can be three-dimensional: written as a few parts, it STANDS on
 * its base in 3D and lies as the picture of its front in the flat view, and it is a shape like any other: pressed,
 * connected, copied. At 1280 x 720 with a real pointer and real keys. The figures are laid through the app's
 * store as an operation lays them: the operations' own doors are tried where they are built.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Box {
  width: number
  height: number
  depth: number
  bottom: number
  /** Whether the solid throws a shadow. */
  casts: boolean
}

/** A new drawing with Dev, the lego person and the bicycle, connected: Dev to the person, the person to the bicycle. */
async function drawing(page: Page, mode: '2d' | '3d', app = 'factory'): Promise<void> {
  await openApp(page, `app=${app}&mode=${mode}`)
  await page.evaluate(
    ({ lego, bicycle }) => {
      const { useDoc, runCommand } = window.__app
      const store = () => useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string; addEdge(edge: unknown): void }
      store().newDocument('Custom shapes')
      const layerId = store().doc.layers[0].id
      store().addNode({ id: 'dev', layerId, kind: 'roundedBox', label: 'Dev', x: -300, z: 0 })
      store().addNode({ id: 'lego', layerId, parts: { superglass: 'shape/1', name: lego.name, parts: lego.parts }, x: 0, z: 0 })
      store().addNode({ id: 'bike', layerId, parts: { superglass: 'shape/1', name: bicycle.name, parts: bicycle.parts }, x: 80, z: 260 })
      store().addEdge({ id: 'e1', source: 'dev', target: 'lego' })
      store().addEdge({ id: 'e2', source: 'lego', target: 'bike' })
      runCommand('view.fit')
    },
    { lego: LEGO_PERSON, bicycle: BICYCLE },
  )
  await page.waitForTimeout(900)
}

/** The box of what is drawn of a shape's solid, measured in the scene: its mesh is the one that holds colours. */
const drawnSolid = (page: Page, id: string): Promise<Box | null> =>
  page.evaluate((nodeId) => {
    const scene = window.__app.bridge.root!.scene
    const group = scene.getObjectByName(`node:${nodeId}`)
    let found: Box | null = null
    group?.traverse((object: unknown) => {
      const mesh = object as unknown as { geometry?: { getAttribute(name: string): unknown; boundingBox: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null; computeBoundingBox(): void }; scale: { x: number }; castShadow: boolean }
      if (!mesh.geometry?.getAttribute('color')) return
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      const s = mesh.scale.x
      found = { width: (max.x - min.x) * s, height: (max.y - min.y) * s, depth: (max.z - min.z) * s, bottom: min.y * s, casts: mesh.castShadow }
    })
    return found
  }, id)

const selected = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window.__app.useUI.getState() as unknown as { selection: { nodeIds: string[] } }).selection.nodeIds)

const sizeOf = (page: Page, id: string): Promise<{ width: number; depth: number; height: number }> =>
  page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as { size: { width: number; depth: number; height: number } }).size, id)

/** Where a point of a shape's own box is on the page: across and along its base from its middle, and up from the sheet. */
const pointOnPage = (page: Page, id: string, across: number, along: number, up: number) =>
  page.evaluate(
    ({ nodeId, across, along, up }) => {
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(node.position.x + across, up, node.position.z + along).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { nodeId: id, across, along, up },
  )

test('a lego person and a bicycle written as parts stand in 3D on their bases', async ({ page }) => {
  await drawing(page, '3d')
  expect(await sizeOf(page, 'lego')).toEqual({ width: 120, depth: 147, height: 147 })
  expect(await sizeOf(page, 'bike')).toEqual({ width: 120, depth: 66, height: 66 })

  // It STANDS: the drawn solid is as tall as its base says, not a relief of 22 to 50 lying on the sheet.
  const lego = await drawnSolid(page, 'lego')
  expect(lego!.height).toBeGreaterThan(144)
  expect(lego!.height).toBeLessThan(148)
  expect(lego!.width).toBeCloseTo(120, 0)
  expect(lego!.depth).toBeCloseTo(43.6, 0)
  expect(lego!.bottom).toBeCloseTo(0, 3)
  expect(lego!.casts).toBe(true)
  const bike = await drawnSolid(page, 'bike')
  expect(bike!.width).toBeCloseTo(120, 0)
  expect(bike!.height).toBeCloseTo(65.8, 0)
})

test('in 3D a press between the bicycle\'s wheels selects the bicycle', async ({ page }) => {
  await drawing(page, '3d')
  // Low between the two wheels, under the frame: nothing of the figure is there, and the base's block is.
  const spot = await pointOnPage(page, 'bike', 0, 0, 6)
  await page.mouse.click(spot.x, spot.y)
  await expect.poll(() => selected(page)).toEqual(['bike'])
})

test('in the flat view the figures lie as the pictures of their fronts, and a press on the lego person\'s head selects it', async ({ page }) => {
  await drawing(page, '2d')
  // The solid itself is not drawn from above; the picture lies whole on the base.
  expect(await drawnSolid(page, 'lego')).toBeNull()
  const head = await pointOnPage(page, 'lego', 0, -60, 0)
  await page.mouse.click(head.x, head.y)
  await expect.poll(() => selected(page)).toEqual(['lego'])
  // The picture's colours are on the page where the head is: its yellow, not the sheet.
  const shot = await page.screenshot({ clip: { x: Math.round(head.x) - 2, y: Math.round(head.y) - 2, width: 4, height: 4 } })
  const pixel = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return Array.from(context.getImageData(1, 1, 1, 1).data)
  }, shot.toString('base64'))
  expect(pixel[0]).toBeGreaterThan(180)
  expect(pixel[1]).toBeGreaterThan(130)
  expect(pixel[2]).toBeLessThan(110)
})

test('a figure is copied and pasted with its parts, and one undo takes the copy away', async ({ page }) => {
  await drawing(page, '2d')
  const at = await shapeOnPage(page, 'lego')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => selected(page)).toEqual(['lego'])
  await page.keyboard.press('ControlOrMeta+d')
  const figures = () =>
    page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { parts?: { parts: unknown[] }; size: { height: number } }>).filter((node) => node.parts?.parts.length === 6).map((node) => node.size.height))
  await expect.poll(figures).toEqual([147, 147])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(figures).toEqual([147])
})

test('the panel says what the selected figure is made of: "6 parts", never that its picture is missing', async ({ page }) => {
  await drawing(page, '2d')
  const at = await shapeOnPage(page, 'lego')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => selected(page)).toEqual(['lego'])
  await expect(page.locator('.insp-artwork__source')).toHaveText('6 parts')
  // Where artwork shows its small picture a figure shows its front, painted: never an empty frame.
  const painted = (): Promise<number> =>
    page.locator('.insp-artwork__thumb canvas').evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      let solid = 0
      for (let at = 3; at < pixels.length; at += 4) if (pixels[at] > 200) solid++
      return solid
    })
  await expect.poll(painted).toBeGreaterThan(2000)
})

test('sized by a corner handle a figure keeps its proportions and grows whole; with Shift its box is freed', async ({ page }) => {
  await drawing(page, '2d')
  const at = await shapeOnPage(page, 'lego')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
  const corner = (await handle(page, 'resize:se'))!
  await drag(page, corner, { x: corner.x + 60, y: corner.y + 60 })
  const grown = await sizeOf(page, 'lego')
  expect(grown.width).toBeGreaterThan(125)
  // The base of a figure: as deep as it is tall, and as wide to its height as the figure is.
  expect(grown.depth).toBe(grown.height)
  expect(grown.width / grown.height).toBeCloseTo(120 / 147, 1)

  const again = (await handle(page, 'resize:se'))!
  await page.keyboard.down('Shift')
  await drag(page, again, { x: again.x + 50, y: again.y })
  await page.keyboard.up('Shift')
  const freed = await sizeOf(page, 'lego')
  expect(freed.width).toBeGreaterThan(grown.width + 10)
  // The height is not the handle's to change, but for one thing: a figure is never taller than its base is deep,
  // and the side of the base that is dragged lands on a line of the grid: the depth gives half a cell at the most.
  expect(freed.height).toBe(Math.min(grown.height, freed.depth))
  const cell = await page.evaluate(() => (window.__app.useDoc.getState() as { doc: { settings: { gridSize: number } } }).doc.settings.gridSize)
  expect(grown.height - freed.height).toBeLessThanOrEqual(cell / 2)
})

/** The picture of a figure's front as the flat view draws it: how wide it is and how far it reaches along the base's depth. */
const frontOnBase = (page: Page, id: string): Promise<{ width: number; along: number } | null> =>
  page.evaluate((nodeId) => {
    let found: { width: number; along: number } | null = null
    window.__app.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as unknown as { material?: { map?: unknown }; geometry?: { type: string }; scale: { x: number; y: number } }
      if (mesh.material?.map && mesh.geometry?.type === 'PlaneGeometry') found = { width: mesh.scale.x, along: mesh.scale.y }
    })
    return found
  }, id)

test('a base freed with Shift and made shallow holds the picture whole, and the figure is no taller than that base is deep', async ({ page }) => {
  await drawing(page, '2d')
  const at = await shapeOnPage(page, 'lego')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
  const near = (await handle(page, 'resize:se'))!
  const far = (await handle(page, 'resize:ne'))!
  await page.keyboard.down('Shift')
  await drag(page, near, { x: near.x, y: near.y - (near.y - far.y) * 0.55 })
  await page.keyboard.up('Shift')
  const base = await sizeOf(page, 'lego')
  expect(base.width).toBe(120)
  expect(base.depth).toBeLessThan(100)
  expect(base.height).toBe(base.depth)
  const picture = (await frontOnBase(page, 'lego'))!
  expect(picture.along).toBeLessThanOrEqual(base.depth + 0.01)
  expect(picture.width / picture.along).toBeCloseTo(120 / 147, 1)
})

/** What the figure's solid is painted with right now: how solid, and how strongly it is lit by a flash. */
const paintOf = (page: Page, id: string): Promise<{ opacity: number; glow: number } | null> =>
  page.evaluate((nodeId) => {
    let found: { opacity: number; glow: number } | null = null
    window.__app.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as unknown as { geometry?: { getAttribute(name: string): unknown }; material: { opacity: number; emissiveIntensity: number } }
      if (mesh.geometry?.getAttribute('color')) found = { opacity: mesh.material.opacity, glow: mesh.material.emissiveIntensity }
    })
    return found
  }, id)

test('a figure that is see-through is drawn faint, as any shape is', async ({ page }) => {
  await drawing(page, '3d')
  expect((await paintOf(page, 'lego'))!.opacity).toBe(1)
  await page.evaluate(() => (window.__app.useDoc.getState() as unknown as { updateNode(id: string, patch: unknown): void }).updateNode('lego', { style: { opacity: 0.4 } }))
  await expect.poll(async () => (await paintOf(page, 'lego'))!.opacity).toBeCloseTo(0.4, 2)
})

test('a figure flashes when the flow reaches it', async ({ page }) => {
  await drawing(page, '3d', 'basic')
  await page.keyboard.press(PLAY_KEY)
  // Looked for in every frame: a flash lasts a moment.
  await page.waitForFunction(() => {
    let glow = 0
    window.__app.bridge.root!.scene.getObjectByName('node:lego')?.traverse((object: unknown) => {
      const mesh = object as unknown as { geometry?: { getAttribute(name: string): unknown }; material: { emissiveIntensity: number } }
      if (mesh.geometry?.getAttribute('color')) glow = mesh.material.emissiveIntensity
    })
    return glow > 0
  }, undefined, { timeout: 15_000 })
  await page.keyboard.press(PLAY_KEY)
})

test('Basic shows a figure the same way: standing in 3D on the same base', async ({ page }) => {
  await drawing(page, '3d', 'basic')
  const lego = await drawnSolid(page, 'lego')
  expect(lego!.height).toBeGreaterThan(144)
  expect(await sizeOf(page, 'lego')).toEqual({ width: 120, depth: 147, height: 147 })
})
