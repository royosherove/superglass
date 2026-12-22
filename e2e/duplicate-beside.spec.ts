import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, stageKnowsOfPointer, viewAtRest } from './helpers.ts'

/**
 * Duplicate lays the copy next to its original: not on top of the shape, but at a reasonable distance beside
 * it, chosen by the room that is free around it: to its right, level with it, at
 * the spacing its row has, and pressed again and again it grows an even row; where that place is taken, under
 * it, over it or at its left, never past another shape, and across no zone's edge. The rule is
 * src/geometry/copyBeside.ts, asked through src/commands/copyBeside.ts, which has its cases beside it. These hold
 * what a person meets: a queue with an agent 40
 * units to its right, by Cmd+D and by the bar's button, in both interfaces, in the flat view and in 3D, and in
 * Basic; and four shapes of “Agent platform 2027”. Where no side and no corner next to a shape is free its
 * copy stands just past the nearest shape in its way: “Filter” of that example. And the view: the shape a person
 * copied stays in the window, after the press and after one Cmd+Z. And Paste by its key: with the pointer still on
 * the copied shape the copy stands where Cmd+D lays it and every paste after it on a free place; with the pointer
 * on an empty place the copy lands under it. And a zone that is copied alone is pasted with the shapes that stand on it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SWITCH = 'button.chrome-status__shell'
/** The clear space the drawing below has between its two shapes: the spacing of its one row. */
const GAP = 40
/** A copy next to its original stands no further from it than this: a shape's own width and its row's widest spacing. */
const NEAR = 160
/** Closer than this two things touch (`CLEARANCE` of src/commands/connected.ts). */
const CLEAR = 8

/** A shape as it stands on its layer. */
interface Standing {
  id: string
  label: string
  zone: boolean
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** The shapes and zones of the drawing, in the order they were made. */
const shapes = (page: Page): Promise<Standing[]> =>
  page.evaluate(() =>
    (
      Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{
        id: string
        label: string
        kind: string
        position: { x: number; z: number }
        size: { width: number; depth: number }
      }>
    ).map(({ id, label, kind, position, size }) => ({
      id,
      label,
      zone: kind === 'zone',
      minX: position.x - size.width / 2,
      maxX: position.x + size.width / 2,
      minZ: position.z - size.depth / 2,
      maxZ: position.z + size.depth / 2,
    })),
  )

const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
const connectors = (page: Page): Promise<number> => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)

/** The drawing: a queue, and an agent in its row 40 units to its right, as two shapes dropped one after the other stand. Nothing else. */
async function queueAndAgent(page: Page): Promise<{ queue: string; agent: string }> {
  const made = await page.evaluate((gap) => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    useDoc.getState().removeItems(Object.keys(doc.nodes), Object.keys(doc.edges))
    const layerId = useUI.getState().activeLayerId
    const queue = useDoc.getState().addNode({ layerId, concept: 'queue', x: 0, z: 0 }) as string
    const agent = useDoc.getState().addNode({ layerId, concept: 'agent', x: 0, z: 0 }) as string
    const width = (id: string) => useDoc.getState().doc.nodes[id].size.width as number
    useDoc.getState().updateNode(agent, { position: { x: width(queue) / 2 + gap + width(agent) / 2, z: 0 } })
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    window.__app.runCommand('view.fit')
    return { queue, agent }
  }, GAP)
  await viewAtRest(page)
  return made
}

