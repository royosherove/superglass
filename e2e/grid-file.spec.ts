import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onPage, openApp, viewAtRest } from './helpers.ts'

/**
 * The grid as a drawing file says it: `gridColor` and `gridStyle` in the settings. The stage draws the colour,
 * the dots and the scanlines in the flat view and in 3D, and the usual grid where the colour does not read on the canvas.
 * The pixels of the page are read, so a grid that the graphics card refuses to draw fails here.
 */

const INTERFACES = { classic: '', simple: '&shell=lean' }
const COLOUR = '#3d6dff'
const STEP = 20
/** How far apart the pixels of a square may be for the place to count as bare, over the three channels. */
const BARE = 6
/** A place shows a colour from this share of the way from what stood there to the colour, and shows what stood there up to the lesser share. */
const SHOWN = 0.4
const NOT_SHOWN = 0.15
/** A place beside a line tells of that line alone from this many pixels of the page away from the next. */
const CLEAR = 6

interface Spot {
  x: number
  y: number
}
/**
 * A crossing of two fifth lines on the page, a place half a step along the one that runs west to east, a place
 * half a step along the one that runs north to south, and the middle of the cell beside it.
 */
interface Crossing {
  at: Spot
  onLine: Spot
  onLineAcross: Spot
  inCell: Spot
  /** How far the place on the line that runs north to south is from the line that runs west to east, in pixels of the page. */
  clear: number
  /** No other grid than the one of the ground can draw at the four places: the grid of the sheet in hand lies over none. */
  alone: boolean
  /** On the grid of the ground, beyond its edge, or too near the edge to say. */
  where: 'ground' | 'beyond' | 'edge'
}
/** What a small square of the page shows about a spot: its middle, its pixel nearest to a colour, and how far its pixels are apart. */
interface Seen {
  middle: number[]
  nearest: number[]
  spread: number
}

const setting = (page: Page, patch: Record<string, unknown>) => page.evaluate((next) => window.__app.useDoc.getState().updateSettings(next), patch)
const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
/** How far two colours are apart, over their three channels. */
const apart = (one: number[], other: number[]): number => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0)
/** How far a pixel has gone from what stood there towards a colour: 0 as it was, 1 the colour. */
const share = (pixel: number[], was: number[], colour: number[]): number => apart(pixel, was) / apart(colour, was)
const word = (shown: number): string => (shown >= SHOWN ? 'the colour' : shown <= NOT_SHOWN ? 'as it was' : `between (${shown.toFixed(2)})`)

/** What the console says of a shader, heard from before the page opens. */
function shadersSaid(page: Page): string[] {
  const said: string[] = []
  page.on('console', (message) => {
    if (/shader/i.test(message.text())) said.push(message.text())
  })
  return said
}

