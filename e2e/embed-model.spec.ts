import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'

// The small turning model of the diagram inside a shape, in a page of a person's own: a made-up page opened by
// its file address with the viewer's file beside it. In the 3D view a mouse at rest on a shape with a diagram
// inside brings the model of that diagram beside the shape, whole inside the frame, and it turns. It goes at
// once when the mouse leaves the frame and comes again only for a mouse that has moved in the frame and rested
// anew; a click on it goes into the diagram, a drag that begins on it moves the drawing, and the menu of the browser does not open on it. It stands
// clear of the bar of the reader, and a frame whose only room is under the bar shows none. The flat view brings none, and neither does a diagram
// inside that holds more than the still stage is given: no route of it is worked out. The page asks for its own
// file and the viewer's file and for nothing else. The work for a rest ends when the mouse leaves the frame, and
// a rest anew takes the steps that were left. The card of the shape keeps clear of the model, and is not drawn
// in a frame where the model leaves it no corner.
// The build of this file is the build of `npm run build:viewer`
// with one thing more: the script of its frame ends with a handle that says where a shape and the model stand in
// the frame, which shape the stage lights, which diagram is open and how many search steps the router has taken.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1300, height: 900 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-model')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`
const CARD = '[data-card="shape"]'
const from = (file: string): string => JSON.stringify(join(ROOT, file))

