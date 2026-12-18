import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import type { Spot } from './dotPull.ts'
import { edgeCount, handle, homeLoopCount, homeLoopHeights, homeLoopPoint, nodeCount, nodePosition, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A loop is made by a drag from a connection dot with Ctrl held (Cmd on a Mac) at the press, to another shape or
 * to empty space, in both views: real drags with a real pointer on the tiny example (a box "Client", a diamond
 * "Route" and a round "Database" in a row). What is read is what the stage draws, which loop is picked, what is
 * selected and what the status line says.
 */

const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
const picked = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })
const counts = async (page: Page) => [await nodeCount(page), await edgeCount(page)]

/**
 * Presses the north dot of "Client" and drags to `to`, with the key held at the press or without it; `held` runs
 * with the pointer still down there. The key is let go after the release.
 */
async function dragFromTheDot(page: Page, to: Spot | null, withKey: boolean, held: () => Promise<void> = async () => {}): Promise<void> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  if (withKey) await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  if (to) await glide(page, client.dot, to)
  await held()
  await page.mouse.up()
  if (withKey) await page.keyboard.up('ControlOrMeta')
}

/**
 * The world point of the flat view that is seen at a place of the page, and how long a step of the grid is there
 * in pixels: the view looks straight down, so the page is the plane, moved and scaled.
 */
const onThePlane = (page: Page, spot: Spot) =>
  page.evaluate(({ x, y }) => {
    const { useDoc, bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const box = bridge.root!.gl.domElement.getBoundingClientRect()
    const seen = (wx: number, wz: number) => {
      const p = camera.position.clone().set(wx, 0, wz).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    }
    const [origin, east, south] = [seen(0, 0), seen(1, 0), seen(0, 1)]
    return { x: (x - origin.x) / (east.x - origin.x), z: (y - origin.y) / (south.y - origin.y), grid: useDoc.getState().doc.settings.gridSize as number }
  }, spot)

/** The shape that is selected: whether it is selected alone, what it is beside "Client", its name, where it stands, and whether its name is open. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const doc = useDoc.getState().doc
    const { nodeIds, edgeIds } = useUI.getState().selection
    type Shape = { id: string; label: string; kind: string; layerId: string; position: { x: number; z: number } }
    const node = doc.nodes[nodeIds[0]] as Shape | undefined
    const client = (Object.values(doc.nodes) as Shape[]).find((one) => one.label === 'Client')!
    return {
      id: node?.id ?? '',
      alone: nodeIds.length === 1 && edgeIds.length === 0,
      likeClient: node?.kind === client.kind && node.layerId === client.layerId,
      name: node?.label ?? '',
      at: node?.position ?? { x: Number.NaN, z: Number.NaN },
      nameOpen: node !== undefined && useUI.getState().editing?.id === node.id,
    }
  })

/** The outline that a drag over empty space shows of the shape that a release adds, as the stage draws it. */
interface Outline {
  /** How many lines it is made of, and how many other things: there are none. */
  lines: number
  others: number
  /** The middle of its points in the diagram, and how far they reach from west to east and from north to south. */
  middle: { x: number; z: number }
  wide: number
  deep: number
  /** The height of each of its lines, lowest first. */
  heights: number[]
  /** Whether the line of the ghost is still the first thing drawn of the drag. */
  ghostLineFirst: boolean
}

/** What the stage draws of that outline right now: null where it draws none. */
const outlineDrawn = (page: Page): Promise<Outline | null> =>
  page.evaluate(() => {
    type Part = { isLineSegments2?: boolean; geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } }
    type Group = { children: Part[]; traverse(visit: (part: Part) => void): void }
    const scene = window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Group | undefined }
    const group = scene.getObjectByName('home-loop-placeholder')
    if (!group) return null
    const lines: number[][] = []
    let others = 0
    group.traverse((part) => {
      if ((part as unknown) === group) return
      if (part.isLineSegments2) lines.push(Array.from(part.geometry.attributes.instanceStart.data.array))
      else others++
    })
    // Each point of a line is three numbers: east, height, south.
    const along = (axis: number) => lines.flat().filter((_, at) => at % 3 === axis)
    const [east, south] = [along(0), along(2)]
    const reach = (all: number[]) => ({ middle: (Math.min(...all) + Math.max(...all)) / 2, span: Math.max(...all) - Math.min(...all) })
    return {
      lines: lines.length,
      others,
      middle: { x: reach(east).middle, z: reach(south).middle },
      wide: reach(east).span,
      deep: reach(south).span,
      heights: lines.map((line) => line[1]).sort((low, high) => low - high),
      ghostLineFirst: scene.getObjectByName('home-loop-draft')?.children[0]?.isLineSegments2 === true,
    }
  })

