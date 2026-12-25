import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest, settled } from './helpers.ts'

/*
 * A drawing whose file says two colours for its canvas: the canvas is drawn from the one into the other behind
 * everything, in the flat view and in the 3D view and in a PNG over the own background of the drawing. A
 * see-through PNG and a PNG over another colour show none of it, and a canvas picture lies over it. The drawing
 * is made here and the three words are laid through the store of the page. Every case asks the page alone.
 */

type Rgb = [number, number, number]

/** A canvas as a file says it: two ends, and the colour at their middle as its background. */
interface Canvas {
  from: string
  to: string
  middle: string
}

/** White into a blue, on a light canvas; and a deep blue into nearly black, on a dark one. */
const LIGHT: Canvas = { from: '#ffffff', to: '#3f7fbf', middle: '#9fbfdf' }
const DARK: Canvas = { from: '#0b1f3f', to: '#030711', middle: '#071328' }

/** What the mesh of the backdrop is called on the stage. */
const BACKDROP = 'canvas-backdrop'

const rgb = (colour: string): Rgb => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16)) as Rgb
const near = (seen: Rgb, colour: string, within: number): boolean => rgb(colour).every((part, k) => Math.abs(part - seen[k]) <= within)

/** A new drawing of three boxes in the middle of the stage, with no grid: every edge of the picture is bare canvas. */
const draw = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    store.newDocument('Two colours behind')
    const layerId = window.__app.useDoc.getState().doc.layers[0].id
    for (const [id, x] of [['n_west', -260], ['n_mid', 0], ['n_east', 260]] as const) store.addNode({ layerId, id, kind: 'box', x, z: 0, label: id, size: { width: 160, depth: 110, height: 40 } })
    store.updateSettings({ showGrid: false })
    window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
    window.__app.bridge.camera.fit('all', { animate: false })
  })

/** Lays words on the settings of the open drawing as they are. */
const say = (page: Page, words: Record<string, unknown>): Promise<void> =>
  page.evaluate((laid) => {
    const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { settings: object } }) => object) => void } }
    useDoc.setState((state) => ({ doc: { ...state.doc, settings: { ...state.doc.settings, ...laid } } }))
  }, words)

/** The canvas of the open drawing runs from the one colour into the other. */
const run = (page: Page, canvas: Canvas, direction?: string): Promise<void> =>
  say(page, { background: canvas.middle, backgroundFrom: canvas.from, backgroundTo: canvas.to, ...(direction ? { backgroundDirection: direction } : {}) })

/** The same canvas in its one colour, with no word of a run. */
const oneColour = (page: Page, canvas: Canvas): Promise<void> =>
  page.evaluate((middle) => {
    const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { settings: Record<string, unknown> } }) => object) => void } }
    useDoc.setState((state) => {
      const { backgroundFrom: _from, backgroundTo: _to, backgroundDirection: _direction, ...rest } = state.doc.settings
      return { doc: { ...state.doc, settings: { ...rest, background: middle } } }
    })
  }, canvas.middle)

const setView = (page: Page, mode: '2d' | '3d'): Promise<void> => page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)

/** What the stage holds of the backdrop after one more frame: none, or whether its triangles were drawn in that frame. */
async function backdrop(page: Page): Promise<'none' | 'drawn' | 'not drawn'> {
  await page.evaluate(() => window.__app.bridge.root!.invalidate())
  await settled(page)
  return page.evaluate((name) => {
    const mesh = window.__app.bridge.root!.scene.getObjectByName(name) as unknown as { geometry: { drawRange: { count: number } } } | undefined
    return mesh === undefined ? 'none' : mesh.geometry.drawRange.count > 0 ? 'drawn' : 'not drawn'
  }, BACKDROP)
}

