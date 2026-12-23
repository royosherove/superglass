import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest } from './helpers.ts'

/**
 * A plain shape whose fill runs from one colour into another shows that run in the files that are saved of its
 * drawing: in the SVG file and in the design document, in its direction and turned with the shape. The floor of
 * a zone runs there as it does on the stage. Each is read as the browser paints it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** White into a dark blue, and the colour at their middle: what a shape that runs between them has as its fill. */
const WHITE = '#ffffff'
const DEEP = '#0f2f65'
const BETWEEN = '#8797b2'
const RUNS = { fill: BETWEEN, fillFrom: WHITE, fillTo: DEEP }

/** Amber into green and their middle: the colours of another drawing. */
const AMBER_GREEN = { fill: '#90951f', fillFrom: '#f59f01', fillTo: '#2b8b3d' }

const size = (width: number, depth: number) => ({ width, depth, height: 40 })

/** Four boxes, one in each direction; a hexagon turned by 30 degrees; an ellipse; a box in a colour chosen after the run; a can that says the words. */
const WORKS = [
  { kind: 'box', label: 'Down', x: 0, z: 0, size: size(200, 100), style: RUNS },
  { kind: 'box', label: 'Right', x: 300, z: 0, size: size(200, 100), style: { ...RUNS, fillDirection: 'right' } },
  { kind: 'box', label: 'Up', x: 600, z: 0, size: size(200, 100), style: { ...RUNS, fillDirection: 'up' } },
  { kind: 'box', label: 'Left', x: 900, z: 0, size: size(200, 100), style: { ...RUNS, fillDirection: 'left' } },
  { kind: 'hexagon', label: 'Turned', x: 0, z: 260, size: size(180, 120), rotation: 30, style: RUNS },
  { kind: 'ellipse', label: 'Round', x: 300, z: 260, size: size(160, 110), style: RUNS },
  { kind: 'box', label: 'Chosen', x: 600, z: 260, size: size(200, 100), style: { ...RUNS, fill: '#2f8f5b' } },
  { kind: 'cylinder', label: 'Can', x: 900, z: 260, size: size(140, 140), style: RUNS },
]

/** One box of another drawing: amber into green, downward. */
const OTHER = [{ kind: 'box', label: 'Down', x: 0, z: 0, size: size(200, 100), style: AMBER_GREEN }]

/** Lays a new drawing of these shapes and answers the SVG file that is saved of it. */
const savedSvg = (page: Page, name: string, shapes: readonly object[]): Promise<string> =>
  page.evaluate(
    async ([title, given]) => {
      const store = window.__app.useDoc.getState()
      store.newDocument(title)
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of given) window.__app.useDoc.getState().addNode({ layerId, ...shape })
      return (await window.__app.exportApi.exportDiagram('svg', {})).blob.text()
    },
    [name, shapes] as const,
  )

type Place = readonly [number, number]
type Rgb = number[]

/**
 * The colours that the browser paints at places of a shape, from the middle of the shape in the units of the
 * page, for each of the files given: each file is cut to a square around its shape, and the squares are laid
 * side by side as text into ONE SVG page, which the browser draws as an image. Null where a file does not draw
 * its shape.
 */
const paintedOn = (page: Page, files: readonly { svg: string; shape: string }[], places: readonly Place[]): Promise<Rgb[][] | null> =>
  page.evaluate(
    async ([given, at]) => {
      const side = 400
      const squares: string[] = []
      for (const [nth, { svg, shape }] of given.entries()) {
        const file = new DOMParser().parseFromString(svg, 'image/svg+xml')
        const group = [...file.querySelectorAll('g[id]')].find((g) => g.id.endsWith(`shape-${shape}`))
        if (!group) return null
        const [cx, cy] = (group.getAttribute('transform')?.match(/-?[0-9.]+/g) ?? []).map(Number)
        const root = file.documentElement
        root.setAttribute('viewBox', `${cx - side / 2} ${cy - side / 2} ${side} ${side}`)
        root.setAttribute('width', String(side))
        root.setAttribute('height', String(side))
        root.setAttribute('x', String(nth * side))
        squares.push(new XMLSerializer().serializeToString(root))
      }
      const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${side * given.length}" height="${side}">${squares.join('')}</svg>`
      const address = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
      const image = new Image()
      image.src = address
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = side * given.length
      canvas.height = side
      const pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0)
      URL.revokeObjectURL(address)
      return given.map((_, nth) => at.map(([x, y]) => [...pen.getImageData(Math.round(nth * side + side / 2 + x), Math.round(side / 2 + y), 1, 1).data].slice(0, 3)))
    },
    [files, places] as const,
  )