/** With the pointer still down over empty space: the outline once the stage draws it. It is lines alone, after the line of the ghost. */
async function outlineHeld(page: Page): Promise<Outline> {
  await expect.poll(async () => (await outlineDrawn(page))?.lines ?? 0).toBeGreaterThan(0)
  const outline = (await outlineDrawn(page))!
  expect(outline.others).toBe(0)
  expect(outline.ghostLineFirst).toBe(true)
  return outline
}

/** Whether the stage draws the ghost of a drag, and the outline of a shape to be. */
const marksOfADrag = (page: Page) =>
  page.evaluate(() => {
    const scene = window.__app.bridge.root!.scene
    return { ghost: scene.getObjectByName('home-loop-draft') !== undefined, outline: scene.getObjectByName('home-loop-placeholder') !== undefined }
  })

/**
 * After the release: the shape in hand stands where the outline stood, as wide and as deep as it, to half a unit,
 * with its base and its top at the heights of the outline; and the stage draws no outline and no ghost any more.
 */
async function standsInItsOutline(page: Page, outline: Outline): Promise<void> {
  await expect.poll(() => marksOfADrag(page)).toEqual({ ghost: false, outline: false })
  const shape = await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const doc = useDoc.getState().doc
    type Shape = { layerId: string; lift?: number; position: { x: number; z: number }; size: { width: number; depth: number; height: number } }
    const node = doc.nodes[useUI.getState().selection.nodeIds[0]] as Shape
    const base = (doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0) + (node.lift ?? 0)
    return { at: node.position, wide: node.size.width, deep: node.size.depth, base, top: base + node.size.height }
  })
  const apart = [shape.at.x - outline.middle.x, shape.at.z - outline.middle.z, shape.wide - outline.wide, shape.deep - outline.deep].map(Math.abs)
  expect(Math.max(...apart)).toBeLessThanOrEqual(0.5)
  expect(outline.heights).toHaveLength(2)
  expect(outline.heights[0]).toBeCloseTo(shape.base, 1)
  expect(outline.heights[1]).toBeCloseTo(shape.top, 1)
}

const nameOf = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId]?.label as string | undefined, id)

/** A place over empty space above "Client", far enough that a shape like it does not lie on it there. */
async function aboveClient(page: Page): Promise<Spot> {
  const { middle, dot } = await clientAndItsNorthDot(page)
  return { x: middle.x, y: middle.y - 3 * (middle.y - dot.y) }
}

test('a drag from a dot with the key held makes a loop between two shapes; back on its own shape and after Esc it makes nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'
  const route = () => shapeOnPage(page, 'n_b')

  await test.step('a drag from a dot with the key held makes a loop, picked; Backspace removes it; undo and redo', async () => {
    await drawn(page, 0)
    await dragFromTheDot(page, await route(), true, async () => {
      // Nothing is made before the release: the ghost is no loop of the stage.
      expect(await homeLoopCount(page)).toBe(0)
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". Esc cancels.')
    })
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    expect(await selected(page)).toBe(0)
    await expect(statusLine(page)).toHaveText(`Loop from "Client" to "Route". Drag its line to bend it. Press ${deleteKey} to remove it.`)

    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
  })

  await test.step('the same drag again', async () => {
    await viewAtRest(page)
    await dragFromTheDot(page, await route(), true, async () => {
      await expect(statusLine(page)).toHaveText('There is already a loop from "Client" to "Route". Esc cancels.')
    })
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
  })

  await test.step('out over empty space and back: let go on the shape it left', async () => {
    const before = await counts(page)
    const { dot, middle } = await clientAndItsNorthDot(page)
    const out = { x: dot.x - 60, y: dot.y - 110 }
    await dragFromTheDot(page, out, true, async () => {
      await glide(page, out, middle)
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop. Esc cancels.')
    })
    await drawn(page, 1)
    expect(await counts(page)).toEqual(before)
    // The release laid no step: one Undo takes the loop of the first drag away.
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
  })

  await test.step('Esc in the drag', async () => {
    const before = await counts(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), true, async () => {
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Database". Esc cancels.')
      await page.keyboard.press('Escape')
    })
    await drawn(page, 1)
    expect(await counts(page)).toEqual(before)
  })

  await test.step('a click on the dot with the key held', async () => {
    const [shapes, connectors] = await counts(page)
    await dragFromTheDot(page, null, true)
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors + 1])
    await drawn(page, 1)
    // The name of the new shape is open: Escape closes it and a second lets the shape go.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  })

  await test.step('the same drag without the key, to Database', async () => {
    await viewAtRest(page)
    const [shapes, connectors] = await counts(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), false, async () => {
      await expect(statusLine(page)).toHaveText(/ (Ctrl|Cmd) \+ drag a dot makes a loop\.$/)
    })
    await expect.poll(() => counts(page)).toEqual([shapes, connectors + 1])
    await drawn(page, 1)
  })
})