/** The colours of the stage in a picture of the page, at 48 places down its left edge and at 48 along its upper edge, three pixels in. */
async function edgesOfTheStage(page: Page): Promise<{ down: Rgb[]; across: Rgb[] }> {
  const picture = await pictureAtRest(page)
  return page.evaluate(
    async ({ png, places }) => {
      const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      pen.drawImage(image, 0, 0)
      const at = (x: number, y: number): [number, number, number] => {
        const [r, g, b] = pen.getImageData(Math.round(x), Math.round(y), 1, 1).data
        return [r, g, b]
      }
      const share = (k: number) => k / (places - 1)
      const down = Array.from({ length: places }, (_, k) => at(rect.left + 3, rect.top + 3 + share(k) * (rect.height - 7)))
      const across = Array.from({ length: places }, (_, k) => at(rect.left + 3 + share(k) * (rect.width - 7), rect.top + 3))
      return { down, across }
    },
    { png: picture.toString('base64'), places: 48 },
  )
}

const colours = (seen: Rgb[]): number => new Set(seen.map((one) => one.join(' '))).size

/** What is asked of a PNG of the stage. */
interface Asked {
  width: number
  height: number
  background?: string
  framing?: 'fit'
}

/** Takes a PNG of the stage and keeps its pixels in the page under a name. */
const takePng = (page: Page, name: string, asked: Asked): Promise<void> =>
  page.evaluate(
    async ([under, request]) => {
      const { blob } = await window.__app.exportApi.exportDiagram('png', { ...request, scale: 1 })
      const bitmap = await createImageBitmap(blob)
      const pen = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      pen.drawImage(bitmap, 0, 0)
      const kept = ((window as unknown as { keptPngs?: Record<string, ImageData> }).keptPngs ??= {})
      kept[under] = pen.getImageData(0, 0, bitmap.width, bitmap.height)
    },
    [name, asked] as const,
  )

/** The pixels of a kept PNG at these places, four numbers each. */
const pixels = (page: Page, name: string, places: [number, number][]): Promise<number[][]> =>
  page.evaluate(
    ([under, at]) => {
      const { data, width } = (window as unknown as { keptPngs: Record<string, ImageData> }).keptPngs[under]
      return at.map(([x, y]) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)))
    },
    [name, places] as const,
  )

/** How many pixels of two kept PNGs of one size differ, and how many of the first are see-through. */
const compared = (page: Page, first: string, second: string): Promise<{ differ: number; clear: number; sameSize: boolean }> =>
  page.evaluate(
    ([a, b]) => {
      const kept = (window as unknown as { keptPngs: Record<string, ImageData> }).keptPngs
      const [one, two] = [kept[a], kept[b]]
      let differ = 0
      let clear = 0
      for (let at = 0; at < one.data.length; at += 4) {
        if (one.data[at + 3] === 0) clear += 1
        if (one.data[at] !== two.data[at] || one.data[at + 1] !== two.data[at + 1] || one.data[at + 2] !== two.data[at + 2] || one.data[at + 3] !== two.data[at + 3]) differ += 1
      }
      return { differ, clear, sameSize: one.width === two.width && one.height === two.height }
    },
    [first, second] as const,
  )

const column = (x: number, height: number): [number, number][] => Array.from({ length: height }, (_, y) => [x, y])
const asRgb = (found: number[][]): Rgb[] => found.map(([r, g, b]) => [r, g, b])

test('the canvas runs from its first colour at the upper edge into its second at the lower edge in the flat view, in the 3D view and in a PNG, whose middle line is the canvas colour to the byte', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&ui=0')
  await draw(page)
  expect(await backdrop(page)).toBe('none')
  await run(page, LIGHT)
  await expect.poll(() => backdrop(page)).toBe('drawn')

  for (const mode of ['2d', '3d'] as const) {
    await setView(page, mode)
    const { down, across } = await edgesOfTheStage(page)
    expect(near(down[0], LIGHT.from, 4), `${mode}: ${down[0]}`).toBe(true)
    expect(near(down[down.length - 1], LIGHT.to, 4), `${mode}: ${down[down.length - 1]}`).toBe(true)
    expect(colours(down), mode).toBeGreaterThanOrEqual(24)
    // Along the upper edge the canvas is one colour, the first: the run goes downward.
    expect(across.every((seen) => near(seen, LIGHT.from, 4)), mode).toBe(true)

    // An odd height, so that one row of pixels lies on the middle line of the picture.
    await takePng(page, mode, { width: 800, height: 501 })
    const [upper, lower, ...middle] = await pixels(page, mode, [[2, 0], [2, 500], [0, 250], [1, 250], [2, 250], [797, 250], [798, 250], [799, 250]])
    expect(near(upper as unknown as Rgb, LIGHT.from, 4), `${mode}: ${upper}`).toBe(true)
    expect(near(lower as unknown as Rgb, LIGHT.to, 4), `${mode}: ${lower}`).toBe(true)
    for (const seen of middle) expect(seen, mode).toEqual([...rgb(LIGHT.middle), 255])
  }
  expect(errors).toEqual([])
})

