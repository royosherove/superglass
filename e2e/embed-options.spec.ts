import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { heardOf, ROOT, viewerWith } from './embedKit.ts'
import type { ViewerBuilt } from './embedKit.ts'

// The options of a block in a page of a person's own: a made-up page opened by its file address with the
// viewer's file beside it. A block that asks a height stands that tall from the first measure, so nothing under
// it moves when its diagram comes; a block that asks a view opens in it; a block whose diagram cannot be shown
// says why in a frame as tall as that of a block that asks no height, and is that tall from then on, so a page
// of many such blocks comes to rest. The build of this file is the build of
// `npm run build:viewer` with one thing more: the script of its frame ends with a handle that says which camera
// the stage draws through, the lens of the 3D view or the flat one.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const FOLDER = join(ROOT, 'test-results', 'embed-options')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`

const HANDLE = `import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
const drawn = (name) => {
  let count = 0
  bridge.store.getState().scene.traverseVisible((object) => { if (object.name === name) count += 1 })
  return count
}
const names = () => (bridge.store.getState().scene.getObjectByName('shape-names')?.children ?? []).filter((plate) => plate.visible && plate.userData.shown === 1).map(({ name, userData: { box } }) => ({ name: name.slice('name:'.length), box })).sort((a, b) => a.name.localeCompare(b.name))
Object.assign(window, { __camera: () => bridge.store.getState().camera.type, __drawn: drawn, __names: names })
`

/** The cameras of the two views, by the names that the stage gives them. */
const [THROUGH_A_LENS, FLAT] = ['PerspectiveCamera', 'OrthographicCamera']

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: ViewerBuilt['blockOf']
let diagram: ViewerBuilt['diagram']
let sentences: { 'no JSON': string }

test.beforeAll(async () => {
  test.setTimeout(300_000)
  ;({ blockOf, diagram } = await viewerWith(FOLDER, HANDLE))
  ;({ SENTENCES: sentences } = await import(pathToFileURL(join(ROOT, 'src/embed/loader/viewerSentences.ts')).href))
})

/** A text of the page that is taller than the window: what stands under it is out of sight until the page is scrolled. */
const FAR = '<p style="height: 2400px; margin: 0">The ferry log of the north pier, kept by the harbour office.</p>'
const below = (id: string): string => `<p id="${id}" style="margin: 0">Crossings were counted at the gate.</p>`

/** The made-up page: these parts in its body, far apart, with the script line last. */
const pageOf = (...parts: string[]): string => `<!doctype html><meta charset="utf-8"><title>The ferry in week twelve</title><body style="margin: 0">${parts.map((part) => `${FAR}${part}`).join('')}${FAR}${SCRIPT_LINE}`

async function opened(page: Page, text: string): Promise<string[]> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(join(FOLDER, name), text)
  const said = heardOf(page)
  await page.goto(`${pathToFileURL(`${FOLDER}/`).href}${name}`, { waitUntil: 'domcontentloaded' })
  return said
}

const blocks = (page: Page): Locator => page.locator(`div.${BLOCK_CLASS.written}`)
const frameIn = (block: Locator): Locator => block.locator(`iframe[${FRAME_ATTRIBUTE}]`)
const stageOf = async (block: Locator): Promise<Frame> => (await (await frameIn(block).elementHandle())!.contentFrame())!
const cameraOf = (stage: Frame): Promise<string> => stage.evaluate(() => (window as unknown as { __camera: () => string }).__camera())
const inUse = (stage: Frame, name: 'flat' | 'space'): Promise<string | null> => stage.locator(`[data-control="${name}"]`).getAttribute('aria-pressed')

/** How tall a block stands and how wide, and how far under the head of the page the text under it begins, in pixels. */
const measured = (block: Locator, under: string): Promise<{ tall: number; wide: number; under: number }> =>
  block.evaluate((box, id) => {
    const { height, width } = box.getBoundingClientRect()
    return { tall: height, wide: width, under: document.getElementById(id)!.getBoundingClientRect().top + window.scrollY }
  }, under)

/** From here on the page keeps, at every picture that it draws, where the text under a block begins. */
const watchUnder = (page: Page, under: string): Promise<void> =>
  page.evaluate((id) => {
    const kept = new Set<number>()
    Object.assign(window, { __under: kept })
    const look = (): void => {
      kept.add(document.getElementById(id)!.getBoundingClientRect().top + window.scrollY)
      requestAnimationFrame(look)
    }
    look()
  }, under)
const watchedUnder = (page: Page): Promise<number[]> => page.evaluate(() => [...(window as unknown as { __under: Set<number> }).__under])