/** One press of the pointer on a shape, which selects it: on its middle, or at the place of the page that is named. */
async function press(page: Page, id: string, where?: { x: number; y: number }): Promise<void> {
  const at = where ?? (await shapeOnPage(page, id))
  await page.mouse.move(at.x - 40, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction((shape) => {
    const { nodeIds } = window.__app.useUI.getState().selection
    return nodeIds.length === 1 && nodeIds[0] === shape
  }, id)
}

/** Does `duplicate` and answers the copy, once the drawing has it and it is the selection. */
async function copyMadeBy(page: Page, duplicate: () => Promise<void>): Promise<Standing> {
  const before = new Set((await shapes(page)).map((shape) => shape.id))
  await duplicate()
  await page.waitForFunction((count) => {
    const { useDoc, useUI } = window.__app
    const ids = Object.keys(useDoc.getState().doc.nodes)
    const { nodeIds } = useUI.getState().selection
    return ids.length === count && nodeIds.length === 1 && ids.indexOf(nodeIds[0]) === count - 1
  }, before.size + 1)
  const copy = (await shapes(page)).find((shape) => !before.has(shape.id))!
  expect(await selected(page), 'the copy is the selection').toEqual([copy.id])
  return copy
}

const overlap = (a: Standing, b: Standing, air = 0): boolean => a.minX - air < b.maxX && a.maxX + air > b.minX && a.minZ - air < b.maxZ && a.maxZ + air > b.minZ

/** The copy stands in the row of `original`, past `last`, at the row's spacing: on no shape. */
function standsBeside(copy: Standing, original: Standing, last: Standing): void {
  expect(copy.minX - last.maxX, 'the copy stands past the last shape of the row, at the row’s spacing').toBeCloseTo(GAP, 6)
  expect([copy.minZ, copy.maxZ], 'level with its original').toEqual([original.minZ, original.maxZ])
  expect(copy.label, 'a copy of the shape').toBe(original.label)
}

/** The copy stands under `original`, their left edges level, clear of the name under it and near it. */
function standsUnder(copy: Standing, original: Standing): void {
  expect([copy.minX, copy.maxX], 'the copy’s left edge is level with its original’s').toEqual([original.minX, original.maxX])
  expect(copy.minZ - original.maxZ, 'under it, a gap clear of the name under its original').toBeGreaterThanOrEqual(GAP)
  expect(copy.minZ - original.maxZ, 'and next to it').toBeLessThan(NEAR)
  expect(copy.label, 'a copy of the shape').toBe(original.label)
}

/**
 * How a copy stands to `original`: the box that holds the two, and the clear space between them. The copy stands
 * at a side of it: level with it, or its left edge level with it.
 */
function atASideOf(copy: Standing, original: Standing): { between: Standing; clear: number } {
  const level = copy.minZ === original.minZ
  const inLine = copy.minX === original.minX
  expect(level !== inLine, `the copy of “${original.label}” stands at a side of it: level with it, or its left edge level with it`).toBe(true)
  const between: Standing = {
    ...copy,
    minX: Math.min(copy.minX, original.minX),
    maxX: Math.max(copy.maxX, original.maxX),
    minZ: Math.min(copy.minZ, original.minZ),
    maxZ: Math.max(copy.maxZ, original.maxZ),
  }
  const clear = level ? Math.max(copy.minX - original.maxX, original.minX - copy.maxX) : Math.max(copy.minZ - original.maxZ, original.minZ - copy.maxZ)
  return { between, clear }
}

/**
 * The copy stands next to `original`: at one of its sides, in line with it, near it, with nothing between the
 * two, on no shape, and across no zone's edge.
 */
function standsNextTo(copy: Standing, original: Standing, all: readonly Standing[]): void {
  const others = all.filter((shape) => !shape.zone && shape.id !== copy.id && shape.id !== original.id)
  const { between, clear } = atASideOf(copy, original)
  expect(clear, 'off its original').toBeGreaterThanOrEqual(CLEAR)
  expect(clear, 'and near it').toBeLessThanOrEqual(NEAR)
  expect(
    others.filter((shape) => overlap(shape, between)).map((shape) => shape.label),
    'no shape stands between the two, and the copy lies on none',
  ).toEqual([])
  for (const zone of all.filter((shape) => shape.zone)) {
    const inside = copy.minX >= zone.minX + CLEAR && copy.maxX <= zone.maxX - CLEAR && copy.minZ >= zone.minZ + CLEAR && copy.maxZ <= zone.maxZ - CLEAR
    expect(inside || !overlap(copy, zone, CLEAR), `the copy lies wholly in “${zone.label}” or wholly out of it, clear of its edge`).toBe(true)
  }
}

/**
 * The copy stands past one shape at a side of `original`: level with it or in line with it, that one shape
 * between the two and no other, and the copy on no shape.
 */
function standsPastOneShape(copy: Standing, original: Standing, all: readonly Standing[]): void {
  const others = all.filter((shape) => !shape.zone && shape.id !== copy.id && shape.id !== original.id)
  const { between } = atASideOf(copy, original)
  expect(
    others.filter((shape) => overlap(shape, copy, CLEAR)).map((shape) => shape.label),
    'the copy lies on no shape',
  ).toEqual([])
  expect(
    others.filter((shape) => overlap(shape, between)),
    'one shape stands between the two, and no other',
  ).toHaveLength(1)
}

/** The copy's middle is on the stage: the view came with it. */
async function inView(page: Page, copy: Standing): Promise<void> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, copy.id)
  const stage = (await page.getByTestId('stage').boundingBox())!
  expect(at.x, 'the copy is in view, across').toBeGreaterThan(stage.x)
  expect(at.x).toBeLessThan(stage.x + stage.width)
  expect(at.y, 'and down').toBeGreaterThan(stage.y)
  expect(at.y).toBeLessThan(stage.y + stage.height)
}