test('a drag from a dot with the key held, let go on empty space, adds a shape like the first with a loop to it and opens its name; one Undo takes both away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const [shapes, connectors] = await counts(page)
  await drawn(page, 0)
  const drop = await aboveClient(page)
  const dropped = await onThePlane(page, drop)
  let outline!: Outline

  await test.step('held over empty space the line says what a release does there, and nothing is made yet', async () => {
    await dragFromTheDot(page, drop, true, async () => {
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.')
      expect(await counts(page)).toEqual([shapes, connectors])
      expect(await homeLoopCount(page)).toBe(0)
      outline = await test.step('the outline of the shape that a release adds stands at the far end of the ghost', () => outlineHeld(page))
    })
  })

  const made = await test.step('after the release: one shape more like "Client" where the pointer let go, with the loop to it; selected alone, its name open, no loop picked', async () => {
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors])
    await drawn(page, 1)
    const shape = await inHand(page)
    expect(shape).toMatchObject({ alone: true, likeClient: true, nameOpen: true })
    expect(shape.name).not.toBe('Client')
    expect(await picked(page)).toBeNull()
    // On the grid, though the key was still held at the release: half a step from the pointer at the most.
    expect(Math.abs(shape.at.x - dropped.x)).toBeLessThanOrEqual(dropped.grid / 2 + 0.5)
    expect(Math.abs(shape.at.z - dropped.z)).toBeLessThanOrEqual(dropped.grid / 2 + 0.5)
    expect([shape.at.x % dropped.grid, shape.at.z % dropped.grid].map(Math.abs)).toEqual([0, 0])
    return shape
  })

  await test.step('the shape stands where its outline stood, as wide and as deep, and the outline is gone with the ghost', () => standsInItsOutline(page, outline))

  await test.step('a name typed and Enter: the shape wears it', async () => {
    await page.keyboard.type('Cache')
    await page.keyboard.press('Enter')
    await expect.poll(() => nameOf(page, made.id)).toBe('Cache')
  })

  await test.step('one Undo takes the shape and its loop away together; Redo lays both again, the shape with its name', async () => {
    // Here the first name of a new shape is written into the step that made it: one Undo is the whole drop.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => counts(page)).toEqual([shapes, connectors])
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors])
    await drawn(page, 1)
    expect(await nameOf(page, made.id)).toBe('Cache')
  })

  await test.step('over "Route" no outline stands, and back over empty space it stands again; Esc with the pointer still down takes it away with the ghost, and the release then makes nothing: no shape, no loop, no step', async () => {
    await viewAtRest(page)
    const before = await counts(page)
    const route = await shapeOnPage(page, 'n_b')
    // Over empty space above "Route", clear of the shape that stands above "Client" now.
    const aside = { x: route.x, y: (await aboveClient(page)).y }
    await dragFromTheDot(page, aside, true, async () => {
      await outlineHeld(page)
      await glide(page, aside, route)
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". Esc cancels.')
      await expect.poll(() => marksOfADrag(page)).toEqual({ ghost: true, outline: false })
      await glide(page, route, aside)
      await outlineHeld(page)
      await page.keyboard.press('Escape')
      await expect.poll(() => marksOfADrag(page)).toEqual({ ghost: false, outline: false })
    })
    expect(await counts(page)).toEqual(before)
    await drawn(page, 1)
    // The release laid no step: one Undo takes away the shape and the loop of the first drag, which Redo laid again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => counts(page)).toEqual([shapes, connectors])
    await drawn(page, 0)
  })

  await test.step('in the simple interface the same drag adds the shape with its loop and opens its name', async () => {
    await openApp(page, 'mode=2d&sample=tiny&shell=lean')
    await viewAtRest(page)
    const [before] = await counts(page)
    await drawn(page, 0)
    let shown!: Outline
    await dragFromTheDot(page, await aboveClient(page), true, async () => {
      shown = await test.step('the outline of the shape that a release adds stands at the far end of the ghost', () => outlineHeld(page))
    })
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    await drawn(page, 1)
    expect(await inHand(page)).toMatchObject({ alone: true, likeClient: true, nameOpen: true })
    expect(await picked(page)).toBeNull()
    await test.step('the shape stands where its outline stood, as wide and as deep, and the outline is gone with the ghost', () => standsInItsOutline(page, shown))
  })
})

