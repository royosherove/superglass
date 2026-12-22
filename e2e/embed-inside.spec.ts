import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SENTENCES } from '../src/embed/loader/viewerSentences.ts'
import { CONNECTORS_BOUND, ROUTE_STEPS_BOUND, SHAPES_BOUND } from '../src/embed/viewer/stillBound.ts'

// A reader of a page of a person's own goes into the diagram inside a shape and comes out again: a made-up
// note about an oven with one diagram, opened by its file address with the viewer's file beside it. The
// diagram is the one of the first page of the build, in which the shape "Oven" holds a diagram. The build of
// this file is the build of `npm run build:viewer` with one thing more: the script of its frame ends with a
// handle that reads which diagram is open, the file that would be written of the drawing, what is selected,
// where the camera stands, where the marks of the shapes and the shapes themselves are drawn, how many
// search steps the routes have taken, and what each frame shows of the move: the veil and the size of the drawing.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-inside')
const from = (file: string): string => JSON.stringify(join(ROOT, file))

const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { searchSteps } from ${from('src/geometry/path')}
import { serializeDocument } from ${from('src/model/validate')}
import { VEIL_NAME } from ${from('src/embed/viewer/stillVeil')}
import { bridge } from ${from('src/scene/bridge')}
import { useDiagramTransition } from ${from('src/scene/diagramTransition')}
import { STAGE_CONTENT_NAME } from ${from('src/scene/StageContent')}
import { useDoc } from ${from('src/store/docStore')}
import { useUI } from ${from('src/store/uiStore')}
const onTheFrame = (point) => {
  const { camera, size } = bridge.store.getState()
  point.project(camera)
  return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height }
}
let frames
const keepTheFrame = () => {
  const veil = document.querySelector('[data-testid="' + VEIL_NAME + '"]')
  frames.push([Number(getComputedStyle(veil).opacity), bridge.store.getState().scene.getObjectByName(STAGE_CONTENT_NAME).scale.x])
  requestAnimationFrame(keepTheFrame)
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
  __watch: () => {
    const watched = frames !== undefined
    frames = []
    if (!watched) requestAnimationFrame(keepTheFrame)
  },
  __frames: () => frames,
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
  /** Keeps what each frame shows from here on, and forgets what was kept before. */
  __watch: () => void
  /** What each frame showed since the watch began: how far down the veil is (0 up, 1 down) and the scale of the group that holds the drawing, as the scene has it. */
  __frames: () => Array<[veil: number, scale: number]>
}

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object, options?: { height: number }) => { div: string }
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

