import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'

// The options of a block in a page of a person's own: a made-up page opened by its file address with the
// viewer's file beside it. A block that asks a height stands that tall from the first measure, so nothing under
// it moves when its diagram comes; a block that asks a view opens in it. The build of this file is the build of
// `npm run build:viewer` with one thing more: the script of its frame ends with a handle that says which camera
// the stage draws through, the lens of the 3D view or the flat one.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-options')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
Object.assign(window, { __camera: () => bridge.store.getState().camera.type })
`

/** The cameras of the two views, by the names that the stage gives them. */
const [THROUGH_A_LENS, FLAT] = ['PerspectiveCamera', 'OrthographicCamera']

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object, options?: { view?: '2d' | '3d'; height?: number }) => { div: string }
let diagram: { name: string; views: unknown[] }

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

/** A text of the page that is taller than the window: what stands under it is out of sight until the page is scrolled. */
const FAR = '<p style="height: 2400px; margin: 0">The ferry log of the north pier, kept by the harbour office.</p>'
const below = (id: string): string => `<p id="${id}" style="margin: 0">Crossings were counted at the gate.</p>`

/** The made-up page: these parts in its body, far apart, with the script line last. */
const pageOf = (...parts: string[]): string => `<!doctype html><meta charset="utf-8"><title>The ferry in week twelve</title><body style="margin: 0">${parts.map((part) => `${FAR}${part}`).join('')}${FAR}${SCRIPT_LINE}`

async function opened(page: Page, text: string): Promise<string[]> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(join(FOLDER, name), text)
  const said: string[] = []
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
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
