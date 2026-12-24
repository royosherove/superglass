import type { Page } from '@playwright/test'
import { onPage, pictureAtRest, viewAtRest } from './helpers.ts'

/**
 * For the browser tests of the grid: how a test reads from the pixels of the page whether the grid shows.
 */

/** The step of the grid that the tests draw, in units of the drawing. */
export const STEP = 20
/** How far apart the pixels of a square may be for the place to count as bare, over the three channels. */
export const BARE = 6
/** A place shows a colour from this share of the way from what stood there to the colour, and shows what stood there up to the lesser share. */
export const SHOWN = 0.4
export const NOT_SHOWN = 0.15
/** What the four places of a crossing show under a grid of lines: the crossing, a place on each of its two lines, the middle of the cell. */
export const LINES = ['the colour', 'the colour', 'the colour', 'as it was']

/** A place of the page, in pixels. */
export interface Spot {
  x: number
  y: number
}

/** Writes settings into the open drawing. */
export const setting = (page: Page, patch: Record<string, unknown>) => page.evaluate((next) => window.__app.useDoc.getState().updateSettings(next), patch)
/** The three channels of a colour that is written as #rrggbb. */
export const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
/** How far two colours are apart, over their three channels. */
export const apart = (one: number[], other: number[]): number => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0)
/** A share of the way to a colour, said as a test compares it: the colour, as it was, or between the two. */
export const word = (shown: number): string => (shown >= SHOWN ? 'the colour' : shown <= NOT_SHOWN ? 'as it was' : `between (${shown.toFixed(2)})`)

/** Zooms the flat view in until a step of the grid is forty pixels or more. */
export async function zoomedIn(page: Page): Promise<void> {
  for (let zooms = 0; zooms < 12; zooms++) {
    await viewAtRest(page)
    const [from, to] = [await onPage(page, { x: 0, z: 0 }), await onPage(page, { x: STEP, z: 0 })]
    if (Math.abs(to.x - from.x) >= 40) break
    await page.evaluate(() => window.__app.runCommand('view.zoomIn'))
  }
}

/** The four places of every crossing of fifth lines near the middle of the flat drawing that the stage shows with nothing of the interface over them. */
export async function crossings(page: Page): Promise<Spot[][]> {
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
export async function read(page: Page, spots: Spot[], towards: number[]): Promise<Array<{ middle: number[]; nearest: number[]; spread: number }>> {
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
export async function bareCrossings(page: Page, colour: number[], canvas: number[]): Promise<Spot[][]> {
  await setting(page, { showGrid: false, gridSize: STEP })
  await viewAtRest(page)
  const all = await crossings(page)
  const seen = await read(page, all.flat(), colour)
  return all.filter((_, index) => seen.slice(index * 4, index * 4 + 4).every((place) => place.spread <= BARE && apart(place.middle, canvas) <= BARE))
}

/** The four places of each crossing, each said by what it shows: the colour of the grid, or the canvas as it was with no grid. */
export async function shows(page: Page, places: Spot[][], canvas: number[], colour: number[]): Promise<string[][]> {
  const now = await read(page, places.flat(), colour)
  return places.map((_, index) => now.slice(index * 4, index * 4 + 4).map((place) => word(apart(place.nearest, canvas) / apart(colour, canvas))))
}