/**
 * How far the line of the ghost of a drag stands up right now, in the diagram's units: its highest point over its
 * lowest. Zero where the stage draws no ghost.
 */
const ghostStandsUp = (page: Page) =>
  page.evaluate(() => {
    type GhostLine = { isLineSegments2?: boolean; geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } }
    const scene = window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { children: GhostLine[] } | undefined }
    // The line of the ghost is the first thing drawn of it. Each of its points is three numbers: the second is its height.
    const line = scene.getObjectByName('home-loop-draft')?.children[0]
    if (!line?.isLineSegments2) return 0
    const heights = Array.from(line.geometry.attributes.instanceStart.data.array).filter((_, at) => at % 3 === 1)
    return Math.max(...heights) - Math.min(...heights)
  })

test('in the 3D view a drag from a dot with the key held makes a loop to another shape, its ghost standing up as the arch it will be; let go on empty space it adds a shape like the first with a loop to it; without the key it pulls a connector', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=3d&sample=tiny')
  await viewAtRest(page)
  const [shapes, connectors] = await counts(page)
  await drawn(page, 0)

  await test.step('to "Route": the ghost stands up while the pointer is down; the release makes the loop, an arch, picked; one Undo takes it away', async () => {
    await dragFromTheDot(page, await shapeOnPage(page, 'n_b'), true, async () => {
      expect(await homeLoopCount(page)).toBe(0)
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". Esc cancels.')
      await expect.poll(() => ghostStandsUp(page)).toBeGreaterThan(20)
    })
    await drawn(page, 1)
    const loop = await picked(page)
    expect(loop).not.toBeNull()
    expect(await selected(page)).toBe(0)
    expect(await counts(page)).toEqual([shapes, connectors])
    const heights = await homeLoopHeights(page, loop!)
    expect(heights!.highest).toBeGreaterThan(heights!.lowest + 20)
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
  })

  await test.step('to empty space: the line says what a release does there; the release adds a shape like "Client" on the grid with the loop to it, its name open; one Undo takes both away', async () => {
    await viewAtRest(page)
    let outline!: Outline
    await dragFromTheDot(page, await aboveClient(page), true, async () => {
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.')
      expect(await counts(page)).toEqual([shapes, connectors])
      expect(await homeLoopCount(page)).toBe(0)
      outline = await test.step('the outline of the shape that a release adds stands at the far end of the ghost, at its base and at its top', () => outlineHeld(page))
    })
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors])
    await drawn(page, 1)
    const shape = await inHand(page)
    expect(shape).toMatchObject({ alone: true, likeClient: true, nameOpen: true })
    expect(await picked(page)).toBeNull()
    await test.step('the shape stands where its outline stood, as wide, as deep and as high, and the outline is gone with the ghost', () => standsInItsOutline(page, outline))
    const grid = await page.evaluate(() => window.__app.useDoc.getState().doc.settings.gridSize as number)
    expect([shape.at.x % grid, shape.at.z % grid].map(Math.abs)).toEqual([0, 0])
    await page.keyboard.type('Cache')
    await page.keyboard.press('Enter')
    await expect.poll(() => nameOf(page, shape.id)).toBe('Cache')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => counts(page)).toEqual([shapes, connectors])
    await drawn(page, 0)
  })

  await test.step('without the key, to "Database": the line ends with how a loop is made, and the release makes a connector and no loop', async () => {
    await viewAtRest(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), false, async () => {
      await expect(statusLine(page)).toHaveText(/ (Ctrl|Cmd) \+ drag a dot makes a loop\.$/)
    })
    await expect.poll(() => counts(page)).toEqual([shapes, connectors + 1])
    await drawn(page, 0)
  })

  await test.step('in the simple interface the drag to "Route" makes the loop, picked', async () => {
    await openApp(page, 'mode=3d&sample=tiny&shell=lean')
    await viewAtRest(page)
    await drawn(page, 0)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_b'), true)
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
  })

  await test.step('in the simple interface a drag over empty space shows the outline of the shape that a release adds, and the shape comes to stand in it', async () => {
    await viewAtRest(page)
    const [before] = await counts(page)
    let outline!: Outline
    await dragFromTheDot(page, await aboveClient(page), true, async () => {
      outline = await outlineHeld(page)
    })
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    await drawn(page, 2)
    expect(await inHand(page)).toMatchObject({ alone: true, likeClient: true, nameOpen: true })
    await standsInItsOutline(page, outline)
  })
})

