import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'

// The card of a shape in a page of a person's own: a made-up page opened by its file address with the viewer's
// file beside it. A mouse that rests on a shape of the embedded diagram brings a card that says what the shape
// is; the card goes when the mouse moves off, at a turn of the wheel, at a press and at a key; a frame too small
// for a card has none. The page asks for its own file and the viewer's file and for nothing else. The build of
// this file is the build of `npm run build:viewer` with one thing more: the script of its frame ends with a
// handle that says where a shape stands in the frame, which shape the stage lights, what the function of the card
// answers for a shape, and when a card came and went.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-card')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`
const CARD = '[data-card="shape"]'

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { shapeInFrame } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/card/shapeInFrame'))}
import { cardSays } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/card/cardSays'))}
import { getDoc } from ${JSON.stringify(join(ROOT, 'src/store/docStore'))}
import { useUI } from ${JSON.stringify(join(ROOT, 'src/store/uiStore'))}
const seen = []
new MutationObserver(() => {
  const now = document.querySelector(${JSON.stringify(CARD)}) ? 'came' : 'gone'
  if (now !== (seen.at(-1) ?? 'gone')) seen.push(now)
}).observe(document.documentElement, { childList: true, subtree: true })
Object.assign(window, { __boxOf: shapeInFrame, __lit: () => useUI.getState().hoveredNodeId, __card: () => seen, __says: (id) => cardSays(getDoc(), id) })
`
interface Handle {
  __boxOf: (id: string) => { left: number; top: number; right: number; bottom: number } | null
  __lit: () => string | null
  __card: () => string[]
  /** What the function of the card answers for a shape of the drawing on the stage. */
  __says: (id: string) => { name: string; kind: string; sentence: string; state: string } | undefined
}

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object, options?: { view?: '2d' | '3d'; height?: number }) => { div: string }
/** The drawing in the frame: a bakehouse (see `beforeAll`). */
let bakehouse: object

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  const from = (file: string) => import(pathToFileURL(join(ROOT, file)).href)
  ;({ blockOf } = await from('src/embed/block/blockTestkit.ts'))
  // The diagram of the first page, a bakehouse of eight shapes on one layer, with three things more: its oven is
  // planned, its shop counter is a gateway of the Library, and its proofing room holds a diagram of two shapes.
  const doc = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
  const { n_oven, n_counter, n_proof, n_mix } = doc.nodes
  const within = (id: string, label: string, x: number) => ({ ...n_mix, id, label, position: { x, z: 0 } })
  doc.nodes = { ...doc.nodes, n_oven: { ...n_oven, state: 'planned' }, n_counter: { ...n_counter, concept: 'gateway' }, n_proof: { ...n_proof, explodesTo: 'g_proof' } }
  doc.diagrams = { g_proof: { id: 'g_proof', name: 'The proofing room at night', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: { n_tray: within('n_tray', 'Tray', 0), n_cloth: within('n_cloth', 'Cloth', 260) }, edges: {}, views: [] } }
  bakehouse = doc
})

/** The made-up page: a column as wide as the frame, with the block of the bakehouse in the flat view and the script line. */
const pageOf = (wide: number, tall: number): string =>
  `<!doctype html><meta charset="utf-8"><title>The bakehouse in week nine</title><body style="margin: 0"><p style="margin: 0">Loaves were counted at the door.</p><div style="width: ${wide}px">${blockOf(bakehouse, { view: '2d', height: tall }).div}</div>${SCRIPT_LINE}`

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

/** The mouse comes to a place on the upper part of a shape, in a few moves, and the stage lights the shape. */
async function pointAt(page: Page, stage: Frame, shape: string): Promise<{ x: number; y: number }> {
  const frame = (await frameIn(page).boundingBox())!
  const box = (await handle(stage, '__boxOf', shape))!
  const at = { x: frame.x + (box.left + box.right) / 2, y: frame.y + box.top + (box.bottom - box.top) * 0.3 }
  await page.mouse.move(at.x, at.y, { steps: 3 })
  await expect.poll(() => handle(stage, '__lit')).toBe(shape)
  return at
}

const linesOf = (card: Locator): Promise<string[]> => card.locator('> *').allTextContents()

test('a mouse at rest on a shape brings its card; the card goes when the mouse moves off, at the wheel, at a press and at a key; nothing but the page and the viewer file is asked for', async ({ page }) => {
  const { asked, may, said } = await opened(page, 'page-wide.html', pageOf(760, 480))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  const answered = async (shape: string): Promise<string[]> => {
    const { name, kind, sentence, state } = (await handle(stage, '__says', shape))!
    return [name, kind, sentence, state].filter((line) => line !== '')
  }

  // A plain shape that is planned: its name and its state. A shape of the Library: its kind and the sentence of its kind too.
  await pointAt(page, stage, 'n_oven')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Oven', 'State: planned'])
  await pointAt(page, stage, 'n_counter')
  await expect(card).toContainText('Shop counter')
  const counter = await answered('n_counter')
  expect([await linesOf(card), counter.length]).toEqual([counter, 3])
  // The card stands inside the frame and not on its shape, and no press meets it.
  const [placed, shape] = [(await card.boundingBox())!, (await handle(stage, '__boxOf', 'n_counter'))!]
  const frame = (await frameIn(page).boundingBox())!
  const apart = placed.x + placed.width <= frame.x + shape.left || placed.x >= frame.x + shape.right || placed.y + placed.height <= frame.y + shape.top || placed.y >= frame.y + shape.bottom
  expect([apart, await card.evaluate((el) => getComputedStyle(el).pointerEvents)]).toEqual([true, 'none'])

  // Off the shapes: the card goes.
  await page.mouse.move(frame.x + 20, frame.y + frame.height - 20, { steps: 3 })
  await expect(card).toHaveCount(0)

  // The proofing room: its card ends in a row for the diagram inside it, by name and count.
  await pointAt(page, stage, 'n_proof')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Proofing room', 'Diagram inside: The proofing room at night · 2 shapes'])

  // The wheel: the card goes, and comes again once the mouse has rested on the shape anew.
  await page.mouse.wheel(0, -120)
  await expect.poll(async () => (await handle(stage, '__card')).slice(0, 6)).toEqual(['came', 'gone', 'came', 'gone', 'came', 'gone'])
  await expect(card).toBeVisible()

  // A press: the card goes, and comes again when the mouse moves.
  const at = await pointAt(page, stage, 'n_proof')
  await page.mouse.down()
  await page.mouse.up()
  await expect(card).toHaveCount(0)
  await page.mouse.move(at.x + 2, at.y)
  await expect(card).toBeVisible()

  // A key: the card goes.
  await page.keyboard.press('Shift')
  await expect(card).toHaveCount(0)

  expect(asked()).toEqual(may)
  expect(said).toEqual([])
})

test('a frame too small for a card has none: the stage lights the shape under the mouse and no card comes', async ({ page }) => {
  const { said } = await opened(page, 'page-small.html', pageOf(320, 240))
  const stage = await shown(page)
  await pointAt(page, stage, 'n_oven')
  // Twice the wait of the card and more.
  await page.waitForTimeout(1200)
  expect([await handle(stage, '__lit'), await handle(stage, '__card'), await stage.locator(CARD).count()]).toEqual(['n_oven', [], 0])
  expect(said).toEqual([])
})
