import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopHeights, homeLoopReach, homeLoopTravellers, openApp, ui, viewAtRest, wayBackAsArch } from './helpers.ts'
import type { OnPage } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'
import { sheetsOfOneSize } from './sheetFit.ts'

/**
 * Loops in the 3D view: each is its arch, from the top of its end to the top of its home, and its shadow: a thin
 * dashed curve on the floor of its home's layer, the arch laid on its side, where the flat view draws the way out.
 * An arrowhead lies at the end of the dashed curve and one stands where the arch lands. The example is five loops
 * inside each other at one home.
 */

const LOOPS = ['h_checks', 'h_ci', 'h_review', 'h_ticket', 'h_approver']

/** No line of the app is thinner on the screen than this many pixels: `MIN_LINE_PX` of src/scene/edges/look.ts, which only the page can load. */
const MIN_LINE_PX = 1.15

interface Rgb {
  red: number
  green: number
  blue: number
}

const apart = (a: Rgb, b: Rgb): number => Math.abs(a.red - b.red) + Math.abs(a.green - b.green) + Math.abs(a.blue - b.blue)

/** The colour that the stage draws the line of a loop in, as a picture of the page shows it. */
const colourOf = (page: Page, id: string): Promise<Rgb> =>
  page.evaluate((loopId) => {
    interface Lines {
      userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstPiece: number }> }
      getObjectByName(name: string): { geometry: { attributes: { instanceColorStart: { data: { array: Float32Array } } } } }
    }
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Lines }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const first = stands.firstPiece * 6
    const linear = loops.getObjectByName(`home-loop-lines:${stands.sheaf}`).geometry.attributes.instanceColorStart.data.array.slice(first, first + 3)
    // The stage holds a colour as linear numbers; a picture shows it as the screen does.
    const [red, green, blue] = Array.from(linear, (part) => Math.round(255 * (part <= 0.0031308 ? 12.92 * part : 1.055 * part ** (1 / 2.4) - 0.055)))
    return { red, green, blue }
  }, id)

/** A home on the first layer and its end on a layer above, with the loop `h_up` between them, in the 3D view. Says how far apart the layers stand, and the lift and the top of a shape over its layer. */
const layTwoLayers = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, runCommand } = window.__app
    const { doc } = useDoc.getState()
    const [like] = Object.values(doc.nodes as Record<string, { lift: number; size: { height: number } }>)
    const upper = { ...doc.layers[0], id: 'l_upper', name: 'Upper' }
    const nodes = {
      n_low: { ...like, id: 'n_low', label: 'Low', layerId: doc.layers[0].id, position: { x: 0, z: 0 } },
      n_high: { ...like, id: 'n_high', label: 'High', layerId: upper.id, position: { x: 400, z: 0 } },
    }
    useDoc.getState().setDocument({ ...doc, layers: [doc.layers[0], upper], nodes, edges: {}, loops: { h_up: { id: 'h_up', home: 'n_low', end: 'n_high', color: '#41e0ff' } } })
    useUI.getState().setViewMode('3d')
    runCommand('view.fit')
    return { spread: doc.settings.layerSpacing, lift: like.lift, top: like.lift + like.size.height }
  })

interface ShadowLine {
  material: { dashed: boolean; linewidth: number; dashSize: number; gapSize: number }
  geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } }
}
interface LoopsWithShadows {
  userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstPiece: number; pieces: number; firstShadow: number; shadows: number }> }
  children: { name: string }[]
  getObjectByName(name: string): ShadowLine | undefined
}

/** The lines of shadows that the stage holds, by their names. */
const shadowLines = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops')
    return loops.children.map(({ name }) => name).filter((name) => name.startsWith('home-loop-shadows:'))
  })

/**
 * What the stage draws of the shadow of a loop: its pieces, each from one point [x, y, z] to another; where the
 * loop goes out to on the floor: the last point of its dashed curve, which runs from its home to its end; and how
 * the one dashed line of its sheaf is drawn, with its width in pixels of the page where the stage measures the
 * lines of a sheaf, at the first point of its line of loops.
 */
const shadowOf = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const { bridge } = window.__app
    const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const line = loops.getObjectByName(`home-loop-shadows:${stands.sheaf}`)!
    const ofLoops = loops.getObjectByName(`home-loop-lines:${stands.sheaf}`)!.geometry.attributes.instanceStart.data.array
    // A piece is six numbers: where it begins and where it ends.
    const piecesOf = (all: Float32Array, first: number, count: number) =>
      Array.from({ length: count }, (_, at) => ({ from: Array.from(all.slice((first + at) * 6, (first + at) * 6 + 3)), to: Array.from(all.slice((first + at) * 6 + 3, (first + at + 1) * 6)) }))
    const pieces = piecesOf(line.geometry.attributes.instanceStart.data.array, stands.firstShadow, stands.shadows)
    const floor = pieces[0].from[1]
    const wayOutEnd = pieces.filter(({ from, to }) => from[1] === floor && to[1] === floor).at(-1)!.to
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, y: number, z: number) => {
      const v = camera.position.clone().set(x, y, z).project(camera)
      return { x: ((v.x + 1) / 2) * rect.width, y: ((1 - v.y) / 2) * rect.height }
    }
    // How many pixels a unit of the diagram covers there, across the view.
    const across = camera.position.clone().setFromMatrixColumn(camera.matrixWorld, 0)
    const [at, beside] = [onPage(ofLoops[0], ofLoops[1], ofLoops[2]), onPage(ofLoops[0] + across.x, ofLoops[1] + across.y, ofLoops[2] + across.z)]
    const { dashed, linewidth, dashSize, gapSize } = line.material
    return { pieces, wayOutEnd, dashed, width: linewidth, dash: dashSize, gap: gapSize, widthOnPage: linewidth * Math.hypot(beside.x - at.x, beside.y - at.y) }
  }, id)

