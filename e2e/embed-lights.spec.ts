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

// The neighbour that the small map of a card points at, in a page of a person's own: a made-up page opened by
// its file address with the viewer's file beside it. The card of a shape stays while the mouse goes from the
// shape onto it; a mouse on the row of a neighbour marks that neighbour on the drawing, a band round it and its
// connectors lit, in the flat view and in 3D, and the row wears the colours of what is selected. The mark goes
// when the mouse leaves the map and when the card goes; a press on the card takes the card away and moves
// nothing. The view never moves. The build of this file is the build of `npm run build:viewer` with one thing
// more: the script of its frame ends with a handle that says where a shape stands in the frame, which shape the
// stage lights, what of the mark stands on the stage, and how many pictures the stage has drawn.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const FOLDER = join(ROOT, 'test-results', 'embed-lights')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`
const CARD = '[data-card="shape"]'

const HANDLE = `import { addAfterEffect } from '@react-three/fiber'
import { shapeInFrame } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/card/shapeInFrame'))}
import { peekedNow } from ${JSON.stringify(join(ROOT, 'src/peek/peeked'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { PEEK_BAND_NAME, PEEK_LINE_NAME } from ${JSON.stringify(join(ROOT, 'src/scene/peekMark/PeekMark'))}
import { useUI } from ${JSON.stringify(join(ROOT, 'src/store/uiStore'))}
let pictures = 0
addAfterEffect(() => void (pictures += 1))
const mark = () => {
  const stands = { bands: 0, lines: 0 }
  bridge.store.getState().scene.traverse((thing) => {
    if (thing.name === PEEK_BAND_NAME) stands.bands += 1
    if (thing.name === PEEK_LINE_NAME) stands.lines += 1
  })
  return { ...stands, said: peekedNow()?.shape ?? null }
}
Object.assign(window, { __boxOf: shapeInFrame, __lit: () => useUI.getState().hoveredNodeId, __mark: mark, __pictures: () => pictures })
`
/** What of the mark stands on the stage, and which neighbour the page says is marked. */
interface Mark {
  bands: number
  lines: number
  said: string | null
}
type Box = { left: number; top: number; right: number; bottom: number }
interface Handle {
  __boxOf: (id: string) => Box | null
  __lit: () => string | null
  __mark: () => Mark
  __pictures: () => number
}
const NO_MARK: Mark = { bands: 0, lines: 0, said: null }

/** Where each shape of the made-up cider yard stands in its drawing. */
const YARD: Record<string, { label: string; x: number; z: number }> = {
  orchard: { label: 'Orchard', x: -280, z: -110 },
  spring: { label: 'Spring', x: -280, z: 110 },
  press: { label: 'Press', x: 0, z: 0 },
  barrels: { label: 'Barrels', x: 280, z: 0 },
}

