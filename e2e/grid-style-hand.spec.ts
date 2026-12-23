import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onPage, openApp, pictureAtRest, viewAtRest } from './helpers.ts'

/*
 * The style of the grid by hand, with no side panel in use: a right click on the empty canvas, Canvas properties,
 * Grid style, and the three commands "Grid: lines", "Grid: dots" and "Grid: scanlines" of the list of commands.
 * What the stage draws is read from the page's pixels at crossings of the grid, as e2e/grid-file.spec.ts reads it:
 * a crossing, half a step along the line that runs west to east, half a step along the one that runs north to
 * south, and the middle of the cell.
 */

/** The window that the rooms of the second lines and of the menus are measured in. */
test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: '', simple: '&shell=lean' }
const COLOUR = '#3d6dff'
const STEP = 20
/** How far apart the pixels of a square may be for the place to count as bare, over the three channels. */
const BARE = 6
/** A place shows a colour from this share of the way from what stood there to the colour, and shows what stood there up to the lesser share. */
const SHOWN = 0.4
const NOT_SHOWN = 0.15
const LINES = ['the colour', 'the colour', 'the colour', 'as it was']
const SCANLINES = ['the colour', 'the colour', 'as it was', 'as it was']
const DOTS = ['the colour', 'as it was', 'as it was', 'as it was']

interface Spot {
  x: number
  y: number
}

const setting = (page: Page, patch: Record<string, unknown>) => page.evaluate((next) => window.__app.useDoc.getState().updateSettings(next), patch)
const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
const apart = (one: number[], other: number[]): number => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0)
const word = (shown: number): string => (shown >= SHOWN ? 'the colour' : shown <= NOT_SHOWN ? 'as it was' : `between (${shown.toFixed(2)})`)

/** What the drawing says of its grid, and how many steps its history holds. */
const grid = (page: Page): Promise<{ shown: boolean; style: string | null; steps: number }> =>
  page.evaluate(() => {
    const state = window.__app.useDoc.getState() as unknown as { doc: { settings: Record<string, unknown> }; past: unknown[] }
    return { shown: state.doc.settings.showGrid === true, style: (state.doc.settings.gridStyle as string | undefined) ?? null, steps: state.past.length }
  })

/** Zooms the flat view in until a step of the grid is forty pixels or more. */
async function zoomedIn(page: Page): Promise<void> {
  for (let zooms = 0; zooms < 12; zooms++) {
    await viewAtRest(page)
    const [from, to] = [await onPage(page, { x: 0, z: 0 }), await onPage(page, { x: STEP, z: 0 })]
    if (Math.abs(to.x - from.x) >= 40) break
    await page.evaluate(() => window.__app.runCommand('view.zoomIn'))
  }
}

/** The four places of every crossing of fifth lines near the middle of the flat drawing that the stage shows with nothing of the interface over them. */
async function crossings(page: Page): Promise<Spot[][]> {
  const fifth = STEP * 5
  const found: Spot[][] = []
  for (let x = -4 * fifth; x <= 4 * fifth; x += fifth) {
    for (let z = -4 * fifth; z <= 4 * fifth; z += fifth) {
      const places = [await onPage(page, { x, z }), await onPage(page, { x: x + STEP / 2, z }), await onPage(page, { x, z: z + STEP / 2 }), await onPage(page, { x: x + STEP / 2, z: z + STEP / 2 })]
      const rounded = places.map((place) => ({ x: Math.round(place.x), y: Math.round(place.y) }))
      const free = await page.evaluate((spots) => spots.every(({ x, y }) => document.elementFromPoint(x, y) === window.__app.bridge.root!.gl.domElement), rounded)
      if (free) found.push(rounded)
    }
  }
  return found
}