/**
 * With the Connector tool in hand, presses the middle of "Client" and drags to `to`, with the key held at the
 * press or without it; `held` runs with the pointer still down there. The key is let go after the release.
 */
async function dragWithTheTool(page: Page, to: Spot, withKey: boolean, held: () => Promise<void> = async () => {}): Promise<void> {
  if ((await ui<string>(page, 'tool')) !== 'connect') await page.keyboard.press('c')
  await expect.poll(() => ui<string>(page, 'tool')).toBe('connect')
  const client = await shapeOnPage(page, 'n_a')
  await page.mouse.move(client.x, client.y, { steps: 6 })
  if (withKey) await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  await glide(page, client, to)
  await held()
  await page.mouse.up()
  if (withKey) await page.keyboard.up('ControlOrMeta')
}

const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** What says that a click would pick the loop under the pointer: the cursor that the stage asks for, and whether the scene holds the ring of a home. */
const lightOfALoop = (page: Page) =>
  page.evaluate(() => ({
    cursor: document.querySelector<HTMLElement>('[data-testid="stage"]')?.style.cursor,
    ring: window.__app.bridge.root!.scene.getObjectByName('home-ring') !== undefined,
  }))

test('with the Connector tool a drag from the middle of a shape with the key held makes a loop to another shape; let go on empty space, and without the key, it makes none', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const [shapes, connectors] = await counts(page)
  await drawn(page, 0)

  await test.step('the tool at rest names the key that makes a loop', async () => {
    await page.keyboard.press('c')
    await expect(statusLine(page)).toHaveText(/^Drag from one shape to another, or click one and then the other\. (Ctrl|Cmd) \+ drag makes a loop\. Esc goes back to selecting\.$/)
  })

  await test.step('with the key, to "Route": nothing is made while the pointer is down; the release makes one loop, picked, with the Select tool in hand; Undo takes it away', async () => {
    await dragWithTheTool(page, await shapeOnPage(page, 'n_b'), true, async () => {
      expect(await homeLoopCount(page)).toBe(0)
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". Esc cancels.')
      expect(await marksOfADrag(page)).toEqual({ ghost: true, outline: false })
    })
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    expect(await ui<string>(page, 'tool')).toBe('select')
    expect(await counts(page)).toEqual([shapes, connectors])
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
  })

  await test.step('with the key, let go on empty space: no loop, no shape and no step of Undo more, and the tool stays in hand', async () => {
    await viewAtRest(page)
    const steps = await undoSteps(page)
    await dragWithTheTool(page, await aboveClient(page), true, async () => {
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop. Esc cancels.')
      expect(await marksOfADrag(page)).toEqual({ ghost: true, outline: false })
    })
    await expect(statusLine(page)).toHaveText(/ drag makes a loop\. Esc goes back to selecting\.$/)
    expect(await homeLoopCount(page)).toBe(0)
    expect(await counts(page)).toEqual([shapes, connectors])
    expect(await undoSteps(page)).toBe(steps)
    expect(await ui<string>(page, 'tool')).toBe('connect')
  })

  await test.step('without the key, to "Route": one connector more and no loop', async () => {
    await dragWithTheTool(page, await shapeOnPage(page, 'n_b'), false)
    await expect.poll(() => counts(page)).toEqual([shapes, connectors + 1])
    await drawn(page, 0)
  })

  await test.step('in the 3D view the drag with the key makes one loop', async () => {
    await openApp(page, 'mode=3d&sample=tiny')
    await viewAtRest(page)
    await drawn(page, 0)
    await dragWithTheTool(page, await shapeOnPage(page, 'n_b'), true)
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
  })

  const made = await test.step('the pointer at rest on the line of the loop: the stage shows the cursor of a connector and the home wears its ring; off the line both are gone', async () => {
    const made = (await picked(page))!
    const empty = await aboveClient(page)
    // A click on empty space lets the picked loop go: its home wears the ring no more.
    await page.mouse.click(empty.x, empty.y)
    await expect.poll(() => picked(page)).toBeNull()
    await expect.poll(() => lightOfALoop(page)).toEqual({ cursor: '', ring: false })
    const onTheLine = (await homeLoopPoint(page, made))!
    await page.mouse.move(onTheLine.x, onTheLine.y, { steps: 6 })
    await expect.poll(() => lightOfALoop(page)).toEqual({ cursor: 'pointer', ring: true })
    await page.mouse.move(empty.x, empty.y, { steps: 6 })
    await expect.poll(() => lightOfALoop(page)).toEqual({ cursor: '', ring: false })
    return made
  })

  await test.step('the light of a loop goes when the list of commands opens over the pointer and when the window loses focus, and comes back where the pointer rests on the line again', async () => {
    const empty = await aboveClient(page)
    const onTheLine = (await homeLoopPoint(page, made))!
    const lit = { cursor: 'pointer', ring: true }
    const dark = { cursor: '', ring: false }
    const restOnTheLine = async (): Promise<void> => {
      await page.mouse.move(empty.x, empty.y, { steps: 6 })
      await page.mouse.move(onTheLine.x, onTheLine.y, { steps: 6 })
      await expect.poll(() => lightOfALoop(page)).toEqual(lit)
    }
    await restOnTheLine()
    await pressChord(page, 'Mod+K', 'windows')
    await expect(page.locator('.palette__field input')).toBeFocused()
    await page.mouse.move(onTheLine.x + 1, onTheLine.y)
    await expect.poll(() => lightOfALoop(page)).toEqual(dark)
    await page.keyboard.press('Escape')
    await restOnTheLine()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect.poll(() => lightOfALoop(page)).toEqual(dark)
    await restOnTheLine()
    await page.mouse.move(empty.x, empty.y, { steps: 6 })
    await expect.poll(() => lightOfALoop(page)).toEqual(dark)
  })
})

