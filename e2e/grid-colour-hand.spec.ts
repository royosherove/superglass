import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MENU as MENU_WORD } from '../src/factory/words/leanLines.ts'
import { onPage, openApp, pictureAtRest, viewAtRest } from './helpers.ts'

/*
 * The grid by hand, with no side panel in use. Under View, Canvas the row Grid style opens the styles of the grid,
 * as the canvas's right-click menu lists them. The command "Grid colour…" of the list of commands, and the
 * same row at the foot of Grid style in both menus, opens a small panel of colours: at the middle of the stage, or
 * where the canvas was right-clicked. What the stage draws is read from the page's pixels at crossings of the
 * grid, by the measure of e2e/grid-style-hand.spec.ts.
 */

/** The window that the rooms of the menus are measured in. */
test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: '', simple: '&shell=lean' }
const BLUEPRINT = '#0f2440'
/** Colours of the palette: one that reads on the blueprint canvas, with its name, and one that is too close to it. */
const BLUE = '#3d6dff'
const INK = '#1d1f24'
const SENTENCE = 'This colour is too close to the canvas colour to show, so the usual grid is drawn.'
const SECOND_LINE = 'Any colour, or Auto for the usual one'
const STEP = 20
/** How far apart the pixels of a square may be for the place to count as bare, over the three channels. */
const BARE = 6
/** A place shows a colour from this share of the way from what stood there to the colour, and shows what stood there up to the lesser share. */
const SHOWN = 0.4
const NOT_SHOWN = 0.15
const LINES = ['the colour', 'the colour', 'the colour', 'as it was']
/** How far the corner of a panel may stand from the point it was opened at, in pixels. */
const NEAR = 12

interface Spot {
  x: number
  y: number
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

const setting = (page: Page, patch: Record<string, unknown>) => page.evaluate((next) => window.__app.useDoc.getState().updateSettings(next), patch)
const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
const apart = (one: number[], other: number[]): number => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0)
const word = (shown: number): string => (shown >= SHOWN ? 'the colour' : shown <= NOT_SHOWN ? 'as it was' : `between (${shown.toFixed(2)})`)

/** What the drawing says of its grid, and how many steps its history holds. */
const grid = (page: Page): Promise<{ shown: boolean; style: string | null; colour: string | null; steps: number }> =>
  page.evaluate(() => {
    const state = window.__app.useDoc.getState() as unknown as { doc: { settings: Record<string, unknown> }; past: unknown[] }
    const { showGrid, gridStyle, gridColor } = state.doc.settings
    return { shown: showGrid === true, style: (gridStyle as string | undefined) ?? null, colour: (gridColor as string | undefined) ?? null, steps: state.past.length }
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


const menuRow = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const styleRow = (page: Page, style: string) => page.locator(`.k-menu [data-menu-command="view.gridStyle.${style}"]`)

/** Opens View, Canvas, Grid style with the pointer: in the simple interface the View menu stands under the button of the menu in the top line. */
async function gridStylesOfView(page: Page): Promise<void> {
  if (await page.locator('.app--lean').count()) {
    await page.getByTestId('lean-top').getByRole('button', { name: MENU_WORD, exact: true }).click()
    await menuRow(page, 'View').hover()
  } else await page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true }).click()
  await menuRow(page, 'Canvas').hover()
  await menuRow(page, 'Grid style').hover()
  await expect(styleRow(page, 'scanlines')).toBeVisible()
}

const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const panel = (page: Page) => page.getByRole('dialog', { name: 'Grid colour', exact: true })
const canvasPanel = (page: Page) => page.getByRole('dialog', { name: 'Canvas colour', exact: true })
const colour = (page: Page, name: string) => panel(page).getByRole('radio', { name, exact: true })
const sentence = (page: Page) => panel(page).getByRole('status')
const said = (what: string, figures: unknown) => test.info().annotations.push({ type: what, description: JSON.stringify(figures) })