/** The whole stage as one picture, read point by point: the colour of the page at each of the places asked. */
async function coloursAt(page: Page, places: { x: number; y: number }[]): Promise<Rgb[]> {
  const shot = await page.screenshot()
  return page.evaluate(
    async ({ base64, places }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const scale = image.width / window.innerWidth
      return places.map(({ x, y }) => {
        const [red, green, blue] = context.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data
        return { red, green, blue }
      })
    },
    { base64: shot.toString('base64'), places },
  )
}

/** The places of the page within two pixels of one. */
const about = ({ x, y }: { x: number; y: number }) => [-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].map((dy) => ({ x: x + dx, y: y + dy })))

test('the 3D view draws each loop with its way back as an arch, a longer loop higher, and the flat view draws the flat loops again, with The way back chosen in Settings', async ({ page }) => {
  await wayBackAsArch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=loops-nested&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)

  // Each loop has pieces that stand higher than its way out, and of the three inside each other the longer stands higher.
  const heights = Object.fromEntries(await Promise.all(LOOPS.map(async (id) => [id, await homeLoopHeights(page, id)] as const)))
  for (const id of LOOPS) expect(heights[id]!.highest, `the arch of ${id}`).toBeGreaterThan(heights[id]!.lowest + 20)
  expect(heights.h_review!.highest).toBeGreaterThan(heights.h_ci!.highest)
  expect(heights.h_ci!.highest).toBeGreaterThan(heights.h_checks!.highest)

  // The top of the longest of the three is on the page in the colour of its loop, and a little above it is the ground.
  const top = heights.h_review!.highestOnPage
  const colour = await colourOf(page, 'h_review')
  const seen = await coloursAt(page, [...about(top), ...about({ x: top.x, y: top.y - 12 })])
  expect(Math.min(...seen.slice(0, 25).map((at) => apart(at, colour))), 'the top of the arch in the colour of its loop').toBeLessThan(90)
  expect(Math.min(...seen.slice(25).map((at) => apart(at, colour))), 'the ground above the arch').toBeGreaterThan(150)

  // The flat view: the five loops again, and no drawn piece of a loop stands higher than its way out.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)
  for (const id of LOOPS) {
    const flat = await homeLoopHeights(page, id)
    expect(flat!.highest, `the flat loop ${id}`).toBe(flat!.lowest)
  }

  // A home on the first layer and its end on a layer above: the arch reaches the top of the end, and the dashed line lies on the home's floor.
  const { spread, top: endTop } = await layTwoLayers(page)
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  const between = await homeLoopHeights(page, 'h_up')
  expect(between!.highest).toBeGreaterThanOrEqual(spread + endTop)
  expect((await shadowOf(page, 'h_up')).wayOutEnd[1]).toBeLessThan(endTop)
  expect(errors).toEqual([])
})

test('in the 3D view each arch has its dashed shadow on the floor, a loop between two layers has a line from the end of its dashed line to its end, and the flat view has none, with The way back chosen in Settings', async ({ page }) => {
  await wayBackAsArch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=loops-nested&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)

  // One line of shadows for each sheaf of the five loops.
  const sheaves = await page.evaluate(() => {
    const drawn = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops')
    return Array.from(new Set(Array.from(drawn.userData.homeLoopsDrawn.values(), ({ sheaf }) => sheaf)))
  })
  expect((await shadowLines(page)).sort()).toEqual(sheaves.map((sheaf) => `home-loop-shadows:${sheaf}`).sort())

  for (const id of LOOPS) {
    const heights = await homeLoopHeights(page, id)
    const shadow = await shadowOf(page, id)
    // The shadow lies on the floor, lower than every piece of the arch: on one layer no piece of it stands upright.
    const floor = shadow.wayOutEnd[1]
    expect(floor).toBeLessThan(heights!.lowest)
    expect(shadow.pieces.length, `the shadow of ${id}`).toBeGreaterThanOrEqual(2)
    expect(shadow.pieces.filter(({ from, to }) => from[1] !== floor || to[1] !== floor), `the upright pieces of ${id}`).toEqual([])
    // A dashed line, on the page no thinner than any line, with a dash of four and a gap of three of its widths.
    expect(shadow.dashed).toBe(true)
    expect(shadow.widthOnPage).toBeGreaterThan(MIN_LINE_PX - 0.05)
    expect(shadow.dash / shadow.width).toBeCloseTo(4, 3)
    expect(shadow.gap / shadow.width).toBeCloseTo(3, 3)
  }

  // A home on the first layer and its end on the layer above, to the east: one piece stands upright where the dashed line ends on the side of the end, up to the base of the end, and none under the middle of the arch.
  const { spread, lift } = await layTwoLayers(page)
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  const between = await shadowOf(page, 'h_up')
  expect(between.wayOutEnd[0]).toBeGreaterThan(200)
  expect(between.wayOutEnd[1]).toBeLessThan((await homeLoopHeights(page, 'h_up'))!.lowest)
  expect(between.pieces.at(-1)).toEqual({ from: between.wayOutEnd, to: [between.wayOutEnd[0], spread + lift, between.wayOutEnd[2]] })
  expect(between.pieces.slice(0, -1).filter(({ from, to }) => from[1] !== to[1])).toEqual([])

  // The flat view has no line of shadows.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  expect(await shadowLines(page)).toEqual([])
  expect(errors).toEqual([])
})