test('another drawing opens in the middle of a drag: the drag ends there and letting go adds nothing to the drawing that opened', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const [shapes, connectors] = await counts(page)
  await drawn(page, 0)
  const asItStood = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
  /** Opens the drawing as it stood before any drag, as another drawing: the same shapes at the same places. */
  const openACopy = (name: string) =>
    page.evaluate(([json, as]) => window.__app.useDoc.getState().setDocument({ ...JSON.parse(json), id: 'd_' + as.replaceAll(' ', '_'), name: as }), [asItStood, name])
  const drawingName = () => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
  const noMarks = { ghost: false, outline: false }

  await test.step('a loop drawn out with the Connector tool: its ghost goes when the copy opens, and the release makes no loop, no connector and no step of Undo', async () => {
    await dragWithTheTool(page, await shapeOnPage(page, 'n_b'), true, async () => {
      await expect.poll(() => marksOfADrag(page)).toEqual({ ghost: true, outline: false })
      await openACopy('First copy')
      await expect.poll(() => ui<string | null>(page, 'gesture')).toBeNull()
      await expect.poll(() => marksOfADrag(page)).toEqual(noMarks)
    })
    await viewAtRest(page)
    expect(await drawingName()).toBe('First copy')
    expect(await homeLoopCount(page)).toBe(0)
    expect(await counts(page)).toEqual([shapes, connectors])
    expect(await undoSteps(page)).toBe(0)
  })

  await test.step('a shape moved half way with the Select tool: let go where it is after the copy opened, it stands where the copy has it; then a click selects a shape', async () => {
    await page.keyboard.press('Escape')
    await expect.poll(() => ui<string>(page, 'tool')).toBe('select')
    const home = await nodePosition(page, 'n_a')
    const client = await shapeOnPage(page, 'n_a')
    await page.mouse.move(client.x, client.y, { steps: 6 })
    await page.mouse.down()
    await glide(page, client, await aboveClient(page))
    await expect.poll(() => nodePosition(page, 'n_a')).not.toEqual(home)
    await openACopy('Second copy')
    await expect.poll(() => ui<string | null>(page, 'gesture')).toBeNull()
    await page.mouse.up()
    await viewAtRest(page)
    expect(await drawingName()).toBe('Second copy')
    expect(await nodePosition(page, 'n_a')).toEqual(home)
    expect(await undoSteps(page)).toBe(0)
    expect(errors).toHaveLength(0)
    const route = await shapeOnPage(page, 'n_b')
    await page.mouse.click(route.x, route.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])).toEqual(['n_b'])
  })
})