/** The box of the open panel of the grid's colour, once it has come in: a panel of the kit grows to its size as it opens. */
async function panelBox(page: Page): Promise<Box> {
  await panel(page).evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  const { x, y, width, height } = (await panel(page).boundingBox())!
  return { left: x, top: y, right: x + width, bottom: y + height }
}

/** Right-clicks an empty place of the canvas of the small example and opens Canvas properties, Grid style, Grid colour: the panel stands. Says where it clicked. */
async function gridColourWhereClicked(page: Page, across: number, down: number): Promise<Spot> {
  const box = (await page.getByTestId('stage').boundingBox())!
  const at = { x: Math.round(box.x + box.width * across), y: Math.round(box.y + box.height * down) }
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await menuRow(page, 'Canvas properties').click()
  await menuRow(page, 'Grid style').click()
  await menuRow(page, 'Grid colour…').click()
  await expect(panel(page)).toBeVisible()
  return at
}

/** How far the nearest corner of a box stands from a point: the kit opens a panel with a corner at its point, on the side that keeps it inside the window. */
const fromItsCorner = (box: Box, at: Spot): number => Math.max(Math.min(Math.abs(box.left - at.x), Math.abs(box.right - at.x)), Math.min(Math.abs(box.top - at.y), Math.abs(box.bottom - at.y)))

/** Closes the open panel by its key: the keyboard is with the page again. */
async function closePanel(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
}

/** The boxes of the open lists, the outermost first. */
const lists = (page: Page): Promise<Box[]> =>
  page.getByRole('menu').evaluateAll((menus) => menus.map((menu) => menu.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })))

for (const [name, more] of Object.entries(INTERFACES)) {
  test(`View, Canvas, Grid style: the three lists stand whole inside the window, Dots is written in one step that one Undo takes back, and the tick moves (${name})`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d${more}`)
    const start = await grid(page)
    expect(start.style).toBeNull()

    await gridStylesOfView(page)
    const rows = await page.getByRole('menu').nth(-2).locator('[role^="menuitem"]').allInnerTexts()
    const names = rows.map((row) => row.split('\n')[0])
    expect(names.slice(names.indexOf('Show grid'), names.indexOf('Show grid') + 2)).toEqual(['Show grid', 'Grid style'])
    expect(await page.getByRole('menu').last().locator('[role^="menuitem"]').allInnerTexts()).toEqual(['Lines', 'Dots', 'Scanlines', 'Grid colour…'])
    await expect(styleRow(page, 'lines')).toHaveAttribute('aria-checked', 'true')
    await expect(styleRow(page, 'dots')).toHaveAttribute('aria-checked', 'false')
    const window = page.viewportSize()!
    const boxes = (await lists(page)).slice(-3)
    expect(boxes).toHaveLength(3)
    test.info().annotations.push({ type: `the lists View, Canvas and Grid style (${name})`, description: JSON.stringify(boxes.map((box) => Object.values(box).map(Math.round))) })
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(window.width)
      expect(box.bottom).toBeLessThanOrEqual(window.height)
    }

    await styleRow(page, 'dots').click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    expect(await grid(page)).toEqual({ ...start, shown: true, style: 'dots', steps: start.steps + 1 })

    await gridStylesOfView(page)
    await expect(styleRow(page, 'dots')).toHaveAttribute('aria-checked', 'true')
    await expect(styleRow(page, 'lines')).toHaveAttribute('aria-checked', 'false')
    for (let n = 0; n < 4 && (await page.locator('.k-menu').count()) > 0; n++) await page.keyboard.press('Escape')
    await expect(page.locator('.k-menu')).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await grid(page)).style).toBeNull()
    expect((await grid(page)).steps).toBe(start.steps)
    expect(errors).toEqual([])
  })
}

for (const [name, more] of Object.entries(INTERFACES)) {
  test(`the list of commands leads with Show grid for “grid” and finds “Grid colour…” with its second line shown whole; it opens the panel at the middle of the stage and writes nothing (${name})`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d${more}`)
    await expect(panel(page)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+k')
    const rows = page.locator('.palette__row')
    await field(page).fill('grid')
    await expect(rows.first().locator('.palette__title')).toHaveText('Show grid')
    await expect(rows.locator('.palette__title').filter({ hasText: 'Grid colour…' })).toHaveCount(1)
    await field(page).fill('grid colour')
    await expect(rows.first().locator('.palette__title')).toHaveText('Grid colour…')
    const line = await rows.first().evaluate((row) => {
      const hint = row.querySelector('.palette__hint')!
      const title = row.querySelector('.palette__title')!
      return { text: hint.textContent, width: hint.scrollWidth, room: hint.clientWidth, row: Math.round(row.getBoundingClientRect().width), oneLine: Math.abs(hint.getBoundingClientRect().top - title.getBoundingClientRect().top) < hint.getBoundingClientRect().height }
    })
    said(`the second line beside its title (${name})`, line)
    expect(line.text).toBe(SECOND_LINE)
    expect(line.width).toBeLessThanOrEqual(line.room)
    expect(line.oneLine).toBe(true)

    const before = await grid(page)
    await page.keyboard.press('Enter')
    await expect(panel(page)).toBeVisible()
    const stage = (await page.getByTestId('stage').boundingBox())!
    const box = await panelBox(page)
    said(`the panel opened by the command, and the middle of the stage (${name})`, { panel: Object.values(box).map(Math.round), middle: [Math.round(stage.x + stage.width / 2), Math.round(stage.y + stage.height / 2)] })
    expect(Math.abs(box.left - (stage.x + stage.width / 2))).toBeLessThanOrEqual(NEAR)
    expect(Math.abs(box.top - (stage.y + stage.height / 2))).toBeLessThanOrEqual(NEAR)
    await expect(panel(page).getByRole('radio')).toHaveCount(14)
    await expect(colour(page, 'Auto')).toHaveAttribute('aria-checked', 'true')
    expect(await grid(page)).toEqual(before)
    await closePanel(page)
    expect(errors).toEqual([])
  })
}

