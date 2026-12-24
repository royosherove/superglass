import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createServer } from 'vite'
import { handle, homeLoopCount, homeLoopPlaces, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { Handles, OnPage } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A side of a loop that an operation bent, on the stage of a person: a drawing of two shapes and one loop, whose
 * way out the operation `updateLoop` bends by two points. The operations go through `applyOps` in this test's own
 * process (a browser under test has no server), and the file that they leave is opened on the page. The stage
 * draws the bent side, the picked loop wears one dot for each point that the operation laid, and a drag moves
 * such a dot as it moves a point that a hand laid.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const QUERY = 'app=basic&sample=tiny&mode=2d'
const LOOP = 'h_mill'
/** How far apart the two shapes of the loop stand. */
const LENGTH = 560
const POINTS = [{ at: 0.3, by: 1.8 }, { at: 0.65, by: 1.4 }]

type Places = Awaited<ReturnType<typeof homeLoopPlaces>>
/** The operations' door as this file asks it: the file of a drawing and operations in, the file that they leave out. */
type Door = (file: string, ops: readonly unknown[]) => string
/** What the door is made of. Their own types are not read here: this file is checked outside Vite. */
interface DoorParts {
  applyOps: (doc: unknown, ops: readonly unknown[]) => { doc: unknown }
  parseDocument: (file: string) => { doc: unknown }
  serializeDocument: (doc: unknown) => string
}

/** The operations' door from the source, in this test's own process: Vite loads it, as it does for the server's build. */
async function byTheDoor<T>(ask: (door: Door) => T): Promise<T> {
  const vite = await createServer({ appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { applyOps } = (await vite.ssrLoadModule('/src/api/ops.ts')) as Pick<DoorParts, 'applyOps'>
    const { parseDocument, serializeDocument } = (await vite.ssrLoadModule('/src/model/validate.ts')) as Omit<DoorParts, 'applyOps'>
    return ask((file, ops) => serializeDocument(applyOps(parseDocument(file).doc, ops).doc))
  } finally {
    await vite.close()
  }
}

/** The file of a drawing of two shapes and no loop: the page's own drawing with its shapes replaced. */
async function twoShapes(page: Page): Promise<string> {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, object> })
  const [box] = Object.values(own.nodes)
  const shape = (id: string, x: number) => [id, { ...box, id, label: id, position: { x, z: 0 } }]
  const { format, version, settings, layers, groundLayerId } = own
  return JSON.stringify({ format, version, id: 'd_mill', name: 'Mill', settings, layers, groundLayerId, nodes: Object.fromEntries([shape('kiln', 0), shape('loom', LENGTH)]), edges: {}, views: [] })
}

/** Where the stage draws the loop, once two looks in a row find the same: what a frame draws stands still. */
async function placesAtRest(page: Page): Promise<Places> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = await homeLoopPlaces(page)
    const said = JSON.stringify(now)
    if (now[LOOP]?.length && said === was) return now
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of the loop did not come to rest.')
}

/** Opens a file by the file chooser of "Open" and waits until its loop is drawn and the view rests. */
async function opened(page: Page, file: string): Promise<Places> {
  const chooser = page.waitForEvent('filechooser')
  await pressChord(page, 'Mod+O', 'windows')
  await (await chooser).setFiles({ name: 'Mill.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual(['kiln', 'loom'])
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  await viewAtRest(page)
  return placesAtRest(page)
}

/** How far from the straight way between the two shapes (which lies at z = 0) the drawn line lies on one side, at the place along it that is nearest to `x`. */
function outAt(places: Places, north: boolean, x: number): number {
  const side = places[LOOP].filter(({ z }) => (north ? z < -1 : z > 1))
  return Math.abs(side.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best)).z)
}

/** A place of the drawing on the page. */
const onPage = (page: Page, place: { x: number; z: number }): Promise<OnPage> =>
  page.evaluate(({ x, z }) => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, 0, z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, place)

/** The dots of the picked loop that are drawn, by their ids, in the order of the ids. */
const dots = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window as unknown as { __appHandles: Handles }).__appHandles
      .list()
      .map((one) => one.id)
      .filter((id) => id.startsWith('loopPoint:'))
      .sort(),
  )

const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)
const drawing = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))

test('a side that updateLoop bent is drawn bent, the picked loop wears a dot for each point of the operation, and a drag moves a dot as a point of the hand', async ({ page }) => {
  const errors = await openApp(page, QUERY)
  await viewAtRest(page)
  const bare = await twoShapes(page)
  const [plain, bent] = await byTheDoor((door) => {
    const withLoop = door(bare, [{ op: 'addLoop', id: LOOP, home: 'kiln', end: 'loom' }])
    return [withLoop, door(withLoop, [{ op: 'updateLoop', loop: LOOP, outBends: POINTS }])]
  })

  const lay = await opened(page, plain)
  const lies = await opened(page, bent)
  // The way out lies north of the straight way: further out at each point by what the point says, and the way back where it lay.
  for (const { at, by } of POINTS) {
    const x = at * LENGTH
    expect(outAt(lies, true, x) / outAt(lay, true, x)).toBeGreaterThan(1 + (by - 1) / 2)
    expect(outAt(lies, false, x)).toBeCloseTo(outAt(lay, false, x), 3)
  }

  expect(await dots(page)).toEqual([])
  const side = lies[LOOP].filter(({ z }) => z < -1)
  const middle = side.reduce((best, point) => (Math.abs(point.x - LENGTH / 2) < Math.abs(best.x - LENGTH / 2) ? point : best))
  const line = await onPage(page, middle)
  await page.mouse.click(line.x, line.y)
  await expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(LOOP)
  await expect.poll(() => dots(page)).toEqual(['loopPoint:out:0', 'loopPoint:out:1'])

  const before = await steps(page)
  const was = await drawing(page)
  const dot = (await handle(page, 'loopPoint:out:0')) as OnPage
  await page.mouse.move(dot.x, dot.y)
  await page.mouse.down()
  for (const to of [{ x: dot.x - 8, y: dot.y - 20 }, { x: dot.x + 6, y: dot.y - 36 }]) {
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await settled(page)
    await expect.poll(async () => {
      const at = (await handle(page, 'loopPoint:out:0')) as OnPage
      return Math.hypot(at.x - to.x, at.y - to.y)
    }).toBeLessThan(3)
  }
  await page.mouse.up()
  expect([await steps(page), await dots(page)]).toEqual([before + 1, ['loopPoint:out:0', 'loopPoint:out:1']])
  expect(await drawing(page)).not.toBe(was)
  expect(errors).toEqual([])
})