test('another drawing opens while a handle is held or a shape is dragged out of the left bar: it is let go there and letting go adds nothing to the drawing that opened', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const shapes = await nodeCount(page)
  const asItStood = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
  /** Opens the drawing as it stood before any press, as another drawing: the same shapes at the same places. */
  const openACopy = (name: string) =>
    page.evaluate(([json, as]) => window.__app.useDoc.getState().setDocument({ ...JSON.parse(json), id: 'd_' + as.replaceAll(' ', '_'), name: as }), [asItStood, name])
  const drawingName = () => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
  /** Every shape with its place and its size, as the drawing on the stage has them. */
  const shapesNow = () =>
    page.evaluate(() => JSON.stringify(Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; position: unknown; size: unknown }>).map((node) => [node.id, node.position, node.size])))
  const shapesAsOpened = await shapesNow()
  /** Selects the shape and presses the handle of its corner. */
  const pressCorner = async (): Promise<Spot> => {
    const shape = await shapeOnPage(page, 'n_a')
    await page.mouse.click(shape.x, shape.y)
    await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
    const corner = (await handle(page, 'resize:se'))!
    await page.mouse.move(corner.x, corner.y, { steps: 4 })
    await page.mouse.down()
    return corner
  }

  await test.step('a corner handle pressed and not yet dragged: after the copy opened, 130 px of travel and the release change no shape and make no step of Undo', async () => {
    const corner = await pressCorner()
    await openACopy('First copy')
    await page.mouse.move(corner.x + 130, corner.y + 60, { steps: 8 })
    expect(await ui<string | null>(page, 'gesture')).toBeNull()
    await page.mouse.up()
    await viewAtRest(page)
    expect([await drawingName(), await shapesNow()]).toEqual(['First copy', shapesAsOpened])
    expect(await undoSteps(page)).toBe(0)
  })

  await test.step('a corner handle dragged half way: the drag ends when the copy opens, before the pointer moves again, and the release writes nothing', async () => {
    const corner = await pressCorner()
    await page.mouse.move(corner.x + 60, corner.y + 30, { steps: 6 })
    await expect.poll(() => ui<string | null>(page, 'gesture')).not.toBeNull()
    await expect.poll(() => shapesNow()).not.toBe(shapesAsOpened)
    await openACopy('Second copy')
    await expect.poll(() => ui<string | null>(page, 'gesture')).toBeNull()
    await page.mouse.up()
    await viewAtRest(page)
    expect([await drawingName(), await shapesNow()]).toEqual(['Second copy', shapesAsOpened])
    expect(await undoSteps(page)).toBe(0)
  })

  await test.step('a shape carried out of the left bar: after the copy opened nothing is armed, and letting go over the diagram drops nothing', async () => {
    const button = (await page.locator('[data-rail="family"]').first().boundingBox())!
    const empty = await aboveClient(page)
    await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2, { steps: 4 })
    await page.mouse.down()
    await page.mouse.move(empty.x, empty.y, { steps: 10 })
    await expect.poll(() => ui<string>(page, 'tool')).toBe('place')
    await openACopy('Third copy')
    await expect.poll(() => ui<string>(page, 'tool')).toBe('select')
    await page.mouse.up()
    await viewAtRest(page)
    expect(await nodeCount(page)).toBe(shapes)
    expect([await drawingName(), await shapesNow()]).toEqual(['Third copy', shapesAsOpened])
    expect(await undoSteps(page)).toBe(0)
    expect(errors).toHaveLength(0)
  })
})

