import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopHeights, openApp, ui, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * Loops in the 3D view: each is its arch, from the top of its end to the top of its home, and its shadow: a thin
 * dashed line on the floor of its home's layer, straight under the arch. An arrowhead lies at the end of the
 * dashed line and one stands where the arch lands. The example is five loops inside each other at one home.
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
 * loop goes out to on the floor: the first point of its dashed line, which begins on the side of its end; and how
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
    const wayOutEnd = pieces[0].from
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

test('the 3D view draws each loop with its way back as an arch, a longer loop higher, and the flat view draws the flat loops again', async ({ page }) => {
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

test('in the 3D view each arch stands over its dashed shadow, a loop between two layers has a line from the end of its dashed line to its end, and the flat view has none', async ({ page }) => {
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
    // The shadow lies on the floor, under every piece of the arch, but for one piece: it stands upright from the arch down to the shadow.
    const floor = shadow.wayOutEnd[1]
    expect(floor).toBeLessThan(heights!.lowest)
    const risen = shadow.pieces.filter(({ from, to }) => from[1] !== floor || to[1] !== floor)
    expect(shadow.pieces.length, `the shadow of ${id}`).toBeGreaterThanOrEqual(2)
    expect(risen, `the upright piece of ${id}`).toHaveLength(1)
    const [{ from: top, to: foot }] = risen
    expect([foot[0], foot[1], foot[2]]).toEqual([top[0], floor, top[2]])
    // Its top is the middle of the arch: the arch is drawn in straight pieces, which pass within a unit under it.
    expect(top[1]).toBeGreaterThan(floor + 20)
    expect(top[1]).toBeLessThan(heights!.highest + 1)
    // A dashed line, on the page no thinner than any line, with a dash of four and a gap of three of its widths.
    expect(shadow.dashed).toBe(true)
    expect(shadow.widthOnPage).toBeGreaterThan(MIN_LINE_PX - 0.05)
    expect(shadow.dash / shadow.width).toBeCloseTo(4, 3)
    expect(shadow.gap / shadow.width).toBeCloseTo(3, 3)
  }

  // A home on the first layer and its end on the layer above, to the east: one piece stands upright where the dashed line ends on the side of the end, up to the base of the end.
  const { spread, lift } = await layTwoLayers(page)
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  const between = await shadowOf(page, 'h_up')
  expect(between.wayOutEnd[0]).toBeGreaterThan(200)
  expect(between.wayOutEnd[1]).toBeLessThan((await homeLoopHeights(page, 'h_up'))!.lowest)
  expect(between.pieces.at(-1)).toEqual({ from: between.wayOutEnd, to: [between.wayOutEnd[0], spread + lift, between.wayOutEnd[2]] })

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
 * height. With them where its middle point is on the page.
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
    return { points: points as Point[], middle: [x, y, z] as Point, middleOnPage: onPage(x, y, z) }
  }, id)

/** How far a place is beside the straight line between two others, seen from above. */
function beside([x, , z]: Point, [fromX, , fromZ]: Point, [toX, , toZ]: Point): number {
  return Math.abs((x - fromX) * (toZ - fromZ) - (z - fromZ) * (toX - fromX)) / Math.hypot(toX - fromX, toZ - fromZ)
}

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

test('in the 3D view the arch of a loop stands upright on its layer, in the example Every email, filtered, answered, and between two layers', async ({ page }) => {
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

  /** The arch of the loop stands upright, its shadow lies straight under it, and a click finds it where it stands. */
  const standsUpright = async (id: string, tops: 'level' | 'unlike') => {
    const { points, middle, middleOnPage } = await archOf(page, id)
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

    // Seen from above the shadow lies on the line between the two feet. One upright piece stands half-way between them and ends on the arch, which is drawn in straight pieces that pass within a unit of it.
    const halfWay = [(leaves[0] + lands[0]) / 2, (leaves[2] + lands[2]) / 2]
    const upright = shadow.pieces.filter(({ from, to }) => from[0] === to[0] && from[2] === to[2] && Math.hypot(from[0] - halfWay[0], from[2] - halfWay[1]) < 0.01)
    expect(upright).toHaveLength(1)
    expect(upright[0].to[1]).toBe(floor)
    expect(offLine(upright[0].from as Point, points)).toBeLessThan(1)
    const lying = shadow.pieces.filter(({ from, to }) => from[1] === to[1])
    expect(lying.length).toBeGreaterThan(0)
    for (const { from, to } of lying) {
      expect(beside(from as Point, leaves, lands)).toBeLessThan(0.01)
      expect(beside(to as Point, leaves, lands)).toBeLessThan(0.01)
    }

    // A click on the middle of the arch picks the loop; a click over it, further off than the reach of a click, picks none.
    await page.mouse.click(middleOnPage.x, middleOnPage.y)
    await expect.poll(picked).toBe(id)
    await page.keyboard.press('Escape')
    await expect.poll(picked).toBeNull()
    await page.mouse.click(middleOnPage.x, middleOnPage.y - 18)
    await viewAtRest(page)
    expect(await picked()).toBeNull()
    await page.keyboard.press('Escape')
  }

  // On the layer "The intake": from "Mailbox" to "Email agent", 960 apart.
  await standsUpright(await layByHand('n_mailbox', 'n_agent', 1), 'level')
  // From "Mailbox" on "The intake" to "Conversation" on "People", the layer above.
  await standsUpright(await layByHand('n_mailbox', 'n_conversation', 2), 'unlike')
  expect(errors).toEqual([])
})

/** Where each piece of the line that the stage draws of a loop begins, [x, y, z]. */
const lineOf = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): LoopsWithShadows }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const all = loops.getObjectByName(`home-loop-lines:${stands.sheaf}`)!.geometry.attributes.instanceStart.data.array
    return Array.from({ length: stands.pieces }, (_, at) => Array.from(all.slice((stands.firstPiece + at) * 6, (stands.firstPiece + at) * 6 + 3)) as Point)
  }, id)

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

test('in the 3D view a loop is its arch and the dashed line on the floor under it, with an arrowhead at each end, and the flat view draws the whole ring again', async ({ page }) => {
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
    for (const { from, to } of lying) expect(apart(from, to)).toBeGreaterThan(1)
    // Two arrowheads: one lies at the end of the dashed line, on the side of the end, and one stands where the arch lands on the home.
    const tips = await headTips(page, id)
    expect(tips, `the arrowheads of ${id}`).toHaveLength(2)
    expect(apart(tips[0], shadow.wayOutEnd)).toBeLessThan(0.01)
    expect(Math.hypot(tips[0][0] - leaves[0], tips[0][2] - leaves[2])).toBeLessThan(Math.hypot(tips[0][0] - lands[0], tips[0][2] - lands[2]))
    expect(apart(tips[1], lands)).toBeLessThan(0.01)
  }

  // The flat view: each loop is its whole ring again, at one height, with a half on either side of where its dashed line lay.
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
