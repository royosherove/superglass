import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { CONNECTORS_BOUND, ROUTE_STEPS_BOUND, SHAPES_BOUND } from '../src/embed/viewer/stillBound.ts'

// A reader of a page of a person's own goes into the diagram inside a shape and comes out again: a made-up
// note about an oven with one diagram, opened by its file address with the viewer's file beside it. The
// diagram is the one of the first page of the build, in which the shape "Oven" holds a diagram. The build of
// this file is the build of `npm run build:viewer` with one thing more: the script of its frame ends with a
// handle that reads which diagram is open, the file that would be written of the drawing, what is selected,
// where the camera stands, where the marks of the shapes and the shapes themselves are drawn, and how many
// search steps the routes have taken.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-inside')
const from = (file: string): string => JSON.stringify(join(ROOT, file))

const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { searchSteps } from ${from('src/geometry/path')}
import { serializeDocument } from ${from('src/model/validate')}
import { bridge } from ${from('src/scene/bridge')}
import { useDiagramTransition } from ${from('src/scene/diagramTransition')}
import { useDoc } from ${from('src/store/docStore')}
import { useUI } from ${from('src/store/uiStore')}
const onTheFrame = (point) => {
  const { camera, size } = bridge.store.getState()
  point.project(camera)
  return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height }
}
Object.assign(window, {
  __held: () => {
    const { doc } = useDoc.getState()
    const { nodeIds, edgeIds } = useUI.getState().selection
    return { open: doc.openDiagramId ?? null, file: serializeDocument(doc), selected: nodeIds.length + edgeIds.length }
  },
  __steady: () => useDiagramTransition.getState().steady,
  __view: () => {
    const { camera } = bridge.store.getState()
    return [camera.zoom, ...camera.position.toArray()].map((part) => Math.round(part * 100))
  },
  __marks: () => {
    const at = []
    bridge.store.getState().scene.traverse((thing) => {
      if (thing.name === 'node-badge') at.push(onTheFrame(thing.getWorldPosition(thing.position.clone())))
    })
    return at
  },
  __shapes: () => {
    const { camera } = bridge.store.getState()
    return Object.fromEntries(Object.values(useDoc.getState().doc.nodes).map((shape) => [shape.label, onTheFrame(camera.position.clone().set(shape.position.x, 0, shape.position.z))]))
  },
  __steps: () => searchSteps(),
})
`

/** What this file reads of the drawing of the first page. */
interface Inside {
  nodes: Record<string, { id: string }>
  edges: Record<string, { id: string; source: object; target: object }>
}
interface Drawing {
  nodes: Record<string, { label: string; explodesTo?: string }>
  diagrams: Record<string, Inside>
}
interface Held {
  open: string | null
  file: string
  selected: number
}
interface Handle {
  __held: () => Held
  __steady: () => boolean
  __view: () => number[]
  __marks: () => Array<{ x: number; y: number }>
  __shapes: () => Record<string, { x: number; y: number }>
  __steps: () => number
}

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object) => { div: string }
let diagram: Drawing

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  ;({ blockOf } = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href))
  diagram = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
})

/** The made-up note about a drawing, opened by its file address, with what it asked for and what it complained of. */
async function opened(page: Page, shown: Drawing = diagram): Promise<{ stage: Frame; frame: Locator; asked: () => string[]; may: string[]; said: string[] }> {
  const name = `page-${test.info().testId}.html`
  const text = `<!doctype html><meta charset="utf-8"><title>The oven, taken apart</title><body style="margin: 0"><h1>The oven, taken apart</h1><p>Press the mark in the corner of the oven to see what is in it.</p>${blockOf(shown).div}<p>The stone was changed in March.</p><script async src="${VIEWER_FILE}"></script>`
  writeFileSync(join(FOLDER, name), text)
  const base = pathToFileURL(`${FOLDER}/`).href
  const asked: string[] = []
  const said: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  await page.goto(`${base}${name}`, { waitUntil: 'domcontentloaded' })
  const block = page.locator(`div.${BLOCK_CLASS.written}`)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const frame = block.locator(`iframe[${FRAME_ATTRIBUTE}]`)
  const stage = (await (await frame.elementHandle())!.contentFrame())!
  return { stage, frame, asked: () => [...new Set(asked)].sort(), may: [`${base}${name}`, `${base}${VIEWER_FILE}`].sort(), said }
}

const handle = <Read extends keyof Handle>(stage: Frame, read: Read): Promise<ReturnType<Handle[Read]>> =>
  stage.evaluate((name) => (window as unknown as Record<string, () => unknown>)[name](), read) as Promise<ReturnType<Handle[Read]>>
const plate = (stage: Frame): Locator => stage.getByRole('group', { name: /^Inside / })
const out = (stage: Frame): Locator => stage.getByRole('button', { name: 'Out', exact: true })

/** The view of a stage once no diagram opens or closes any more and its camera has come to rest: two readings a moment apart that agree. */
async function atRest(stage: Frame): Promise<number[]> {
  await expect.poll(() => handle(stage, '__steady')).toBe(true)
  let earlier: number[] = []
  await expect
    .poll(async () => {
      const [before, now] = [earlier, await handle(stage, '__view')]
      earlier = now
      return before.join() === now.join()
    })
    .toBe(true)
  return earlier
}

/** A press of the pointer on the mark of the one shape of the open diagram that wears one. */
async function pressTheMark(page: Page, stage: Frame, frame: Locator): Promise<void> {
  await atRest(stage)
  const marks = await handle(stage, '__marks')
  expect(marks).toHaveLength(1)
  const box = (await frame.boundingBox())!
  await page.mouse.click(box.x + marks[0].x, box.y + marks[0].y)
}

/** Goes into the oven by its mark and waits until its diagram stands. */
async function intoTheOven(page: Page, stage: Frame, frame: Locator): Promise<void> {
  await pressTheMark(page, stage, frame)
  await expect.poll(async () => (await handle(stage, '__held')).open).toBe(diagram.nodes.n_oven.explodesTo)
  await atRest(stage)
}

test('a press on the mark of a shape goes into its diagram, a plate says where the reader is, and Out brings back the picture of before', async ({ page }) => {
  const { stage, frame, said } = await opened(page)
  const top = { view: await atRest(stage), held: await handle(stage, '__held') }
  expect(top.held).toMatchObject({ open: null, selected: 0 })
  await expect(plate(stage)).toHaveCount(0)
  await expect(out(stage)).toHaveCount(0)
  await page.screenshot({ path: join(FOLDER, 'at-the-top.png') })

  await intoTheOven(page, stage, frame)
  await expect(plate(stage)).toHaveText(`Inside ${diagram.nodes.n_oven.label}Out`)
  await expect(out(stage)).toBeVisible()
  expect(await handle(stage, '__held')).toEqual({ ...top.held, open: diagram.nodes.n_oven.explodesTo })
  expect(await handle(stage, '__view')).not.toEqual(top.view)
  // The diagram inside holds no shape with a diagram of its own: no mark is drawn there.
  expect(await handle(stage, '__marks')).toEqual([])
  await page.screenshot({ path: join(FOLDER, 'inside.png') })

  await out(stage).click()
  await expect(plate(stage)).toHaveCount(0)
  expect(await atRest(stage)).toEqual(top.view)
  expect(await handle(stage, '__held')).toEqual(top.held)
  expect(said).toEqual([])
})

test('Out is reached by Tab and pressed by a key', async ({ page }) => {
  const { stage, frame } = await opened(page)
  await intoTheOven(page, stage, frame)
  const focused = (): Promise<string | null> => stage.evaluate(() => document.activeElement?.textContent ?? null)
  // The bar of the reader stands before the plate: its controls are passed on the way.
  for (let presses = 0; presses < 8 && (await focused()) !== 'Out'; presses++) await page.keyboard.press('Tab')
  expect(await focused()).toBe('Out')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await handle(stage, '__held')).open).toBe(null)
  await expect(plate(stage)).toHaveCount(0)
})

test('after ten moves in and out the drawing is the same to the byte, the page asked for itself and the file of the viewer alone, nothing is kept and the frame keeps its box', async ({ page }) => {
  test.setTimeout(180_000)
  const { stage, frame, asked, may, said } = await opened(page)
  await atRest(stage)
  const before = { held: await handle(stage, '__held'), box: await frame.boundingBox() }
  for (let round = 0; round < 5; round++) {
    await intoTheOven(page, stage, frame)
    expect(await frame.boundingBox()).toEqual(before.box)
    await out(stage).click()
    await expect.poll(async () => (await handle(stage, '__held')).open).toBe(null)
  }
  await atRest(stage)
  expect(await handle(stage, '__held')).toEqual(before.held)
  expect(await frame.boundingBox()).toEqual(before.box)
  expect(asked()).toEqual(may)
  // The frame has no memory of its own to keep anything in, and the page that holds it was given nothing to keep.
  expect(await stage.evaluate(() => { try { return typeof localStorage.length } catch { return 'refused' } })).toBe('refused')
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, ''])
  expect(said).toEqual([])
})

test('a press on the mark of a shape whose diagram holds more than the still stage is given does nothing: no move, no plate, no word', async ({ page }) => {
  const oven = diagram.nodes.n_oven.explodesTo!
  const inside = diagram.diagrams[oven]
  const [burner] = Object.values(inside.nodes)
  const crumbs = Object.fromEntries(Array.from({ length: SHAPES_BOUND }, (_, index) => [`n_crumb_${index}`, { ...burner, id: `n_crumb_${index}` }]))
  const { stage, frame, said } = await opened(page, { ...diagram, diagrams: { [oven]: { ...inside, nodes: { ...inside.nodes, ...crumbs } } } })
  const before = { view: await atRest(stage), held: await handle(stage, '__held') }
  await pressTheMark(page, stage, frame)
  // Longer than a move takes to begin: a diagram that opened would stand by now.
  await page.waitForTimeout(1000)
  expect(await atRest(stage)).toEqual(before.view)
  expect(await handle(stage, '__held')).toEqual(before.held)
  await expect(plate(stage)).toHaveCount(0)
  await expect(stage.locator('[role="status"]')).toHaveCount(0)
  expect(said).toEqual([])
})

/**
 * A diagram inside with as many shapes and connectors as the still stage is given, laid as the rows of the
 * unit rows of the routes are (src/embed/viewer/insideTestkit.ts): rows of fifty, a hundred of the shapes
 * turned, each connector to a shape far along the rows. Its routes are past the bound of the still stage.
 */
function withRowsOfFifty(inside: Inside): Inside {
  const [shape] = Object.values(inside.nodes)
  const [connector] = Object.values(inside.edges)
  const shapes = Array.from({ length: SHAPES_BOUND }, (_, index) => ({
    ...shape,
    id: `n${index}`,
    kind: index % 7 === 0 ? 'cylinder' : 'roundedBox',
    label: `S${index}`,
    position: { x: (index % 50) * 200, z: Math.floor(index / 50) * 140 },
    size: { width: 160, depth: 100, height: 28 },
    rotation: index % 7 === 3 && index < 700 ? (index * 17) % 360 || 17 : 0,
  }))
  const connectors = Array.from({ length: CONNECTORS_BOUND }, (_, index) => ({
    ...connector,
    id: `e${index}`,
    label: '',
    source: { ...connector.source, nodeId: `n${index % SHAPES_BOUND}` },
    target: { ...connector.target, nodeId: `n${(index * 7 + 1) % SHAPES_BOUND}` },
  }))
  const byId = <Thing extends { id: string }>(things: Thing[]): Record<string, Thing> => Object.fromEntries(things.map((thing) => [thing.id, thing]))
  return { ...inside, nodes: byId(shapes), edges: byId(connectors) }
}

/** The most that the page may stand between two turns of its own timer while the routes are asked, in ms: some slices of the work on a machine that is busy. A page that the routes hold in one piece stands a minute. */
const PAGE_STANDS_AT_MOST = 2000

test('a press on the mark of a shape whose diagram has routes past the bound of the still stage does nothing, and the frame and its page go on answering while the routes are asked', async ({ page }) => {
  test.setTimeout(240_000)
  const oven = diagram.nodes.n_oven.explodesTo!
  const { stage, frame, said } = await opened(page, { ...diagram, diagrams: { [oven]: withRowsOfFifty(diagram.diagrams[oven]) } })
  const before = { view: await atRest(stage), held: await handle(stage, '__held'), steps: await handle(stage, '__steps') }
  const rack = (await handle(stage, '__shapes'))[diagram.nodes.n_rack.label]
  const box = (await frame.boundingBox())!
  // A timer of the page that holds the frame: the longest that the page stood between two of its turns.
  await page.evaluate(() => {
    const stood = { longest: 0, last: performance.now() }
    setInterval(() => {
      const now = performance.now()
      stood.longest = Math.max(stood.longest, now - stood.last)
      stood.last = now
    }, 10)
    Object.assign(window, { __stood: () => stood.longest })
  })
  await stage.evaluate(() => {
    const heard: number[] = []
    addEventListener('pointerdown', () => heard.push(Date.now()), { capture: true })
    Object.assign(window, { __heard: () => heard })
  })

  await pressTheMark(page, stage, frame)
  // A second press, on another shape, while the routes of the oven's diagram are asked.
  const sent = Date.now()
  await page.mouse.click(box.x + rack.x, box.y + rack.y)
  const heard = await stage.evaluate(() => (window as unknown as { __heard: () => number[] }).__heard())
  const meanwhile = (await handle(stage, '__steps')) - before.steps
  expect(heard).toHaveLength(2)
  expect(heard[1] - sent).toBeLessThan(1000)

  // The routes are asked until they are past the bound, and then no more: the count of steps stands still.
  let earlier = -1
  await expect
    .poll(
      async () => {
        const [was, now] = [earlier, await handle(stage, '__steps')]
        earlier = now
        return was === now
      },
      { timeout: 120_000 },
    )
    .toBe(true)
  const took = earlier - before.steps
  const stood = await page.evaluate(() => (window as unknown as { __stood: () => number }).__stood())
  writeFileSync(join(FOLDER, 'routes-past-the-bound.txt'), `the routes took ${took} steps, ${meanwhile} of them when the second press was heard, ${heard[1] - sent} ms after it was sent; the page stood ${Math.round(stood)} ms at the longest\n`)
  expect([took > ROUTE_STEPS_BOUND, meanwhile < took], `${took} steps, ${meanwhile} when the second press was heard`).toEqual([true, true])
  expect(stood, `the page stood ${Math.round(stood)} ms at the longest`).toBeLessThan(PAGE_STANDS_AT_MOST)

  expect(await atRest(stage)).toEqual(before.view)
  expect(await handle(stage, '__held')).toEqual(before.held)
  await expect(plate(stage)).toHaveCount(0)
  await expect(stage.locator('[role="status"]')).toHaveCount(0)
  expect(said).toEqual([])
})
