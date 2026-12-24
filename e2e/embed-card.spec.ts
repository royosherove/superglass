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
// is, with the small map of what comes in and what goes out; a plain shape that nothing joins has none. The card
// goes when the mouse moves off, at a turn of the wheel, at a press, at a key and when the page scrolls the frame
// out of its window; the words that a person wrote about a shape stand in its card as plain text, six lines at the
// most; a frame too low for all of a card cuts it at a whole row; a frame too small for a card has
// none. The card stands clear of the bar of the reader and of the plate that says where the reader is. The page asks for its own file and the viewer's file and for nothing else. The build of
// this file is the build of `npm run build:viewer` with one thing more: the script of its frame ends with a
// handle that says where a shape stands in the frame, which shape the stage lights, what the function of the card
// answers for a shape, and when a card came and went.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-card')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`
const CARD = '[data-card="shape"]'
/** A name of four letters that are written from right to left, by their numbers. */
const RIGHT_TO_LEFT = String.fromCodePoint(0x5de, 0x5d7, 0x5e1, 0x5df)

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { shapeInFrame } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/card/shapeInFrame'))}
import { cardSays } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/card/cardSays'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { getDoc } from ${JSON.stringify(join(ROOT, 'src/store/docStore'))}
import { useUI } from ${JSON.stringify(join(ROOT, 'src/store/uiStore'))}
const seen = []
new MutationObserver(() => {
  const now = document.querySelector(${JSON.stringify(CARD)}) ? 'came' : 'gone'
  if (now !== (seen.at(-1) ?? 'gone')) seen.push(now)
}).observe(document.documentElement, { childList: true, subtree: true })
const marks = () => {
  const { camera, size, scene } = bridge.store.getState()
  const at = []
  scene.traverse((thing) => {
    if (thing.name !== 'node-badge') return
    const point = thing.getWorldPosition(thing.position.clone()).project(camera)
    at.push({ x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height })
  })
  return at
}
Object.assign(window, { __boxOf: shapeInFrame, __lit: () => useUI.getState().hoveredNodeId, __card: () => seen, __says: (id) => cardSays(getDoc(), id), __marks: marks, __open: () => getDoc().openDiagramId ?? null })
`
interface Handle {
  __boxOf: (id: string) => { left: number; top: number; right: number; bottom: number } | null
  __lit: () => string | null
  __card: () => string[]
  /** What the function of the card answers for a shape of the drawing on the stage. */
  __says: (id: string) => { name: string; kind: string; sentence: string; state: string; words: string } | undefined
  /** Where the marks of the shapes that hold a diagram are drawn in the frame. */
  __marks: () => Array<{ x: number; y: number }>
  /** The diagram inside a shape that is open, by its id; null at the top. */
  __open: () => string | null
}

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object, options?: { view?: '2d' | '3d'; height?: number }) => { div: string }
/** The drawing in the frame: a bakehouse (see `beforeAll`). */
let bakehouse: object
/** The diagram of the first page as it is: its oven holds a diagram of four shapes. */
let firstPage: object

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  const from = (file: string) => import(pathToFileURL(join(ROOT, file)).href)
  ;({ blockOf } = await from('src/embed/block/blockTestkit.ts'))
  // The diagram of the first page, a bakehouse of eight shapes on one layer, with these things more: its oven is
  // planned, its shop counter is a gateway of the Library, its proofing room holds a diagram of two shapes and
  // its mixing table one whose name is written from right to left; two connectors more, so that two lead to the
  // cooling rack and three leave it; and a bin that nothing joins.
  const doc = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
  firstPage = structuredClone(doc)
  const { n_oven, n_counter, n_proof, n_mix } = doc.nodes
  const within = (id: string, label: string, x: number) => ({ ...n_mix, id, label, position: { x, z: 0 } })
  const inner = (id: string, name: string, nodes: object) => ({ id, name, layers: doc.layers, groundLayerId: doc.groundLayerId, nodes, edges: {}, views: [] })
  const joins = (id: string, from: string, to: string, label: string) => ({ ...doc.edges.e_oven_rack, id, label, source: { ...doc.edges.e_oven_rack.source, nodeId: from }, target: { ...doc.edges.e_oven_rack.target, nodeId: to } })
  doc.nodes = {
    ...doc.nodes,
    n_oven: { ...n_oven, state: 'planned' },
    n_counter: { ...n_counter, concept: 'gateway' },
    n_proof: { ...n_proof, explodesTo: 'g_proof' },
    n_mix: { ...n_mix, explodesTo: 'g_store' },
    n_bin: { ...n_mix, id: 'n_bin', label: 'Bin', position: { x: -520, z: 140 } },
  }
  doc.edges = { ...doc.edges, e_proof_rack: joins('e_proof_rack', 'n_proof', 'n_rack', 'trays'), e_rack_cafe: joins('e_rack_cafe', 'n_rack', 'n_cafe', 'crumbs') }
  doc.diagrams = {
    ...doc.diagrams,
    g_proof: inner('g_proof', 'The proofing room at night', { n_tray: within('n_tray', 'Tray', 0), n_cloth: within('n_cloth', 'Cloth', 260) }),
    g_store: inner('g_store', RIGHT_TO_LEFT, { n_sack: within('n_sack', 'Sack', 0) }),
  }
  bakehouse = doc
})

/** The made-up page: a column as wide as the frame, with the block of a drawing in the flat view and the script line; `under` stands under the block. */
const pageOf = (wide: number, tall: number, drawing: object = bakehouse, under = ''): string =>
  `<!doctype html><meta charset="utf-8"><title>The bakehouse in week nine</title><body style="margin: 0"><p style="margin: 0">Loaves were counted at the door.</p><div style="width: ${wide}px">${blockOf(drawing, { view: '2d', height: tall }).div}</div>${under}${SCRIPT_LINE}`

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

/** The mouse leaves every shape and the card: it goes to a lower corner of the frame, the one that the card does not stand in. */
async function moveOff(page: Page, card: Locator): Promise<void> {
  const frame = (await frameIn(page).boundingBox())!
  const stands = (await card.boundingBox())!
  const left = stands.x + stands.width / 2 > frame.x + frame.width / 2
  await page.mouse.move(left ? frame.x + 20 : frame.x + frame.width - 20, frame.y + frame.height - 20, { steps: 3 })
}

/** A card stays for a second after the mouse has left its shape and takes the pointer where it stands, over another shape too: the mouse goes off it and the card goes. */
async function leavesTheCard(page: Page, card: Locator): Promise<void> {
  await moveOff(page, card)
  await expect(card).toHaveCount(0)
}

test('a mouse at rest on a shape brings its card; the card goes when the mouse moves off, at the wheel, at a press and at a key; nothing but the page and the viewer file is asked for', async ({ page }) => {
  const { asked, may, said } = await opened(page, 'page-wide.html', pageOf(760, 480))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  const answered = async (shape: string): Promise<string[]> => {
    const { name, kind, sentence, state } = (await handle(stage, '__says', shape))!
    return [name, kind, sentence, state].filter((line) => line !== '')
  }

  // A plain shape that is planned: its name, its state and its map. A shape of the Library: its kind and the sentence of its kind too.
  await pointAt(page, stage, 'n_oven')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Oven', 'State: planned', 'Comes in · 1', 'Proofing room', 'Goes out · 1', 'Cooling rack loaves', 'Diagram inside: Inside Oven · 4 shapes'])
  await leavesTheCard(page, card)
  await pointAt(page, stage, 'n_counter')
  await expect(card).toContainText('Shop counter')
  const counter = await answered('n_counter')
  expect([await linesOf(card), counter.length]).toEqual([[...counter, 'Comes in · 1', 'Cooling rack', 'Nothing goes out'], 3])
  // The card stands inside the frame and not on its shape, and takes the pointer.
  const [placed, shape] = [(await card.boundingBox())!, (await handle(stage, '__boxOf', 'n_counter'))!]
  const frame = (await frameIn(page).boundingBox())!
  const apart = placed.x + placed.width <= frame.x + shape.left || placed.x >= frame.x + shape.right || placed.y + placed.height <= frame.y + shape.top || placed.y >= frame.y + shape.bottom
  expect([apart, await card.evaluate((el) => getComputedStyle(el).pointerEvents)]).toEqual([true, 'auto'])

  // Off the shapes and the card: the card goes after its second.
  await leavesTheCard(page, card)

  // The proofing room: its card ends in a row for the diagram inside it, by name and count.
  await pointAt(page, stage, 'n_proof')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Proofing room', 'Comes in · 1', 'Mixing table dough', 'Goes out · 2', 'Oven', 'Cooling rack trays', 'Diagram inside: The proofing room at night · 2 shapes'])

  // The wheel: the card goes, and comes again once the mouse has rested on the shape anew.
  await page.mouse.wheel(0, -120)
  await expect.poll(async () => (await handle(stage, '__card')).slice(0, 6)).toEqual(['came', 'gone', 'came', 'gone', 'came', 'gone'])
  await expect(card).toBeVisible()

  // A press on a shape that holds no diagram: the card goes, and comes again when the mouse moves.
  await leavesTheCard(page, card)
  const at = await pointAt(page, stage, 'n_counter')
  await expect(card).toContainText('Shop counter')
  await page.mouse.down()
  await page.mouse.up()
  await expect(card).toHaveCount(0)
  await page.mouse.move(at.x + 2, at.y)
  await expect(card).toContainText('Shop counter')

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

test('the card shows the small map of a shape to the letter; a plain shape that nothing joins has no card; a name written from right to left keeps the count after it', async ({ page }) => {
  const { asked, may, said } = await opened(page, 'page-map.html', pageOf(760, 480))
  const stage = await shown(page)
  const card = stage.locator(CARD)

  // Two lead to the cooling rack and three leave it: each a row with its name and what the connector says, in the order in which a person reads the drawing.
  await pointAt(page, stage, 'n_rack')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Cooling rack', 'Comes in · 2', 'Proofing room trays', 'Oven loaves', 'Goes out · 3', 'Corner cafes crumbs', 'Shop counter', 'Delivery van'])
  // Each neighbour has a small box in its own colour, drawn here: the card holds no picture.
  const boxes = card.locator('[data-tile] > span:first-child')
  expect(await boxes.evaluateAll((all) => all.map((box) => [getComputedStyle(box).backgroundColor, box.getBoundingClientRect().width]))).toEqual([
    ['rgb(31, 200, 184)', 10],
    ['rgb(226, 103, 74)', 10],
    ['rgb(47, 197, 94)', 10],
    ['rgb(111, 207, 151)', 10],
    ['rgb(47, 197, 94)', 10],
  ])
  expect(await card.locator('img, svg, canvas, a, button').count()).toBe(0)

  // The bin: the stage lights it, and no card comes however long the mouse rests.
  const came = (await handle(stage, '__card')).length
  await pointAt(page, stage, 'n_bin')
  await page.waitForTimeout(1200)
  expect([await handle(stage, '__lit'), (await handle(stage, '__card')).length - came, await card.count()]).toEqual(['n_bin', 1, 0])

  // The mixing table holds a diagram whose name is written from right to left: the name stands after the words of the row and the count after the name.
  await pointAt(page, stage, 'n_mix')
  await expect(card).toBeVisible()
  const inside = card.locator('> *').last()
  expect(await inside.textContent()).toBe(`Diagram inside: ${RIGHT_TO_LEFT} · 1 shape`)
  const [row, name, count] = await inside.evaluate((el) => [el, ...el.querySelectorAll('bdi')].map((part) => part.getBoundingClientRect().toJSON() as { left: number; right: number }))
  expect([row.left < name.left, name.right <= count.left, count.right <= row.right]).toEqual([true, true, true])

  expect(asked()).toEqual(may)
  expect(said).toEqual([])
})

test('a side with more neighbours than the map lists says how many more there are', async ({ page }) => {
  // The flour store leads to six shapes more, seven in all: three have a row, and one row stands for the other four.
  const { edges } = bakehouse as { edges: Record<string, { source: object; target: object }> }
  const to = (id: string) => [`e_flour_${id}`, { ...edges.e_flour_mix, id: `e_flour_${id}`, target: { ...edges.e_flour_mix.target, nodeId: id } }]
  const many = { ...bakehouse, edges: { ...edges, ...Object.fromEntries(['n_proof', 'n_oven', 'n_rack', 'n_counter', 'n_van', 'n_cafe'].map(to)) } }
  const { said } = await opened(page, 'page-many.html', pageOf(760, 480, many))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  await pointAt(page, stage, 'n_flour')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Flour store', 'Nothing comes in', 'Goes out · 7', 'Mixing table', 'Proofing room', 'Oven', 'and 4 more'])
  expect(said).toEqual([])
})

test('a frame too low for all of a card cuts it at a whole row, and the last row says that more is there', async ({ page }) => {
  // The cooling rack with a state and a name of eighty letters: more rows than a frame of 300 has room for.
  const { nodes } = bakehouse as { nodes: Record<string, object> }
  const long = { ...bakehouse, nodes: { ...nodes, n_rack: { ...nodes.n_rack, state: 'planned', label: 'Cooling rack by the east window '.repeat(3).slice(0, 80) } } }
  const { said } = await opened(page, 'page-low.html', pageOf(500, 300, long))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  await pointAt(page, stage, 'n_rack')
  await expect(card).toBeVisible()
  const rows = await linesOf(card)
  expect([rows.at(-1), rows.length < 10, rows[0].length > 70]).toEqual(['… and more', true, true])
  // No row is drawn in part: each ends above the lower edge of the card, and the card ends above that of the frame.
  const { ends, edge } = await card.evaluate((el) => ({ ends: [...el.children].map((row) => row.getBoundingClientRect().bottom), edge: el.getBoundingClientRect().bottom }))
  expect([ends.every((end) => end <= edge - 8), edge <= 300 - 8]).toEqual([true, true])
  expect(said).toEqual([])
})

/** The address of a made-up page, in parts. */
const CRUST_NOTES = ['https:', '', 'crusts.example', 'notes'].join('/')
const paragraph = (text: string): object => ({ block: 'text', runs: [{ text }] })
/** Letters as wide as letters come, more of them than a card says. */
const WIDE_WORDS = [paragraph('W'.repeat(400))]

/** A copy of the bakehouse in which these shapes show words of a person, as a file holds them: an explanation of the drawing for each, which the shape names; `more` turns other things of a shape. */
function withWords(words: Record<string, object[]>, more: Record<string, object> = {}): object {
  const { nodes } = bakehouse as { nodes: Record<string, object> }
  const named = Object.keys(words).map((shape) => ({ shape, id: `x_${shape}` }))
  return {
    ...bakehouse,
    explanations: Object.fromEntries(named.map(({ shape, id }) => [id, { id, blocks: words[shape] }])),
    nodes: { ...nodes, ...Object.fromEntries(named.map(({ shape, id }) => [shape, { ...nodes[shape], ...more[shape], explainedBy: id }])) },
  }
}

test('the card says the words that a person wrote about a shape in a row after its state: a link reads as its words and nothing can be pressed; a shape with words alone has a card', async ({ page }) => {
  const drawing = withWords({
    n_oven: [
      paragraph('Lit at four each morning.'),
      { block: 'text', runs: [{ text: 'Crusts are judged by ' }, { text: 'the crust notes', link: CRUST_NOTES }, { text: '.' }] },
      { block: 'list', ordered: false, items: [[{ text: 'rye first' }], [{ text: 'then wheat' }]] },
      { block: 'picture', alt: 'the oven door' },
    ],
    n_bin: [paragraph('Emptied on Thursdays.')],
  })
  const { asked, may, said } = await opened(page, 'page-words.html', pageOf(760, 480, drawing))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  await pointAt(page, stage, 'n_oven')
  await expect(card).toBeVisible()
  const { words } = (await handle(stage, '__says', 'n_oven'))!
  expect(words).toBe('Lit at four each morning. Crusts are judged by the crust notes. rye first then wheat (picture: the oven door)')
  expect(await linesOf(card)).toEqual(['Oven', 'State: planned', words, 'Comes in · 1', 'Proofing room', 'Goes out · 1', 'Cooling rack loaves', 'Diagram inside: Inside Oven · 4 shapes'])
  // Nothing in the frame is a link, nothing in the card is drawn from a file or can be pressed, and the address stands nowhere in the frame.
  const address = await stage.evaluate((part) => document.documentElement.outerHTML.includes(part), 'crusts.example')
  expect([await stage.locator('a').count(), await card.locator('img, svg, canvas, button, input, [href], [src], [title], [tabindex]').count(), address]).toEqual([0, 0, false])

  // The bin, which nothing joins: its words alone bring a card.
  await leavesTheCard(page, card)
  await pointAt(page, stage, 'n_bin')
  await expect(card).toBeVisible()
  expect(await linesOf(card)).toEqual(['Bin', 'Emptied on Thursdays.'])

  expect(asked()).toEqual(may)
  expect(said).toEqual([])
})

/** The row of a card that says these words: how many there are, and how tall the words are and would be uncut, in lines of the card. */
const wordsRows = (card: Locator, words: string): Promise<Array<{ lines: number; uncut: number }>> =>
  card.locator('> *').evaluateAll(
    (rows, text) =>
      rows
        .filter((row) => row.textContent === text)
        .map((row) => {
          const { paddingTop, lineHeight } = getComputedStyle(row)
          return { lines: (row.clientHeight - parseFloat(paddingTop)) / parseFloat(lineHeight), uncut: (row.scrollHeight - parseFloat(paddingTop)) / parseFloat(lineHeight) }
        }),
    words,
  )

test('long words of a person take six lines of the card at the most, and no line is cut through', async ({ page }) => {
  const { said } = await opened(page, 'page-words-wide.html', pageOf(760, 480, withWords({ n_oven: WIDE_WORDS })))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  await pointAt(page, stage, 'n_oven')
  await expect(card).toBeVisible()
  const { words } = (await handle(stage, '__says', 'n_oven'))!
  const [row, ...others] = await wordsRows(card, words)
  // 160 letters of the widest would take more lines than six: six whole lines of 19 px are drawn.
  expect([words.length, others.length, row.lines, row.uncut > 6]).toEqual([160, 0, 6, true])
  expect((await linesOf(card)).at(-1)).toBe('Diagram inside: Inside Oven · 4 shapes')
  expect(said).toEqual([])
})

test('in a frame too low for long words under a long name the card is cut at a whole row: the row of the words is drawn whole or not at all', async ({ page }) => {
  const low = withWords({ n_rack: WIDE_WORDS }, { n_rack: { state: 'planned', label: 'Rack that the night shift fills '.repeat(3).slice(0, 80) } })
  const { said } = await opened(page, 'page-words-low.html', pageOf(500, 300, low))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  await pointAt(page, stage, 'n_rack')
  await expect(card).toBeVisible()
  const { words } = (await handle(stage, '__says', 'n_rack'))!
  const rows = await linesOf(card)
  expect([rows.at(-1), rows[0].length > 70, words.length]).toEqual(['… and more', true, 160])
  const { ends, edge } = await card.evaluate((el) => ({ ends: [...el.children].map((row) => row.getBoundingClientRect().bottom), edge: el.getBoundingClientRect().bottom }))
  expect([ends.every((end) => end <= edge - 8), edge <= 300 - 8]).toEqual([true, true])
  expect((await wordsRows(card, words)).filter(({ lines }) => lines !== 6)).toEqual([])
  expect(said).toEqual([])
})

test('the card goes when the page scrolls the frame out of its window under a mouse at rest, and comes again when the mouse moves', async ({ page }) => {
  const { said } = await opened(page, 'page-tall.html', pageOf(760, 480, bakehouse, '<p style="margin: 0; height: 1200px">The racks are scrubbed on Fridays.</p>'))
  const stage = await shown(page)
  const card = stage.locator(CARD)
  const at = await pointAt(page, stage, 'n_rack')
  await expect(card).toBeVisible()
  // The page moves under the mouse, which does not move: an upper part of the frame leaves the window.
  await page.evaluate(() => window.scrollBy(0, 150))
  await expect(card).toHaveCount(0)
  await page.waitForTimeout(1200)
  expect([await card.count(), await page.evaluate(() => window.scrollY)]).toEqual([0, 150])
  // The mouse moves on to the cooling rack where it now stands.
  await page.mouse.move(at.x, at.y - 150, { steps: 3 })
  await expect(card).toBeVisible()
  expect(said).toEqual([])
})

/** True where two boxes of the page share no point. */
const clearOf = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

/** Goes into the oven of the first page by a press on its mark, the one mark of that drawing. */
async function intoTheOven(page: Page, stage: Frame): Promise<void> {
  const frame = (await frameIn(page).boundingBox())!
  await expect.poll(async () => (await handle(stage, '__marks')).length).toBe(1)
  const [mark] = await handle(stage, '__marks')
  await page.mouse.click(frame.x + mark.x, frame.y + mark.y)
  await expect.poll(() => handle(stage, '__open')).toBe('g_oven')
}

test('the plate of a reader inside a shape with a name of thirty letters shares no pixel with the bar in frames of 400 to 960 px, and stands at the upper left of a frame of 1280 px', async ({ page }) => {
  const name = 'Great oven beside the far wall'
  const { nodes } = firstPage as { nodes: Record<string, object> }
  const named = { ...firstPage, nodes: { ...nodes, n_oven: { ...nodes.n_oven, label: name } } }
  await page.setViewportSize({ width: 1400, height: 700 })
  const stood: Record<number, unknown> = {}
  for (const wide of [400, 600, 700, 960, 1280]) {
    await opened(page, `page-plate-${wide}.html`, pageOf(wide, 480, named))
    const stage = await shown(page)
    await intoTheOven(page, stage)
    const plate = stage.locator('[role="group"]')
    await expect(plate).toHaveAttribute('aria-label', `Inside ${name}`)
    const [frame, barAt, plateAt] = [(await frameIn(page).boundingBox())!, (await stage.locator('[role="toolbar"]').boundingBox())!, (await plate.boundingBox())!]
    stood[wide] = { clear: clearOf(barAt, plateAt), underTheBar: plateAt.y >= barAt.y + barAt.height, inTheFrame: plateAt.x + plateAt.width <= frame.x + wide - 8, left: plateAt.x - frame.x, top: plateAt.y - frame.y }
  }
  expect([name.length, stood]).toEqual([
    30,
    {
      400: { clear: true, underTheBar: true, inTheFrame: true, left: 8, top: 56 },
      600: { clear: true, underTheBar: true, inTheFrame: true, left: 8, top: 56 },
      700: { clear: true, underTheBar: false, inTheFrame: true, left: 8, top: 8 },
      960: { clear: true, underTheBar: false, inTheFrame: true, left: 8, top: 8 },
      1280: { clear: true, underTheBar: false, inTheFrame: true, left: 8, top: 8 },
    },
  ])
  // In the widest frame the plate is as wide as before: twenty letters of its text, 280 px.
  expect((await page.frames().at(-1)!.locator('[role="group"]').boundingBox())!.width).toBe(280)
})

for (const [wide, plateIsUnderTheBar] of [
  [760, false],
  [500, true],
] as const) {
  test(`in a frame of ${wide} px the card of a shape inside the oven stands clear of the bar, of the plate that says where the reader is, and of its shape`, async ({ page }) => {
    const { said } = await opened(page, `page-inside-${wide}.html`, pageOf(wide, 480, firstPage))
    const stage = await shown(page)
    const frame = (await frameIn(page).boundingBox())!
    await intoTheOven(page, stage)
    const [bar, plate, card] = [stage.locator('[role="toolbar"]'), stage.locator('[role="group"]'), stage.locator(CARD)]
    await expect(plate).toContainText('Inside Oven')
    // The plate stands beside the bar where the frame has room for both, and under it where it has not.
    const [barAt, plateAt] = [(await bar.boundingBox())!, (await plate.boundingBox())!]
    expect([clearOf(barAt, plateAt), plateAt.y >= barAt.y + barAt.height]).toEqual([true, plateIsUnderTheBar])

    // Every shape inside the oven in turn: its card stands clear of the bar, of the plate and of the shape.
    for (const shape of ['n_burner', 'n_steam', 'n_stone', 'n_door']) {
      await page.mouse.move(frame.x + 4, frame.y + frame.height - 4)
      await expect(card).toHaveCount(0)
      await pointAt(page, stage, shape)
      await expect(card).toBeVisible()
      const [cardAt, box] = [(await card.boundingBox())!, (await handle(stage, '__boxOf', shape))!]
      const shapeAt = { x: frame.x + box.left, y: frame.y + box.top, width: box.right - box.left, height: box.bottom - box.top }
      expect([shape, clearOf(cardAt, barAt), clearOf(cardAt, plateAt), clearOf(cardAt, shapeAt)]).toEqual([shape, true, true, true])
    }
    await page.screenshot({ path: join(FOLDER, `inside-${wide}.png`) })
    expect(said).toEqual([])
  })
}