/**
 * What the browser paints in a page of its own that holds the file twice as text, the first copy in a part of
 * the page that is not shown: near the upper and the lower side of the body of the shape in the copy that is
 * shown, and beside the shape, on the ground of the file.
 */
async function paintedBesideACopyNotShown(own: Page, svg: string, shape: string): Promise<{ top: Rgb; foot: Rgb; ground: Rgb }> {
  await own.setContent(`<body style="margin:0"><div style="display:none">${svg}</div><div id="shown">${svg}</div></body>`)
  const body = await own.evaluate((selector) => {
    const file = document.querySelector('#shown svg')!.getBoundingClientRect()
    const path = document.querySelector(selector)!.getBoundingClientRect()
    return { x: path.left - file.left, y: path.top - file.top, width: path.width, height: path.height }
  }, `#shown g[id$="shape-${shape}"] > path`)
  const picture = (await own.locator('#shown svg').screenshot()).toString('base64')
  const across = body.x + body.width / 2
  const places: Place[] = [[across, body.y + body.height * 0.1], [across, body.y + body.height * 0.9], [body.x - 20, body.y + body.height / 2]]
  const [top, foot, ground] = await own.evaluate(
    async ([png, at]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0)
      return at.map(([x, y]) => [...pen.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3))
    },
    [picture, places] as const,
  )
  return { top, foot, ground }
}

/** A colour of six digits as its three parts. */
const partsOf = (colour: string): Rgb => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16))

/** How far two colours lie apart: the greatest difference of one part. */
const apart = (one: Rgb, other: Rgb): number => Math.max(...one.map((part, at) => Math.abs(part - other[at])))

/** How light a colour is: the sum of its three parts. White is 765, the dark blue 163. */
const light = ([r, g, b]: Rgb): number => r + g + b

/** How far the difference of light between the two ends of a floor in a file may lie from that on the stage: the stage blends in its own light. */
const FLOOR_AS_ON_STAGE = 30

/** Near the side where the run of each direction starts and near the side where it ends, on a box 200 by 100. */
const ENDS: Record<string, readonly [Place, Place]> = {
  down: [[0, -40], [0, 40]],
  right: [[-80, 0], [80, 0]],
  up: [[0, 40], [0, -40]],
  left: [[80, 0], [-80, 0]],
}

/** In a page of its own: how many fills name a gradient, how many of them name one that the same picture does not hold, and how many ids stand twice. */
const fillsOfOwnPage = (own: Page, pictures: string) =>
  own.evaluate((selector) => {
    const named = [...document.querySelectorAll(selector)].flatMap((svg) =>
      [...svg.querySelectorAll('[fill^="url(#"]')].map((element) => {
        const id = /#([^)]+)\)/.exec(element.getAttribute('fill') ?? '')?.[1] ?? ''
        return [...svg.querySelectorAll('linearGradient, radialGradient')].some((gradient) => gradient.id === id)
      }),
    )
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id)
    return { fills: named.length, astray: named.filter((found) => !found).length, idsTwice: ids.length - new Set(ids).size }
  }, pictures)

test('a saved SVG file paints the fill of each shape that runs in its direction, and turns it with the shape', async ({ page }, testInfo) => {
  await openApp(page, 'sample=tiny&app=basic&mode=2d')
  const svg = await savedSvg(page, 'Works', WORKS)

  for (const [direction, [start, end]] of Object.entries(ENDS)) {
    const [[first, last]] = (await paintedOn(page, [{ svg, shape: direction }], [start, end]))!
    expect(light(first), `${direction}: where the run starts`).toBeGreaterThan(600)
    expect(light(last), `${direction}: where the run ends`).toBeLessThan(330)
    expect(last[2], `${direction}: the end is blue`).toBeGreaterThan(last[0] + 40)
  }

  // The hexagon runs downward and is turned by 30 degrees: level with its middle its right half is lighter than its left half. Unturned both would be one colour.
  const [[right, left, top, foot]] = (await paintedOn(page, [{ svg, shape: 'turned' }], [[40, 0], [-40, 0], [18, -31], [-18, 31]]))!
  expect(light(right) - light(left)).toBeGreaterThan(150)
  expect(light(top) - light(foot)).toBeGreaterThan(250)

  const [[above, below]] = (await paintedOn(page, [{ svg, shape: 'round' }], [[0, -38], [0, 38]]))!
  expect(light(above) - light(below)).toBeGreaterThan(300)

  // The colour chosen after the run is 47, 143, 91, from one side of the box to the other.
  const [[chosenTop, chosenFoot]] = (await paintedOn(page, [{ svg, shape: 'chosen' }], ENDS.down))!
  expect(chosenTop[1]).toBeGreaterThan(chosenTop[0] + 60)
  expect(chosenFoot).toEqual(chosenTop)

  // The file as a page of its own: six gradients in its head (the can and the chosen colour have none), and each fill that runs names one of them.
  const path = testInfo.outputPath('works.svg')
  writeFileSync(path, svg)
  const own = await page.context().newPage()
  await own.setViewportSize({ width: 1400, height: 700 })
  await own.goto(pathToFileURL(path).href)
  expect(await own.locator('svg > defs > linearGradient').count()).toBe(6)
  expect(await fillsOfOwnPage(own, 'svg')).toEqual({ fills: 6, astray: 0, idsTwice: 0 })
  await own.screenshot({ path: testInfo.outputPath('works-saved.png') })
})