/** The crossings of fifth lines that are on the stage with nothing of the interface over them. */
const crossings = (page: Page): Promise<Crossing[]> =>
  page.evaluate((step) => {
    const { root } = window.__app.bridge
    let ground: { area: number; box: { x: number; y: number; z: number; w: number }; height: number } | undefined
    const grids: { box: { x: number; y: number; z: number; w: number }; height: number }[] = []
    root.scene.traverse((drawn: { position: { y: number }; material?: { uniforms?: Record<string, { value: { x: number; y: number; z: number; w: number } }> } }) => {
      const uniforms = drawn.material?.uniforms
      if (!uniforms?.uConfine) return
      const box = uniforms.uRect.value
      const area = (box.z - box.x) * (box.w - box.y)
      grids.push({ box, height: drawn.position.y })
      if (!ground || area > ground.area) ground = { area, box, height: drawn.position.y }
    })
    if (!ground) return []
    const { box, height } = ground
    const flat = window.__app.useUI.getState().viewMode === '2d'
    const camera = root.camera
    camera.updateMatrixWorld()
    const canvas: HTMLCanvasElement = root.gl.domElement
    const stage = canvas.getBoundingClientRect()
    const spot = (x: number, z: number) => {
      const seen = camera.position.clone().set(x, height, z).project(camera)
      return { x: Math.round(stage.left + ((seen.x + 1) / 2) * stage.width), y: Math.round(stage.top + ((1 - seen.y) / 2) * stage.height), ahead: seen.z < 1 }
    }
    const free = ({ x, y, ahead }: { x: number; y: number; ahead: boolean }) =>
      ahead && x > stage.left + 4 && x < stage.right - 4 && y > stage.top + 4 && y < stage.bottom - 4 && document.elementFromPoint(x, y) === canvas
    // Where the line of sight through a place of the ground meets the plane of another grid, inside the box of that grid.
    const others = grids.filter((grid) => grid.box !== box)
    const underAnother = (x: number, z: number): boolean => {
      const seen = camera.position.clone().set(x, height, z).project(camera)
      const [near, far] = [-1, 1].map((depth) => camera.position.clone().set(seen.x, seen.y, depth).unproject(camera))
      return others.some((other) => {
        const along = (other.height - near.y) / (far.y - near.y)
        const [px, pz] = [near.x + along * (far.x - near.x), near.z + along * (far.z - near.z)]
        return px > other.box.x - step && px < other.box.z + step && pz > other.box.y - step && pz < other.box.w + step
      })
    }
    const fifth = step * 5
    const reach = 15 * fifth
    const found = []
    for (let x = Math.floor((box.x - reach) / fifth) * fifth; x <= box.z + reach; x += fifth) {
      for (let z = Math.floor((box.y - reach) / fifth) * fifth; z <= box.w + reach; z += fifth) {
        const [at, onLine, onLineAcross, inCell] = [spot(x, z), spot(x + step / 2, z), spot(x, z + step / 2), spot(x + step / 2, z + step / 2)]
        if (![at, onLine, onLineAcross, inCell].every(free)) continue
        const along = { x: onLine.x - at.x, y: onLine.y - at.y }
        const clear = Math.abs(along.x * (onLineAcross.y - at.y) - along.y * (onLineAcross.x - at.x)) / Math.max(Math.hypot(along.x, along.y), 1e-6)
        const inside = x > box.x + step && x < box.z - step && z > box.y + step && z < box.w - step
        const outside = x < box.x - step || x > box.z + step || z < box.y - step || z > box.w + step
        const alone = flat || ![[x, z], [x + step / 2, z], [x, z + step / 2], [x + step / 2, z + step / 2]].some(([px, pz]) => underAnother(px, pz))
        found.push({ at, onLine, onLineAcross, inCell, clear, alone, where: flat || inside ? ('ground' as const) : outside ? ('beyond' as const) : ('edge' as const) })
      }
    }
    return found
  }, STEP)