type Point = [x: number, y: number, z: number]

/**
 * The arch of a drawn loop, point after point: the pieces of its line, after any that lie flat at its lowest
 * height. With them its middle point, and where each point is on the page.
 */
const archOf = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const { bridge } = window.__app
    const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const first = stands.firstPiece * 6
    const all = Array.from(loops.getObjectByName(`home-loop-lines:${stands.sheaf}`)!.geometry.attributes.instanceStart.data.array.slice(first, first + stands.pieces * 6))
    const floor = Math.min(...all.filter((_, at) => at % 3 === 1))
    let begins = all.length / 6
    while (begins > 0 && !(all[(begins - 1) * 6 + 1] === floor && all[(begins - 1) * 6 + 4] === floor)) begins--
    const points = [all.slice(begins * 6, begins * 6 + 3)]
    for (let piece = begins; piece < all.length / 6; piece++) points.push(all.slice(piece * 6 + 3, piece * 6 + 6))
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, y: number, z: number) => {
      const v = camera.position.clone().set(x, y, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    const [x, y, z] = points[Math.floor(points.length / 2)]
    return { points: points as Point[], middle: [x, y, z] as Point, onPage: points.map(([x, y, z]) => onPage(x, y, z)) }
  }, id)

/** The name of a layer takes a press this many pixels beyond the edges of its plate: `HIT_SLOP` of src/scene/stage/sheets/tabHit.ts, which only the page can load. */
const NAME_REACH_PX = 8

/** A part of the scene, as far as the walk below reads it. */
interface Part {
  name: string
  visible: boolean
  parent: Part | null
  matrixWorld: unknown
  userData: { layerId: string; width: number; height: number }
  updateWorldMatrix(parents: boolean, children: boolean): void
}

/**
 * What a press on the stage can land on beside a line, as the page lays it right now: the body of every shape
 * that the stage draws, by the eight corners of its box on the page, and the plate of the name of every layer
 * that stands there, by its four corners on the page, round it. And of each of the places asked, whether it is
 * on the bare stage: no bar, card or button of the page lies over it.
 */
const standsOnPage = (page: Page, places: OnPage[]) =>
  page.evaluate((places) => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root!
    camera.updateMatrixWorld()
    const stage = gl.domElement.getBoundingClientRect()
    const cornerOnPage = (of: Part, x: number, y: number, z: number): OnPage => {
      const v = camera.position.clone().set(x, y, z).applyMatrix4(of.matrixWorld).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    const { nodes, layers } = useDoc.getState().doc as { nodes: Record<string, { id: string; size: { width: number; height: number; depth: number } }>; layers: { id: string; name: string }[] }
    const shapes: OnPage[][] = []
    for (const { id, size } of Object.values(nodes)) {
      const drawn: Part | undefined = scene.getObjectByName(`node:${id}`)
      if (!drawn) continue
      drawn.updateWorldMatrix(true, false)
      // A shape stands on the middle of its base.
      shapes.push([-0.5, 0.5].flatMap((x) => [0, 1].flatMap((y) => [-0.5, 0.5].map((z) => cornerOnPage(drawn, x * size.width, y * size.height, z * size.depth)))))
    }
    const names: { layerId: string; name: string; corners: OnPage[] }[] = []
    scene.traverse((part: Part) => {
      if (part.name !== 'sheet-tab') return
      for (let up: Part | null = part; up; up = up.parent) if (!up.visible) return
      part.updateWorldMatrix(true, false)
      const { layerId, width, height } = part.userData
      const corners = [cornerOnPage(part, 0, 0, 0), cornerOnPage(part, width, 0, 0), cornerOnPage(part, width, height, 0), cornerOnPage(part, 0, height, 0)]
      names.push({ layerId, name: layers.find((layer) => layer.id === layerId)?.name ?? '', corners })
    })
    return { shapes, names, bare: places.map(({ x, y }) => document.elementFromPoint(x, y) === gl.domElement) }
  }, places)

/** The box on the page that holds some places there: its left, top, right and bottom. */
type Box = [left: number, top: number, right: number, bottom: number]

const boxOf = (corners: OnPage[]): Box => [Math.min(...corners.map(({ x }) => x)), Math.min(...corners.map(({ y }) => y)), Math.max(...corners.map(({ x }) => x)), Math.max(...corners.map(({ y }) => y))]

/** How far a place on the page is outside a box there: nothing while it is in the box. */
const outside = ({ x, y }: OnPage, [left, top, right, bottom]: Box): number => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))

/** How far a place on the page is inside a plate there, from its nearest edge: less than nothing outside it. The corners go round the plate, either way. */
function inside({ x, y }: OnPage, corners: OnPage[]): number {
  const besides = corners.map((from, at) => {
    const to = corners[(at + 1) % corners.length]
    return ((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x)) / Math.hypot(to.x - from.x, to.y - from.y)
  })
  return Math.max(Math.min(...besides), Math.min(...besides.map((beside) => -beside)))
}

