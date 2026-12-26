import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A box, a rounded box and a zone whose corners are cut, each beside its round twin of the same radius, are saved
 * by the page as one SVG file. The file is read as the browser paints it: between the chord and the arc of each
 * corner a cut shape shows the page, and its round twin shows what it is filled with.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PAIRS = [
  { kind: 'box', cut: 'n_cut_tray', round: 'n_round_tray', z: 0 },
  { kind: 'roundedBox', cut: 'n_cut_crate', round: 'n_round_crate', z: 260 },
  { kind: 'zone', cut: 'n_cut_yard', round: 'n_round_yard', z: 520 },
] as const
const SIZE = { width: 180, depth: 120, height: 40 }
const RADIUS = 44
/** How far in from a corner, along both sides, a spot lies between the chord and the arc: inside the round twin, outside the cut. */
const BETWEEN = RADIUS * 0.4
const PAPER = '#ffffff'
const PAINT = '#2f6f9f'
/** How far a painted colour may lie from the one that is held, in steps of each of its three parts. */
const STEPS = 3

type Rgba = number[]

const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
const off = (seen: Rgba, colour: string): number => Math.max(...rgb(colour).map((part, k) => Math.abs(part - seen[k])))
/** How many of these spots show this colour. */
const showing = (spots: Rgba[], colour: string): number => spots.filter((spot) => off(spot, colour) <= STEPS).length

const draw = (page: Page): Promise<void> =>
  page.evaluate(
    ({ pairs, size, radius, fill }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Cut corners in a file')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const { kind, cut, round, z } of pairs) {
        store.addNode({ id: cut, kind, layerId, x: 0, z, size, label: '', style: { fill, radius, corner: 'cut' } })
        store.addNode({ id: round, kind, layerId, x: 300, z, size, label: '', style: { fill, radius } })
      }
    },
    { pairs: PAIRS, size: SIZE, radius: RADIUS, fill: PAINT },
  )

/** The SVG file that the page saves of the open drawing, on white. */
const savedSvg = (page: Page): Promise<string> => page.evaluate(async (paper) => (await window.__app.exportApi.exportDiagram('svg', { background: paper })).blob.text(), PAPER)

/**
 * What the browser paints of a file that it draws as an image at its own size: for each shape the colours at
 * the four spots between the chord and the arc of its corners. The place of a shape in the file is the place
 * that the drawing gives it, counted from the box that the file says it shows.
 */
const paintedAtCorners = (page: Page, svg: string): Promise<Record<string, Rgba[]>> =>
  page.evaluate(
    async ({ text, size, inFrom }) => {
      const address = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
      const image = new Image()
      image.src = address
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0)
      URL.revokeObjectURL(address)
      const [west, north, wide] = (/ viewBox="([^"]*)"/.exec(text)?.[1] ?? '').split(/[ ,]+/).map(Number)
      const scale = canvas.width / wide
      const at = (x: number, y: number): number[] => [...pen.getImageData(Math.round((x - west) * scale), Math.round((y - north) * scale), 1, 1).data]
      const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number } }>
      const seen: Record<string, number[][]> = {}
      for (const [id, { position }] of Object.entries(nodes)) {
        seen[id] = [-1, 1].flatMap((east) => [-1, 1].map((south) => at(position.x + east * (size.width / 2 - inFrom), position.z + south * (size.depth / 2 - inFrom))))
      }
      return seen
    },
    { text: svg, size: SIZE, inFrom: BETWEEN },
  )

test('a box, a rounded box and a zone with cut corners are saved as an SVG that shows the page between the chord and the arc of every corner, where their round twins show their fill', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&mode=2d')
  await draw(page)

  const seen = await paintedAtCorners(page, await savedSvg(page))
  for (const { kind, cut, round } of PAIRS) {
    expect(showing(seen[cut], PAPER), `the cut ${kind}`).toBe(4)
    expect(showing(seen[round], PAPER), `the round ${kind}`).toBe(0)
    // A box wears its fill whole; the floor and the wall of a zone let the page through.
    if (kind !== 'zone') expect(showing(seen[round], PAINT), `the round ${kind}`).toBe(4)
  }

  expect(errors).toEqual([])
})