/** The page as it stands still: the picture that the next picture repeats. */
async function still(page: Page): Promise<Buffer> {
  await viewAtRest(page)
  let last = await page.screenshot()
  await expect
    .poll(
      async () => {
        const now = await page.screenshot()
        const same = now.equals(last)
        last = now
        return same
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  return last
}

/** What the page shows about each spot once it stands still, in a square of five pixels: a line of one pixel may lie between two. */
async function read(page: Page, spots: Spot[], towards: number[]): Promise<Seen[]> {
  const picture = (await still(page)).toString('base64')
  return page.evaluate(
    async ({ base64, at, colour }) => {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      context.drawImage(bitmap, 0, 0)
      const far = (one: number[], other: number[]) => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0)
      return at.map(({ x, y }) => {
        const square = context.getImageData(x - 2, y - 2, 5, 5).data
        const pixels = Array.from({ length: 25 }, (_, index) => Array.from(square.slice(index * 4, index * 4 + 3)))
        const middle = pixels[12]
        const nearest = pixels.reduce((best, pixel) => (far(pixel, colour) < far(best, colour) ? pixel : best))
        return { middle, nearest, spread: Math.max(...pixels.map((pixel) => far(pixel, middle))) }
      })
    },
    { base64: picture, at: spots, colour: towards },
  )
}

/** The places that are read of each crossing. */
const PLACES = 4
const spotsOf = (places: Crossing[]): Spot[] => places.flatMap(({ at, onLine, onLineAcross, inCell }) => [at, onLine, onLineAcross, inCell])
/** The four places of each crossing, each said by what it shows: the colour, or what stood there with no grid. */
async function shows(page: Page, places: Crossing[], was: Seen[], colour: number[]): Promise<string[][]> {
  const now = await read(page, spotsOf(places), colour)
  return places.map((_, index) => Array.from({ length: PLACES }, (_, part) => word(share(now[index * PLACES + part].nearest, was[index * PLACES + part].middle, colour))))
}

/** The crossings whose four places show one plain colour while no grid is drawn, with what each place shows then. */
async function bare(page: Page, colour: number[], plain?: number[]): Promise<{ places: Crossing[]; was: Seen[] }> {
  await setting(page, { showGrid: true, gridSize: STEP })
  await viewAtRest(page)
  const all = await crossings(page)
  await setting(page, { showGrid: false })
  const seen = await read(page, spotsOf(all), colour)
  const isBare = all.map((_, index) => seen.slice(index * PLACES, (index + 1) * PLACES).every((place) => place.spread <= BARE && (!plain || apart(place.middle, plain) <= BARE)))
  return { places: all.filter((_, index) => isBare[index]), was: seen.filter((_, index) => isBare[Math.floor(index / PLACES)]) }
}

/** Brings the 3D view nearer until, at four crossings of the ground or more, half a step stands clear of the line beside it. */
async function nearer(page: Page): Promise<void> {
  for (let zooms = 0; zooms < 12; zooms++) {
    await viewAtRest(page)
    if ((await crossings(page)).filter((place) => place.where === 'ground' && place.alone && place.clear >= CLEAR).length > 3) break
    await page.evaluate(() => window.__app.runCommand('view.zoomIn'))
  }
}

/** Zooms the flat view in until a step of the grid is forty pixels or more. */
async function zoomedIn(page: Page): Promise<void> {
  for (let zooms = 0; zooms < 12; zooms++) {
    await viewAtRest(page)
    const [from, to] = [await onPage(page, { x: 0, z: 0 }), await onPage(page, { x: STEP, z: 0 })]
    if (Math.abs(to.x - from.x) >= 40) break
    await page.evaluate(() => window.__app.runCommand('view.zoomIn'))
  }
}

for (const [name, more] of Object.entries(INTERFACES)) {
  test(`a drawing that says a colour and dots or scanlines for its grid is drawn so, flat and in 3D; a colour that does not read on the canvas is drawn as the usual grid; nothing of it is in a picture (${name})`, async ({ page }) => {
    test.setTimeout(240_000)
    const said = shadersSaid(page)
    const colour = rgb(COLOUR)

    // The flat view, with room between the crossings.
    const errors = await openApp(page, `sample=tiny&mode=2d${more}`)
    await zoomedIn(page)
    const canvas = rgb(await page.evaluate(() => window.__app.useDoc.getState().doc.settings.background as string))
    const { places, was } = await bare(page, colour, canvas)
    expect(places.length).toBeGreaterThan(0)
    const each = (shown: string[]) => places.map(() => shown)

    await setting(page, { showGrid: true, gridColor: COLOUR, gridStyle: 'lines' })
    expect(await shows(page, places, was, colour)).toEqual(each(['the colour', 'the colour', 'the colour', 'as it was']))
    // Scanlines: the lines that run west to east, and nothing of those that run north to south.
    await setting(page, { gridStyle: 'scanlines' })
    expect(await shows(page, places, was, colour)).toEqual(each(['the colour', 'the colour', 'as it was', 'as it was']))
    await setting(page, { gridStyle: 'dots' })
    expect(await shows(page, places, was, colour)).toEqual(each(['the colour', 'as it was', 'as it was', 'as it was']))

    // In a picture: nothing of the grid, in any style.
    await page.evaluate(() => window.__app.useUI.setState({ exporting: true }))
    for (const style of ['dots', 'scanlines']) {
      await setting(page, { gridStyle: style })
      expect(await shows(page, places, was, colour), style).toEqual(each(['as it was', 'as it was', 'as it was', 'as it was']))
    }
    await setting(page, { gridStyle: 'dots' })
    await page.evaluate(() => window.__app.useUI.setState({ exporting: false }))

    // A colour one step of grey from the canvas: the dots of the usual grid, as with no colour said.
    const ink = canvas.reduce((sum, channel) => sum + channel, 0) < 384 ? [255, 255, 255] : [0, 0, 0]
    const crossingsAlone = places.map(({ at }) => at)
    await setting(page, { gridColor: undefined })
    const usual = await read(page, crossingsAlone, ink)
    for (const dot of usual) expect(apart(dot.nearest, canvas)).toBeGreaterThan(5 * BARE)
    await setting(page, { gridColor: `#${canvas.map((channel) => (channel + (ink[0] ? 6 : -6)).toString(16).padStart(2, '0')).join('')}` })
    const underTheFloor = await read(page, crossingsAlone, ink)
    expect(underTheFloor.map((dot, index) => apart(dot.nearest, usual[index].nearest) <= BARE)).toEqual(crossingsAlone.map(() => true))
    expect(errors).toEqual([])

    // In 3D: a dot on the crossings of the ground, and none beyond its edge.
    const errorsIn3d = await openApp(page, `sample=layered-system&mode=3d${more}`)
    const ground = await bare(page, colour)
    await setting(page, { showGrid: true, gridColor: COLOUR, gridStyle: 'dots' })
    const dots = (await shows(page, ground.places, ground.was, colour)).map(([crossing]) => crossing)
    const on = (where: Crossing['where']) => dots.filter((_, index) => ground.places[index].where === where)
    expect(on('ground').length).toBeGreaterThan(3)
    expect(on('beyond').length).toBeGreaterThan(0)
    // A shape or the sheet of an upper layer may stand over a crossing of the ground: most of them are seen.
    expect(on('ground').filter((shown) => shown === 'the colour').length).toBeGreaterThanOrEqual(on('ground').length / 2)
    expect(on('beyond').filter((shown) => shown !== 'as it was')).toEqual([])

    // As scanlines: a line through the crossings of the ground, and nothing beyond its edge where no other grid lies over the place.
    await setting(page, { gridStyle: 'scanlines' })
    const far = await shows(page, ground.places, ground.was, colour)
    const farOn = (where: Crossing['where']) => far.filter((_, index) => ground.places[index].where === where && ground.places[index].alone)
    expect(farOn('beyond').length).toBeGreaterThan(0)
    expect(farOn('ground').filter(([crossing]) => crossing === 'the colour').length).toBeGreaterThanOrEqual(on('ground').length / 2)
    expect(farOn('beyond').filter((shown) => shown.some((place) => place !== 'as it was'))).toEqual([])

    // Nearer, where half a step stands clear of the line beside it: as lines the ground has the lines that run
    // north to south; as scanlines it has those that run west to east and nothing where the others ran.
    await nearer(page)
    const near = await bare(page, colour)
    const told = (shown: string[][]) => shown.filter((_, index) => near.places[index].where === 'ground' && near.places[index].alone && near.places[index].clear >= CLEAR)
    await setting(page, { showGrid: true, gridStyle: 'lines' })
    const lines = told(await shows(page, near.places, near.was, colour))
    expect(lines.length).toBeGreaterThan(3)
    expect(lines.filter(([, , across]) => across === 'the colour').length).toBeGreaterThanOrEqual(lines.length / 2)
    await setting(page, { gridStyle: 'scanlines' })
    const rows = told(await shows(page, near.places, near.was, colour))
    expect(rows.filter(([crossing]) => crossing === 'the colour').length).toBeGreaterThanOrEqual(rows.length / 2)
    expect(rows.filter(([, onLine]) => onLine === 'the colour').length).toBeGreaterThanOrEqual(rows.length / 2)
    expect(rows.filter(([, , across, cell]) => across !== 'as it was' || cell !== 'as it was')).toEqual([])

    expect(errorsIn3d).toEqual([])
    expect(said).toEqual([])
  })
}

test('in the Design tab the row "Grid style" goes and comes with the grid, draws dots, scanlines and a colour, and Lines and Auto bring the usual grid back', async ({ page }) => {
  test.setTimeout(120_000)
  const colour = rgb(COLOUR)
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const grid = () => page.evaluate(() => Object.entries(window.__app.useDoc.getState().doc.settings).filter(([name]) => name === 'gridColor' || name === 'gridStyle'))

  // The rows of the canvas: the tab, and its fold where it is closed.
  await page.getByRole('tab', { name: 'Design' }).click()
  const fold = page.locator('[aria-expanded="false"]', { hasText: 'Look of the diagram' })
  if (await fold.count()) await fold.first().click()
  const styles = page.getByRole('radiogroup', { name: 'Grid style' })
  const swatch = page.getByRole('button', { name: /^Grid colour/ })
  const palette = page.getByRole('radiogroup', { name: 'Grid colour' })
  const showGrid = page.getByRole('switch', { name: 'Show grid' })

  await zoomedIn(page)
  const canvas = rgb(await page.evaluate(() => window.__app.useDoc.getState().doc.settings.background as string))
  // The places are read with the grid hidden: the row is gone with it, and comes back with it.
  const { places, was } = await bare(page, colour, canvas)
  expect(places.length).toBeGreaterThan(0)
  const each = (shown: string[]) => places.map(() => shown)
  await expect(styles).toHaveCount(0)
  await expect(swatch).toHaveCount(0)
  // The track of a switch lies over its input: the keyboard turns it.
  await showGrid.focus()
  await page.keyboard.press('Space')
  await expect(styles.getByRole('radio', { name: 'Lines', exact: true })).toBeChecked()
  await expect(swatch).toHaveAccessibleName('Grid colour: Auto')
  const usual = await shows(page, places, was, colour)

  await styles.getByRole('radio', { name: 'Dots' }).click()
  await swatch.click()
  await palette.getByRole('radio', { name: 'Blue' }).click()
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
  expect(await grid()).toEqual([['gridStyle', 'dots'], ['gridColor', COLOUR]])
  expect(await shows(page, places, was, colour)).toEqual(each(['the colour', 'as it was', 'as it was', 'as it was']))

  await expect(styles.getByRole('radio')).toHaveText(['Lines', 'Dots', 'Scanlines'])
  await styles.getByRole('radio', { name: 'Scanlines' }).click()
  expect(await grid()).toEqual([['gridStyle', 'scanlines'], ['gridColor', COLOUR]])
  // Three styles leave the swatch no room beside them: it stands inside the row all the same, not past its end.
  const [row, chip] = [await page.locator('.k-field', { has: styles }).boundingBox(), await swatch.boundingBox()]
  expect(chip!.x + chip!.width).toBeLessThanOrEqual(row!.x + row!.width)
  expect(await shows(page, places, was, colour)).toEqual(each(['the colour', 'the colour', 'as it was', 'as it was']))

  await styles.getByRole('radio', { name: 'Lines', exact: true }).click()
  expect(await shows(page, places, was, colour)).toEqual(each(['the colour', 'the colour', 'the colour', 'as it was']))
  await swatch.click()
  await palette.getByRole('radio', { name: 'Auto' }).click()
  await page.keyboard.press('Escape')
  expect(await grid()).toEqual([])
  expect(await shows(page, places, was, colour)).toEqual(usual)
  expect(errors).toEqual([])
})

/** A middle grey: a canvas that a light ink and a dark ink are both near to. */
const CANVAS_OF_ONES_OWN = '#a0a0a0'
const WHITE = '#ffffff'
/** The share of what the grid tells on White that it tells on a canvas of a colour of ones own, at the least. */
const TOLD_AS_ON_WHITE = 0.75

/** How light a pixel is, as the contrast of two colours reckons it. */
const lightness = (pixel: number[]): number =>
  pixel.map((channel) => (channel / 255 <= 0.03928 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0)
const contrastOf = (one: number[], other: number[]): number => (Math.max(lightness(one), lightness(other)) + 0.05) / (Math.min(lightness(one), lightness(other)) + 0.05)

/** The pixels of the page along its two diagonals, once it stands still. */
async function diagonals(page: Page): Promise<number[][]> {
  const picture = (await still(page)).toString('base64')
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    const at = (x: number, y: number) => Array.from(data.slice((y * bitmap.width + x) * 4, (y * bitmap.width + x) * 4 + 3))
    return Array.from({ length: bitmap.width }, (_, x) => x).flatMap((x) => {
      const y = Math.round((x * (bitmap.height - 1)) / (bitmap.width - 1))
      return [at(x, y), at(x, bitmap.height - 1 - y)]
    })
  }, picture)
}