/**
 * Where a press finds the arch of a loop and nothing else: the point of the arch nearest its middle that is on
 * the bare stage and clear of the body of every shape and of the name of every layer, as the page lays them:
 * further from the box of each than twice the reach of a name, for a plate lies aslant on the page and at a
 * corner its reach along its two edges adds up. With it the place `off` pixels off the arch there, on its
 * outer side.
 */
async function clearOnArch(page: Page, id: string, off: number): Promise<{ at: OnPage; over: OnPage }> {
  const { onPage } = await archOf(page, id)
  const { shapes, names, bare } = await standsOnPage(page, onPage)
  const boxes = [...shapes, ...names.map(({ corners }) => corners)].map(boxOf)
  const middle = Math.floor(onPage.length / 2)
  // The two feet of the arch stand on shapes: the points between them.
  const clear = onPage.map((_, at) => at).filter((at) => at > 0 && at < onPage.length - 1 && bare[at] && boxes.every((box) => outside(onPage[at], box) > 2 * NAME_REACH_PX))
  expect(clear.length, `points of the arch of ${id} that are clear of every shape and of the name of every layer`).toBeGreaterThan(0)
  const nearest = clear.reduce((one, other) => (Math.abs(other - middle) < Math.abs(one - middle) ? other : one))
  const [before, at, after] = [onPage[nearest - 1], onPage[nearest], onPage[nearest + 1]]
  // Off the arch across its line there, away from the middle between its two feet.
  const [alongX, alongY] = [after.x - before.x, after.y - before.y]
  const [fromFeetX, fromFeetY] = [at.x - (onPage[0].x + onPage[onPage.length - 1].x) / 2, at.y - (onPage[0].y + onPage[onPage.length - 1].y) / 2]
  const outer = (Math.sign(alongX * fromFeetY - alongY * fromFeetX) * off) / Math.hypot(alongX, alongY)
  return { at, over: { x: at.x - alongY * outer, y: at.y + alongX * outer } }
}

/**
 * Where the arch of a loop runs across the name of a layer on the page: of the places along the arch, a pixel
 * apart, that are on the plate of a name, on the bare stage and on no shape, the one deepest in its plate, with
 * the layer of that name. Null where the arch runs across no name.
 */
async function acrossName(page: Page, id: string): Promise<{ at: OnPage; layerId: string; name: string } | null> {
  const { onPage } = await archOf(page, id)
  const along = onPage.slice(1).flatMap((to, piece) => {
    const from = onPage[piece]
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y))
    return Array.from({ length: steps }, (_, step) => ({ x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps }))
  })
  const { shapes, names, bare } = await standsOnPage(page, along)
  const bodies = shapes.map(boxOf)
  let found: { at: OnPage; layerId: string; name: string } | null = null
  let deepest = 0
  for (const [place, at] of along.entries()) {
    if (!bare[place] || bodies.some((body) => outside(at, body) === 0)) continue
    for (const { layerId, name, corners } of names) {
      const depth = inside(at, corners)
      if (depth <= deepest) continue
      deepest = depth
      found = { at, layerId, name }
    }
  }
  return found
}

/** How far a place is beside the straight line between two others, seen from above: more than nothing on one side of it, less on the other. */
function aside([x, , z]: Point, [fromX, , fromZ]: Point, [toX, , toZ]: Point): number {
  return ((x - fromX) * (toZ - fromZ) - (z - fromZ) * (toX - fromX)) / Math.hypot(toX - fromX, toZ - fromZ)
}

/** How far a place is beside the straight line between two others, seen from above, on either side. */
const beside = (place: Point, from: Point, to: Point): number => Math.abs(aside(place, from, to))

/** How far a place is from the nearest straight piece of a line of points. */
function offLine(place: Point, line: Point[]): number {
  return Math.min(
    ...line.slice(1).map((to, at) => {
      const from = line[at]
      const run = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
      const off = [place[0] - from[0], place[1] - from[1], place[2] - from[2]]
      const share = Math.max(0, Math.min(1, (off[0] * run[0] + off[1] * run[1] + off[2] * run[2]) / (run[0] ** 2 + run[1] ** 2 + run[2] ** 2)))
      return Math.hypot(off[0] - share * run[0], off[1] - share * run[1], off[2] - share * run[2])
    }),
  )
}

/**
 * How far an arch leans, in degrees: how far its middle point stands beside the straight line between its two
 * feet, seen from above, over how high it stands over that line.
 */
function leanOf(arch: Point[]): number {
  const [from, to, middle] = [arch[0], arch[arch.length - 1], arch[Math.floor(arch.length / 2)]]
  const apart = Math.hypot(to[0] - from[0], to[2] - from[2])
  const share = ((middle[0] - from[0]) * (to[0] - from[0]) + (middle[2] - from[2]) * (to[2] - from[2])) / (apart * apart)
  return (Math.atan2(beside(middle, from, to), middle[1] - (from[1] + share * (to[1] - from[1]))) * 180) / Math.PI
}

