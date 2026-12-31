import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodePosition, openApp, settled, shapeOnPage, ui, viewAtRest, wholeOnStage } from './helpers.ts'
import { pressChord } from './keys.ts'

/*
 * What "Arrange the shapes" arranges: everything, the selected shapes, or the layer in hand. By a real pointer,
 * in the flat view of both interfaces, on the example "Layered system": three layers with connectors between
 * them. Every place is read from the drawing once it is written.
 *
 * And what a person sees of the layer in hand after it was arranged: all of it. On "Layered system" the middle
 * layer goes clear of its neighbours, out of the view, and the view is fitted; on "Ticket to merged pull request"
 * the layer stays in view and the camera stays where it was.
 */

interface Place {
  x: number
  z: number
}
type Point = { x: number; y: number }
interface Shape {
  id: string
  layer: string
  label: string
  zone: boolean
}

/** Every shape of the open drawing with the name of its layer, the zones too. */
const shapesOf = (page: Page): Promise<Shape[]> =>
  page.evaluate(() => {
    const doc = window.__app.useDoc.getState().doc as { layers: Array<{ id: string; name: string }>; nodes: Record<string, { id: string; layerId: string; label: string; kind: string }> }
    const names = new Map(doc.layers.map((layer) => [layer.id, layer.name]))
    return Object.values(doc.nodes).map((node) => ({ id: node.id, layer: names.get(node.layerId) ?? '', label: node.label, zone: node.kind === 'zone' }))
  })
const placesOf = async (page: Page, shapes: readonly Shape[]): Promise<Record<string, Place>> =>
  Object.fromEntries(await Promise.all(shapes.map(async (shape) => [shape.id, { ...(await nodePosition(page, shape.id)) }] as const)))
/** The shapes that stand elsewhere than in `before`. */
const movedSince = async (page: Page, shapes: readonly Shape[], before: Record<string, Place>): Promise<Shape[]> => {
  const now = await placesOf(page, shapes)
  return shapes.filter((shape) => now[shape.id].x !== before[shape.id].x || now[shape.id].z !== before[shape.id].z)
}
const selection = (page: Page) => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
const layerInHand = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    return (useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((layer) => layer.id === useUI.getState().activeLayerId)?.name
  })
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
/** The camera's pose, as one text. */
const pose = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose())) as Promise<string>

/** How long a plan may take that is worked out beside the page: from a server of a checkout its worker loads one module at a time. */
const PLANNED = { timeout: 30_000 }

/** From now on every message that the app says is kept on the page, for `said`: not the line that stands while a plan is under way, which only a larger drawing has. */
const listenForMessages = (page: Page) =>
  page.evaluate(() => {
    const kept: string[] = []
    ;(window as unknown as { saidSince: string[] }).saidSince = kept
    const store = window.__app.useUI as unknown as { subscribe: (heard: (now: { toasts: Array<{ message: string; action?: string }> }, was: { toasts: unknown[] }) => void) => void }
    store.subscribe((now, was) => {
      for (const toast of now.toasts) if (!was.toasts.includes(toast) && toast.action !== 'arrange.stop') kept.push(toast.message)
    })
  })
const said = (page: Page) => page.evaluate(() => (window as unknown as { saidSince: string[] }).saidSince)

/** Where a shape is on the page once the view rests. */
async function at(page: Page, id: string): Promise<Point> {
  await viewAtRest(page)
  return shapeOnPage(page, id)
}

/**
 * A place on the stage with nothing under the pointer: of a coarse grid of places on the canvas, the one that is
 * farthest from every shape and over which the app says that neither a shape nor a connector is under the pointer.
 */
