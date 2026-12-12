import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, openApp, viewAtRest } from './helpers.ts'

/**
 * A drawing that holds loops, in the flat view: the testing example of one home ("Home") and three ends, to its
 * east, its north and its south-west, with a loop from the home to each. Each loop is drawn as a line in its own
 * colour round an ellipse from the home to its end, and what the browser kept of them is drawn again after a reload.
 */

interface Rgb {
  red: number
  green: number
  blue: number
}

/** The three loops of the example by their ends, each with its colour. */
const LOOPS = [
  { end: 'n_east', color: { red: 0x41, green: 0xe0, blue: 0xff } },
  { end: 'n_north', color: { red: 0x3d, green: 0xdc, blue: 0x97 } },
  { end: 'n_southwest', color: { red: 0xc4, green: 0xa7, blue: 0xff } },
]

/**
 * Where a loop is looked for on the page: the middle between the home and its end, and from there straight across
 * the loop to its line on either side, by the rule of its width (0.58 of half its length from tip to tip, and a
 * tip 0.6 of the way from a shape's middle to its outline; the shapes of the example are 160 by 80 or rounder,
 * so a tip is at most 48 in). The places are found on the page itself: the first pixel off the ground on each side.
 */
async function acrossTheLoop(page: Page, end: string): Promise<{ x: number; y: number }[]> {
  return page.evaluate((endId) => {
    const { useDoc, bridge } = window.__app
    const nodes = useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number } }>
    const home = nodes.n_home.position
    const to = nodes[endId].position
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    const length = Math.hypot(to.x - home.x, to.z - home.z)
    const across = { x: -(to.z - home.z) / length, z: (to.x - home.x) / length }
    const middle = { x: (home.x + to.x) / 2, z: (home.z + to.z) / 2 }
    // Steps of one unit from the middle outward, on both sides, as far as the widest loop these shapes could have.
    return [-1, 1].flatMap((side) => Array.from({ length: Math.ceil(0.58 * (length / 2)) + 4 }, (_, step) => onPage(middle.x + side * step * across.x, middle.z + side * step * across.z)))
  }, end)
}

const apart = (a: Rgb, b: Rgb): number => Math.abs(a.red - b.red) + Math.abs(a.green - b.green) + Math.abs(a.blue - b.blue)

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

/** Each loop of the example is on the page: on both sides of the middle between its two shapes a line in its colour. */
async function expectThreeLoopsDrawn(page: Page): Promise<void> {
  expect(await homeLoopCount(page)).toBe(3)
  for (const { end, color } of LOOPS) {
    const places = await acrossTheLoop(page, end)
    const colours = await coloursAt(page, places)
    const half = places.length / 2
    for (const side of [colours.slice(0, half), colours.slice(half)]) {
      const nearest = Math.min(...side.map((colour) => apart(colour, color)))
      expect(nearest, `the line of the loop to ${end} in its own colour, on one side of its middle`).toBeLessThan(90)
      // The middle of the loop is open ground: no line, no fill.
      expect(apart(side[0], color), `the middle of the loop to ${end}`).toBeGreaterThan(150)
    }
  }
}

test('three loops are drawn and are there after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=loops')
  await viewAtRest(page)
  await expectThreeLoopsDrawn(page)

  // An example opened from a link is not kept, by the app's own rule: its document is laid into a page of the
  // browser's own, and what the browser kept of it comes back through the reader of files.
  const example = await page.evaluate(() => window.__app.useDoc.getState().doc)
  const errors = await openApp(page, 'mode=2d')
  expect(await homeLoopCount(page)).toBe(0)
  await page.evaluate((doc) => {
    window.__app.useDoc.getState().setDocument(doc)
    window.__app.runCommand('view.fit')
  }, example)
  await viewAtRest(page)
  await expectThreeLoopsDrawn(page)
  await page.waitForTimeout(1500)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewAtRest(page)
  await expectThreeLoopsDrawn(page)

  // In 3D no loop is drawn yet, and the flat view draws them again.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await expect.poll(() => homeLoopCount(page)).toBe(0)
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await expect.poll(() => homeLoopCount(page)).toBe(3)
  expect(errors).toEqual([])
})