/** The arch of a loop stands upright on its layer, in the example Every email, filtered, answered, and between two layers. */
async function archesStandUpright(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=emails-filtered&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(0)

  const shapeOnPage = (id: string) =>
    page.evaluate((nodeId) => {
      const { bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const shape = (bridge.root!.scene as unknown as { getObjectByName(name: string): { getWorldPosition(into: unknown): { y: number; project(camera: unknown): { x: number; y: number } } } }).getObjectByName(`node:${nodeId}`)
      const at = shape.getWorldPosition(camera.position.clone())
      at.y += 10
      const v = at.project(camera)
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }, id)
  const loopIds = () =>
    page.evaluate(() => [...(window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops').userData.homeLoopsDrawn.keys()])
  const picked = () => ui<string | null>(page, 'pickedHomeLoopId')
  const chord = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'insert.homeLoop')!.keys![0])

  /** Lays a loop by hand, as a person does: a click on its home, Shift and a click on its end, the key of "Add a loop". Returns its id. */
  const layByHand = async (home: string, end: string, loops: number): Promise<string> => {
    const before = await loopIds()
    const [one, other] = [await shapeOnPage(home), await shapeOnPage(end)]
    await page.mouse.click(one.x, one.y)
    await page.keyboard.down('Shift')
    await page.mouse.click(other.x, other.y)
    await page.keyboard.up('Shift')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([home, end])
    await pressChord(page, chord, 'windows')
    await expect.poll(() => homeLoopCount(page)).toBe(loops)
    await viewAtRest(page)
    const [id] = (await loopIds()).filter((one) => !before.includes(one))
    await expect.poll(picked).toBe(id)
    await page.keyboard.press('Escape')
    await expect.poll(picked).toBeNull()
    return id
  }

  /** The arch of the loop stands upright, its shadow lies beside it as a curve, and a click finds it where it stands. */
  const standsUpright = async (id: string, tops: 'level' | 'unlike') => {
    const { points, middle } = await archOf(page, id)
    const shadow = await shadowOf(page, id)
    const floor = shadow.wayOutEnd[1]
    const [leaves, lands] = [points[0], points[points.length - 1]]
    expect(points.length).toBeGreaterThan(8)
    expect(leanOf(points)).toBeLessThan(0.01)
    for (const point of points) expect(beside(point, leaves, lands)).toBeLessThan(0.01)
    // It still rises over the tops of its two shapes, which stand on the floor or on two layers.
    expect(middle[1]).toBeGreaterThan(Math.max(leaves[1], lands[1]) + (tops === 'level' ? 20 : 0))
    expect(Math.abs(leaves[1] - lands[1]) > 100).toBe(tops === 'unlike')
    expect(Math.min(leaves[1], lands[1])).toBeGreaterThan(floor)

    // No upright piece stands half-way between the two feet, under the middle of the arch: on one layer and between two layers alike.
    const halfWay = [(leaves[0] + lands[0]) / 2, (leaves[2] + lands[2]) / 2]
    expect(shadow.pieces.filter(({ from, to }) => from[0] === to[0] && from[2] === to[2] && Math.hypot(from[0] - halfWay[0], from[2] - halfWay[1]) < 0.01)).toEqual([])
    // Seen from above the shadow is a curve on one side of the line between the two feet, and bows out further than five units.
    const lying = shadow.pieces.filter(({ from, to }) => from[1] === to[1])
    expect(lying.length).toBeGreaterThan(8)
    const sides = lying.flatMap(({ from, to }) => [aside(from as Point, leaves, lands), aside(to as Point, leaves, lands)])
    expect(sides.every((side) => side * sides[0] > 0)).toBe(true)
    expect(Math.max(...sides.map(Math.abs))).toBeGreaterThan(5)

    // A click on the arch, about its middle, where no shape and no name of a layer stands, picks the loop; a click over it, further off than the reach of a click, picks none.
    const { at, over } = await clearOnArch(page, id, 18)
    await page.mouse.click(at.x, at.y)
    await expect.poll(picked).toBe(id)
    await page.keyboard.press('Escape')
    await expect.poll(picked).toBeNull()
    await page.mouse.click(over.x, over.y)
    await viewAtRest(page)
    expect(await picked()).toBeNull()
    await page.keyboard.press('Escape')
  }

  // On the layer "The intake": from "Mailbox" to "Email agent", 960 apart.
  await standsUpright(await layByHand('n_mailbox', 'n_agent', 1), 'level')
  // From "Mailbox" on "The intake" to "Conversation" on "People", the layer above.
  await standsUpright(await layByHand('n_mailbox', 'n_conversation', 2), 'unlike')
  expect(errors).toEqual([])
}

test('in the 3D view the arch of a loop stands upright on its layer, in the example Every email, filtered, answered, and between two layers', async ({ page }) => {
  await archesStandUpright(page)
})

test('in the 3D view the arch of a loop stands upright on its layer, in the example Every email, filtered, answered, and between two layers, with layer sheets of one size', async ({ page }) => {
  await sheetsOfOneSize(page)
  await archesStandUpright(page)
})

test('in the 3D view a click on the arch of a loop where it runs across the name of a layer takes that layer in hand and picks no loop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=emails-filtered&mode=3d')
  await viewAtRest(page)
  const picked = () => ui<string | null>(page, 'pickedHomeLoopId')
  const inHand = () => ui<string>(page, 'activeLayerId')

  // A loop on the layer "The intake", from "Mailbox" to "Email agent": on the page its arch runs across the name of "People", the layer above, which hangs at the corner of its own sheet.
  await page.evaluate(() => {
    const { useUI, runCommand } = window.__app
    useUI.getState().select({ nodeIds: ['n_mailbox', 'n_agent'], edgeIds: [] })
    runCommand('insert.homeLoop')
  })
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  await viewAtRest(page)
  const id = await picked()
  expect(id).not.toBeNull()
  await page.keyboard.press('Escape')
  await expect.poll(picked).toBeNull()

  const across = await acrossName(page, id!)
  expect(across, 'a place where the arch runs across the name of a layer').not.toBeNull()
  const { at, layerId, name } = across!
  expect(await inHand(), `the layer in hand before the click on the name of "${name}"`).not.toBe(layerId)
  await page.mouse.click(at.x, at.y)
  await expect.poll(inHand, { message: `the layer in hand after the click on the name of "${name}"` }).toBe(layerId)
  await viewAtRest(page)
  expect(await picked()).toBeNull()
  expect(errors).toEqual([])
})