/** What the page shows about each spot once it stands still, in a square of five pixels: its middle, and its pixel nearest to a colour, and how far its pixels are apart. */
async function read(page: Page, spots: Spot[], towards: number[]): Promise<Array<{ middle: number[]; nearest: number[]; spread: number }>> {
  const picture = (await pictureAtRest(page)).toString('base64')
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

/** The crossings whose four places show the plain canvas while no grid is drawn. */
async function bareCrossings(page: Page, colour: number[], canvas: number[]): Promise<Spot[][]> {
  await setting(page, { showGrid: false, gridSize: STEP })
  await viewAtRest(page)
  const all = await crossings(page)
  const seen = await read(page, all.flat(), colour)
  return all.filter((_, index) => seen.slice(index * 4, index * 4 + 4).every((place) => place.spread <= BARE && apart(place.middle, canvas) <= BARE))
}

/** The four places of each crossing, each said by what it shows: the colour of the grid, or the canvas as it was with no grid. */
async function shows(page: Page, places: Spot[][], canvas: number[], colour: number[]): Promise<string[][]> {
  const now = await read(page, places.flat(), colour)
  return places.map((_, index) => now.slice(index * 4, index * 4 + 4).map((place) => word(apart(place.nearest, canvas) / apart(colour, canvas))))
}

const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const menuRow = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const styleRow = (page: Page, name: string) => page.getByRole('menuitemcheckbox', { name, exact: true })

/** Right-clicks an empty place of the canvas of the small example and opens Canvas properties, then Grid style: the list of the three styles stands. */
async function gridStyles(page: Page, across = 0.2): Promise<void> {
  const box = (await page.getByTestId('stage').boundingBox())!
  await page.mouse.click(box.x + box.width * across, box.y + box.height * 0.8, { button: 'right' })
  await menuRow(page, 'Canvas properties').click()
  await menuRow(page, 'Grid style').click()
  await expect(styleRow(page, 'Scanlines')).toBeVisible()
}

/** Chooses a style in the menu of the canvas. */
async function chooseStyle(page: Page, name: string): Promise<void> {
  await gridStyles(page)
  await styleRow(page, name).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}

test('a right click on the empty canvas, Canvas properties, Grid style: Dots, Scanlines and Lines are drawn and written, each in one step that one Undo takes back, and a hidden grid is shown by a style', async ({ page }) => {
  test.setTimeout(180_000)
  const errors = await openApp(page)
  await zoomedIn(page)
  const colour = rgb(COLOUR)
  const canvas = rgb(await page.evaluate(() => window.__app.useDoc.getState().doc.settings.background as string))
  const places = await bareCrossings(page, colour, canvas)
  expect(places.length).toBeGreaterThan(0)
  const each = (shown: string[]) => places.map(() => shown)
  await setting(page, { showGrid: true, gridColor: COLOUR })
  const start = await grid(page)
  expect(start.style).toBeNull()

  await test.step('the list stands right under Show grid and ticks Lines; Dots draws a dot at each crossing', async () => {
    await gridStyles(page)
    const rows = await page.getByRole('menu').nth(1).locator('[role^="menuitem"]').allInnerTexts()
    expect(rows.map((row) => row.split('\n')[0]).slice(0, 2)).toEqual(['Show grid', 'Grid style'])
    await expect(styleRow(page, 'Lines')).toHaveAttribute('aria-checked', 'true')
    await expect(styleRow(page, 'Dots')).toHaveAttribute('aria-checked', 'false')
    await styleRow(page, 'Dots').click()
    expect(await grid(page)).toEqual({ shown: true, style: 'dots', steps: start.steps + 1 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(DOTS))
  })

  await test.step('Dots is ticked now; Scanlines draws the lines that run west to east alone', async () => {
    await gridStyles(page)
    await expect(styleRow(page, 'Dots')).toHaveAttribute('aria-checked', 'true')
    await expect(styleRow(page, 'Lines')).toHaveAttribute('aria-checked', 'false')
    await styleRow(page, 'Scanlines').click()
    expect(await grid(page)).toEqual({ shown: true, style: 'scanlines', steps: start.steps + 2 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(SCANLINES))
  })

  await test.step('Lines leaves the drawing with no style, and the usual grid is drawn', async () => {
    await chooseStyle(page, 'Lines')
    expect(await grid(page)).toEqual({ shown: true, style: null, steps: start.steps + 3 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(LINES))
  })

  await test.step('a ticked style writes nothing', async () => {
    await chooseStyle(page, 'Lines')
    expect((await grid(page)).steps).toBe(start.steps + 3)
  })

  await test.step('one Undo for each choice: scanlines, dots, then no style', async () => {
    for (const style of ['scanlines', 'dots', null]) {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => (await grid(page)).style).toBe(style)
    }
    expect((await grid(page)).steps).toBe(start.steps)
    expect(await shows(page, places, canvas, colour)).toEqual(each(LINES))
  })

  await test.step('with the grid hidden a style shows it in one step', async () => {
    await setting(page, { showGrid: false })
    const hidden = await grid(page)
    await chooseStyle(page, 'Dots')
    expect(await grid(page)).toEqual({ shown: true, style: 'dots', steps: hidden.steps + 1 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(DOTS))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await grid(page)).shown).toBe(false)
  })
  expect(errors).toEqual([])
})

test('right-clicked near the right edge of the stage, the menu, Canvas properties and Grid style stand whole inside the window', async ({ page }) => {
  await openApp(page)
  await gridStyles(page, 0.985)
  const window = page.viewportSize()!
  const boxes = await page.getByRole('menu').evaluateAll((menus) => menus.map((menu) => menu.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })))
  expect(boxes).toHaveLength(3)
  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(window.width)
    expect(box.bottom).toBeLessThanOrEqual(window.height)
  }
})

for (const [name, more] of Object.entries(INTERFACES)) {
  test(`the list of commands finds the three styles, each with its second line shown whole, and "Grid: dots" draws dots (${name})`, async ({ page }) => {
    await openApp(page, `sample=tiny&mode=2d${more}`)
    await page.keyboard.press('ControlOrMeta+k')
    await field(page).fill('grid:')
    const rows = page.locator('.palette__row')
    await expect(rows).toHaveCount(3)
    const seen = await rows.evaluateAll((all) =>
      all.map((row) => {
        const hint = row.querySelector('.palette__hint')
        return { title: row.querySelector('.palette__title')?.textContent, hint: hint?.textContent, whole: hint !== null && hint.scrollWidth <= hint.clientWidth }
      }),
    )
    expect(seen).toEqual([
      { title: 'Grid: dots', hint: 'A dot where the lines would cross', whole: true },
      { title: 'Grid: lines', hint: 'The usual grid of crossing lines', whole: true },
      { title: 'Grid: scanlines', hint: 'Only the lines that run from left to right', whole: true },
    ])
    await field(page).fill('grid')
    await expect(rows.first().locator('.palette__title')).toHaveText('Show grid')
    await field(page).fill('grid: dots')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await grid(page)).style).toBe('dots')
  })
}