const shapeOf = ([id, { label, x, z }]: [string, (typeof YARD)[string]]) => [
  id,
  { id, layerId: 'l_yard', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#8a5a2b', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
]
const joins = (id: string, from: string, to: string, label: string) => [
  id,
  { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label, style: { color: 'auto', width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 } },
]
/** A cider yard: the orchard and the spring lead to the press, and the press to the barrels. */
const yard = {
  format: 'superglass',
  version: 1,
  id: 'd_yard',
  name: 'The cider yard in October',
  settings: { background: '#1c2a1e', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_yard', name: 'Yard', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_yard',
  views: [],
  nodes: Object.fromEntries(Object.entries(YARD).map(shapeOf)),
  edges: Object.fromEntries([joins('apples', 'orchard', 'press', 'apples'), joins('water', 'spring', 'press', 'water'), joins('cider', 'press', 'barrels', 'cider')]),
}

let blockOf: ViewerBuilt['blockOf']

test.beforeAll(async () => {
  test.setTimeout(300_000)
  ;({ blockOf } = await viewerWith(FOLDER, HANDLE))
})

/** The made-up page: a column as wide as the frame, with the block of the yard in this view and the script line. */
const pageOf = (view: '2d' | '3d'): string =>
  `<!doctype html><meta charset="utf-8"><title>The cider yard in October</title><body style="margin: 0"><p style="margin: 0">The first frost came late.</p><div style="width: 760px">${blockOf(yard, { view, height: 480 }).div}</div>${SCRIPT_LINE}`

const frameIn = (page: Page): Locator => page.locator(`div.${BLOCK_CLASS.written} iframe[${FRAME_ATTRIBUTE}]`)

/** The page of the yard in this view, open: what it asked for, what it may ask for, and what it complained of. */
async function opened(page: Page, view: '2d' | '3d'): Promise<{ stage: Frame; asked: () => string[]; may: string[]; said: string[] }> {
  const name = `yard-${view}.html`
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

/** The mouse comes to rest on a shape, in a few moves, and its card comes. */
async function cardOf(page: Page, stage: Frame, shape: string): Promise<Locator> {
  const frame = (await frameIn(page).boundingBox())!
  const box = (await handle(stage, '__boxOf', shape))!
  await page.mouse.move(frame.x + (box.left + box.right) / 2, frame.y + box.top + (box.bottom - box.top) * 0.3, { steps: 3 })
  await expect.poll(() => handle(stage, '__lit')).toBe(shape)
  const card = stage.locator(CARD)
  await expect(card).toContainText(YARD[shape].label)
  return card
}

/** The mouse goes to a place of an element of the frame, in a few moves: `across` of its width from its left edge. */
async function mouseOnto(page: Page, at: Locator, across = 0.5): Promise<void> {
  const box = (await at.boundingBox())!
  await page.mouse.move(box.x + box.width * across, box.y + box.height / 2, { steps: 6 })
}

/** The row of a neighbour in the small map of a card, by its name. */
const rowOf = (card: Locator, name: string): Locator => card.locator('[data-tile]', { hasText: name })
const groundOf = (row: Locator): Promise<string> => row.evaluate((element) => getComputedStyle(element).backgroundColor)

/** The mouse leaves every shape and the card: it goes to a lower corner of the frame, the one that the card does not stand in. */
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
  test(`${title} the card stays under the mouse, the row of a neighbour marks that neighbour on the drawing, and the mark goes with the hand and with the card; the view stays and nothing but the page and the viewer file is asked for`, async ({ page }) => {
    const { stage, asked, may, said } = await opened(page, view)
    const stood = await handle(stage, '__boxOf', 'spring')
    expect(await handle(stage, '__mark')).toEqual(NO_MARK)

    // From the shape onto its card: the card is still there well after the second for which it stays.
    const card = await cardOf(page, stage, 'press')
    await mouseOnto(page, card.locator('span').first(), 0.2)
    await page.waitForTimeout(1500)
    await expect(card).toContainText('Press')
    expect(await handle(stage, '__mark')).toEqual(NO_MARK)

    // Onto the row of the spring: a band round the spring and the one connector that joins the two, and the row says so.
    const row = rowOf(card, 'Spring')
    const plain = await groundOf(row)
    await mouseOnto(page, row, 0.2)
    await mouseOnto(page, row, 0.5)
    await expect.poll(() => handle(stage, '__mark')).toEqual({ bands: 1, lines: 1, said: 'spring' })
    expect(await groundOf(row)).not.toBe(plain)

    // Onto the next row: the mark is the orchard's.
    await mouseOnto(page, rowOf(card, 'Orchard'), 0.5)
    await expect.poll(() => handle(stage, '__mark')).toEqual({ bands: 1, lines: 1, said: 'orchard' })
    expect(await groundOf(row)).toBe(plain)

    // Onto the name of the card, off the map: the mark goes and the card stays.
    await mouseOnto(page, card.locator('span').first(), 0.2)
    await expect.poll(() => handle(stage, '__mark')).toEqual(NO_MARK)
    await expect(card).toContainText('Press')

    // Back on a row, then off the card: the card goes within its second, and the mark with it.
    await mouseOnto(page, row, 0.3)
    await mouseOnto(page, row, 0.6)
    await expect.poll(() => handle(stage, '__mark')).toMatchObject({ bands: 1, said: 'spring' })
    await moveOff(page, card)
    expect(await handle(stage, '__lit')).toBeNull()
    await expect(card).toHaveCount(0)
    await expect.poll(() => handle(stage, '__mark')).toEqual(NO_MARK)

    // A press on the card takes the card away and reaches nothing of the drawing: the view stands where it stood.
    const again = await cardOf(page, stage, 'press')
    await mouseOnto(page, rowOf(again, 'Barrels'), 0.4)
    await page.mouse.down()
    await page.mouse.up()
    await expect(again).toHaveCount(0)
    expect(await handle(stage, '__mark')).toEqual(NO_MARK)
    expect(await handle(stage, '__boxOf', 'spring')).toEqual(stood)

    expect(asked()).toEqual(may)
    expect(said).toEqual([])
  })

test('where less motion is asked a band that stands asks the stage for no picture after its coming', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { stage, said } = await opened(page, '2d')
  const card = await cardOf(page, stage, 'press')
  const row = rowOf(card, 'Barrels')
  await mouseOnto(page, row, 0.2)
  await mouseOnto(page, row, 0.5)
  await expect.poll(() => handle(stage, '__mark')).toEqual({ bands: 1, lines: 1, said: 'barrels' })
  const [drawn] = await rested(async () => [await handle(stage, '__pictures')])
  await page.waitForTimeout(700)
  expect([await handle(stage, '__pictures'), (await handle(stage, '__mark')).said, said]).toEqual([drawn, 'barrels', []])
})