/** The pieces of the line that the stage draws of a loop, each from one point [x, y, z] to another. */
const linePieces = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const all = loops.getObjectByName(`home-loop-lines:${stands.sheaf}`)!.geometry.attributes.instanceStart.data.array
    const point = (at: number) => Array.from(all.slice(at, at + 3)) as Point
    return Array.from({ length: stands.pieces }, (_, at): [Point, Point] => [point((stands.firstPiece + at) * 6), point((stands.firstPiece + at) * 6 + 3)])
  }, id)

/** Where each piece of the line that the stage draws of a loop begins, [x, y, z]. */
const lineOf = async (page: Page, id: string) => (await linePieces(page, id)).map(([from]) => from)

/** Where the tip of each arrowhead that the stage draws on a loop stands, [x, y, z]. */
const headTips = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    interface WithHeads {
      userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstHead: number; heads: number }> }
      getObjectByName(name: string): { instanceMatrix: { array: Float32Array } }
    }
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): WithHeads }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const placed = loops.getObjectByName(`home-loop-heads:${stands.sheaf}`).instanceMatrix.array
    // An arrowhead is the sixteen numbers of a matrix: the last four say where its tip stands.
    return Array.from({ length: stands.heads }, (_, at) => Array.from(placed.slice((stands.firstHead + at) * 16 + 12, (stands.firstHead + at) * 16 + 15)) as Point)
  }, id)

test('in the 3D view a loop is its arch and the dashed line on the floor beside it, with an arrowhead at each end, and the flat view draws the whole ring again, with The way back chosen in Settings', async ({ page }) => {
  await wayBackAsArch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=loops-nested&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)
  const apart = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const feet: Record<string, [Point, Point]> = {}

  for (const id of LOOPS) {
    const { points } = await archOf(page, id)
    const shadow = await shadowOf(page, id)
    const floor = shadow.wayOutEnd[1]
    const [leaves, lands] = [points[0], points[points.length - 1]]
    feet[id] = [leaves, lands]
    // Every piece of its line is of the arch: none lies at the height of its dashed line.
    expect(Math.min(...points.map(([, y]) => y)), `the lowest point of ${id}`).toBeGreaterThan(floor + 1)
    // The dashed line lies on the floor, and each piece of it there has a length.
    const lying = shadow.pieces.filter(({ from, to }) => from[1] === floor && to[1] === floor)
    expect(lying.length, `the dashed line of ${id}`).toBeGreaterThan(0)
    for (const { from, to } of lying) expect(apart(from, to)).toBeGreaterThan(0)
    // Two arrowheads: one lies at the end of the dashed line, on the side of the end, and one stands where the arch lands on the home.
    const tips = await headTips(page, id)
    expect(tips, `the arrowheads of ${id}`).toHaveLength(2)
    expect(apart(tips[0], shadow.wayOutEnd)).toBeLessThan(0.01)
    expect(Math.hypot(tips[0][0] - leaves[0], tips[0][2] - leaves[2])).toBeLessThan(Math.hypot(tips[0][0] - lands[0], tips[0][2] - lands[2]))
    expect(apart(tips[1], lands)).toBeLessThan(0.01)
  }

  // The flat view: each loop is its whole ring again, at one height, with a half on either side of the line between the two feet of its arch.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)
  for (const id of LOOPS) {
    const flat = await lineOf(page, id)
    expect(new Set(flat.map(([, y]) => y)).size, `the flat loop ${id}`).toBe(1)
    const [[fromX, , fromZ], [toX, , toZ]] = feet[id]
    const sides = flat.map(([x, , z]) => ((x - fromX) * (toZ - fromZ) - (z - fromZ) * (toX - fromX)) / Math.hypot(toX - fromX, toZ - fromZ))
    expect(Math.max(...sides)).toBeGreaterThan(5)
    expect(Math.min(...sides)).toBeLessThan(-5)
  }
  expect(errors).toEqual([])
})