test('the design document paints the fill of a shape that runs in each picture that holds the shape', async ({ page }, testInfo) => {
  await openApp(page, 'sample=tiny&app=basic&mode=2d')
  await savedSvg(page, 'Works', WORKS)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('design document')
  await expect(page.getByRole('option').first()).toContainText('Save the design document')
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  const path = testInfo.outputPath('document.html')
  await download.saveAs(path)

  // The document as a page of its own: no id stands twice, and each fill names a gradient of its own picture.
  const own = await page.context().newPage()
  await own.goto(pathToFileURL(path).href)
  const { fills, astray, idsTwice } = await fillsOfOwnPage(own, 'figure svg')
  expect(fills).toBeGreaterThanOrEqual(6)
  expect({ astray, idsTwice }).toEqual({ astray: 0, idsTwice: 0 })

  // Each picture of the page, drawn alone: the box that runs to the right is white at its left side and dark blue at its right side.
  const pictures = await own.evaluate(() => [...document.querySelectorAll('figure svg')].map((svg) => new XMLSerializer().serializeToString(svg)))
  const boxes = (await Promise.all(pictures.map((svg) => paintedOn(page, [{ svg, shape: 'right' }], ENDS.right)))).filter((painted) => painted !== null)
  expect(boxes.length).toBeGreaterThanOrEqual(1)
  for (const [[first, last]] of boxes) {
    expect(light(first)).toBeGreaterThan(600)
    expect(light(last)).toBeLessThan(330)
  }
  await own.locator('figure svg').first().screenshot({ path: testInfo.outputPath('document-first-picture.png') })
})

test('two saved SVG files of two drawings, laid as text into one page, are each painted in the colours of their own file', async ({ page }) => {
  await openApp(page, 'sample=tiny&app=basic&mode=2d')
  const blue = { svg: await savedSvg(page, 'Works', WORKS), shape: 'down' }
  const amber = { svg: await savedSvg(page, 'Other works', OTHER), shape: 'down' }

  for (const order of [[blue, amber], [amber, blue]]) {
    const painted = (await paintedOn(page, order, ENDS.down))!
    const [blueTop, blueFoot] = painted[order.indexOf(blue)]
    const [amberTop, amberFoot] = painted[order.indexOf(amber)]
    // White into the dark blue 15, 47, 101.
    expect(light(blueTop)).toBeGreaterThan(600)
    expect(blueFoot[2]).toBeGreaterThan(blueFoot[0] + 40)
    // Amber 245, 159, 1 into green 43, 139, 61.
    expect(amberTop[0]).toBeGreaterThan(190)
    expect(amberTop[2]).toBeLessThan(60)
    expect(amberFoot[1]).toBeGreaterThan(amberFoot[0] + 40)
    expect(amberFoot[2]).toBeLessThan(90)
  }
})

test('a saved SVG file laid twice as text into one page, the first copy not shown, paints the body of the copy that is shown', async ({ page }) => {
  await openApp(page, 'sample=tiny&app=basic&mode=2d')
  const svg = await savedSvg(page, 'Other works', OTHER)
  const own = await page.context().newPage()
  const { top, foot, ground } = await paintedBesideACopyNotShown(own, svg, 'down')

  // The gradient of the copy that is not shown paints nothing: the browser paints the colour behind its name, the middle of amber and green.
  const middle = partsOf(AMBER_GREEN.fill)
  expect(apart(middle, ground)).toBeGreaterThan(40)
  expect(apart(top, middle)).toBeLessThanOrEqual(3)
  expect(apart(foot, middle)).toBeLessThanOrEqual(3)
})