async function emptyStage(page: Page, shapes: readonly Shape[]): Promise<Point> {
  await viewAtRest(page)
  const taken = await Promise.all(shapes.map((shape) => shapeOnPage(page, shape.id)))
  const free = await page.evaluate((points) => {
    const canvas = window.__app.bridge.root!.gl.domElement
    const box = canvas.getBoundingClientRect()
    const places: Array<{ x: number; y: number; room: number }> = []
    for (let i = 1; i < 12; i++) {
      for (let j = 1; j < 9; j++) {
        const x = Math.round(box.left + (box.width * i) / 12)
        const y = Math.round(box.top + (box.height * j) / 9)
        if (document.elementFromPoint(x, y) !== canvas) continue
        places.push({ x, y, room: Math.min(...points.map((point) => Math.hypot(point.x - x, point.y - y))) })
      }
    }
    return places.sort((a, b) => b.room - a.room)
  }, taken)
  for (const place of free) {
    await page.mouse.move(place.x, place.y, { steps: 2 })
    await settled(page)
    if ((await ui(page, 'hoveredNodeId')) === null && (await ui(page, 'hoveredEdgeId')) === null) return { x: place.x, y: place.y }
  }
  throw new Error('no empty place on the stage')
}

/** The rows of an open menu and of the sub-lists that open from it, by the words each begins with: the last is pressed. */
async function choose(page: Page, rows: readonly string[]): Promise<void> {
  for (const [level, words] of rows.entries()) {
    const row = page
      .locator('.k-menu')
      .nth(level)
      .locator(':scope > [role^="menuitem"]')
      .filter({ hasText: new RegExp(`^${words}`) })
    await expect(row).toHaveCount(1)
    if (level < rows.length - 1) await row.hover()
    else await row.click()
  }
  await expect(page.locator('.k-menu')).toHaveCount(0)
}

/** A press of the menu bar's Arrange in the classic interface, of a right click on the empty stage in the simple one. */
async function press(page: Page, shell: 'classic' | 'simple', shapes: readonly Shape[], inMenuBar: string, onRightClick: string): Promise<void> {
  if (shell === 'classic') {
    await page.getByRole('menubar').getByRole('menuitem', { name: 'Arrange', exact: true }).click()
    await choose(page, ['Arrange the shapes', inMenuBar])
  } else {
    const empty = await emptyStage(page, shapes)
    await page.mouse.click(empty.x, empty.y, { button: 'right' })
    await choose(page, ['Auto arrange', onRightClick])
  }
}

/** Takes the layer of a shape in hand: a click on the shape takes its layer in hand, a click on the empty stage lets the shape go. */
async function takeInHand(page: Page, shape: Shape, shapes: readonly Shape[]): Promise<void> {
  const held = await at(page, shape.id)
  await page.mouse.click(held.x, held.y)
  await expect.poll(async () => (await selection(page)).nodeIds).toEqual([shape.id])
  const empty = await emptyStage(page, shapes)
  await page.mouse.click(empty.x, empty.y)
  await expect.poll(async () => (await selection(page)).nodeIds).toEqual([])
  expect(await layerInHand(page)).toBe(shape.layer)
}

const UNDO = 'Mod+Z'

const LOOSE = ['a', 'b', 'c', 'd', 'e']
const PAIR = ['near', 'far']
/** How the two shapes of the group stand to each other: no arrangement sets two shapes so. */
const APART = { x: 140, z: 440 }

/**
 * A drawing as a file: the page's own drawing with its shapes replaced by five loose boxes that lie on each other
 * and two more, a group, that stand `APART`. All on one layer.
 */
async function fileWithAGroupApart(page: Page) {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, object> })
  const [box] = Object.values(own.nodes)
  const shape = (id: string, x: number, z: number, word?: string) => [id, { ...box, id, label: id, position: { x, z }, ...(word ? { groupId: word } : {}) }]
  const nodes = Object.fromEntries([
    ...LOOSE.map((id, at) => shape(id, at * 20, at * 20)),
    shape(PAIR[0], 600, -300, 'u_p7m2x4kd'),
    shape(PAIR[1], 600 + APART.x, -300 + APART.z, 'u_p7m2x4kd'),
  ])
  const { format, version, settings, layers, groundLayerId } = own
  const drawing = { format, version, id: 'd_group_apart', name: 'Group apart', settings, layers, groundLayerId, nodes, edges: {}, views: [] }
  return { name: 'Group apart.superglass.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(drawing)) }
}