/** The block comes into sight and shows its diagram. */
async function shown(block: Locator): Promise<Frame> {
  await block.scrollIntoViewIfNeeded()
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  return stageOf(block)
}

test('a block that asks a height and 3D stands that tall before its frame is laid and when it shows, nothing under it moves, and it opens in 3D; a block that asks nothing is five eighths as tall as it is wide', async ({ page }) => {
  const errors = await opened(page, pageOf(`${blockOf(diagram, { height: 300, view: '3d' }).div}${below('under-the-first')}`, `${blockOf({ ...diagram, name: 'The south pier' }).div}${below('under-the-second')}`))
  const [first, second] = [blocks(page).nth(0), blocks(page).nth(1)]
  // Both blocks are out of sight: they wait, and no frame is laid yet.
  await expect(first).toHaveAttribute(STATE_ATTRIBUTE, 'waiting')
  await expect(second).toHaveAttribute(STATE_ATTRIBUTE, 'waiting')
  expect(await page.locator(`iframe[${FRAME_ATTRIBUTE}]`).count()).toBe(0)
  const waiting = { first: await measured(first, 'under-the-first'), second: await measured(second, 'under-the-second') }
  expect([waiting.first.tall, waiting.second.tall, waiting.second.wide]).toEqual([300, 625, 1000])

  await watchUnder(page, 'under-the-first')
  const stage = await shown(first)
  expect(await measured(first, 'under-the-first')).toEqual(waiting.first)
  // At every picture from the wait to the diagram the text under the block began at the one place.
  expect(await watchedUnder(page)).toEqual([waiting.first.under])
  expect([await cameraOf(stage), await inUse(stage, 'space'), await inUse(stage, 'flat')]).toEqual([THROUGH_A_LENS, 'true', 'false'])

  const plain = await shown(second)
  expect(await measured(second, 'under-the-second')).toEqual(waiting.second)
  expect([await cameraOf(plain), await inUse(plain, 'flat')]).toEqual([FLAT, 'true'])
  expect(errors).toEqual([])
})