/** A court: a zone as faint as a zone comes, 360 by 240, with two stalls and a lane between them inside it. */
const COURT = { id: 'n_court', kind: 'zone', label: 'Court', x: 0, z: 0, size: size(360, 240) }
const STALLS = [
  { id: 'n_east', kind: 'box', label: 'East', x: -90, z: -30, size: size(110, 60), style: { fill: '#3b2f2f' } },
  { id: 'n_west', kind: 'box', label: 'West', x: 90, z: -30, size: size(110, 60), style: { fill: '#3b2f2f' } },
]
const LANE = { id: 'e_lane', source: 'n_east', target: 'n_west', style: { color: '#ff2fa8', width: 4 } }

/** Near the two ends of the floor of the court, clear of the stalls; then on each stall beside its name, and on the lane. */
const ON_THE_FLOOR: readonly Place[] = [[-150, 90], [150, 90]]
const INSIDE: readonly Place[] = [[-130, -50], [130, -50], [0, -30]]

/** Lays a new drawing of the court in this style with its stalls and its lane, seen whole in the flat view, and answers the SVG file that is saved of it. */
const savedCourt = (page: Page, style: object): Promise<string> =>
  page.evaluate(
    async ({ court, stalls, lane }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Court')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of [court, ...stalls]) store.addNode({ layerId, ...shape })
      store.addEdge(lane)
      window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
      window.__app.bridge.camera.fit('all', { animate: false })
      return (await window.__app.exportApi.exportDiagram('svg', {})).blob.text()
    },
    { court: { ...COURT, style }, stalls: STALLS, lane: LANE },
  )

/** The colours that the stage paints at places of a shape, from the middle of the shape in the units of the drawing, in a picture taken at rest. */
async function paintedOnStage(page: Page, id: string, places: readonly Place[]): Promise<Rgb[]> {
  const picture = (await pictureAtRest(page)).toString('base64')
  return page.evaluate(
    async ({ png, shape, at }) => {
      const { bridge } = window.__app
      const group = bridge.root.scene.getObjectByName(`node:${shape}`)
      const camera = bridge.root.camera
      camera.updateMatrixWorld()
      group.updateWorldMatrix(true, false)
      const rect = bridge.root.gl.domElement.getBoundingClientRect()
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0)
      return at.map(([x, z]) => {
        const on = group.localToWorld(group.position.clone().set(x, 0, z)).project(camera)
        return [...pen.getImageData(Math.round(rect.left + ((on.x + 1) / 2) * rect.width), Math.round(rect.top + ((1 - on.y) / 2) * rect.height), 1, 1).data].slice(0, 3)
      })
    },
    { png: picture, shape: id, at: places },
  )
}

test('a saved SVG file paints the floor of a zone that runs as far from end to end as the stage does, and what stands inside the zone as the file of the zone in one colour', async ({ page }, testInfo) => {
  await openApp(page, 'sample=tiny&app=basic&mode=2d')
  const cold = await savedCourt(page, { fill: BETWEEN })
  const svg = await savedCourt(page, { ...RUNS, fillDirection: 'right' })
  const [onStageStart, onStageEnd] = await paintedOnStage(page, COURT.id, ON_THE_FLOOR)
  const [[start, end, ...inside], [coldStart, coldEnd, ...coldInside]] = (await paintedOn(page, [{ svg, shape: 'court' }, { svg: cold, shape: 'court' }], [...ON_THE_FLOOR, ...INSIDE]))!

  // The file of the zone in one colour is one colour from end to end; the floor that runs is lighter where it starts.
  expect(apart(coldStart, coldEnd)).toBeLessThanOrEqual(3)
  const inFile = light(start) - light(end)
  const onStage = light(onStageStart) - light(onStageEnd)
  expect(onStage, JSON.stringify({ onStageStart, onStageEnd })).toBeGreaterThan(120)
  expect(Math.abs(inFile - onStage), JSON.stringify({ start, end, onStageStart, onStageEnd })).toBeLessThanOrEqual(FLOOR_AS_ON_STAGE)

  // The stalls and the lane are painted as in the file of the zone in one colour.
  expect(inside).toEqual(coldInside)
  expect(inside[2][0], 'the lane is pink').toBeGreaterThan(inside[2][1] + 100)

  const path = testInfo.outputPath('court.svg')
  writeFileSync(path, svg)
  const own = await page.context().newPage()
  await own.setViewportSize({ width: 900, height: 620 })
  await own.goto(pathToFileURL(path).href)
  expect(await fillsOfOwnPage(own, 'svg')).toEqual({ fills: 1, astray: 0, idsTwice: 0 })
  await own.screenshot({ path: testInfo.outputPath('court-saved.png') })
  await page.screenshot({ path: testInfo.outputPath('court-stage.png') })
})
