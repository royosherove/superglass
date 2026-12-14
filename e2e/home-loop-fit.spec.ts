import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, openApp, viewAtRest } from './helpers.ts'

/**
 * "Zoom to fit" and a picture fitted to the drawing take in a loop that reaches past its shapes. The drawing is
 * laid by the store: sixteen shapes in four rows of four, which fill a stage of 1,280 by 800, and one loop from
 * the first to the last shape of the northern row. Its line swings about 210 units north of every shape, so a
 * view or a picture that frames the shapes alone cuts it. What is read is what the stage draws: the pieces of
 * the loop, by its id in the stage's own table.
 */

const INTERFACES = { advanced: 'app=basic&sample=tiny&mode=2d', simple: 'app=basic&sample=tiny&mode=2d&shell=lean' }

/** The size of the picture that is asked of the page, in px. */
const PICTURE = { width: 1600, height: 1000 }

/** The colour that a new loop is drawn in. */
const LOOP_COLOUR = { red: 0x41, green: 0xe0, blue: 0xff }

interface DrawnLoops {
  getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } } | undefined
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number; pieces: number }> }
}

/** Lays the drawing: the two shapes of its loop, the first and the last of the northern row. */
const layTheDrawing = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const store = () => window.__app.useDoc.getState()
    store().newDocument('A loop past its shapes')
    const layerId = store().doc.groundLayerId
    const row = [-480, -160, 160, 480]
    const ids: string[] = []
    for (const z of [-300, -100, 100, 300]) for (const x of row) ids.push(store().addNode({ layerId, x, z, label: `Shape ${ids.length + 1}` }))
    store().addHomeLoop({ home: ids[0], end: ids[row.length - 1] })
    return [ids[0], ids[row.length - 1]]
  })

/** The one loop is drawn, and the count stands still. */
async function oneLoopDrawn(page: Page): Promise<void> {
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  await viewAtRest(page)
  expect(await homeLoopCount(page)).toBe(1)
}

/**
 * How far inside the canvas the line that the stage draws of its one loop lies, in px, on each of the four sides:
 * every point of its pieces, put on the page. Less than nought on a side: the line runs out of the canvas there.
 */
const loopInsideCanvas = (page: Page) =>
  page.evaluate(() => {
    const { bridge } = window.__app
    const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const [stands] = [...(loops?.userData.homeLoopsDrawn?.values() ?? [])]
    const line = stands && loops?.getObjectByName(`home-loop-lines:${stands.sheaf}`)
    if (!stands || !line || stands.pieces === 0) return null
    // The loop's own pieces, each six numbers: where it begins and where it ends.
    const pieces = line.geometry.attributes.instanceStart.data.array.slice(stands.firstPiece * 6, (stands.firstPiece + stands.pieces) * 6)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const canvas = bridge.root!.gl.domElement.getBoundingClientRect()
    const inside = { left: Infinity, top: Infinity, right: Infinity, bottom: Infinity }
    for (let at = 0; at < pieces.length; at += 3) {
      const v = camera.position.clone().set(pieces[at], pieces[at + 1], pieces[at + 2]).project(camera)
      const [x, y] = [((v.x + 1) / 2) * canvas.width, ((1 - v.y) / 2) * canvas.height]
      inside.left = Math.min(inside.left, x)
      inside.top = Math.min(inside.top, y)
      inside.right = Math.min(inside.right, canvas.width - x)
      inside.bottom = Math.min(inside.bottom, canvas.height - y)
    }
    return inside
  })

/** The chord of "Zoom to fit", as the app's own list of commands holds it. */
const chordOfZoomToFit = (page: Page): Promise<string> =>
  page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'view.fit')!.keys![0])

/** "Zoom to fit" by its key, and then how far inside the canvas the loop lies once the view rests. */
async function fittedByKey(page: Page) {
  await page.keyboard.press(await chordOfZoomToFit(page))
  await viewAtRest(page)
  await oneLoopDrawn(page)
  return loopInsideCanvas(page)
}

/**
 * A PNG of the drawing, fitted to it, by the page's own export: how many of its px are in the colour of the loop,
 * and how far the outermost of them is from each edge of the picture.
 */
const loopInFittedPicture = (page: Page) =>
  page.evaluate(
    async ({ size, colour }) => {
      const { blob } = await window.__app.exportApi.exportDiagram('png', { ...size, scale: 1, framing: 'fit' })
      const image = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      const found = { px: 0, left: Infinity, top: Infinity, right: Infinity, bottom: Infinity, width: image.width, height: image.height }
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const at = (y * image.width + x) * 4
          if (Math.abs(data[at] - colour.red) + Math.abs(data[at + 1] - colour.green) + Math.abs(data[at + 2] - colour.blue) >= 90) continue
          found.px++
          found.left = Math.min(found.left, x)
          found.top = Math.min(found.top, y)
          found.right = Math.min(found.right, image.width - 1 - x)
          found.bottom = Math.min(found.bottom, image.height - 1 - y)
        }
      }
      return found
    },
    { size: PICTURE, colour: LOOP_COLOUR },
  )

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`Zoom to fit holds a loop that reaches past its shapes whole on the stage, and a picture fitted to the drawing holds it whole: the ${name} UI`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const ofTheLoop = await layTheDrawing(page)
    await oneLoopDrawn(page)

    const inside = await fittedByKey(page)
    expect(inside).not.toBeNull()
    for (const [side, px] of Object.entries(inside!)) expect(px, `the loop from the ${side} edge of the canvas after Zoom to fit`).toBeGreaterThanOrEqual(8)

    const picture = await loopInFittedPicture(page)
    expect([picture.width, picture.height]).toEqual([PICTURE.width, PICTURE.height])
    expect(picture.px, 'px of the picture in the colour of the loop').toBeGreaterThan(500)
    for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(picture[side], `the loop from the ${side} edge of the picture`).toBeGreaterThanOrEqual(16)

    // "Show only" on the two shapes of the loop: the fit is of them and of their loop.
    await page.evaluate((two) => window.__app.useUI.getState().showOnly(two), ofTheLoop)
    await oneLoopDrawn(page)
    const alone = await fittedByKey(page)
    expect(alone).not.toBeNull()
    for (const [side, px] of Object.entries(alone!)) expect(px, `the loop from the ${side} edge of the canvas with its two shapes shown alone`).toBeGreaterThanOrEqual(8)
    expect(errors).toEqual([])
  })
}