test('a block that asks the flat view of a drawing whose start view is in 3D opens flat; the same drawing in a block that asks nothing opens in 3D', async ({ page }) => {
  const fromTheMast = { id: 'v_mast', name: 'From the mast', start: true, pose: { position: [700, 800, 1100], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }
  const startsIn3D = { ...diagram, name: 'The quay from the mast', views: [fromTheMast] }
  const errors = await opened(page, pageOf(blockOf(startsIn3D, { view: '2d' }).div, blockOf(startsIn3D).div))
  const asked = await shown(blocks(page).nth(0))
  expect([await cameraOf(asked), await inUse(asked, 'flat'), await inUse(asked, 'space')]).toEqual([FLAT, 'true', 'false'])
  const plain = await shown(blocks(page).nth(1))
  expect([await cameraOf(plain), await inUse(plain, 'space')]).toEqual([THROUGH_A_LENS, 'true'])
  expect(errors).toEqual([])
})

test('a block with its names off shows the sheets of the layers in 3D and no name beside one; the same drawing in a block that asks nothing has them', async ({ page }) => {
  const errors = await opened(page, pageOf(blockOf(diagram, { view: '3d', names: 'off' }).div, blockOf(diagram, { view: '3d' }).div))
  const drawnIn = (stage: Frame, name: string): Promise<number> => stage.evaluate((of) => (window as unknown as { __drawn: (of: string) => number }).__drawn(of), name)
  const bare = await shown(blocks(page).nth(0))
  await expect.poll(() => drawnIn(bare, 'layer-sheet')).toBeGreaterThan(0)
  expect(await drawnIn(bare, 'sheet-tab')).toBe(0)
  const named = await shown(blocks(page).nth(1))
  await expect.poll(() => drawnIn(named, 'sheet-tab')).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

interface NameSeen {
  name: string
  box: { x: number; y: number; width: number; height: number }
}
/** The names that a stage shows in letters of their own size, once they stand. */
async function namesIn(stage: Frame): Promise<NameSeen[]> {
  const read = (): Promise<NameSeen[]> => stage.evaluate(() => (window as unknown as { __names: () => NameSeen[] }).__names())
  let [before, now] = ['', '']
  await expect
    .poll(async () => ([before, now] = [now, JSON.stringify(await read())]) && now !== '[]' && before === now, { intervals: [600] })
    .toBe(true)
  return JSON.parse(now)
}
const barIn = (stage: Frame): Promise<NameSeen['box'] & { drawn: string }> =>
  stage.getByRole('toolbar').evaluate((bar) => {
    const { x, y, width, height } = bar.getBoundingClientRect()
    return { x, y, width, height, drawn: getComputedStyle(bar).opacity }
  })
const under = (names: readonly NameSeen[], bar: NameSeen['box']): string[] => names.filter(({ box }) => box.x < bar.x + bar.width && bar.x < box.x + box.width && box.y < bar.y + bar.height && bar.y < box.y + box.height).map(({ name }) => name)

/** A market of rows of stalls, as a flat drawing whose top row stands at the head of a small frame. */
function market({ rows = 4, inARow = 3, apart = { x: 260, z: 170 }, size = { width: 160, depth: 80 } } = {}): object {
  const [stall] = Object.values(diagram.nodes)
  const goods = ['Bread', 'Cheese', 'Honey', 'Apples', 'Flowers', 'Olives', 'Fish', 'Eggs', 'Tea', 'Soap', 'Candles', 'Baskets', 'Plums', 'Salt', 'Wool']
  const nodes = Object.fromEntries(goods.slice(0, rows * inARow).map((label, nth) => [`n_${nth}`, { ...stall, id: `n_${nth}`, label, kind: 'roundedBox', position: { x: (nth % inARow) * apart.x, z: Math.floor(nth / inARow) * apart.z }, size: { ...size, height: 28 } }]))
  return { ...diagram, name: 'The market on Saturday', views: [], edges: {}, diagrams: {}, nodes }
}

for (const screen of ['phone', 'computer'] as const) {
  test(`a small flat block for a ${screen} names every shape that the same block without a screen names, also where its bar comes, and no name moves for the bar; where the bar stays the names stand clear of it`, async ({ page }) => {
    const small = (options: object): string => `<div style="width: 351px">${blockOf(market(), { view: '2d', height: 240, ...options }).div}</div>`
    const errors = await opened(page, pageOf(small({}), small({ screen }), small({ screen, play: 'auto' })))
    const plain = await namesIn(await shown(blocks(page).nth(0)))
    const stage = await shown(blocks(page).nth(1))
    const named = await namesIn(stage)
    const away = await barIn(stage)
    await frameIn(blocks(page).nth(1)).hover({ position: { x: 175, y: 200 } })
    await expect.poll(async () => (await barIn(stage)).drawn).toBe('1')
    expect([named, away.drawn, await namesIn(stage)]).toEqual([plain, '0', plain])
    expect(under(named, away)).not.toEqual([])
    const plays = await shown(blocks(page).nth(2))
    expect(under(await namesIn(plays), await barIn(plays))).toEqual([])
    expect(errors).toEqual([])
  })
}

test('in a block for a screen a name that would stand where the bar comes takes another place at its shape, and no name goes', async ({ page }) => {
  // Three rows of five small stalls: the names of the top row hang where the bar comes, and two of them have room beside the bar.
  const wide = (options: object): string => `<div style="width: 700px">${blockOf(market({ rows: 3, inARow: 5, apart: { x: 300, z: 200 }, size: { width: 60, depth: 40 } }), { view: '2d', height: 240, ...options }).div}</div>`
  const errors = await opened(page, pageOf(wide({}), wide({ screen: 'computer' })))
  const plain = await namesIn(await shown(blocks(page).nth(0)))
  const stage = await shown(blocks(page).nth(1))
  const named = await namesIn(stage)
  const bar = await barIn(stage)
  expect(named.map(({ name }) => name)).toEqual(plain.map(({ name }) => name))
  expect([under(plain, bar).length, under(named, bar).length]).toEqual([3, 1])
  await frameIn(blocks(page).nth(1)).hover({ position: { x: 350, y: 225 } })
  await expect.poll(async () => (await barIn(stage)).drawn).toBe('1')
  expect(await namesIn(stage)).toEqual(named)
  expect(errors).toEqual([])
})

test('in a 3D block that says no screen a name that would stand where the bar comes stands clear of it where it has room, and no name moves for the bar', async ({ page }) => {
  const column = `<div style="width: 640px">${blockOf(market({ size: { width: 60, depth: 40 } }), { view: '3d', height: 300 }).div}</div>`
  const errors = await opened(page, pageOf(column))
  const stage = await shown(blocks(page).nth(0))
  const named = await namesIn(stage)
  expect(under(named, await barIn(stage))).toEqual([])
  expect(named).toHaveLength(12)
  await frameIn(blocks(page).nth(0)).hover({ position: { x: 40, y: 270 } })
  await expect.poll(async () => (await barIn(stage)).drawn).toBe('1')
  expect(await namesIn(stage)).toEqual(named)
  expect(errors).toEqual([])
})

/** How tall a line of text stands in the part of the page that holds the block of the next case, in pixels. */
const LINE = 24

/** A block as no maker writes it: its attribute holds this text as it stands, with a sentence of its maker inside. The text is plain ASCII without a single quotation mark. */
const blockHolding = (attribute: string): string => `<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}='${attribute}'>Kept by the gate keeper.</div>`

test('a block whose text is no JSON and says a height at its foot waits that tall, then says why in a frame five eighths as tall as it is wide: the text under it stands at two places and no third', async ({ page }) => {
  const ASKED = 2000
  const errors = await opened(page, pageOf(`<section style="line-height: ${LINE}px">${blockHolding(`the ferry did not sail,"height":${ASKED}}`)}${below('under-the-unread')}</section>`))
  const block = blocks(page).nth(0)
  // Out of sight the block waits at the height that its text says, and no frame is laid yet.
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'waiting')
  expect(await frameIn(block).count()).toBe(0)
  const waiting = await measured(block, 'under-the-unread')
  expect([waiting.tall, waiting.wide]).toEqual([ASKED, 1000])

  await watchUnder(page, 'under-the-unread')
  await block.scrollIntoViewIfNeeded()
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'no JSON', { timeout: 60_000 })
  await expect((await stageOf(block)).locator('body')).toHaveText(sentences['no JSON'])
  const frame = (await frameIn(block).boundingBox())!
  const said = await measured(block, 'under-the-unread')
  // The block holds its frame and, under it, the one line of its maker.
  expect([frame.width, frame.height, said.tall, waiting.under - said.under]).toEqual([1000, 625, 625 + LINE, ASKED - 625 - LINE])
  await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(drawn)))
  // The page moved once: at the word of the frame.
  expect(await watchedUnder(page)).toEqual([waiting.under, said.under])
  expect(errors).toEqual([])
})