test('a see-through PNG and a PNG over another colour are, pixel for pixel, those of the same drawing with a canvas of one colour, and the backdrop is drawn on the stage again after each', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d&ui=0')
  await draw(page)
  const size = { width: 800, height: 500 }
  for (const [canvas, other] of [[LIGHT, '#fff4d6'], [DARK, '#f0e6ff']] as const) {
    await run(page, canvas)
    await expect.poll(() => backdrop(page)).toBe('drawn')
    await takePng(page, 'own', size)
    await takePng(page, 'clear', { ...size, background: 'transparent' })
    expect(await backdrop(page)).toBe('drawn')
    await takePng(page, 'other', { ...size, background: other })
    expect(await backdrop(page)).toBe('drawn')

    await oneColour(page, canvas)
    await expect.poll(() => backdrop(page)).toBe('none')
    await takePng(page, 'own, one colour', size)
    await takePng(page, 'clear, one colour', { ...size, background: 'transparent' })
    await takePng(page, 'other, one colour', { ...size, background: other })

    const clear = await compared(page, 'clear', 'clear, one colour')
    expect(clear).toMatchObject({ differ: 0, sameSize: true })
    expect(clear.clear).toBeGreaterThan(1000)
    expect(await compared(page, 'other', 'other, one colour')).toMatchObject({ differ: 0, sameSize: true })
    // Over its own background the same drawing differs wherever the canvas shows, but along its middle line.
    expect((await compared(page, 'own', 'own, one colour')).differ).toBeGreaterThan(100_000)
  }
})

test('a fitted PNG of another shape than the window is filled to its edges: downward from its upper row to its lower, to the right from its left column to its right', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d&ui=0')
  await draw(page)
  const tall = { width: 500, height: 901, framing: 'fit' } as const
  await run(page, LIGHT)
  await expect.poll(() => backdrop(page)).toBe('drawn')
  await takePng(page, 'down', tall)
  for (const x of [0, 499]) {
    const seen = asRgb(await pixels(page, 'down', column(x, 901)))
    expect(near(seen[0], LIGHT.from, 2), `column ${x}: ${seen[0]}`).toBe(true)
    expect(near(seen[900], LIGHT.to, 2), `column ${x}: ${seen[900]}`).toBe(true)
    expect(colours(seen), `column ${x}`).toBeGreaterThan(150)
  }

  await run(page, LIGHT, 'right')
  await expect.poll(() => backdrop(page)).toBe('drawn')
  await takePng(page, 'right', tall)
  const left = asRgb(await pixels(page, 'right', column(0, 901)))
  const right = asRgb(await pixels(page, 'right', column(499, 901)))
  expect(left.every((seen) => near(seen, LIGHT.from, 2))).toBe(true)
  expect(right.every((seen) => near(seen, LIGHT.to, 2))).toBe(true)
})