const cmdD = (page: Page) => () => page.keyboard.press('ControlOrMeta+d')

/** Where a shape is drawn in the window, and whether the stage shows it whole; how many pixels a hundred units take. */
const drawn = (page: Page, id: string): Promise<{ at: [number, number]; whole: boolean; zoom: number }> =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number): [number, number] => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return [Math.round(stage.left + ((v.x + 1) / 2) * stage.width), Math.round(stage.top + ((1 - v.y) / 2) * stage.height)]
    }
    const corners = [-1, 1].flatMap((across) => [-1, 1].map((down) => onPage(node.position.x + (across * node.size.width) / 2, node.position.z + (down * node.size.depth) / 2)))
    const whole = corners.every(([x, y]) => x >= stage.left && x <= stage.right && y >= stage.top && y <= stage.bottom)
    return { at: onPage(node.position.x, node.position.z), whole, zoom: Math.abs(onPage(100, 0)[0] - onPage(0, 0)[0]) }
  }, id)

/** Cmd+D on the selected shape, then Cmd+Z: what the window shows of the shape before the press, after it and after the undo; and of the copy. */
async function copiedAndUndone(page: Page, id: string) {
  await viewAtRest(page)
  const before = await drawn(page, id)
  const copy = await copyMadeBy(page, cmdD(page))
  await viewAtRest(page)
  const after = await drawn(page, id)
  const theCopy = await drawn(page, copy.id)
  await page.keyboard.press('ControlOrMeta+z')
  await page.waitForFunction((gone) => !(gone in window.__app.useDoc.getState().doc.nodes), copy.id)
  await viewAtRest(page)
  return { before, after, theCopy, undone: await drawn(page, id) }
}

/**
 * Cmd+D on the queue, whose place at its right the agent has: the copy stands under the queue, and one Cmd+Z
 * takes it. Then Cmd+D on the agent, the last of the row, four times: each copy beside the last, level, at one
 * spacing; no connector; the last one in view.
 */
async function standsUnderAndGrowsAnEvenRow(page: Page): Promise<void> {
  const { queue, agent } = await queueAndAgent(page)
  await press(page, queue)
  const [theQueue, theAgent] = await shapes(page)
  expect([theQueue.id, theAgent.id]).toEqual([queue, agent])
  const under = await copyMadeBy(page, cmdD(page))
  standsUnder(under, theQueue)
  expect(overlap(under, theAgent), 'on no shape').toBe(false)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.id), { message: 'one Cmd+Z takes the copy' }).toEqual([queue, agent])

  await press(page, agent)
  let last = theAgent
  for (let times = 0; times < 4; times++) {
    const copy = await copyMadeBy(page, cmdD(page))
    standsBeside(copy, theAgent, last)
    last = copy
  }
  expect(await connectors(page), 'no connector is made').toBe(0)
  await inView(page, last)
}

