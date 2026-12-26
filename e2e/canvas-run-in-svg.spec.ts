import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A drawing whose canvas runs from one colour into another is saved by the page as an SVG file whose page runs
 * so too, in the direction of the drawing. Saved see-through it has no page, and saved over another colour its
 * page is that colour from edge to edge. Each file is read as the browser paints it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Oat into navy, and the colour at their middle: what a canvas that runs between them has as its background. */
const OAT = '#f6eee0'
const NAVY = '#203a6c'
const BETWEEN = '#8b94a6'

/** How far a painted colour may lie from the one that is held, in steps of each of its three parts: a row of the picture is half a pixel into the run. */
const STEPS = 3

type Rgba = number[]

const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
const off = (seen: Rgba, colour: string): number => Math.max(...rgb(colour).map((part, k) => Math.abs(part - seen[k])))

/** A new drawing of a bakery: three boxes in a row. */
const draw = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    store.newDocument('Bakery')
    const layerId = window.__app.useDoc.getState().doc.layers[0].id
    for (const [id, x, label] of [['n_mill', -280, 'Mill'], ['n_oven', 0, 'Oven'], ['n_counter', 280, 'Counter']] as const) store.addNode({ layerId, id, kind: 'box', x, z: 0, label, size: { width: 170, depth: 110, height: 40 } })
  })

/** Lays the run of the canvas on the settings of the open drawing: oat into navy, downward where no direction is said. */
const run = (page: Page, direction?: string): Promise<void> =>
  page.evaluate(
    (laid) => {
      const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { settings: Record<string, unknown> } }) => object) => void } }
      useDoc.setState((state) => {
        const { backgroundDirection: _direction, ...rest } = state.doc.settings
        return { doc: { ...state.doc, settings: { ...rest, ...laid } } }
      })
    },
    { background: BETWEEN, backgroundFrom: OAT, backgroundTo: NAVY, ...(direction ? { backgroundDirection: direction } : {}) },
  )

/** The SVG file that the page saves of the open drawing, on the page that is asked for. */
const savedSvg = (page: Page, background?: string): Promise<string> =>
  page.evaluate(async (asked) => (await window.__app.exportApi.exportDiagram('svg', asked ? { background: asked } : {})).blob.text(), background)

/**
 * What the browser paints of a file that it draws as an image at its own size: the colour and the strength at
 * the middle of each side and in each corner, all on the bare page.
 */
const painted = (page: Page, svg: string): Promise<{ upper: Rgba; lower: Rgba; left: Rgba; right: Rgba; corners: Rgba[] }> =>
  page.evaluate(async (text) => {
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
    const at = (x: number, y: number): number[] => [...pen.getImageData(Math.round(x), Math.round(y), 1, 1).data]
    const across = canvas.width / 2
    const down = canvas.height / 2
    const corners = [at(0, 0), at(canvas.width - 1, 0), at(0, canvas.height - 1), at(canvas.width - 1, canvas.height - 1)]
    return { upper: at(across, 0), lower: at(across, canvas.height - 1), left: at(0, down), right: at(canvas.width - 1, down), corners }
  }, svg)

test('a drawing on a canvas that runs is saved as an SVG whose page runs from the first colour into the second, downward and to the right; see-through it has no page, and on white it is white from edge to edge', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&mode=2d')
  await draw(page)

  await run(page)
  const downward = await savedSvg(page)
  expect(downward.match(/<linearGradient /g)).toHaveLength(1)
  const down = await painted(page, downward)
  expect(off(down.upper, OAT)).toBeLessThanOrEqual(STEPS)
  expect(off(down.lower, NAVY)).toBeLessThanOrEqual(STEPS)
  expect(off(down.left, BETWEEN)).toBeLessThanOrEqual(STEPS)
  expect(off(down.right, BETWEEN)).toBeLessThanOrEqual(STEPS)

  await run(page, 'right')
  const across = await painted(page, await savedSvg(page))
  expect(off(across.left, OAT)).toBeLessThanOrEqual(STEPS)
  expect(off(across.right, NAVY)).toBeLessThanOrEqual(STEPS)
  expect(off(across.upper, BETWEEN)).toBeLessThanOrEqual(STEPS)
  expect(off(across.lower, BETWEEN)).toBeLessThanOrEqual(STEPS)

  const seeThrough = await savedSvg(page, 'transparent')
  expect(seeThrough).not.toContain('Gradient')
  const bare = await painted(page, seeThrough)
  expect([bare.upper[3], bare.lower[3], bare.left[3], bare.right[3]]).toEqual([0, 0, 0, 0])

  const onWhite = await savedSvg(page, '#ffffff')
  expect(onWhite).not.toContain('Gradient')
  const white = await painted(page, onWhite)
  for (const place of [white.upper, white.lower, white.left, white.right, ...white.corners]) expect(place).toEqual([255, 255, 255, 255])

  expect(errors).toEqual([])
})