/** How many long shapes `fileOfLongShapes` holds. */
const LONG = 24
/** What the app says of an arrangement that would set four of them outside the drawing. */
const OUTSIDE = 'Arranging would put 4 shapes outside the drawing. Nothing moved. Make the largest shapes smaller.'

/**
 * A drawing as a file: the page's own drawing with its shapes replaced by two dozen boxes on one spot, each 600
 * wide and as deep as a shape may be. Set one in a row they are longer than a drawing.
 */
async function fileOfLongShapes(page: Page) {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, { size: object }> })
  const [box] = Object.values(own.nodes)
  const nodes = Object.fromEntries(Array.from({ length: LONG }, (_, at) => [`long${at}`, { ...box, id: `long${at}`, label: `long${at}`, position: { x: 0, z: 0 }, size: { ...box.size, width: 600, depth: 100_000 } }]))
  const { format, version, settings, layers, groundLayerId } = own
  const drawing = { format, version, id: 'd_long_shapes', name: 'Long shapes', settings, layers, groundLayerId, nodes, edges: {}, views: [] }
  return { name: 'Long shapes.superglass.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(drawing)) }
}

/** Pairs of shapes of the open drawing whose footprints lie on each other. */
const lyingOnEachOther = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const shapes = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; position: Place; size: { width: number; depth: number } }>)
    const out: string[] = []
    for (const [at, a] of shapes.entries()) {
      for (const b of shapes.slice(at + 1)) {
        if (Math.abs(a.position.x - b.position.x) < (a.size.width + b.size.width) / 2 && Math.abs(a.position.z - b.position.z) < (a.size.depth + b.size.depth) / 2) out.push(`${a.id} / ${b.id}`)
      }
    }
    return out
  })