const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { shapeInFrame } from ${from('src/embed/viewer/card/shapeInFrame')}
import { searchSteps } from ${from('src/geometry/path')}
import { bridge } from ${from('src/scene/bridge')}
import { getDoc } from ${from('src/store/docStore')}
import { useUI } from ${from('src/store/uiStore')}
const model = () => {
  const { camera, gl, scene } = bridge.store.getState()
  const holder = scene.getObjectByName('miniature')
  if (!holder || holder.children.length === 0) return null
  const canvas = gl.domElement.getBoundingClientRect()
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  holder.updateMatrixWorld(true)
  holder.traverse((part) => {
    if (!part.geometry || part.name === 'miniature-press') return
    part.geometry.computeBoundingBox()
    const { min, max } = part.geometry.boundingBox
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const seen = holder.position.clone().set(x, y, z).applyMatrix4(part.matrixWorld).project(camera)
          const at = { x: canvas.left + ((seen.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - seen.y) / 2) * canvas.height }
          box.left = Math.min(box.left, at.x)
          box.right = Math.max(box.right, at.x)
          box.top = Math.min(box.top, at.y)
          box.bottom = Math.max(box.bottom, at.y)
        }
  })
  return { ...box, drawn: holder.visible, whole: holder.userData.whole === true, turned: holder.userData.turned ?? 0 }
}
Object.assign(window, { __boxOf: shapeInFrame, __lit: () => useUI.getState().hoveredNodeId, __model: model, __open: () => getDoc().openDiagramId ?? null, __steps: searchSteps, __frame: () => ({ width: window.innerWidth, height: window.innerHeight }), __view: () => { const { camera } = bridge.store.getState(); return [camera.zoom, ...camera.position.toArray()].map((part) => Math.round(part * 100)) }, __looks: () => { const { camera } = bridge.store.getState(); return camera.getWorldDirection(camera.position.clone()).toArray().map((part) => Math.round(part * 1000)) } })
`
interface Box {
  left: number
  top: number
  right: number
  bottom: number
}
interface Handle {
  __boxOf: (id: string) => Box | null
  __lit: () => string | null
  /** The small model on the stage, where one is: the box round what it draws, in the pixels of the frame, whether it is drawn, whether it stands whole, and how far it has turned. */
  __model: () => (Box & { drawn: boolean; whole: boolean; turned: number }) | null
  /** The diagram inside a shape that is open, by its id; null at the top. */
  __open: () => string | null
  /** How many search steps the router has taken since the page came. */
  __steps: () => number
  __frame: () => { width: number; height: number }
  /** How near the camera is and where it stands, in hundredths. */
  __view: () => number[]
  /** Which way the camera looks, in thousandths. */
  __looks: () => number[]
}

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object, options?: { view?: '2d' | '3d'; height?: number }) => { div: string }
/** The drawing in the frame: a pottery (see `beforeAll`). */
let pottery: object
/** The pottery with a clay store that holds as many sacks and ropes as the still stage is given for a diagram. */
let potteryWithAFullStore: object
/** The diagram of the first page, a bakery: its oven holds a diagram. */
let bakery: object

const KILN = 'n_kiln'
const GLAZES = 'n_glazes'
const STORE = 'n_clay'
const OVEN = 'n_oven'
/** As many shapes and connectors as the still stage is given for a diagram. */
const SACKS = 750
const ROPES = 1000
/** One shape more than the still stage is given for a diagram. */
const TOO_MANY_JARS = 751

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  const source = (file: string) => import(pathToFileURL(join(ROOT, file)).href)
  ;({ blockOf } = await source('src/embed/block/blockTestkit.ts'))
  // A pottery of four shapes in a row, made of the form of the first page's diagram: its layers, the look of
  // one of its shapes and of one of its connectors. The kiln holds a diagram of four shapes that three
  // connectors join; the glaze room holds a diagram of 751 jars, one more than the still stage is given; the
  // wheel and the clay store hold none.
  const form = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
  const shape = (id: string, label: string, x: number, z = 0) => ({ ...form.nodes.n_mix, id, label, position: { x, z } })
  const joins = (id: string, source: string, target: string) => ({ ...form.edges.e_oven_rack, id, label: '', source: { nodeId: source, side: 'auto' }, target: { nodeId: target, side: 'auto' } })
  const byId = <T extends { id: string }>(things: T[]): Record<string, T> => Object.fromEntries(things.map((thing) => [thing.id, thing]))
  const inner = (id: string, name: string, nodes: object, edges: object = {}) => ({ id, name, layers: form.layers, groundLayerId: form.groundLayerId, nodes, edges, views: [] })
  const jars = Array.from({ length: TOO_MANY_JARS }, (_, jar) => shape(`n_jar_${jar}`, `Jar ${jar}`, (jar % 50) * 200, Math.floor(jar / 50) * 140))
  pottery = {
    ...form,
    id: 'd_pottery',
    name: 'The pottery on the hill',
    nodes: byId([shape('n_clay', 'Clay store', -520), shape('n_wheel', 'Wheel', -180), { ...shape(KILN, 'Kiln', 160), explodesTo: 'g_kiln' }, { ...shape(GLAZES, 'Glaze room', 500), explodesTo: 'g_glazes' }]),
    edges: byId([joins('e_clay', 'n_clay', 'n_wheel'), joins('e_pots', 'n_wheel', KILN), joins('e_fired', KILN, GLAZES)]),
    diagrams: {
      g_kiln: inner('g_kiln', 'Inside the kiln', byId([shape('n_shelf', 'Shelf', 0), shape('n_burner', 'Burner', 300), shape('n_flue', 'Flue', 0, 220), shape('n_hatch', 'Hatch', 300, 220)]), byId([joins('e_heat', 'n_burner', 'n_shelf'), joins('e_smoke', 'n_shelf', 'n_flue'), joins('e_load', 'n_hatch', 'n_shelf')])),
      g_glazes: inner('g_glazes', 'Jars of glaze', byId(jars)),
    },
  }
  // Sacks in rows of fifty, each roped to one far along the rows: their routes take the router some seconds.
  const sacks = Array.from({ length: SACKS }, (_, sack) => shape(`n_sack_${sack}`, `Sack ${sack}`, (sack % 50) * 200, Math.floor(sack / 50) * 140))
  const ropes = Array.from({ length: ROPES }, (_, rope) => joins(`e_rope_${rope}`, `n_sack_${rope % SACKS}`, `n_sack_${(rope * 7 + 1) % SACKS}`))
  const { nodes, diagrams } = pottery as { nodes: Record<string, object>; diagrams: object }
  potteryWithAFullStore = { ...pottery, nodes: { ...nodes, [STORE]: { ...nodes[STORE], explodesTo: 'g_store' } }, diagrams: { ...diagrams, g_store: inner('g_store', 'Sacks of clay', byId(sacks), byId(ropes)) } }
  bakery = form
})

/** The made-up page: a column as wide as the frame, with the block of a drawing, the pottery unless another is named, in one view and the script line. */
const pageOf = (wide: number, tall: number, view: '2d' | '3d', drawing: object = pottery): string =>
  `<!doctype html><meta charset="utf-8"><title>The pottery in the dry season</title><body style="margin: 0"><p style="margin: 0; height: 40px">Pots were fired on the ninth day.</p><div style="width: ${wide}px">${blockOf(drawing, { view, height: tall }).div}</div>${SCRIPT_LINE}`

async function opened(page: Page, name: string, text: string): Promise<{ asked: () => string[]; may: string[]; said: string[] }> {
  writeFileSync(join(FOLDER, name), text)
  const base = pathToFileURL(`${FOLDER}/`).href
  const asked: string[] = []
  const said: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  await page.goto(`${base}${name}`, { waitUntil: 'domcontentloaded' })
  return { asked: () => [...new Set(asked)].sort(), may: [`${base}${name}`, `${base}${VIEWER_FILE}`].sort(), said }
}

const frameIn = (page: Page): Locator => page.locator(`div.${BLOCK_CLASS.written} iframe[${FRAME_ATTRIBUTE}]`)

/** The block shows its diagram: the frame of its stage. */
async function shown(page: Page): Promise<Frame> {
  await expect(page.locator(`div.${BLOCK_CLASS.written}`)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  return (await (await frameIn(page).elementHandle())!.contentFrame())!
}

const handle = <K extends keyof Handle>(stage: Frame, name: K, ...told: Parameters<Handle[K]>): Promise<ReturnType<Handle[K]>> =>
  stage.evaluate(([asked, given]) => (window as unknown as Record<string, (...all: unknown[]) => never>)[asked](...given), [name, told] as const)

/** The mouse comes to the middle of a shape, in a few moves, and rests there: the stage lights the shape. */
async function restOn(page: Page, stage: Frame, shape: string): Promise<void> {
  const frame = (await frameIn(page).boundingBox())!
  const box = (await handle(stage, '__boxOf', shape))!
  await page.mouse.move(frame.x + (box.left + box.right) / 2, frame.y + (box.top + box.bottom) / 2, { steps: 3 })
  await expect.poll(() => handle(stage, '__lit')).toBe(shape)
}

/** The model that has come and stands whole. */
async function modelStands(stage: Frame): Promise<NonNullable<ReturnType<Handle['__model']>>> {
  await expect.poll(async () => (await handle(stage, '__model'))?.whole ?? false).toBe(true)
  return (await handle(stage, '__model'))!
}

/** No model is on the stage, and none comes in the time in which one would have. */
async function noModelComes(page: Page, stage: Frame): Promise<void> {
  expect(await handle(stage, '__model')).toBeNull()
  await page.waitForTimeout(1200)
  expect(await handle(stage, '__model')).toBeNull()
}

test('in the 3D view a mouse at rest on a shape with a diagram inside brings the small model of it, whole inside the frame, and it turns; nothing but the page and the viewer file is asked for', async ({ page }) => {
  const { asked, may, said } = await opened(page, 'page-3d.html', pageOf(1200, 760, '3d'))
  const stage = await shown(page)
  await restOn(page, stage, KILN)
  const model = await modelStands(stage)
  const frame = await handle(stage, '__frame')
  expect(model.drawn).toBe(true)
  expect([model.left >= 0, model.top >= 0, model.right <= frame.width, model.bottom <= frame.height], JSON.stringify({ model, frame })).toEqual([true, true, true, true])
  await expect.poll(async () => (await handle(stage, '__model'))?.turned).not.toBe(model.turned)
  expect(await handle(stage, '__open')).toBeNull()
  expect(asked()).toEqual(may)
  expect(said).toEqual([])
})

test('the model goes at once when the mouse leaves the frame, and comes again only for a mouse that has moved in the frame and rested anew; a key takes it away', async ({ page }) => {
  await opened(page, 'page-3d.html', pageOf(1200, 760, '3d'))
  const stage = await shown(page)
  await restOn(page, stage, KILN)
  await modelStands(stage)
  // Out of the frame, onto the line of the page above it: the frame hears no move from here on.
  await page.mouse.move(600, 12, { steps: 2 })
  await expect.poll(() => handle(stage, '__model'), { timeout: 1000 }).toBeNull()
  await noModelComes(page, stage)
  await restOn(page, stage, KILN)
  await modelStands(stage)
  // A key that zooms nothing takes it away too, once the frame has the keyboard.
  await frameIn(page).focus()
  await page.keyboard.press('q')
  await expect.poll(() => handle(stage, '__model')).toBeNull()
})

/** The plate that says where the reader is while a diagram inside is open, and its button. */
const plate = (stage: Frame): Locator => stage.getByRole('group', { name: /^Inside / })
const out = (stage: Frame): Locator => stage.getByRole('button', { name: 'Out', exact: true })

test('the menu of the browser does not open on the model and the other button opens nothing; a click on the model goes into the diagram: the plate says where the reader is, and Out comes back to the top', async ({ page }) => {
  const { asked, may, said } = await opened(page, 'page-3d.html', pageOf(1200, 760, '3d'))
  const stage = await shown(page)
  await restOn(page, stage, KILN)
  const model = await modelStands(stage)
  const frame = (await frameIn(page).boundingBox())!
  await page.mouse.move(frame.x + (model.left + model.right) / 2, frame.y + (model.top + model.bottom) / 2, { steps: 4 })
  // The other button: the frame is asked for the menu of the browser. The model answers at the window, on the way
  // down, and lets the asking go no further: a listener set there after it hears what it answered.
  await stage.evaluate(() => window.addEventListener('contextmenu', (asked) => Object.assign(window, { __menuKeptAway: asked.defaultPrevented }), true))
  await page.mouse.click(frame.x + (model.left + model.right) / 2, frame.y + (model.top + model.bottom) / 2, { button: 'right' })
  await expect.poll(() => stage.evaluate(() => (window as unknown as { __menuKeptAway?: boolean }).__menuKeptAway)).toBe(true)
  expect(await handle(stage, '__model')).not.toBeNull()
  expect(await handle(stage, '__open')).toBeNull()
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => handle(stage, '__open')).toBe('g_kiln')
  await expect(plate(stage)).toHaveText('Inside KilnOut')
  expect(await handle(stage, '__model')).toBeNull()
  await out(stage).click()
  await expect.poll(() => handle(stage, '__open')).toBeNull()
  await expect(plate(stage)).toHaveCount(0)
  expect(asked()).toEqual(may)
  expect(said).toEqual([])
})

test('a press on the model that is let go a few pixels on is a click still: the drawing of the first page goes into its oven so, and Out comes back', async ({ page }) => {
  const { said } = await opened(page, 'page-first.html', pageOf(1200, 760, '3d', bakery))
  const stage = await shown(page)
  await restOn(page, stage, OVEN)
  const model = await modelStands(stage)
  const frame = (await frameIn(page).boundingBox())!
  const on = { x: frame.x + (model.left + model.right) / 2, y: frame.y + (model.top + model.bottom) / 2 }
  await page.mouse.move(on.x, on.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.move(on.x + 2, on.y + 2)
  await page.mouse.up()
  await expect(plate(stage)).toHaveText(/^Inside .+Out$/)
  expect(await handle(stage, '__open')).not.toBeNull()
  await out(stage).click()
  await expect(plate(stage)).toHaveCount(0)
  expect([await handle(stage, '__open'), said]).toEqual([null, []])
})

test('a left drag that begins on the model takes the model away and pans the view, as a drag from anywhere else: nothing turns and no diagram is opened', async ({ page }) => {
  const { said } = await opened(page, 'page-3d.html', pageOf(1200, 760, '3d'))
  const stage = await shown(page)
  await restOn(page, stage, KILN)
  const model = await modelStands(stage)
  const frame = (await frameIn(page).boundingBox())!
  const on = { x: frame.x + (model.left + model.right) / 2, y: frame.y + (model.top + model.bottom) / 2 }
  await page.mouse.move(on.x, on.y, { steps: 4 })
  const [stood, looked] = [await handle(stage, '__view'), await handle(stage, '__looks')]
  await page.mouse.down()
  for (const step of [1, 2, 3, 4]) await page.mouse.move(on.x - step * 50, on.y)
  await page.mouse.up()
  await expect.poll(() => handle(stage, '__model')).toBeNull()
  await expect.poll(() => handle(stage, '__view')).not.toEqual(stood)
  expect([await handle(stage, '__looks'), await handle(stage, '__open'), said]).toEqual([looked, null, []])
})

test('the flat view brings no model: the card of the shape comes, which names the diagram inside', async ({ page }) => {
  await opened(page, 'page-flat.html', pageOf(1200, 760, '2d'))
  const stage = await shown(page)
  await restOn(page, stage, KILN)
  await expect(stage.locator(CARD)).toContainText('Inside the kiln')
  await noModelComes(page, stage)
})

test('a diagram inside with more shapes than the still stage is given brings no model and no route is worked out for it; the next shape gets its model', async ({ page }) => {
  const { said } = await opened(page, 'page-3d.html', pageOf(1200, 760, '3d'))
  const stage = await shown(page)
  const steps = await handle(stage, '__steps')
  await restOn(page, stage, GLAZES)
  await expect(stage.locator(CARD)).toContainText('Jars of glaze')
  await noModelComes(page, stage)
  expect(await handle(stage, '__steps')).toBe(steps)
  await restOn(page, stage, KILN)
  await modelStands(stage)
  expect(said).toEqual([])
})

test('the model never lies under the bar of the reader: a wide frame shows it clear of the bar, and a narrow frame whose only room is under the bar shows none, and its card names the diagram inside', async ({ page }) => {
  await opened(page, 'page-3d.html', pageOf(1200, 760, '3d'))
  const wide = await shown(page)
  await restOn(page, wide, KILN)
  const model = await modelStands(wide)
  const bar = await wide.evaluate(() => {
    const { left, top, right, bottom } = document.querySelector('[role="toolbar"]')!.getBoundingClientRect()
    return { left, top, right, bottom }
  })
  expect(model.right <= bar.left || model.left >= bar.right || model.bottom <= bar.top || model.top >= bar.bottom, JSON.stringify({ model, bar })).toBe(true)

  const { said } = await opened(page, 'page-narrow.html', pageOf(400, 320, '3d'))
  const narrow = await shown(page)
  await restOn(page, narrow, KILN)
  await expect(narrow.locator(CARD)).toContainText('Inside the kiln')
  await page.waitForTimeout(1200)
  expect((await handle(narrow, '__model'))?.drawn ?? false).toBe(false)
  expect(said).toEqual([])
})

/** The search steps of the router once they have stood still for a second. */
async function stepsAtRest(page: Page, stage: Frame): Promise<number> {
  let steps = await handle(stage, '__steps')
  await expect
    .poll(
      async () => {
        const before = steps
        await page.waitForTimeout(1000)
        steps = await handle(stage, '__steps')
        return steps === before
      },
      { timeout: 60_000 },
    )
    .toBe(true)
  return steps
}

test('the work for a rest ends when the mouse leaves the frame: no model comes and most of the routes are left; a rest anew brings the model', async ({ page }) => {
  test.setTimeout(120_000)
  const { said } = await opened(page, 'page-full.html', pageOf(1200, 760, '3d', potteryWithAFullStore))
  const stage = await shown(page)
  const before = await handle(stage, '__steps')
  await restOn(page, stage, STORE)
  await expect.poll(() => handle(stage, '__steps'), { intervals: [50] }).toBeGreaterThan(before)
  await page.mouse.move(600, 12, { steps: 2 })
  const left = (await stepsAtRest(page, stage)) - before
  expect(await handle(stage, '__model')).toBeNull()
  await restOn(page, stage, STORE)
  await expect.poll(async () => (await handle(stage, '__model'))?.whole ?? false, { timeout: 60_000 }).toBe(true)
  const whole = (await handle(stage, '__steps')) - before
  expect(left, `${left} of ${whole} steps before the leave was heard`).toBeLessThan(whole / 2)
  expect(said).toEqual([])
})

test('the card of the shape keeps clear of the model of the diagram inside: in a frame of 620 by 380 the two stand apart, and in a frame of 500 by 300, where the model leaves the card no corner, the model stands alone', async ({ page }) => {
  /** The card as it is drawn in the frame; null where it is not drawn. */
  const card = (stage: Frame): Promise<Box | null> =>
    stage.evaluate((mark) => {
      const drawn = document.querySelector<HTMLElement>(mark)
      if (!drawn || drawn.style.visibility === 'hidden') return null
      const { left, top, right, bottom } = drawn.getBoundingClientRect()
      return { left, top, right, bottom }
    }, CARD)
  const apart = (one: Box, other: Box): boolean => one.right <= other.left || one.left >= other.right || one.bottom <= other.top || one.top >= other.bottom
  for (const [wide, tall, cardStands] of [
    [620, 380, true],
    [500, 300, false],
  ] as const) {
    const { said } = await opened(page, `page-${wide}.html`, pageOf(wide, tall, '3d', bakery))
    const stage = await shown(page)
    await restOn(page, stage, OVEN)
    await modelStands(stage)
    // The model turns: the two are asked several times.
    for (let look = 0; look < 5; look++) {
      const [model, drawn] = [await handle(stage, '__model'), await card(stage)]
      expect(model !== null && (drawn !== null) === cardStands && (drawn === null || apart(model, drawn)), JSON.stringify({ wide, model, card: drawn })).toBe(true)
      await page.waitForTimeout(200)
    }
    expect(said).toEqual([])
  }
})