/**
 * The usual grid on a canvas, along the two diagonals of the page: how many pixels it changes, and how much it
 * tells: the contrast of each such pixel with what stands there while no grid is drawn, over 1, summed. A line
 * that lies between two pixels changes both by half, so the sum does not turn on where a line falls.
 */
async function gridTold(page: Page, canvas: string): Promise<{ pixels: number; tells: number }> {
  await setting(page, { background: canvas, showGrid: false, gridColor: undefined, gridStyle: undefined })
  const bare = await diagonals(page)
  await setting(page, { showGrid: true })
  const told = (await diagonals(page)).map((pixel, index) => contrastOf(pixel, bare[index]) - 1).filter((over) => over > 0)
  return { pixels: told.length, tells: told.reduce((sum, over) => sum + over, 0) }
}

test('on a canvas of a colour of ones own the usual grid is told about as well as on White, flat and in 3D', async ({ page }) => {
  test.setTimeout(240_000)
  for (const mode of ['2d', '3d']) {
    const errors = await openApp(page, `sample=tiny&mode=${mode}&ui=0`)
    const onWhite = await gridTold(page, WHITE)
    const onOwn = await gridTold(page, CANVAS_OF_ONES_OWN)
    expect(onWhite.pixels, `${mode}: pixels along the diagonals that the grid changes on White`).toBeGreaterThan(100)
    expect(onOwn.pixels, `${mode}: pixels along the diagonals that the grid changes`).toBeGreaterThan(100)
    expect(onOwn.tells / onWhite.tells, `${mode}: what the grid tells, as a share of what it tells on White`).toBeGreaterThanOrEqual(TOLD_AS_ON_WHITE)
    expect(errors).toEqual([])
  }
})