test('Cmd+D lays the copy of a shape under it where its right is taken, and at the end of its row beside it, at the row’s spacing: four times grow an even row (the classic UI, the flat view)', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await standsUnderAndGrowsAnEvenRow(page)
  expect(errors).toEqual([])
})

test('Cmd+D lays the copy next to its original in the simple UI as in the classic one', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  // A real press on the switch of the status bar.
  const box = (await page.locator(SWITCH).boundingBox())!
  await page.mouse.move(box.x + box.width / 2 - 70, box.y + box.height / 2 - 50, { steps: 4 })
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await standsUnderAndGrowsAnEvenRow(page)
  expect(errors).toEqual([])
})

test('Cmd+D lays the copy next to its original in 3D, by the same rule on the sheet', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await standsUnderAndGrowsAnEvenRow(page)
  expect(errors).toEqual([])
})

test('Cmd+D lays the copy next to its original in Basic', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  await standsUnderAndGrowsAnEvenRow(page)
  expect(errors).toEqual([])
})

test('the button “Duplicate” of the bar over a selected shape lays the copy where Cmd+D does', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const { queue } = await queueAndAgent(page)
  await press(page, queue)
  const [theQueue, theAgent] = await shapes(page)
  const button = page.getByRole('button', { name: 'Duplicate', exact: true })
  await expect(button).toBeVisible()
  const copy = await copyMadeBy(page, () => button.click())
  standsUnder(copy, theQueue)
  expect(overlap(copy, theAgent), 'on no shape').toBe(false)
  expect(errors).toEqual([])
})

test.describe('“Agent platform 2027”, as it opens', () => {
  /** Shapes of the example whose place at the right is taken ("Partner", "AWS Bedrock"), one alone in a zone with no room, and one with nothing at its right. */
  const PRESSED = ['Partner', 'AWS Bedrock', 'Mail agent', 'Budget']

  test('Cmd+D lays each copy next to its original, past no other shape, on none and across no zone’s edge, and Cmd+Z takes it', async ({ page }) => {
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
    await viewAtRest(page)
    const drawing = await shapes(page)
    for (const label of PRESSED) {
      const original = drawing.find((shape) => shape.label === label)!
      await press(page, original.id)
      const copy = await copyMadeBy(page, cmdD(page))
      standsNextTo(copy, original, await shapes(page))
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => (await shapes(page)).length, { message: `one Cmd+Z takes the copy of “${label}”` }).toBe(drawing.length)
    }
    expect(errors).toEqual([])
  })

  test('the copy of “Mail agent”, alone in a zone that has no room for a second, stands past the zone’s edge and not across it', async ({ page }) => {
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
    await viewAtRest(page)
    const drawing = await shapes(page)
    const original = drawing.find((shape) => shape.label === 'Mail agent')!
    const zone = drawing.find((shape) => shape.label === 'Mail agent runtime')!
    expect(overlap(original, zone), 'the agent stands in its zone').toBe(true)
    await press(page, original.id)
    const copy = await copyMadeBy(page, cmdD(page))
    expect(overlap(copy, zone, CLEAR), 'the copy stands outside the zone, clear of its edge').toBe(false)
    expect([copy.minZ, copy.maxZ], 'level with its original').toEqual([original.minZ, original.maxZ])
    expect(errors).toEqual([])
  })

  test('Cmd+D on “Filter”, which has no room next to it, lays the copy past its nearest neighbour and on no shape, “Filter” stays whole in the window, and one Cmd+Z takes it', async ({ page }) => {
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
    await viewAtRest(page)
    const drawing = await shapes(page)
    const original = drawing.find((shape) => shape.label === 'Filter')!
    await press(page, original.id)
    const copy = await copyMadeBy(page, cmdD(page))
    standsPastOneShape(copy, original, await shapes(page))
    await viewAtRest(page)
    expect((await drawn(page, original.id)).whole, '“Filter” is whole in the window').toBe(true)
    expect((await drawn(page, copy.id)).whole, 'and so is its copy').toBe(true)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await shapes(page)).length, { message: 'one Cmd+Z takes the copy' }).toBe(drawing.length)
    expect(errors).toEqual([])
  })
})