test('a shape or a corner dragged away and brought back adds no step of Undo; let go one step away it adds one', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  /** Every shape with its place and its size, as the drawing on the stage has them. */
  const shapesNow = () =>
    page.evaluate(() => JSON.stringify(Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; position: unknown; size: unknown }>).map((node) => [node.id, node.position, node.size])))
  const shapesAsOpened = await shapesNow()
  const pickedShapes = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
  const dragEnded = () => expect.poll(() => ui<string | null>(page, 'gesture')).toBeNull()

  await test.step('a shape carried 130 px away and back to where it was pressed, then let go: no step of Undo, every shape where it stood, the shape selected', async () => {
    const steps = await undoSteps(page)
    const shape = await shapeOnPage(page, 'n_a')
    await page.mouse.move(shape.x, shape.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.move(shape.x + 130, shape.y + 60, { steps: 8 })
    await expect.poll(() => shapesNow()).not.toBe(shapesAsOpened)
    await page.mouse.move(shape.x, shape.y, { steps: 8 })
    await expect.poll(() => shapesNow()).toBe(shapesAsOpened)
    await page.mouse.up()
    await dragEnded()
    expect([await undoSteps(page), await shapesNow()]).toEqual([steps, shapesAsOpened])
    expect(await pickedShapes()).toEqual(['n_a'])
  })

  await test.step('the same shape standing off the grid, carried away and back to two pixels beside where it was pressed: it stands off the grid as it stood, with no step of Undo more', async () => {
    await page.evaluate(() => {
      const { useDoc } = window.__app
      const { x, z } = useDoc.getState().doc.nodes.n_a.position as { x: number; z: number }
      useDoc.getState().updateNode('n_a', { position: { x: x + 7.3, z: z + 3.1 } })
    })
    const [steps, shapesOffTheGrid] = [await undoSteps(page), await shapesNow()]
    const shape = await shapeOnPage(page, 'n_a')
    await page.mouse.move(shape.x, shape.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.move(shape.x + 130, shape.y + 60, { steps: 8 })
    await expect.poll(() => shapesNow()).not.toBe(shapesOffTheGrid)
    await page.mouse.move(shape.x + 2, shape.y, { steps: 8 })
    await expect.poll(() => shapesNow()).toBe(shapesOffTheGrid)
    await page.mouse.up()
    await dragEnded()
    expect([await undoSteps(page), await shapesNow()]).toEqual([steps, shapesOffTheGrid])
    // The shape goes back on the grid for the steps that follow.
    await page.evaluate(() => window.__app.useDoc.getState().undo())
    expect(await shapesNow()).toBe(shapesAsOpened)
  })

  await test.step('the corner handle of the selected shape dragged away and back to where it was pressed: no step of Undo and the size as it was', async () => {
    const steps = await undoSteps(page)
    await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
    const corner = (await handle(page, 'resize:se'))!
    await page.mouse.move(corner.x, corner.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.move(corner.x + 60, corner.y + 30, { steps: 6 })
    await expect.poll(() => shapesNow()).not.toBe(shapesAsOpened)
    await page.mouse.move(corner.x, corner.y, { steps: 6 })
    await expect.poll(() => shapesNow()).toBe(shapesAsOpened)
    await page.mouse.up()
    await dragEnded()
    expect([await undoSteps(page), await shapesNow()]).toEqual([steps, shapesAsOpened])
  })

  await test.step('the shape carried away and let go there: one step of Undo more, and Undo by its key puts it back', async () => {
    const steps = await undoSteps(page)
    const shape = await shapeOnPage(page, 'n_a')
    await page.mouse.move(shape.x, shape.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.move(shape.x + 130, shape.y + 60, { steps: 8 })
    await expect.poll(() => shapesNow()).not.toBe(shapesAsOpened)
    await page.mouse.up()
    await expect.poll(() => undoSteps(page)).toBe(steps + 1)
    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(() => shapesNow()).toBe(shapesAsOpened)
    expect(await undoSteps(page)).toBe(steps)
    expect(errors).toHaveLength(0)
  })
})
