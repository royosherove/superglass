import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { heardOf, rested, ROOT, viewerWith } from './embedKit.ts'
import type { ViewerBuilt } from './embedKit.ts'

// Which way the connectors of a shape carry, in a page of a person's own: a made-up page opened by its file
// address with the viewer's file beside it. While the card of a shape is up, small dots run on the drawing along
// each connector of that shape that carries, in the flat view and in 3D; where less motion is asked one arrowhead
// stands still on each instead. The dots go with the card, and while no card is up they ask the stage for no
// frame. A connector that is a use carries nothing and gets no mark. The page asks for its own file and the
// viewer's file and for nothing else. The build of this file is the build of `npm run build:viewer` with one
// thing more: the script of its frame ends with a handle that says where a shape stands in the frame, which
// shape the stage lights, and what the mesh of the dots says of itself.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const FOLDER = join(ROOT, 'test-results', 'embed-dots')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`
const CARD = '[data-card="shape"]'

const HANDLE = `import { shapeInFrame } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/card/shapeInFrame'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { useUI } from ${JSON.stringify(join(ROOT, 'src/store/uiStore'))}
const dots = () => {
  const mesh = bridge.store.getState().scene.getObjectByName('hover-flow')
  return mesh ? { visible: mesh.visible, ...mesh.userData.flow } : null
}
Object.assign(window, { __boxOf: shapeInFrame, __lit: () => useUI.getState().hoveredNodeId, __dots: dots })
`
/** What the mesh of the dots says of itself; null where the stage has no such mesh. */
interface Dots {
  visible: boolean
  /** How many connectors have marks now. */
  connectors: number
  /** How many dots stand now, or how many arrowheads. */
  dots: number
  /** True while what stands are arrowheads that stand still. */
  still: boolean
  /** How many frames the dots asked for. */
  asked: number
  /** How long the last frame's own work took, in milliseconds. */
  ms: number
}
interface Handle {
  __boxOf: (id: string) => { left: number; top: number; right: number; bottom: number } | null
  __lit: () => string | null
  __dots: () => Dots | null
}

/** Where each shape of the made-up dock stands in its drawing. */
const DOCK: Record<string, { label: string; x: number; z: number }> = {
  ferry: { label: 'Ferry', x: -280, z: -110 },
  lorry: { label: 'Lorry', x: -280, z: 110 },
  quay: { label: 'Quay', x: 0, z: 0 },
  shed: { label: 'Shed', x: 280, z: 0 },
  crane: { label: 'Crane', x: 0, z: 260 },
  office: { label: 'Office', x: 280, z: 260 },
  buoy: { label: 'Buoy', x: -280, z: 260 },
}