for (const [name, shell] of [
  ['classic', '&shell=full'],
  ['simple', '&shell=lean'],
] as const) {
  test(`${name} interface, flat view: the three scopes of an arrangement: nothing selected arranges every layer, two selected shapes are arranged among themselves, and This layer arranges the layer in hand while the shapes of the other layers stay where they are; each is one step of Undo`, async ({ page }) => {
    // Many steps by a real pointer, each after the view rests: three times the time of a short case.
    test.slow()
    const errors = await openApp(page, `sample=layered-system&mode=2d${shell}`)
    const shapes = await shapesOf(page)
    const layers = [...new Set(shapes.map((shape) => shape.layer))]
    expect(layers.length).toBe(3)
    const byLabel = (label: string): Shape => shapes.find((shape) => shape.label === label && !shape.zone)!
    const start = await placesOf(page, shapes)
    const steps = await undoSteps(page)
    await listenForMessages(page)

    const arrange = (inMenuBar: string, onRightClick: string): Promise<void> => press(page, name, shapes, inMenuBar, onRightClick)
    /** One Undo by its key puts every shape back, and the steps that can be undone are as many as before the press. */
    const undoPutsBack = async (): Promise<void> => {
      expect(await undoSteps(page)).toBe(steps + 1)
      await pressChord(page, UNDO, 'windows')
      await expect.poll(() => movedSince(page, shapes, start)).toEqual([])
      expect(await undoSteps(page)).toBe(steps)
    }

    // (a) Nothing selected: every layer is arranged, and the message counts the shapes.
    expect((await selection(page)).nodeIds).toEqual([])
    await arrange('Left to right', 'Arrange the shapes left to right')
    await expect.poll(async () => new Set((await movedSince(page, shapes, start)).map((shape) => shape.layer)).size, PLANNED).toBeGreaterThan(1)
    await viewAtRest(page)
    const everything = await movedSince(page, shapes, start)
    expect(await said(page)).toContainEqual(expect.stringMatching(new RegExp(`^Arranged ${everything.length} shapes on ${new Set(everything.map((shape) => shape.layer)).size} layers, left to right\\.`)))
    await undoPutsBack()
    await viewAtRest(page)

    // (b) Two shapes of one layer, selected by a click and a click with Shift: only those two move.
    const pair = [byLabel('API gateway'), byLabel('Catalog')]
    expect(pair[0].layer).toBe(pair[1].layer)
    const first = await at(page, pair[0].id)
    await page.mouse.click(first.x, first.y)
    const second = await at(page, pair[1].id)
    await page.keyboard.down('Shift')
    await page.mouse.click(second.x, second.y)
    await page.keyboard.up('Shift')
    await expect.poll(async () => (await selection(page)).nodeIds.sort()).toEqual(pair.map((shape) => shape.id).sort())
    await page.mouse.click(second.x, second.y, { button: 'right' })
    await choose(page, ['More', 'Arrange these shapes', 'Left to right'])
    await expect.poll(async () => (await movedSince(page, shapes, start)).length, PLANNED).toBeGreaterThan(0)
    for (const shape of await movedSince(page, shapes, start)) expect(pair, shape.label).toContainEqual(shape)
    await undoPutsBack()

    // (c) The layer in hand: a click on a shape of the middle layer takes that layer in hand, a click on the
    // empty stage lets the shape go.
    const middle = pair[0].layer
    expect(layers.indexOf(middle), 'the layer in hand has a layer on either side').toBeGreaterThan(-1)
    const others = shapes.filter((shape) => shape.layer !== middle)
    expect(new Set(others.map((shape) => shape.layer)).size).toBe(2)
    await takeInHand(page, pair[0], shapes)

    for (const [way, inMenuBar, onRightClick] of [
      ['left to right', 'This layer, left to right', 'Arrange this layer left to right'],
      ['top to bottom', 'This layer, top to bottom', 'Arrange this layer top to bottom'],
    ] as const) {
      const heard = (await said(page)).length
      await arrange(inMenuBar, onRightClick)
      await expect.poll(async () => (await movedSince(page, shapes, start)).length, PLANNED).toBeGreaterThan(0)
      const moved = await movedSince(page, shapes, start)
      // Every shape of the two other layers stands where it stood, to the unit.
      expect(moved.filter((shape) => shape.layer !== middle)).toEqual([])
      expect(await placesOf(page, others)).toEqual(Object.fromEntries(others.map((shape) => [shape.id, start[shape.id]])))
      // The first message names the layer.
      expect((await said(page)).slice(heard)[0]).toMatch(new RegExp(`^Arranged ${moved.length} shapes? on ${middle}, ${way}\\. `))
      expect(await selection(page)).toEqual({ nodeIds: [], edgeIds: [] })
      expect(await layerInHand(page)).toBe(middle)
      await undoPutsBack()
    }
    expect(errors).toEqual([])
  })

  test(`${name} interface, flat view: a layer that This layer moved out of the view is shown whole again, and Undo leaves the view there; a layer that stays in view moves no camera`, async ({ page }) => {
    // Two examples, each pressed by a real pointer after the view rests: three times the time of a short case.
    test.slow()
    /** The example on the stage, the layer of this name taken in hand by a click on its first shape, and the view at rest. */
    const withInHand = async (sample: string, layer: string) => {
      const errors = await openApp(page, `sample=${sample}&mode=2d${shell}`)
      const shapes = await shapesOf(page)
      const onLayer = shapes.filter((shape) => shape.layer === layer)
      expect(onLayer.filter((shape) => !shape.zone).length, layer).toBeGreaterThan(1)
      const start = await placesOf(page, shapes)
      await takeInHand(page, onLayer.find((shape) => !shape.zone)!, shapes)
      await viewAtRest(page)
      for (const shape of onLayer) expect(await wholeOnStage(page, shape.id), shape.label).toBe(true)
      return { errors, shapes, onLayer, start, stood: await pose(page) }
    }
    /** "This layer, left to right", until its shapes are written and the view rests. */
    const leftToRight = async (shapes: readonly Shape[], start: Record<string, Place>): Promise<void> => {
      await press(page, name, shapes, 'This layer, left to right', 'Arrange this layer left to right')
      await expect.poll(async () => (await movedSince(page, shapes, start)).length, PLANNED).toBeGreaterThan(0)
      await viewAtRest(page)
    }

    // The middle layer of "Layered system" goes clear of its two neighbours, far from where the view was.
    const far = await withInHand('layered-system', 'Services')
    await leftToRight(far.shapes, far.start)
    for (const shape of far.onLayer) expect(await wholeOnStage(page, shape.id), shape.label).toBe(true)
    const fitted = await pose(page)
    expect(fitted).not.toBe(far.stood)
    // Undo puts the shapes back and leaves the view where the fit put it.
    await pressChord(page, UNDO, 'windows')
    await expect.poll(() => movedSince(page, far.shapes, far.start)).toEqual([])
    await viewAtRest(page)
    expect(await pose(page)).toBe(fitted)
    expect(far.errors).toEqual([])

    // A layer of "Ticket to merged pull request" is lined up where it stands: nothing of it leaves the view.
    const near = await withInHand('ticket-to-pull-request', 'The line')
    await leftToRight(near.shapes, near.start)
    for (const shape of near.onLayer) expect(await wholeOnStage(page, shape.id), shape.label).toBe(true)
    expect(await pose(page)).toBe(near.stood)
    expect(near.errors).toEqual([])
  })

  test(`${name} interface, flat view: Arrange the shapes keeps a group of shapes together: the group moves as one, its shapes stand to each other as they stood, and one Undo puts everything back`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d${shell}`)
    const chooser = page.waitForEvent('filechooser')
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+o')
    await (await chooser).setFiles(await fileWithAGroupApart(page))
    await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual([...LOOSE, ...PAIR])
    const shapes = await shapesOf(page)
    const start = await placesOf(page, shapes)
    const steps = await undoSteps(page)
    const apart = async (): Promise<Place> => {
      const now = await placesOf(page, shapes)
      return { x: now[PAIR[1]].x - now[PAIR[0]].x, z: now[PAIR[1]].z - now[PAIR[0]].z }
    }
    expect(await apart()).toEqual(APART)
    expect(await lyingOnEachOther(page)).not.toEqual([])
    expect((await selection(page)).nodeIds).toEqual([])

    await press(page, name, shapes, 'Left to right', 'Arrange the shapes left to right')
    await expect.poll(async () => (await movedSince(page, shapes, start)).map((shape) => shape.id)).toEqual(expect.arrayContaining(PAIR))
    await viewAtRest(page)
    expect(await apart()).toEqual(APART)
    expect(await lyingOnEachOther(page)).toEqual([])

    expect(await undoSteps(page)).toBe(steps + 1)
    await pressChord(page, UNDO, 'windows')
    await expect.poll(() => movedSince(page, shapes, start)).toEqual([])
    expect(await undoSteps(page)).toBe(steps)
    expect(errors).toEqual([])
  })

  test(`${name} interface, flat view: Arrange the shapes leaves a drawing whose arrangement a file cannot hold as it is: one message says what to do, no shape moves and Undo gets no step`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d${shell}`)
    const chooser = page.waitForEvent('filechooser')
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+o')
    await (await chooser).setFiles(await fileOfLongShapes(page))
    await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(LONG)
    await viewAtRest(page)
    const shapes = await shapesOf(page)
    const start = await placesOf(page, shapes)
    const steps = await undoSteps(page)
    const messagesUp = () => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: unknown[] }).toasts.length)
    // What opening the file said has gone: the app does not say a thing twice while it is still up.
    await expect.poll(messagesUp, { timeout: 15_000 }).toBe(0)
    await listenForMessages(page)

    await press(page, name, shapes, 'Left to right', 'Arrange the shapes left to right')
    await expect.poll(() => said(page), PLANNED).toEqual([OUTSIDE])
    expect(await movedSince(page, shapes, start)).toEqual([])
    expect(await undoSteps(page)).toBe(steps)

    await expect.poll(messagesUp, { timeout: 15_000 }).toBe(0)
    await press(page, name, shapes, 'This layer, left to right', 'Arrange this layer left to right')
    await expect.poll(() => said(page), PLANNED).toEqual([OUTSIDE, OUTSIDE])
    expect(await movedSince(page, shapes, start)).toEqual([])
    expect(await undoSteps(page)).toBe(steps)
    expect(errors).toEqual([])
  })
}