/** From here on the page counts every frame of the loader that comes into it, with those that stand in it now. */
const countFrames = (page: Page): Promise<void> =>
  page.evaluate((mark) => {
    const kept = { laid: document.querySelectorAll(`iframe[${mark}]`).length }
    Object.assign(window, { __frames: kept })
    new MutationObserver((records) => {
      for (const { addedNodes } of records) for (const node of addedNodes) if (node instanceof HTMLIFrameElement && node.hasAttribute(mark)) kept.laid += 1
    }).observe(document.body, { childList: true, subtree: true })
  }, FRAME_ATTRIBUTE)

interface Look {
  /** How many frames the page has laid since it was opened. */
  laid: number
  /** How tall the page is, in pixels. */
  tall: number
}
const look = (page: Page): Promise<Look> => page.evaluate(() => ({ laid: (window as unknown as { __frames: { laid: number } }).__frames.laid, tall: document.documentElement.scrollHeight }))

/** Three looks at the page, a second apart. */
async function threeLooks(page: Page): Promise<Look[]> {
  const looks: Look[] = []
  for (let nth = 0; nth < 3; nth += 1) {
    await page.waitForTimeout(1000)
    looks.push(await look(page))
  }
  return looks
}

test('a page of sixty blocks that cannot be read and ask a height comes to rest: scrolled once into its middle and then left alone, it lays no frame more and stays as tall as it is', async ({ page }) => {
  test.setTimeout(150_000)
  const sixty = Array.from({ length: 60 }, (_, index) => blockHolding(`crossing ${index + 1} was not logged,"height":2000}`)).join('')
  // The page keeps no scroll anchor, as a browser without scroll anchoring lays every page: a block that changes its height above the seen part moves what is seen.
  const errors = await opened(page, `<!doctype html><meta charset="utf-8"><title>The ferry in week twelve</title><body style="margin: 0; overflow-anchor: none"><div style="width: 300px">${sixty}</div>${SCRIPT_LINE}`)
  await expect(blocks(page).nth(59)).toHaveAttribute(STATE_ATTRIBUTE, 'waiting')
  await countFrames(page)
  await blocks(page).nth(30).evaluate((block) => block.scrollIntoView())
  // The blocks near the seen part get their frames a few at a time, so the page is looked at until it stands: of three looks a second apart, the second and the third are the same.
  await expect(async () => {
    const [, second, third] = await threeLooks(page)
    expect(third).toEqual(second)
  }).toPass({ timeout: 90_000 })
  // Left alone for longer, it stands as it stood, with as many frames as may stand at one time or fewer.
  const atRest = await look(page)
  await page.waitForTimeout(3000)
  expect([await look(page), (await page.locator(`iframe[${FRAME_ATTRIBUTE}]`).count()) <= 6]).toEqual([atRest, true])
  expect(errors).toEqual([])
})