const shapeOf = ([id, { label, x, z }]: [string, (typeof DOCK)[string]]) => [
  id,
  { id, layerId: 'l_dock', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#3d6fb4', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
]
/** A connector from one shape to another with an arrow at its end; `factory` says what it is in a run. */
const joins = (id: string, from: string, to: string, label: string, factory?: { role: 'uses' }) => [
  id,
  { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label, style: { color: 'auto', width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 }, ...(factory ? { factory } : {}) },
]
/** A dock: the ferry and the lorry lead to the quay and the quay to the shed; the office uses the crane and nothing else joins the two; nothing joins the buoy. */
const dock = {
  format: 'superglass',
  version: 1,
  id: 'd_dock',
  name: 'The dock at low tide',
  settings: { background: '#10263f', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_dock', name: 'Dock', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_dock',
  views: [],
  nodes: Object.fromEntries(Object.entries(DOCK).map(shapeOf)),
  edges: Object.fromEntries([joins('cars', 'ferry', 'quay', 'cars'), joins('crates', 'lorry', 'quay', 'crates'), joins('parcels', 'quay', 'shed', 'parcels'), joins('lifts', 'office', 'crane', '', { role: 'uses' })]),
}

let blockOf: ViewerBuilt['blockOf']

test.beforeAll(async () => {
  test.setTimeout(300_000)
  ;({ blockOf } = await viewerWith(FOLDER, HANDLE))
})

/** The made-up page: a column as wide as the frame, with the block of the dock in this view and the script line. */
const pageOf = (view: '2d' | '3d'): string =>
  `<!doctype html><meta charset="utf-8"><title>The dock at low tide</title><body style="margin: 0"><p style="margin: 0">Two boats were late.</p><div style="width: 760px">${blockOf(dock, { view, height: 480 }).div}</div>${SCRIPT_LINE}`

const frameIn = (page: Page): Locator => page.locator(`div.${BLOCK_CLASS.written} iframe[${FRAME_ATTRIBUTE}]`)

/** The page of the dock in this view, open: what it asked for, what it may ask for, and what it complained of. */
async function opened(page: Page, view: '2d' | '3d'): Promise<{ stage: Frame; asked: () => string[]; may: string[]; said: string[] }> {
  const name = `dock-${view}.html`
  writeFileSync(join(FOLDER, name), pageOf(view))
  const base = pathToFileURL(`${FOLDER}/`).href
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  const said = heardOf(page)
  await page.goto(`${base}${name}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator(`div.${BLOCK_CLASS.written}`)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const stage = (await (await frameIn(page).elementHandle())!.contentFrame())!
  return { stage, asked: () => [...new Set(asked)].sort(), may: [`${base}${name}`, `${base}${VIEWER_FILE}`].sort(), said }
}

const handle = <K extends keyof Handle>(stage: Frame, name: K, ...told: Parameters<Handle[K]>): Promise<ReturnType<Handle[K]>> =>
  stage.evaluate(([asked, given]) => (window as unknown as Record<string, (...all: unknown[]) => never>)[asked](...given), [name, told] as const)

const dotsOf = async (stage: Frame): Promise<Dots> => (await handle(stage, '__dots'))!
/** How many frames the dots asked for, once that count stands still. */
const askedAtRest = async (stage: Frame): Promise<number> => (await rested(async () => [(await dotsOf(stage)).asked]))[0]

/** The mouse comes to rest on the middle of a shape, in a few moves, and the stage lights the shape. */
async function restOn(page: Page, stage: Frame, shape: string): Promise<void> {
  const frame = (await frameIn(page).boundingBox())!
  const box = (await handle(stage, '__boxOf', shape))!
  await page.mouse.move(frame.x + (box.left + box.right) / 2, frame.y + box.top + (box.bottom - box.top) * 0.3, { steps: 3 })
  await expect.poll(() => handle(stage, '__lit')).toBe(shape)
}

/** The mouse leaves every shape and the card, which takes the pointer: it goes to a lower corner of the frame, the one that the card does not stand in. */
async function moveOff(page: Page, card: Locator): Promise<void> {
  const frame = (await frameIn(page).boundingBox())!
  const stands = (await card.boundingBox())!
  const left = stands.x + stands.width / 2 > frame.x + frame.width / 2
  await page.mouse.move(left ? frame.x + 12 : frame.x + frame.width - 12, frame.y + frame.height - 12, { steps: 3 })
}

for (const [view, title] of [
  ['2d', 'in the flat view'],
  ['3d', 'in the 3D view'],
] as const)
  test(`${title} dots run along the three connectors of a shape while its card is up and go with the card; no frame is asked while no card is up; nothing but the page and the viewer file is asked for`, async ({ page }) => {
    const { stage, asked, may, said } = await opened(page, view)
    const card = stage.locator(CARD)

    // No card: the mesh is not visible and asks for no frame.
    const before = await askedAtRest(stage)
    expect((await dotsOf(stage)).visible).toBe(false)

    // The quay: two connectors come in and one goes out. Dots stand on all three and ask for frame after frame.
    await restOn(page, stage, 'quay')
    await expect(card).toContainText('Quay')
    await expect.poll(async () => (await dotsOf(stage)).visible).toBe(true)
    const up = await dotsOf(stage)
    expect([up.connectors, up.still, up.dots > 0, up.asked > before]).toEqual([3, false, true, true])
    await expect.poll(async () => (await dotsOf(stage)).asked).toBeGreaterThan(up.asked)

    // Off the shape and the card: the card goes after its second, and the dots with it.
    await moveOff(page, card)
    await expect(card).toHaveCount(0)
    await expect.poll(async () => (await dotsOf(stage)).visible).toBe(false)
    const after = await askedAtRest(stage)
    expect(after).toBeGreaterThan(before)

    expect(asked()).toEqual(may)
    expect(said).toEqual([])
  })

test('where less motion is asked one arrowhead stands still on each connector of the shape, and no frame is asked while its card is up', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { stage, said } = await opened(page, '2d')
  const card = stage.locator(CARD)
  const before = await askedAtRest(stage)

  await restOn(page, stage, 'quay')
  await expect(card).toContainText('Quay')
  await expect.poll(async () => (await dotsOf(stage)).visible).toBe(true)
  const whileUp = await askedAtRest(stage)
  const { connectors, dots, still } = await dotsOf(stage)
  expect([connectors, dots, still, whileUp]).toEqual([3, 3, true, before])

  await moveOff(page, card)
  await expect(card).toHaveCount(0)
  await expect.poll(async () => (await dotsOf(stage)).visible).toBe(false)
  expect([await askedAtRest(stage), said]).toEqual([before, []])
})

test('a shape that a use alone joins has its card and no mark on the drawing, and a shape that nothing joins has neither', async ({ page }) => {
  const { stage, said } = await opened(page, '2d')
  const card = stage.locator(CARD)
  const before = await askedAtRest(stage)

  // The crane: the office uses it, and a use carries nothing.
  await restOn(page, stage, 'crane')
  await expect(card).toContainText('Crane')
  await expect(card).toContainText('Office')
  const atTheCrane = await askedAtRest(stage)
  expect([(await dotsOf(stage)).visible, atTheCrane]).toEqual([false, before])

  // The buoy, once the mouse has left the card of the crane, which takes the pointer where it stands: the stage lights it, and no card comes however long the mouse rests.
  await moveOff(page, card)
  await expect(card).toHaveCount(0)
  await restOn(page, stage, 'buoy')
  await page.waitForTimeout(1200)
  expect([await handle(stage, '__lit'), await card.count(), (await dotsOf(stage)).visible, await askedAtRest(stage), said]).toEqual(['buoy', 0, false, before, []])
})