test('a right click on the empty canvas, Canvas properties, Grid style, Grid colour: the panel stands where the canvas was clicked; a colour is written in one step and drawn; Auto leaves no key; a colour shows a hidden grid in one step', async ({ page }) => {
  test.setTimeout(180_000)
  const errors = await openApp(page)
  await zoomedIn(page)
  const blue = rgb(BLUE)
  const canvas = rgb(await page.evaluate(() => window.__app.useDoc.getState().doc.settings.background as string))
  const places = await bareCrossings(page, blue, canvas)
  expect(places.length).toBeGreaterThan(0)
  const each = (shown: string[]) => places.map(() => shown)
  await setting(page, { showGrid: true })
  const start = await grid(page)
  expect(start.colour).toBeNull()

  await test.step('the panel stands where the canvas was clicked and ticks Auto; Blue is written in one step and the grid is drawn in it', async () => {
    const at = await gridColourWhereClicked(page, 0.2, 0.8)
    const box = await panelBox(page)
    said('the panel opened by the right click, and the point of the click', { panel: Object.values(box).map(Math.round), at })
    expect(fromItsCorner(box, at)).toBeLessThanOrEqual(NEAR)
    await expect(colour(page, 'Auto')).toHaveAttribute('aria-checked', 'true')
    await colour(page, 'Blue').click()
    expect(await grid(page)).toEqual({ ...start, colour: BLUE, steps: start.steps + 1 })
    await expect(colour(page, 'Blue')).toHaveAttribute('aria-checked', 'true')
    await closePanel(page)
    expect(await shows(page, places, canvas, blue)).toEqual(each(LINES))
  })

  await test.step('Auto leaves no key in the drawing, in one more step', async () => {
    await gridColourWhereClicked(page, 0.2, 0.8)
    await colour(page, 'Auto').click()
    expect(await grid(page)).toEqual({ ...start, steps: start.steps + 2 })
    expect(await page.evaluate(() => 'gridColor' in window.__app.useDoc.getState().doc.settings)).toBe(false)
    await closePanel(page)
  })

  await test.step('one Undo for each choice: blue again, then no colour', async () => {
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await grid(page)).colour).toBe(BLUE)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await grid(page)).colour).toBeNull()
    expect((await grid(page)).steps).toBe(start.steps)
  })

  await test.step('with the grid hidden a colour shows it in one step, and one Undo hides it again', async () => {
    await setting(page, { showGrid: false })
    const hidden = await grid(page)
    await gridColourWhereClicked(page, 0.2, 0.8)
    await colour(page, 'Blue').click()
    expect(await grid(page)).toEqual({ ...hidden, shown: true, colour: BLUE, steps: hidden.steps + 1 })
    await closePanel(page)
    expect(await shows(page, places, canvas, blue)).toEqual(each(LINES))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await grid(page)).shown).toBe(false)
    expect((await grid(page)).colour).toBeNull()
  })
  expect(errors).toEqual([])
})