test('in the 3D view two hundred loops at one shape take no more draw calls than twenty-four', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=3d&sample=loops')
  await viewAtRest(page)

  /** Lays the home and two hundred ends, with a loop from the home to the first `loops` of them: the draw calls of a frame at rest. */
  const callsWith = async (loops: number): Promise<number> => {
    await page.evaluate((loops) => {
      const { useDoc, runCommand } = window.__app
      const { doc } = useDoc.getState()
      const home = doc.nodes.n_home
      const nodes = { n_home: home }
      // The ends on a spiral round the home, far enough apart that no two lie on each other.
      for (let at = 0; at < 200; at++) {
        const reach = 500 + 190 * Math.sqrt(at)
        Object.assign(nodes, { [`n_${at}`]: { ...home, id: `n_${at}`, label: `End ${at}`, position: { x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) } } })
      }
      const made = Object.fromEntries(Array.from({ length: loops }, (_, at) => [`h_${at}`, { id: `h_${at}`, home: 'n_home', end: `n_${at}`, color: '#41e0ff' }]))
      useDoc.getState().setDocument({ ...doc, nodes, edges: {}, loops: made })
      runCommand('view.fit')
    }, loops)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(loops)
    // The names of the shapes come onto the stage over a few frames: the count is taken once three frames in a row agree.
    // The 3D stage is drawn in more than one pass and the renderer counts each pass anew: here the passes of a frame are counted together.
    return page.evaluate(async () => {
      const root = window.__app.bridge.root!
      const { info } = root.gl
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const counts: number[] = []
      info.autoReset = false
      while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
        info.reset()
        root.invalidate()
        await frame()
        await frame()
        counts.push(info.render.calls)
      }
      info.autoReset = true
      return counts.at(-1)!
    })
  }

  const few = await callsWith(24)
  const many = await callsWith(200)
  expect(many).toBeLessThanOrEqual(few)
  expect(errors).toEqual([])
})

test('in the 3D view the dashed line of an arch is the arch laid on its side: a curve on the floor that the way out of the flat view covers, and the arrowheads that travel go out along it, with The way back chosen in Settings', async ({ page }) => {
  await wayBackAsArch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=five-loops&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  const ids = await page.evaluate(() => [...(window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops').userData.homeLoopsDrawn.keys()])
  const curves: Record<string, { points: Point[]; side: number; feet: [Point, Point] }> = {}
  let floor = 0

  for (const id of ids) {
    const { points } = await archOf(page, id)
    const shadow = await shadowOf(page, id)
    const feet: [Point, Point] = [points[0], points[points.length - 1]]
    floor = shadow.wayOutEnd[1]
    // The loop stands on one layer: every piece of its shadow lies on the floor and has a length, and none stands upright.
    expect(shadow.pieces.every(({ from, to }) => from[1] === floor && to[1] === floor), `the shadow of ${id}`).toBe(true)
    for (const { from, to } of shadow.pieces) expect(Math.hypot(to[0] - from[0], to[2] - from[2])).toBeGreaterThan(0)
    // A curve on one side of the straight line between the two feet of the arch, which bows out further than five units.
    const curve = shadow.pieces.flatMap(({ from, to }) => [from as Point, to as Point])
    const sides = curve.map((point) => aside(point, ...feet))
    expect(sides.every((side) => side * sides[0] > 0), `the curve of ${id} on one side`).toBe(true)
    expect(Math.max(...sides.map(Math.abs)), `how far the curve of ${id} bows out`).toBeGreaterThan(5)
    // The arrowhead on the floor has its tip where the curve ends.
    const [onFloor] = await headTips(page, id)
    expect(Math.hypot(onFloor[0] - shadow.wayOutEnd[0], onFloor[1] - shadow.wayOutEnd[1], onFloor[2] - shadow.wayOutEnd[2])).toBeLessThan(0.01)
    curves[id] = { points: curve, side: Math.sign(sides[0]), feet }
  }

  // Play: the arrowheads that travel at the height of the dashed lines lie on the curve of one of the five loops.
  const dashed = Object.values(curves).map(({ points }) => points)
  const offCurves = ({ x, y, z }: { x: number; y: number; z: number }): number =>
    Math.min(...dashed.flatMap((points) => points.flatMap((from, at) => (at % 2 ? [] : [offLine([x, y, z], [from, points[at + 1]])]))))
  const onTheFloor = async () => (await homeLoopTravellers(page)).tips.filter(({ y }) => y === floor)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await onTheFloor()).length).toBeGreaterThan(0)
  for (const tip of await onTheFloor()) expect(offCurves(tip)).toBeLessThan(1)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(async () => (await homeLoopTravellers(page)).count).toBe(0)

  // The key 2: no line of shadows, and the flat loop covers every point that the dashed line had, on the half that is its way out.
  await page.keyboard.press('2')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  expect(await shadowLines(page)).toEqual([])
  for (const id of ids) {
    const { points, side, feet } = curves[id]
    const wayOut = (await linePieces(page, id)).filter((piece) => piece.every((point) => aside(point, ...feet) * side > 0))
    for (const [x, , z] of points) expect(Math.min(...wayOut.map((piece) => offLine([x, piece[0][1], z], piece))), `a point of the dashed line of ${id} on the flat loop`).toBeLessThan(0.5)
  }
  expect(errors).toEqual([])
})

/** What the page keeps while the heights of a loop are noted. */
interface NotedHeights {
  heights: number[]
  end(): number[]
}

/**
 * Notes, in the page, the highest point of the line of a loop in every frame that the stage draws from now on: the
 * numbers that `homeLoopHeights` reads, read right after the frame is drawn. `notedHeights` ends it.
 */
const noteHeights = (page: Page, id: string): Promise<void> =>
  page.evaluate((loopId) => {
    interface Lines {
      userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstPiece: number; pieces: number }> }
      getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } } | undefined
    }
    const root = window.__app.bridge.root!
    const heights: number[] = []
    const draw = root.gl.render
    root.gl.render = function (this: typeof root.gl, ...frame: Parameters<typeof draw>) {
      draw.apply(this, frame)
      const loops = (root.scene as unknown as { getObjectByName(name: string): Lines }).getObjectByName('home-loops')
      const stands = loops.userData.homeLoopsDrawn.get(loopId)
      const pieces = stands && loops.getObjectByName(`home-loop-lines:${stands.sheaf}`)?.geometry.attributes.instanceStart.data.array
      if (!stands || !pieces) return
      let top = -Infinity
      for (let at = stands.firstPiece * 6 + 1; at < (stands.firstPiece + stands.pieces) * 6; at += 3) top = Math.max(top, pieces[at])
      heights.push(top)
    }
    const noted: NotedHeights = {
      heights,
      end: () => {
        root.gl.render = draw
        return heights
      },
    }
    ;(window as unknown as { __notedHeights: NotedHeights }).__notedHeights = noted
  }, id)