/** The made-up note about a drawing, opened by its file address, with what it asked for and what it complained of. `asks` is the height that its block asks, where it asks one. */
async function opened(page: Page, shown: Drawing = diagram, asks?: { height: number }): Promise<{ stage: Frame; frame: Locator; asked: () => string[]; may: string[]; said: string[] }> {
  const name = `page-${test.info().testId}.html`
  const text = `<!doctype html><meta charset="utf-8"><title>The oven, taken apart</title><body style="margin: 0"><h1>The oven, taken apart</h1><p>Press the mark in the corner of the oven to see what is in it.</p>${blockOf(shown, asks).div}<p>The stone was changed in March.</p><script async src="${VIEWER_FILE}"></script>`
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
/** The line that says that a diagram is too large to be opened, where the frame says it. */
const line = (stage: Frame): Locator => stage.locator('[aria-live="polite"]', { hasText: SENTENCES['too long'] })

/** Has the frame keep each key that comes down in it from here on, with whether somebody took the press. */
async function hearTheKeys(stage: Frame): Promise<void> {
  await stage.evaluate(() => {
    const heard: Array<[string, boolean]> = []
    // Read once the press has gone its whole way, so that whoever takes it has done so.
    addEventListener('keydown', (pressed) => void setTimeout(() => heard.push([pressed.key, pressed.defaultPrevented])), { capture: true })
    Object.assign(window, { __keys: () => heard })
  })
}
const keysHeard = (stage: Frame): Promise<Array<[string, boolean]>> => stage.evaluate(() => (window as unknown as { __keys: () => Array<[string, boolean]> }).__keys())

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

/** Where in the page the mark of a shape of the open diagram is drawn, the shape said by its name: of the marks the one nearest to it. */
async function markOf(stage: Frame, frame: Locator, label: string): Promise<{ x: number; y: number }> {
  await atRest(stage)
  const shape = (await handle(stage, '__shapes'))[label]
  const [mark] = (await handle(stage, '__marks')).sort((one, other) => Math.hypot(one.x - shape.x, one.y - shape.y) - Math.hypot(other.x - shape.x, other.y - shape.y))
  const box = (await frame.boundingBox())!
  return { x: box.x + mark.x, y: box.y + mark.y }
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

/** What the frames showed from the watch on, read once the stage is at rest with the veil up and the drawing whole. */
async function framesOfTheMove(stage: Frame): Promise<Array<[veil: number, scale: number]>> {
  await atRest(stage)
  await expect.poll(async () => (await handle(stage, '__frames')).at(-1)).toEqual([0, 1])
  return handle(stage, '__frames')
}

test('the way into a diagram and out of it moves as in the app: a veil comes down over the swap and the drawing bursts open or shrinks away; nothing moves where less motion is asked', async ({ page }) => {
  const { stage, frame, said } = await opened(page)
  const inside = diagram.nodes.n_oven.explodesTo
  const veiled = (frames: Array<[veil: number, scale: number]>): number => frames.filter(([veil]) => veil > 0).length
  const small = (frames: Array<[veil: number, scale: number]>): number => frames.filter(([, scale]) => scale < 1).length

  await atRest(stage)
  await handle(stage, '__watch')
  await pressTheMark(page, stage, frame)
  // The veil is down: the picture of it, where the browser takes one in that short while.
  await stage.waitForFunction(() => (window as unknown as { __frames: () => Array<[number, number]> }).__frames().some(([veil]) => veil > 0.9))
  await page.screenshot({ path: join(FOLDER, 'veil-down.png') })
  await expect.poll(async () => (await handle(stage, '__held')).open).toBe(inside)
  const wayIn = await framesOfTheMove(stage)
  expect(veiled(wayIn)).toBeGreaterThan(0)
  expect(small(wayIn)).toBeGreaterThan(0)
  // The camera leads and the drawing keeps its size until the veil starts down.
  expect(wayIn.slice(0, wayIn.findIndex(([veil]) => veil > 0)).every(([, scale]) => scale === 1)).toBe(true)
  await page.screenshot({ path: join(FOLDER, 'inside-at-rest.png') })

  await handle(stage, '__watch')
  await out(stage).click()
  await expect.poll(async () => (await handle(stage, '__held')).open).toBeNull()
  const wayOut = await framesOfTheMove(stage)
  expect(veiled(wayOut)).toBeGreaterThan(0)
  expect(small(wayOut)).toBeGreaterThan(0)
  // The drawing shrinks under the veil: no frame shows it small without the veil.
  expect(wayOut.filter(([veil, scale]) => scale < 1 && veil === 0)).toEqual([])
  await page.screenshot({ path: join(FOLDER, 'top-after-out.png') })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await handle(stage, '__watch')
  await intoTheOven(page, stage, frame)
  await page.screenshot({ path: join(FOLDER, 'inside-less-motion.png') })
  await out(stage).click()
  await expect.poll(async () => (await handle(stage, '__held')).open).toBeNull()
  const still = await framesOfTheMove(stage)
  expect(still.length).toBeGreaterThan(2)
  expect([veiled(still), small(still)]).toEqual([0, 0])
  writeFileSync(join(FOLDER, 'frames-of-the-move.json'), JSON.stringify({ wayIn: [wayIn.length, veiled(wayIn), small(wayIn)], wayOut: [wayOut.length, veiled(wayOut), small(wayOut)], still: [still.length, veiled(still), small(still)] }))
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

/** The diagram inside the oven with more shapes than the still stage is given. */
function withTooManyCrumbs(inside: Inside): Inside {
  const [burner] = Object.values(inside.nodes)
  const crumbs = Object.fromEntries(Array.from({ length: SHAPES_BOUND }, (_, index) => [`n_crumb_${index}`, { ...burner, id: `n_crumb_${index}` }]))
  return { ...inside, nodes: { ...inside.nodes, ...crumbs } }
}

test('a press on the mark of a shape whose diagram holds more than the still stage is given says in one line that it is too large: no move, no plate, and the line goes at the next press', async ({ page }) => {
  const oven = diagram.nodes.n_oven.explodesTo!
  const { stage, frame, said } = await opened(page, { ...diagram, diagrams: { [oven]: withTooManyCrumbs(diagram.diagrams[oven]) } })
  const before = { view: await atRest(stage), held: await handle(stage, '__held') }
  await expect(line(stage)).toHaveCount(0)
  await pressTheMark(page, stage, frame)
  await expect(line(stage)).toHaveCount(1)
  expect(await atRest(stage)).toEqual(before.view)
  expect(await handle(stage, '__held')).toEqual(before.held)
  await expect(plate(stage)).toHaveCount(0)
  // A press on another shape, which holds no diagram.
  const [rack, box] = [(await handle(stage, '__shapes'))[diagram.nodes.n_rack.label], (await frame.boundingBox())!]
  await page.mouse.click(box.x + rack.x, box.y + rack.y)
  await expect(line(stage)).toHaveCount(0)
  expect(await handle(stage, '__held')).toEqual(before.held)
  expect(said).toEqual([])
})

test('inside a shape, a press on the mark of a shape whose diagram is too large says so under the plate, the reader stays, and Escape still brings them out', async ({ page }) => {
  const oven = diagram.nodes.n_oven.explodesTo!
  const inside = diagram.diagrams[oven]
  const [burner] = Object.values(inside.nodes)
  const inTheBurner = 'g_made_up_burner'
  const shown = { ...diagram, diagrams: { [oven]: { ...inside, nodes: { ...inside.nodes, [burner.id]: { ...burner, explodesTo: inTheBurner } } }, [inTheBurner]: { ...withTooManyCrumbs(inside), id: inTheBurner, name: 'Inside the burner' } } }
  // A narrow frame, as in a column of text: 760 by 480.
  await page.setViewportSize({ width: 760, height: 720 })
  const { stage, frame, said } = await opened(page, shown, { height: 480 })
  await intoTheOven(page, stage, frame)
  const held = await handle(stage, '__held')
  await pressTheMark(page, stage, frame)
  await expect(line(stage)).toHaveCount(1)
  await expect(plate(stage)).toHaveText(`Inside ${diagram.nodes.n_oven.label}Out`)
  expect(await handle(stage, '__held')).toEqual(held)
  // The line stands under the plate and inside the frame, and covers nothing of the plate.
  const [plateBox, lineBox, box] = [(await plate(stage).boundingBox())!, (await line(stage).boundingBox())!, (await frame.boundingBox())!]
  expect([lineBox.y >= plateBox.y + plateBox.height, lineBox.x >= box.x, lineBox.x + lineBox.width <= box.x + box.width]).toEqual([true, true, true])
  // A press more says the line anew. The plate and the line wear the colours that the reader has set, light or dark, both the same.
  const ground = (part: Locator): Promise<string> => part.evaluate((drawn) => getComputedStyle(drawn).backgroundColor)
  const grounds: string[] = []
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await pressTheMark(page, stage, frame)
    await expect(line(stage)).toHaveCount(1)
    expect(await ground(plate(stage))).toBe(await ground(line(stage)))
    grounds.push(await ground(line(stage)))
    await frame.screenshot({ path: join(FOLDER, `the-line-${scheme}.png`) })
  }
  expect(grounds[0]).not.toBe(grounds[1])
  await page.keyboard.press('Escape')
  await expect(plate(stage)).toHaveCount(0)
  await expect(line(stage)).toHaveCount(0)
  expect((await handle(stage, '__held')).open).toBe(null)
  expect(said).toEqual([])
})

test('Escape brings the reader out of the diagram inside, as Out does, and the hint of Out names the key; at the top diagram the key is left to the page as it came', async ({ page }) => {
  const { stage, frame, said } = await opened(page)
  const top = { view: await atRest(stage), held: await handle(stage, '__held') }
  await hearTheKeys(stage)
  await intoTheOven(page, stage, frame)
  await expect(out(stage)).toHaveAttribute('title', /^Out \(\S+\)$/)
  await page.keyboard.press('Escape')
  await expect(plate(stage)).toHaveCount(0)
  expect(await atRest(stage)).toEqual(top.view)
  expect(await handle(stage, '__held')).toEqual(top.held)
  // At the top diagram nobody takes the key: it goes on as the browser has it.
  await page.keyboard.press('Escape')
  await expect.poll(() => keysHeard(stage)).toEqual([
    ['Escape', true],
    ['Escape', false],
  ])
  expect(await handle(stage, '__held')).toEqual(top.held)
  expect(said).toEqual([])
})

test('while the frame has the whole screen Escape is the browser’s: the reader stays inside and the hint of Out names the key of the whole screen; back in the page Escape brings them out', async ({ page }) => {
  const { stage, frame, said } = await opened(page)
  await intoTheOven(page, stage, frame)
  await hearTheKeys(stage)
  const onTheScreen = (): Promise<string | null> => page.evaluate(() => document.fullscreenElement?.tagName ?? null)
  const screen = stage.locator('[data-control="screen"]')
  await screen.click()
  await expect.poll(onTheScreen).toBe('IFRAME')
  await expect(out(stage)).toHaveAttribute('title', /^Out \(\S+\)$/)
  await page.keyboard.press('Escape')
  await expect.poll(() => keysHeard(stage)).toEqual([['Escape', false]])
  expect([await onTheScreen(), (await handle(stage, '__held')).open]).toEqual(['IFRAME', diagram.nodes.n_oven.explodesTo])
  await expect(plate(stage)).toHaveCount(1)
  await screen.click()
  await expect.poll(onTheScreen).toBe(null)
  await expect(out(stage)).toHaveAttribute('title', /^Out \(\S+\)$/)
  await page.keyboard.press('Escape')
  await expect(plate(stage)).toHaveCount(0)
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

test('a press on the mark of a shape whose diagram has routes past the bound of the still stage is told that it is too large; the frame and its page go on answering while the routes are asked, and a press on another mark meanwhile is kept and answered', async ({ page }) => {
  test.setTimeout(240_000)
  const oven = diagram.nodes.n_oven.explodesTo!
  // The rack holds a small diagram of its own here: what the oven holds on the first page.
  const inTheRack = 'g_made_up_rack'
  const shown = {
    ...diagram,
    nodes: { ...diagram.nodes, n_rack: { ...diagram.nodes.n_rack, explodesTo: inTheRack } },
    diagrams: { [oven]: withRowsOfFifty(diagram.diagrams[oven]), [inTheRack]: { ...diagram.diagrams[oven], id: inTheRack, name: 'Inside the rack' } },
  }
  const { stage, frame, said } = await opened(page, shown)
  const before = { view: await atRest(stage), held: await handle(stage, '__held'), steps: await handle(stage, '__steps') }
  const [ovensMark, racksMark] = [await markOf(stage, frame, diagram.nodes.n_oven.label), await markOf(stage, frame, diagram.nodes.n_rack.label)]
  expect(ovensMark).not.toEqual(racksMark)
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

  await page.mouse.click(ovensMark.x, ovensMark.y)
  // A second press, on the mark of the rack, while the routes of the oven's diagram are asked.
  const sent = Date.now()
  await page.mouse.click(racksMark.x, racksMark.y)
  const heard = await stage.evaluate(() => (window as unknown as { __heard: () => number[] }).__heard())
  const meanwhile = (await handle(stage, '__steps')) - before.steps
  expect(heard).toHaveLength(2)
  expect(heard[1] - sent).toBeLessThan(1000)

  // The press that was kept is answered when the routes of the oven's diagram have been asked: the rack's
  // diagram opens, and nothing is said of the press before it.
  await expect.poll(async () => (await handle(stage, '__held')).open, { timeout: 120_000 }).toBe(inTheRack)
  await expect(plate(stage)).toHaveText(`Inside ${diagram.nodes.n_rack.label}Out`)
  await expect(line(stage)).toHaveCount(0)
  await atRest(stage)
  const took = (await handle(stage, '__steps')) - before.steps
  const stood = await page.evaluate(() => (window as unknown as { __stood: () => number }).__stood())
  writeFileSync(join(FOLDER, 'routes-past-the-bound.txt'), `the routes took ${took} steps, ${meanwhile} of them when the second press was heard, ${heard[1] - sent} ms after it was sent; the page stood ${Math.round(stood)} ms at the longest\n`)
  expect([took > ROUTE_STEPS_BOUND, meanwhile < took], `${took} steps, ${meanwhile} when the second press was heard`).toEqual([true, true])
  expect(stood, `the page stood ${Math.round(stood)} ms at the longest`).toBeLessThan(PAGE_STANDS_AT_MOST)

  await out(stage).click()
  await expect(plate(stage)).toHaveCount(0)
  expect(await atRest(stage)).toEqual(before.view)
  expect(await handle(stage, '__held')).toEqual(before.held)
  // A press on the mark of the oven alone: its routes are past the bound, the reader is told and stays.
  await page.mouse.click(ovensMark.x, ovensMark.y)
  await expect(line(stage)).toHaveCount(1, { timeout: 120_000 })
  expect(await handle(stage, '__held')).toEqual(before.held)
  await expect(plate(stage)).toHaveCount(0)
  expect(said).toEqual([])
})