test.describe('the view after a copy', () => {
  /** “Partner”, the first shape of “Agent platform 2027”, pressed. */
  async function partnerPressed(page: Page): Promise<string> {
    await viewAtRest(page)
    const partner = (await shapes(page)).find((shape) => shape.label === 'Partner')!
    await press(page, partner.id)
    return partner.id
  }

  test('“Partner” brought close by “Zoom to selection”: after Cmd+D the copy and its original are both whole in the window, and after one Cmd+Z the original still is', async ({ page }) => {
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
    const partner = await partnerPressed(page)
    await page.keyboard.press('f')
    const { before, after, theCopy, undone } = await copiedAndUndone(page, partner)
    expect(before.whole, 'the shape fills the window before the press').toBe(true)
    expect(theCopy.whole, 'the copy is whole in the window').toBe(true)
    expect(after.whole, 'and so is its original').toBe(true)
    expect(undone.whole, 'after Cmd+Z the original is whole in the window').toBe(true)
    expect(undone.at, 'and the undo moved no view').toEqual(after.at)
    expect(errors).toEqual([])
  })

  test('“Partner” at a zoom where its copy lands in sight: nothing moves, the original stands where it stood after Cmd+D and after Cmd+Z', async ({ page }) => {
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
    const partner = await partnerPressed(page)
    await page.keyboard.press('f')
    await viewAtRest(page)
    for (let times = 0; times < 4; times++) {
      await page.keyboard.press('-')
      await viewAtRest(page)
    }
    const { before, after, theCopy, undone } = await copiedAndUndone(page, partner)
    expect(theCopy.whole, 'the copy is whole in the window').toBe(true)
    expect(after, 'the original stands where it stood, at the same zoom').toEqual(before)
    expect(undone, 'and after Cmd+Z').toEqual(before)
    expect(errors).toEqual([])
  })

  test('Basic’s small example as it opens: “Client” stays whole in the window at its zoom after Cmd+D and after Cmd+Z', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
    await viewAtRest(page)
    const client = (await shapes(page)).find((shape) => shape.label === 'Client')!
    await press(page, client.id)
    const { before, after, theCopy, undone } = await copiedAndUndone(page, client.id)
    expect(theCopy.whole, 'the copy is whole in the window').toBe(true)
    expect([after.whole, after.zoom], 'its original is whole in the window, at the zoom it had').toEqual([true, before.zoom])
    expect(undone, 'and after Cmd+Z it stands where the press left it').toEqual(after)
    expect(errors).toEqual([])
  })
})