const notedHeights = (page: Page): Promise<number[]> => page.evaluate(() => (window as unknown as { __notedHeights: NotedHeights }).__notedHeights.end())

test('the switch to the 3D view raises the way back of a loop from the floor to the height of its arch, the switch back lowers it, and with less motion asked nothing lies between, with The way back chosen in Settings', async ({ page }) => {
  await wayBackAsArch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=five-loops')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  // The longest of the five: the one that reaches furthest from west to east.
  const ids = await page.evaluate(() => [...(window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops').userData.homeLoopsDrawn.keys()])
  const reaches = await Promise.all(ids.map(async (id) => (await homeLoopReach(page, id))!.width))
  const longest = ids[reaches.indexOf(Math.max(...reaches))]
  const lying = (await homeLoopHeights(page, longest))!
  const floor = lying.highest
  expect(lying.lowest).toBe(floor)

  /** The heights noted from one frame of the view at rest, through the press of a key, until the view rests again. */
  const through = async (key: string): Promise<number[]> => {
    await noteHeights(page, longest)
    await page.evaluate(
      () =>
        new Promise<void>((drawn) => {
          window.__app.bridge.root!.invalidate()
          requestAnimationFrame(() => requestAnimationFrame(() => drawn()))
        }),
    )
    await page.keyboard.press(key)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    return notedHeights(page)
  }
  const near = (one: number, other: number): boolean => Math.abs(one - other) < 1e-3

  // The key 3: from the floor up to the arch, never down, with frames between the two.
  const up = await through('3')
  const arch = (await homeLoopHeights(page, longest))!.highest
  expect(arch).toBeGreaterThan(floor + 20)
  expect(near(up[0], floor), `the first height noted after the key 3, ${up[0]}, is the floor`).toBe(true)
  expect(near(up.at(-1)!, arch), `the last height noted after the key 3, ${up.at(-1)}, is the arch`).toBe(true)
  up.forEach((height, at) => expect(height, `the height of frame ${at} after the key 3`).toBeGreaterThanOrEqual((up[at - 1] ?? floor) - 1e-3))
  const rising = up.filter((height) => !near(height, floor) && !near(height, arch))
  expect(rising.length, 'fewer than three frames of the switch were drawn: the machine was slow, run the case once more alone').toBeGreaterThanOrEqual(3)
  const moments = (heights: number[]): number[] => [0.25, 0.5, 0.75].map((share) => heights[Math.floor(share * heights.length)])
  const [quarter, half, threeQuarters] = moments(rising)
  expect(floor < quarter && quarter < half && half < threeQuarters && threeQuarters < arch, `a quarter, a half and three quarters of the way up: ${quarter}, ${half}, ${threeQuarters}`).toBe(true)

  // The key 2: from the arch down to the floor, never up.
  const down = await through('2')
  expect(near(down[0], arch), `the first height noted after the key 2, ${down[0]}, is the arch`).toBe(true)
  expect(near(down.at(-1)!, floor), `the last height noted after the key 2, ${down.at(-1)}, is the floor`).toBe(true)
  down.forEach((height, at) => expect(height, `the height of frame ${at} after the key 2`).toBeLessThanOrEqual((down[at - 1] ?? arch) + 1e-3))
  const falling = down.filter((height) => !near(height, floor) && !near(height, arch))
  expect(falling.length, 'fewer than three frames of the switch were drawn: the machine was slow, run the case once more alone').toBeGreaterThanOrEqual(3)
  const [first, second, third] = moments(falling)
  expect(arch > first && first > second && second > third && third > floor, `a quarter, a half and three quarters of the way down: ${first}, ${second}, ${third}`).toBe(true)

  // With less motion asked the camera is placed at once, and so are the loops: every frame draws the floor or the arch.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const key of ['3', '2']) {
    const noted = await through(key)
    expect(noted.length).toBeGreaterThan(0)
    expect(noted.filter((height) => !near(height, floor) && !near(height, arch)), `heights between the floor and the arch after the key ${key}`).toEqual([])
    expect(near(noted.at(-1)!, key === '3' ? arch : floor)).toBe(true)
  }
  expect(errors).toEqual([])
})