test('a colour too close to the canvas shows its sentence and the panel is no wider with it than without; near the lower right corner the panel stands whole inside the window; one colour panel closes the other', async ({ page }) => {
  const errors = await openApp(page)
  await setting(page, { background: BLUEPRINT, showGrid: true })

  await test.step('the sentence comes for Ink on the blueprint canvas, wraps, and goes for Blue and for Auto', async () => {
    await gridColourWhereClicked(page, 0.2, 0.8)
    await expect(sentence(page)).toHaveCount(0)
    const without = await panelBox(page)
    await colour(page, 'Ink').click()
    await expect(sentence(page)).toHaveText(SENTENCE)
    const withIt = await panelBox(page)
    const lines = await sentence(page).evaluate((el) => Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight)))
    said('the width of the panel without the sentence and with it, and the lines that the sentence takes', { without: without.right - without.left, with: withIt.right - withIt.left, lines })
    expect(withIt.right - withIt.left).toBe(without.right - without.left)
    expect(lines).toBeGreaterThan(1)
    expect((await grid(page)).colour).toBe(INK)
    await colour(page, 'Blue').click()
    await expect(sentence(page)).toHaveCount(0)
    await colour(page, 'Ink').click()
    await expect(sentence(page)).toHaveText(SENTENCE)
    await colour(page, 'Auto').click()
    await expect(sentence(page)).toHaveCount(0)
    await closePanel(page)
  })

  await test.step('right-clicked near the lower right corner of the stage, the panel stands whole inside the window with its sentence', async () => {
    await setting(page, { gridColor: INK })
    const kept = await grid(page)
    const at = await gridColourWhereClicked(page, 0.985, 0.9)
    await expect(sentence(page)).toHaveText(SENTENCE)
    const box = await panelBox(page)
    const window = page.viewportSize()!
    said('the panel near the lower right corner, and the point of the click', { panel: Object.values(box).map(Math.round), at })
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(window.width)
    expect(box.bottom).toBeLessThanOrEqual(window.height)
    expect(fromItsCorner(box, at)).toBeLessThanOrEqual(NEAR)
    await closePanel(page)
    expect(await grid(page)).toEqual(kept)
  })

  await test.step('“Choose a canvas colour…” closes the panel of the grid, and “Grid colour…” closes that one', async () => {
    await page.evaluate(() => window.__app.runCommand('view.gridColour'))
    await expect(panel(page)).toBeVisible()
    await page.evaluate(() => window.__app.runCommand('view.background.custom'))
    await expect(canvasPanel(page)).toBeVisible()
    await expect(panel(page)).toHaveCount(0)
    await page.evaluate(() => window.__app.runCommand('view.gridColour'))
    await expect(panel(page)).toBeVisible()
    await expect(canvasPanel(page)).toHaveCount(0)
    await closePanel(page)
  })
  expect(errors).toEqual([])
})
