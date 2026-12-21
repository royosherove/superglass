import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A picture whose fill runs from one colour to the next shows that run in the files that are saved of its
 * drawing: in the SVG file and in the design document. Each is read as the browser draws it, and opened as a
 * page of its own.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const picture = (head: string, elements: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100"><defs>${head}</defs>${elements}</svg>`
const across = (from: string, to: string): string =>
  `<linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="140" y2="0"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`
/** A lantern, 140 by 100: its shade runs from rose at its left edge to navy at its right edge. */
const LANTERN = picture(across('#e64980', '#1c3d7a'), '<rect x="10" y="6" width="120" height="88" rx="12" fill="url(#g1)" data-role="body"/><circle cx="70" cy="60" r="16" fill="#ffffff"/>')
/** A kite, 140 by 100: its sail runs from amber at its left corner to green at its right corner. */
const KITE = picture(across('#f59f00', '#2b8a3e'), '<polygon points="70,4 132,50 70,96 8,50" fill="url(#g1)" data-role="body"/>')

/** Near the left and near the right end of the upper part of a picture, in the picture's own units. */
const LEFT_AND_RIGHT = [
  [28, 40],
  [112, 40],
] as const

type Rgb = number[]

/**
 * Lays three shapes under the drawing in hand: a lantern on its first layer, a kite on its last, and a copy of
 * the lantern in a green of the person's choosing.
 */
const addLights = (page: Page): Promise<void> =>
  page.evaluate(
    ([lantern, kite]) => {
      const { useDoc } = window.__app
      const { doc } = useDoc.getState()
      const shapes = Object.values(doc.nodes) as { position: { x: number; z: number } }[]
      const under = Math.max(...shapes.map((shape) => shape.position.z)) + 400
      const left = Math.min(...shapes.map((shape) => shape.position.x))
      const first = doc.layers[0].id
      const last = doc.layers[doc.layers.length - 1].id
      useDoc.getState().addNode({ kind: 'art', artSvg: lantern, label: 'Rose lantern', layerId: first, x: left, z: under })
      useDoc.getState().addNode({ kind: 'art', artSvg: kite, label: 'Amber kite', layerId: last, x: left + 320, z: under })
      useDoc.getState().addNode({ kind: 'art', artSvg: lantern, label: 'Green copy', layerId: first, x: left + 640, z: under, style: { fill: '#2b8a3e' } })
    },
    [LANTERN, KITE] as const,
  )

/**
 * The colours that the browser paints at places of the picture of a shape, in the picture's own units, where it
 * draws the text of an SVG as an image of its own; null where the text does not draw the shape. The image is
 * looked at around the shape alone, one pixel a unit: nothing of what is drawn is changed.
 */
const paintedOn = (page: Page, svg: string, shape: string, places: readonly (readonly [number, number])[]): Promise<Rgb[] | null> =>
  page.evaluate(
    async ([text, name, at]) => {
      const file = new DOMParser().parseFromString(text, 'image/svg+xml')
      const group = [...file.querySelectorAll('g[id]')].find((g) => g.id.endsWith(`shape-${name}`))
      if (!group) return null
      const numbers = (value: string | null | undefined) => (value?.match(/-?[0-9.]+/g) ?? []).map(Number)
      const [cx, cy] = numbers(group.getAttribute('transform'))
      const [tx, ty, scale] = numbers(group.querySelector('g')?.getAttribute('transform'))
      const side = 400
      const root = file.documentElement
      root.setAttribute('viewBox', `${cx - side / 2} ${cy - side / 2} ${side} ${side}`)
      root.setAttribute('width', String(side))
      root.setAttribute('height', String(side))
      const address = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(file)], { type: 'image/svg+xml' }))
      const image = new Image()
      image.src = address
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = side
      canvas.height = side
      const pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0, side, side)
      URL.revokeObjectURL(address)
      return at.map(([x, y]) => [...pen.getImageData(Math.round(side / 2 + tx + x * scale), Math.round(side / 2 + ty + y * scale), 1, 1).data].slice(0, 3))
    },
    [svg, shape, places] as const,
  )

/** Rose is 230, 73, 128 and navy 28, 61, 122: a fifth of the way in from either end. */
function expectRoseToNavy(painted: Rgb[] | null): void {
  const [left, right] = painted!
  expect(left[0]).toBeGreaterThan(160)
  expect(right[0]).toBeLessThan(100)
  expect(left[2]).toBeGreaterThan(100)
}

/** Amber is 245, 159, 0 and green 43, 138, 62: no blue of the lantern's rose in it. */
function expectAmberToGreen(painted: Rgb[] | null): void {
  const [left, right] = painted!
  expect(left[0]).toBeGreaterThan(170)
  expect(right[0]).toBeLessThan(120)
  expect(left[2]).toBeLessThan(60)
}

/** In a page of its own: how many fills name a gradient, and how many of them name one that the same picture does not hold. */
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

test('a saved SVG file draws the run of each picture, and a copy in another colour stays that colour', async ({ page }, testInfo) => {
  await openApp(page, 'sample=dev-workflow&app=basic&mode=2d')
  await addLights(page)
  const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())

  expectRoseToNavy(await paintedOn(page, svg, 'rose-lantern', LEFT_AND_RIGHT))
  expectAmberToGreen(await paintedOn(page, svg, 'amber-kite', LEFT_AND_RIGHT))
  const [left, right] = (await paintedOn(page, svg, 'green-copy', LEFT_AND_RIGHT))!
  // The green of the person's choosing is 43, 138, 62, from one end of the shade to the other.
  expect(left[1]).toBeGreaterThan(left[0] + 60)
  expect(right).toEqual(left)

  // The file as a page of its own: two gradients in its head, and each fill that runs names one of them.
  const path = testInfo.outputPath('lights.svg')
  writeFileSync(path, svg)
  const own = await page.context().newPage()
  await own.goto(pathToFileURL(path).href)
  expect(await own.locator('svg > defs > linearGradient').count()).toBe(2)
  expect(await fillsOfOwnPage(own, 'svg')).toEqual({ fills: 2, astray: 0, idsTwice: 0 })
})

test('the design document draws the run of each picture in every picture of the drawing that holds it', async ({ page }, testInfo) => {
  // A drawing of four layers: the page holds it from above and layer by layer, so each of the two pictures stands in two.
  await openApp(page, 'sample=ai-software-factory')
  await addLights(page)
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
  expect(fills).toBeGreaterThanOrEqual(4)
  expect({ astray, idsTwice }).toEqual({ astray: 0, idsTwice: 0 })

  // Each picture of the page, drawn alone as the browser draws it: the lantern and the kite wear their own runs.
  const pictures = await own.evaluate(() => [...document.querySelectorAll('figure svg')].map((svg) => new XMLSerializer().serializeToString(svg)))
  const lanterns = (await Promise.all(pictures.map((svg) => paintedOn(page, svg, 'rose-lantern', LEFT_AND_RIGHT)))).filter((painted) => painted !== null)
  const kites = (await Promise.all(pictures.map((svg) => paintedOn(page, svg, 'amber-kite', LEFT_AND_RIGHT)))).filter((painted) => painted !== null)
  expect(lanterns.length).toBeGreaterThanOrEqual(2)
  expect(kites.length).toBeGreaterThanOrEqual(2)
  lanterns.forEach(expectRoseToNavy)
  kites.forEach(expectAmberToGreen)
})