test.describe('Copy and Paste by their keys', () => {
  const paste = (page: Page) => () => page.keyboard.press('ControlOrMeta+v')

  /** Of six places of the stage, the one that is furthest from the middle of every shape, on the page. */
  async function emptyPlace(page: Page, all: readonly Standing[]): Promise<{ x: number; y: number }> {
    const stage = (await page.getByTestId('stage').boundingBox())!
    const middles = await Promise.all(all.map(async (shape) => (await drawn(page, shape.id)).at))
    const nearest = (spot: { x: number; y: number }): number => Math.min(...middles.map(([x, y]) => Math.hypot(x - spot.x, y - spot.y)))
    const spots = [0.3, 0.5, 0.7].flatMap((across) => [0.3, 0.7].map((down) => ({ x: stage.x + across * stage.width, y: stage.y + down * stage.height })))
    return spots.reduce((furthest, spot) => (nearest(spot) > nearest(furthest) ? spot : furthest))
  }

  test('with the pointer still on the shape the copy stands where Cmd+D lays it; ten pastes more lay every copy on a free place; with the pointer on an empty place the copy lands under it; one Cmd+Z takes one copy', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const { queue } = await queueAndAgent(page)
    await press(page, queue)
    const [theQueue, theAgent] = await shapes(page)
    await page.keyboard.press('ControlOrMeta+c')

    const first = await copyMadeBy(page, paste(page))
    standsUnder(first, theQueue)
    expect(overlap(first, theAgent), 'on no shape').toBe(false)
    await viewAtRest(page)
    expect((await drawn(page, queue)).whole, 'the queue is still whole in the window').toBe(true)

    // The pointer stays where it pressed. The view may move under it, so each paste is pressed once the view rests.
    for (let more = 0; more < 10; more++) {
      await copyMadeBy(page, paste(page))
      await viewAtRest(page)
    }
    const thirteen = await shapes(page)
    expect(thirteen).toHaveLength(13)
    const lying = thirteen.flatMap((one, at) => thirteen.slice(at + 1).filter((other) => overlap(one, other)).map((other) => [one.id, other.id]))
    expect(lying, 'no two of the thirteen lie on each other').toEqual([])

    const empty = await emptyPlace(page, thirteen)
    await page.mouse.move(empty.x, empty.y, { steps: 6 })
    await stageKnowsOfPointer(page)
    const under = await copyMadeBy(page, paste(page))
    await viewAtRest(page)
    const { at, zoom } = await drawn(page, under.id)
    const step = ((await page.evaluate(() => window.__app.useDoc.getState().doc.settings.gridSize as number)) * zoom) / 100
    expect(Math.abs(at[0] - empty.x), 'the middle of the copy stands under the pointer, to one step of the grid across').toBeLessThanOrEqual(step + 1)
    expect(Math.abs(at[1] - empty.y), 'and down').toBeLessThanOrEqual(step + 1)
    expect(thirteen.filter((shape) => overlap(under, shape)), 'on no shape').toEqual([])

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => shapes(page), { message: 'one Cmd+Z takes that copy alone: the thirteen stand where they stood' }).toEqual(thirteen)
    expect(errors).toEqual([])
  })

  /** Where each shape stands from the corner of the one zone among `all`, by its name. */
  function placesOnZone(all: readonly Standing[]): Array<{ label: string; x: number; z: number }> {
    const zone = all.find((shape) => shape.zone)!
    return all
      .filter((shape) => !shape.zone)
      .map((shape) => ({ label: shape.label, x: shape.minX - zone.minX, z: shape.minZ - zone.minZ }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }

  test('a zone that is selected alone: Cmd+C and Cmd+V lay the zone with the shapes that stand on it, each where it stands on the zone, and the connector between them; one Cmd+Z takes them all', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const row = await queueAndAgent(page)
    const zone = await page.evaluate(({ queue, agent }) => {
      const { useDoc, useUI } = window.__app
      useDoc.getState().addEdge({ source: queue, target: agent })
      const last = useDoc.getState().doc.nodes[agent]
      const size = { width: last.position.x + last.size.width + 160, depth: 420 }
      const id = useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId, kind: 'zone', x: last.position.x / 2, z: 110, label: 'Night shift', size }) as string
      window.__app.runCommand('view.fit')
      return { id, ...size }
    }, row)
    await viewAtRest(page)
    // A zone is taken by its edge, the ground inside it is the stage's: its left edge, under the row of its shapes.
    const { at, zoom } = await drawn(page, zone.id)
    await press(page, zone.id, { x: at[0] - ((zone.width / 2 - 5) * zoom) / 100, y: at[1] + ((zone.depth / 4) * zoom) / 100 })
    const three = await shapes(page)
    expect(three).toHaveLength(3)

    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(async () => (await shapes(page)).length, { message: 'the zone arrives with its two shapes' }).toBe(6)
    const stood = new Set(three.map((shape) => shape.id))
    const arrived = (await shapes(page)).filter((shape) => !stood.has(shape.id))
    expect(arrived.filter((shape) => shape.zone).map((shape) => shape.label), 'one zone among them').toEqual(['Night shift'])
    expect(placesOnZone(arrived), 'each shape stands on the copy of the zone where its original stands on the zone').toEqual(placesOnZone(three))
    expect(await connectors(page), 'the connector between the two shapes is copied with them').toBe(2)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => shapes(page), { message: 'one Cmd+Z takes the zone and its shapes' }).toEqual(three)
    expect(await connectors(page)).toBe(1)
    expect(errors).toEqual([])
  })
})