test('a canvas picture lies over the canvas that runs, on the stage and in a PNG', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d&ui=0')
  await draw(page)
  await run(page, LIGHT)
  // A see-through picture of 32 by 16 with a line of an ink that nothing else wears along two of its edges, made by the page.
  const INK: Rgb = [255, 0, 200]
  const data = await page.evaluate(([r, g, b]) => {
    const made = document.createElement('canvas')
    made.width = 32
    made.height = 16
    const pen = made.getContext('2d')!
    pen.fillStyle = `rgb(${r} ${g} ${b})`
    pen.fillRect(0, 0, 32, 3)
    pen.fillRect(0, 0, 3, 16)
    return made.toDataURL('image/png')
  }, INK)
  await page.evaluate((picture) => {
    const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: Record<string, unknown> & { settings: object } }) => object) => void } }
    const file = { name: 'lines.png', type: 'image/png', bytes: 1, hash: 'd'.repeat(64), data: picture }
    useDoc.setState((state) => ({ doc: { ...state.doc, files: { lines: file }, settings: { ...state.doc.settings, backgroundPicture: 'lines', backgroundPictureTile: 40 } } }))
  }, data)
  const pictureShows = () => page.evaluate(() => window.__app.bridge.root!.scene.getObjectByName('ground-picture')?.visible ?? false)
  await expect.poll(pictureShows).toBe(true)
  expect(await backdrop(page)).toBe('drawn')

  const inked = (seen: Rgb): boolean => Math.abs(seen[0] - INK[0]) < 40 && seen[1] < 60 && Math.abs(seen[2] - INK[2]) < 60
  await expect
    .poll(async () => {
      await takePng(page, 'both', { width: 800, height: 500 })
      return asRgb(await pixels(page, 'both', column(400, 500).concat(column(60, 500)))).filter(inked).length
    })
    .toBeGreaterThan(20)
  // Between the lines of the picture the canvas shows through, and it still runs from the first colour into the second.
  const bare = asRgb(await pixels(page, 'both', column(2, 500))).filter((seen) => !inked(seen))
  expect(colours(bare)).toBeGreaterThanOrEqual(24)
  expect(bare[0][0]).toBeGreaterThan(bare[bare.length - 1][0] + 100)
})

test('with the backdrop drawn, a click on the empty canvas lets the selection go and a right click there opens the menu of the canvas', async ({ page }) => {
  const errors = await openApp(page)
  await run(page, LIGHT)
  await expect.poll(() => backdrop(page)).toBe('drawn')
  const selected = () => page.evaluate(() => (window.__app.useUI.getState().selection.nodeIds as string[]).length)
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [Object.keys(window.__app.useDoc.getState().doc.nodes)[0]], edgeIds: [] }))
  expect(await selected()).toBe(1)

  // An empty place of the canvas of the small example, near the lower left corner of the stage.
  const box = (await page.getByTestId('stage').boundingBox())!
  const empty = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.8 }
  await page.mouse.click(empty.x, empty.y)
  await expect.poll(selected).toBe(0)
  await page.mouse.click(empty.x, empty.y, { button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Canvas colour', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('a film of the stage holds the run in its first picture and in its last', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d&ui=0')
  await draw(page)
  await run(page, LIGHT)
  await expect.poll(() => backdrop(page)).toBe('drawn')
  // The browser decodes the film: the left column of its first and of its last picture, as the red of each pixel.
  const film = await page.evaluate(async () => {
    type Decoder = new (from: { data: Uint8Array; type: string }) => { tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } }; decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
    const { blob } = await window.__app.exportApi.exportDiagram('gif', { duration: 1, width: 480, height: 270 })
    const decoder = new (window as unknown as { ImageDecoder: Decoder }).ImageDecoder({ data: new Uint8Array(await blob.arrayBuffer()), type: 'image/gif' })
    await decoder.tracks.ready
    const pictures = decoder.tracks.selectedTrack.frameCount
    const leftColumn = async (index: number): Promise<number[]> => {
      const { image } = await decoder.decode({ frameIndex: index })
      const pen = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext('2d')!
      pen.drawImage(image, 0, 0)
      image.close()
      const { data } = pen.getImageData(1, 0, 1, pen.canvas.height)
      return Array.from({ length: pen.canvas.height }, (_, y) => data[y * 4])
    }
    return { pictures, first: await leftColumn(0), last: await leftColumn(pictures - 1) }
  })
  expect(film.pictures).toBeGreaterThan(1)
  // A film keeps few colours: its upper row is near the first colour, its lower row near the second, and steps lie between.
  for (const column of [film.first, film.last]) {
    expect(column).toHaveLength(270)
    expect(Math.abs(column[0] - rgb(LIGHT.from)[0])).toBeLessThan(24)
    expect(Math.abs(column[269] - rgb(LIGHT.to)[0])).toBeLessThan(24)
    expect(new Set(column).size).toBeGreaterThanOrEqual(6)
  }
  expect(await backdrop(page)).toBe('drawn')
})
