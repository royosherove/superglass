import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { notForHandingOut } from '../src/embed/build/stageText.ts'
import { LIVE_AT_ONCE } from '../src/embed/loader/frameTurns.ts'
import { FOOT_ATTRIBUTE, FRAME_ATTRIBUTE, PLACE_ATTRIBUTE, PORT_WORD, STAGE_MOUNTED, STATE_ATTRIBUTE, TOKEN_META, VIEWER_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SENTENCES } from '../src/embed/loader/viewerSentences.ts'
import { INSIDE_WORDS } from '../src/embed/viewer/insideWords.ts'
import { BUDGET, CONNECTORS_BOUND, ROUTE_STEPS_BOUND, SHAPES_BOUND, WEIGHTS } from '../src/embed/viewer/stillBound.ts'
import { CATCH_PAGE, strangerPage } from './strangerPages.ts'
import type { Race } from './strangerPages.ts'

// The viewer as one file, as a browser runs it: the report page that the build writes beside the file, opened
// by its file address and from a server of plain files on this machine, and small pages of this file's own
// with the same file beside them. The build of this file is the build of `npm run build:viewer` with one
// thing more: the script of its frame ends with a handle that reads the document, so that a case can see
// that no hand changed it, with a way to ask for an address from inside the frame, so that a case can see
// the frame's policy refuse it, and with a way to take the graphics of the stage away as a browser does. The app is not in these pages, and no page may ask for more than itself and the file.

test.describe.configure({ mode: 'serial' })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-file')
const VERSION: string = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`

/** What the handle of these pages reads of the document in a frame. */
interface Held {
  revision: number
  shapes: number
  stepsBack: number
  stepsForward: number
  dirty: boolean
  /** How many shapes and connectors the stage holds as selected. */
  selected: number
}

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { useDoc } from ${JSON.stringify(join(ROOT, 'src/store/docStore'))}
import { useUI } from ${JSON.stringify(join(ROOT, 'src/store/uiStore'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { searchSteps } from ${JSON.stringify(join(ROOT, 'src/geometry/path'))}
Object.assign(window, {
  __searchSteps: searchSteps,
  __held: () => {
    const { doc, revision, past, future, dirty } = useDoc.getState()
    const { nodeIds, edgeIds } = useUI.getState().selection
    return { revision, shapes: Object.keys(doc.nodes).length, stepsBack: past.length, stepsForward: future.length, dirty, selected: nodeIds.length + edgeIds.length }
  },
  __asks: (address) => fetch(address).then(() => 'answered', () => 'refused'),
  __loseGraphics: () => bridge.store.getState().gl.getContext().getExtension('WEBGL_lose_context').loseContext(),
})
`

/** The maker of blocks, loaded while this file runs: it imports its neighbours without their endings, which the type check of this folder does not follow. */
interface BlockKit {
  blockOf: (diagram: object) => { div: string }
}
let kit: BlockKit
let report: string
let diagram: { name: string; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, unknown>>; diagrams: Record<string, { nodes: object }> }

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  kit = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href)
  report = readFileSync(join(FOLDER, 'report.html'), 'utf8')
  diagram = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
})

const servers: Server[] = []
test.afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

/** What a server of plain files answers under a path. */
type Answers = (answer: ServerResponse) => void
const asAPage =
  (text: string): Answers =>
  (answer) =>
    void answer.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(text)

/** A server of plain files on this machine alone: what answers under each path, whatever is asked after the path. */
async function serverOf(paths: Record<string, Answers>): Promise<string> {
  const server = createServer((request, answer) => {
    const answers = paths[(request.url ?? '').split('?')[0]]
    if (answers) answers(answer)
    else answer.writeHead(404).end()
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

/** A server of one page and the viewer's file. The file is answered when `file` lets it go. */
function served(page: string, file: Promise<void> = Promise.resolve()): Promise<string> {
  const viewer = readFileSync(join(FOLDER, VIEWER_FILE))
  return serverOf({ '/page.html': asAPage(page), [`/${VIEWER_FILE}`]: (answer) => void file.then(() => answer.writeHead(200, { 'content-type': 'text/javascript' }).end(viewer)) })
}

/** A page of this file's own: what stands in its body, with the script line after it. */
const pageOf = (body: string): string => `<!doctype html><meta charset="utf-8"><title>A report</title><body style="margin: 0"><p>Before.</p>${body}${SCRIPT_LINE}<p>After.</p>`

interface Opened {
  /** Every address that the page and its frames asked for, each once. */
  asked: () => string[]
  /** The two addresses that a page may ask for. */
  may: string[]
  /** What the page and its frames wrote as an error or a warning. */
  said: string[]
}

/** Opens a page by its file address, or from a server of plain files. */
async function opened(page: Page, text: string, from: 'file' | 'host' = 'file', file?: Promise<void>): Promise<Opened> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(join(FOLDER, name), text)
  const [base, address] = from === 'file' ? [pathToFileURL(`${FOLDER}/`).href, name] : [await served(text, file), 'page.html']
  const asked: string[] = []
  const said: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  await page.goto(`${base}${address}`, { waitUntil: 'domcontentloaded' })
  return { asked: () => [...new Set(asked)].sort(), may: [`${base}${address}`, `${base}${VIEWER_FILE}`].sort(), said }
}

const blocks = (page: Page): Locator => page.locator(`div.${BLOCK_CLASS.written}`)
const framesIn = (within: Page | Locator): Locator => within.locator(`iframe[${FRAME_ATTRIBUTE}]`)
const shown = (page: Page): Locator => page.locator(`[${STATE_ATTRIBUTE}="shown"]`)
/** The frames of the page's blocks, in the order in which they were laid. */
const stages = (page: Page): Frame[] => page.frames().filter((frame) => frame !== page.mainFrame())
/** The frame of one block: a page holds a few frames at one time, and not in the order of its blocks. */
const stageOf = async (block: Locator): Promise<Frame> => (await (await framesIn(block).elementHandle())!.contentFrame())!
const held = (stage: Frame): Promise<Held> => stage.evaluate(() => (window as unknown as { __held: () => Held }).__held())

/** The pixels of a picture of the page that are near a colour, inside a box: how many, and their middle in the page. The picture is read back in the page itself. */
async function nearIn(page: Page, box: { x: number; y: number; width: number; height: number }, [red, green, blue]: [number, number, number]): Promise<{ count: number; middle: { x: number; y: number } }> {
  const picture = (await page.screenshot({ clip: box })).toString('base64')
  const found = await page.evaluate(
    async ({ picture, red, green, blue }) => {
      const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
      const canvas = new OffscreenCanvas(drawn.width, drawn.height)
      const pen = canvas.getContext('2d')!
      pen.drawImage(drawn, 0, 0)
      const { data } = pen.getImageData(0, 0, drawn.width, drawn.height)
      const sums = { count: 0, x: 0, y: 0 }
      for (let at = 0; at < data.length; at += 4) {
        if (Math.abs(data[at] - red) + Math.abs(data[at + 1] - green) + Math.abs(data[at + 2] - blue) >= 30) continue
        sums.count++
        sums.x += (at / 4) % drawn.width
        sums.y += Math.floor(at / 4 / drawn.width)
      }
      // A picture may hold more pixels than the box has in the page.
      return { count: sums.count, x: sums.x / sums.count, y: sums.y / sums.count, wide: drawn.width, high: drawn.height }
    },
    { picture, red, green, blue },
  )
  return { count: found.count, middle: { x: box.x + (found.x * box.width) / found.wide, y: box.y + (found.y * box.height) / found.high } }
}

const pixelsNear = async (page: Page, box: { x: number; y: number; width: number; height: number }, colour: [number, number, number]): Promise<number> => (await nearIn(page, box, colour)).count

/** The fill of the oven of the first page's diagram, which no other thing of the page wears. */
const OVEN: [number, number, number] = [0xe2, 0x67, 0x4a]
/** The fill of the proofing room, a shape that holds no diagram: no other thing of the page wears it either. */
const PROOFING_ROOM: [number, number, number] = [0x1f, 0xc8, 0xb8]
const boxOf = async (frame: Locator) => (await frame.boundingBox())!

test('the file is a production build of plain ASCII that names no folder of the machine that built it', () => {
  const file = readFileSync(join(FOLDER, VIEWER_FILE), 'utf8')
  expect(notForHandingOut(file, ROOT.replace(/[\\/]$/, ''))).toEqual([])
  expect(file).not.toContain('test-results')
})

for (const from of ['file', 'host'] as const) {
  test(`the report page, opened by its ${from} address, shows its diagram in one frame and asks for itself and the file alone`, async ({ page }) => {
    const { asked, may, said } = await opened(page, report, from)
    const block = blocks(page)
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
    await expect(block).toHaveAttribute(VIEWER_ATTRIBUTE, VERSION)
    await expect(framesIn(block)).toHaveAttribute('sandbox', 'allow-scripts')
    expect(await block.evaluate((element) => [element.childNodes.length, element.children[0].tagName])).toEqual([1, 'IFRAME'])
    await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(block)), OVEN)).toBeGreaterThan(500)
    expect(await held(stages(page)[0])).toEqual({ revision: expect.any(Number), shapes: Object.keys(diagram.nodes).length, stepsBack: 0, stepsForward: 0, dirty: false, selected: 0 })
    // The frame has no memory of its own to keep anything in, and the stage stands all the same, without a word of complaint.
    expect(await stages(page)[0].evaluate(() => { try { return typeof localStorage.length } catch { return 'refused' } })).toBe('refused')
    expect(said).toEqual([])
    expect(asked()).toEqual(may)
    await page.screenshot({ path: test.info().outputPath(`report-${from}.png`) })
  })
}

test('a drag moves the view, and no press, drag, wheel or key changes the drawing', async ({ page }) => {
  const { said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const box = await boxOf(framesIn(page))
  const [stage] = stages(page)
  const first = await held(stage)
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  // The left half of the frame, where the oven does not stand: after a drag to the left the oven stands there.
  const leftHalf = { ...box, width: box.width / 2 - 40 }
  await expect.poll(() => pixelsNear(page, box, OVEN)).toBeGreaterThan(500)
  expect(await pixelsNear(page, leftHalf, OVEN)).toBe(0)
  // The press is on the ground between the shapes: there the left drag is the camera's.
  const ground = { x: middle.x + 60, y: middle.y + 20 }
  await page.mouse.move(ground.x, ground.y)
  await page.mouse.down()
  for (const step of [1, 2, 3, 4]) await page.mouse.move(ground.x - step * 60, ground.y)
  await page.mouse.up()
  await expect.poll(() => pixelsNear(page, leftHalf, OVEN)).toBeGreaterThan(500)

  for (const button of ['left', 'middle', 'right'] as const) {
    await page.mouse.click(middle.x, middle.y, { button })
    await page.mouse.dblclick(middle.x - 60, middle.y, { button })
    await page.mouse.move(middle.x - 60, middle.y)
    await page.mouse.down({ button })
    await page.mouse.move(middle.x, middle.y + 40, { steps: 3 })
    await page.mouse.up({ button })
  }
  await page.mouse.wheel(0, 120)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await page.keyboard.up('Control')
  await page.mouse.click(middle.x - 60, middle.y)
  for (const key of ['Delete', 'Backspace', 'Enter', 'Escape', 'Tab', 'ArrowLeft', 'a', 'r', 'n', '/', 'F2', 'Control+a', 'Control+z', 'Control+Shift+z', 'Control+d', 'Control+v', 'Control+x', 'Meta+z']) await page.keyboard.press(key)
  await page.keyboard.type('Another name')

  expect(await held(stage)).toEqual(first)
  expect(said).toEqual([])
})

test('a press on a shape that holds no diagram selects nothing and leaves the picture as it was, and a drag that begins on a shape moves the view', async ({ page }) => {
  const { said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const box = await boxOf(framesIn(page))
  const [stage] = stages(page)
  await expect.poll(() => pixelsNear(page, box, OVEN)).toBeGreaterThan(500)
  expect(await pixelsNear(page, box, PROOFING_ROOM)).toBeGreaterThan(500)
  const room = (await nearIn(page, box, PROOFING_ROOM)).middle
  await page.mouse.move(room.x, room.y)
  // The picture with the pointer at rest on the proofing room: two pictures in a row that are the same.
  let before = await page.screenshot({ clip: box })
  await expect
    .poll(async () => {
      const now = await page.screenshot({ clip: box })
      const still = now.equals(before)
      before = now
      return still
    })
    .toBe(true)
  await page.mouse.down()
  expect((await held(stage)).selected, 'while the button is down').toBe(0)
  await page.mouse.up()
  await page.mouse.dblclick(room.x, room.y)
  expect((await held(stage)).selected, 'after a press and a double press').toBe(0)
  await expect.poll(async () => (await page.screenshot({ clip: box })).equals(before), { message: 'the picture after the press is the picture before it' }).toBe(true)

  // The drag begins on the oven, which holds a diagram: a press that travels moves the view and goes nowhere.
  const oven = (await nearIn(page, box, OVEN)).middle
  const leftHalf = { ...box, width: box.width / 2 - 40 }
  expect(await pixelsNear(page, leftHalf, OVEN)).toBe(0)
  await page.mouse.move(oven.x, oven.y)
  await page.mouse.down()
  for (const step of [1, 2, 3, 4]) await page.mouse.move(oven.x - step * 60, oven.y)
  await page.mouse.up()
  await expect.poll(() => pixelsNear(page, leftHalf, OVEN)).toBeGreaterThan(500)
  expect(await held(stage)).toEqual({ revision: expect.any(Number), shapes: Object.keys(diagram.nodes).length, stepsBack: 0, stepsForward: 0, dirty: false, selected: 0 })
  expect(said).toEqual([])
})

test('a click on the oven, which holds a diagram, opens that diagram, and the pointer is a hand over that shape alone; Out and Escape bring the reader back', async ({ page }) => {
  const { said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const box = await boxOf(framesIn(page))
  const [stage] = stages(page)
  await expect.poll(() => pixelsNear(page, box, OVEN)).toBeGreaterThan(500)
  const top = await held(stage)
  const [oven, room] = [(await nearIn(page, box, OVEN)).middle, (await nearIn(page, box, PROOFING_ROOM)).middle]
  const plate = stage.getByRole('group', { name: new RegExp(`^${INSIDE_WORDS.inside} `) })
  const pointer = (): Promise<string> => stage.evaluate(() => document.body.style.cursor)

  await page.mouse.move(oven.x, oven.y, { steps: 3 })
  await expect.poll(pointer).toBe('pointer')
  await page.mouse.move(room.x, room.y, { steps: 3 })
  await expect.poll(pointer).toBe('')
  await page.screenshot({ path: join(FOLDER, 'before-the-press.png'), clip: box })

  const leaves = [() => stage.getByRole('button', { name: INSIDE_WORDS.out, exact: true }).click(), () => page.keyboard.press('Escape')]
  for (const leave of leaves) {
    await page.mouse.click(oven.x, oven.y)
    await expect(plate).toHaveText(`${INSIDE_WORDS.inside} ${diagram.nodes.n_oven.label}${INSIDE_WORDS.out}`)
    expect((await held(stage)).shapes).toBe(Object.keys(diagram.diagrams.g_oven.nodes).length)
    if (leave === leaves[0]) await page.screenshot({ path: join(FOLDER, 'after-the-press.png'), clip: box })
    await leave()
    await expect(plate).toHaveCount(0)
    await expect.poll(() => held(stage)).toEqual({ ...top, revision: expect.any(Number) })
    // The oven stands where it stood: the next press finds it.
    await expect.poll(async () => (await nearIn(page, box, OVEN)).middle).toEqual({ x: expect.closeTo(oven.x, 0), y: expect.closeTo(oven.y, 0) })
  }
  expect(said).toEqual([])
})

test('three blocks in one page show, each in a frame of its own', async ({ page }) => {
  const names = ['Orders', 'Billing', 'Stock']
  const { asked, may, said } = await opened(page, pageOf(names.map((name) => `<section style="width: 420px">${kit.blockOf({ ...diagram, name }).div}</section>`).join('<p>Between.</p>')))
  await expect(shown(page)).toHaveCount(3, { timeout: 90_000 })
  await expect(framesIn(page)).toHaveCount(3)
  for (const index of [0, 1, 2]) {
    await framesIn(page).nth(index).scrollIntoViewIfNeeded()
    await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(page).nth(index)), OVEN)).toBeGreaterThan(100)
    expect((await held(await stageOf(blocks(page).nth(index)))).shapes).toBe(Object.keys(diagram.nodes).length)
  }
  expect(said).toEqual([])
  expect(asked()).toEqual(may)
})

/** A block of a page as a reader has it before them: what it says, what it holds, and the part of its frame that is seen. */
interface InSight {
  index: number
  state: string | null
  frames: number
  text: string
  /** The seen part of its frame, where it has one that is seen at all. */
  seen: { x: number; y: number; width: number; height: number } | null
}

/** The blocks of which a part is seen: forty pixels of their height at the least. */
const inSight = (page: Page): Promise<InSight[]> =>
  page.evaluate(
    ({ written, state }) =>
      [...document.querySelectorAll(`div.${written}`)].flatMap((block, index) => {
        const box = block.getBoundingClientRect()
        if (box.bottom < 40 || box.top > innerHeight - 40) return []
        const frame = block.querySelector('iframe')?.getBoundingClientRect()
        const [top, bottom] = frame ? [Math.max(frame.top, 0), Math.min(frame.bottom, innerHeight)] : [0, 0]
        return [{ index, state: block.getAttribute(state), frames: block.querySelectorAll('iframe').length, text: block.textContent ?? '', seen: frame && bottom - top >= 20 ? { x: frame.left, y: top, width: frame.width, height: bottom - top } : null }]
      }),
    { written: BLOCK_CLASS.written, state: STATE_ATTRIBUTE },
  )

/** How much of each box of the seen part of the page is white, from nought to one: a frame that draws nothing is white. */
async function whiteIn(page: Page, boxes: { x: number; y: number; width: number; height: number }[]): Promise<number[]> {
  const picture = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ({ picture, boxes }) => {
      const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
      const canvas = new OffscreenCanvas(drawn.width, drawn.height)
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      pen.drawImage(drawn, 0, 0)
      const scale = drawn.width / innerWidth
      return boxes.map(({ x, y, width, height }) => {
        const { data } = pen.getImageData(Math.round(x * scale), Math.round(y * scale), Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
        let white = 0
        for (let at = 0; at < data.length; at += 4) if (data[at] + data[at + 1] + data[at + 2] > 740) white++
        return white / (data.length / 4)
      })
    },
    { picture, boxes },
  )
}

test('a page of twenty blocks walked to its foot and back to its head: six frames stand at the most, and every block in sight is drawn or waits with its sentence', async ({ page }) => {
  test.setTimeout(420_000)
  const names = Array.from({ length: 20 }, (_, index) => `Bakery ${index + 1}`)
  const { asked, may, said } = await opened(page, pageOf(names.map((name) => `<section style="width: 420px">${kit.blockOf({ ...diagram, name }).div}</section>`).join('<p>Between.</p>')))
  await expect(blocks(page).first()).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  let most = 0
  /** The page is brought to a block until the block is shown; then what is in sight is read. */
  const walkedTo = async (index: number): Promise<void> => {
    const block = blocks(page).nth(index)
    // The frames that are laid above a block move it down the page: the page is brought to it until its own turn has come.
    await expect(async () => {
      await block.scrollIntoViewIfNeeded()
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 500 })
    }).toPass({ timeout: 60_000 })
    await framesIn(block).scrollIntoViewIfNeeded()
    await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(block)), OVEN), { message: `block ${index + 1} is drawn` }).toBeGreaterThan(100)
    // Every block in sight has said its last word: it is shown or it waits.
    await expect.poll(async () => (await inSight(page)).filter(({ state }) => state !== 'shown' && state !== 'waiting').map(({ index: at, state }) => `block ${at + 1} says ${state}`), { timeout: 30_000 }).toEqual([])
    const seen = await inSight(page)
    for (const { state, frames, text, index: at } of seen) if (state === 'waiting') expect([frames, text.includes(names[at])], `block ${at + 1} waits with its sentence`).toEqual([0, true])
    const drawn = seen.filter(({ state, seen }) => state === 'shown' && seen !== null)
    await expect.poll(async () => Math.max(0, ...(await whiteIn(page, drawn.map(({ seen }) => seen!)))), { message: `no frame in sight is a white box at block ${index + 1}` }).toBeLessThan(0.2)
    most = Math.max(most, await framesIn(page).count())
    expect(most, 'frames that stand at one time').toBeLessThanOrEqual(6)
  }
  const began = Date.now()
  for (const index of names.keys()) await walkedTo(index)
  const down = ((Date.now() - began) / 1000).toFixed(1)
  await page.screenshot({ path: test.info().outputPath('twenty-at-the-foot.png') })
  // Back to the head, three blocks at a step.
  for (const index of [16, 13, 10, 7, 4, 1, 0]) await walkedTo(index)
  await page.screenshot({ path: test.info().outputPath('twenty-back-at-the-head.png') })
  test.info().annotations.push({ type: 'the walk', description: `${down} s to the foot with every picture read on the way; ${most} frames stood at one time at the most` })
  expect(await page.locator(`[${STATE_ATTRIBUTE}="shown"]`).count()).toBe(await framesIn(page).count())
  expect(said).toEqual([])
  expect(asked()).toEqual(may)
})

/** What a page keeps of its blocks while it is walked: how far each moved at the most while it said shown, in pixels, and how many times a frame was laid above a block that said shown. */
interface PlacesKept {
  moved: number[]
  laidAbove: number
}

/** From here on the page reads its blocks at every picture that it draws: where each stands from the head of the page, what it says, and whether it holds a frame. */
const keepsPlaces = (page: Page): Promise<void> =>
  page.evaluate(
    ({ written, state }) => {
      const all = [...document.querySelectorAll(`div.${written}`)]
      const kept: PlacesKept = { moved: all.map(() => 0), laidAbove: 0 }
      /** Where each block stood when it said shown; nothing while it says anything else. */
      const stoodAt: (number | undefined)[] = all.map(() => undefined)
      let framed = all.map(() => false)
      const read = (): void => {
        const tops = all.map((block) => block.getBoundingClientRect().top + scrollY)
        const framedNow = all.map((block) => block.querySelector('iframe') !== null)
        framedNow.forEach((has, above) => {
          if (has && !framed[above]) kept.laidAbove += stoodAt.filter((stood, at) => stood !== undefined && at > above).length
        })
        framed = framedNow
        all.forEach((block, at) => {
          const stood = stoodAt[at]
          if (block.getAttribute(state) !== 'shown') stoodAt[at] = undefined
          else if (stood === undefined) stoodAt[at] = tops[at]
          else kept.moved[at] = Math.max(kept.moved[at], Math.abs(tops[at] - stood))
        })
        requestAnimationFrame(read)
      }
      read()
      Object.assign(window, { __placesKept: kept })
    },
    { written: BLOCK_CLASS.written, state: STATE_ATTRIBUTE },
  )

test('a page of twenty blocks walked to its foot and back to its head: a block that is shown stands where it stood while frames are laid above it', async ({ page }) => {
  test.setTimeout(420_000)
  const names = Array.from({ length: 20 }, (_, index) => `Mill ${index + 1}`)
  const { said } = await opened(page, pageOf(names.map((name) => `<section style="width: 420px">${kit.blockOf({ ...diagram, name }).div}</section>`).join('<p>Between.</p>')))
  await expect(blocks(page)).toHaveCount(names.length)
  await keepsPlaces(page)
  // To the foot, then back to the head three blocks at a step: the frames of the blocks above went to make room and are laid anew.
  for (const index of [...names.keys(), 16, 13, 10, 7, 4, 1, 0]) {
    const block = blocks(page).nth(index)
    await expect(async () => {
      await block.scrollIntoViewIfNeeded()
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 500 })
    }).toPass({ timeout: 60_000 })
  }
  // The frames that are near the head are laid before the page is read.
  await expect.poll(async () => (await inSight(page)).filter(({ state }) => state !== 'shown').length, { timeout: 30_000 }).toBe(0)
  const kept = await page.evaluate(() => (window as unknown as { __placesKept: PlacesKept }).__placesKept)
  test.info().annotations.push({ type: 'the places', description: `frames laid above a shown block ${kept.laidAbove} times; the blocks moved ${kept.moved.join(' ')} pixels at the most while shown` })
  expect(kept.laidAbove, 'times a frame was laid above a block that said shown').toBeGreaterThan(0)
  expect(Math.max(...kept.moved), `how far a shown block moved at the most, in pixels, block by block: ${kept.moved.join(' ')}`).toBeLessThanOrEqual(1)
  expect(said).toEqual([])
})

test('a frame whose graphics are taken away goes and its block is drawn anew in a new frame, twice; after the third time the block says refused and keeps its sentence', async ({ page }) => {
  test.setTimeout(180_000)
  const { asked, may, said } = await opened(page, report)
  const block = blocks(page)
  const sentence = await block.textContent()
  const drawnAnew = async (): Promise<Frame> => {
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
    await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(block)), OVEN)).toBeGreaterThan(500)
    expect(await block.evaluate((element) => [element.childNodes.length, element.children[0].tagName])).toEqual([1, 'IFRAME'])
    return stages(page)[0]
  }
  const loses = (stage: Frame): Promise<void> => stage.evaluate(() => (window as unknown as { __loseGraphics: () => void }).__loseGraphics())
  let stage = await drawnAnew()
  for (const _time of [1, 2]) {
    await loses(stage)
    // The block does not go on saying shown over a picture that is gone: the frame that lost its graphics leaves the page.
    await expect.poll(() => stage.isDetached()).toBe(true)
    const anew = await drawnAnew()
    expect(anew).not.toBe(stage)
    stage = anew
  }
  await loses(stage)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'refused')
  expect([await framesIn(page).count(), await block.textContent()]).toEqual([0, sentence])
  expect(said).toEqual([])
  expect(asked()).toEqual(may)
})

test('while the file has not answered the rest of the page shows with the sentence of the block, and the frame comes after', async ({ page }) => {
  let answer = (): void => {}
  const { said } = await opened(page, pageOf(kit.blockOf(diagram).div), 'host', new Promise<void>((resolve) => (answer = resolve)))
  await expect(page.getByText('After.')).toBeVisible()
  await expect(blocks(page)).toContainText(diagram.name)
  expect(await blocks(page).getAttribute(STATE_ATTRIBUTE)).toBeNull()
  await expect(framesIn(page)).toHaveCount(0)
  answer()
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  await expect(framesIn(page)).toHaveCount(1)
  expect(said).toEqual([])
})

test('a div of the class that has no attribute gets no frame: it says that it holds no JSON and keeps its sentence, with the sentence of the state after it', async ({ page }) => {
  const { said } = await opened(page, pageOf(`<div class="${BLOCK_CLASS.written}">No diagram here.</div>${kit.blockOf(diagram).div}`))
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const bare = blocks(page).first()
  await expect(bare).toHaveAttribute(STATE_ATTRIBUTE, 'no JSON')
  await expect(bare).toHaveAttribute(VIEWER_ATTRIBUTE, VERSION)
  await expect(bare).toHaveText(`No diagram here.${SENTENCES['no JSON']}`)
  await expect(framesIn(page)).toHaveCount(1)
  expect(said).toEqual([])
})

/** A server on this machine that counts what it is asked, and answers each with a small picture. Nothing may ever ask it. */
async function farHost(): Promise<{ address: string; hits: string[] }> {
  const hits: string[] = []
  const server = createServer((request, answer) => {
    hits.push(request.url ?? '')
    answer.writeHead(200, { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' }).end('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, hits }
}

/**
 * The first page's diagram with everything in it that could make a stage ask a host: shapes that link to
 * other diagrams, an image shape with an address of the web, one with an SVG picture that names a far image
 * inside, a file with addresses, a picture in an explanation, a background and a cover.
 */
function diagramThatNames(far: string): object {
  const like = (id: string, more: object): object => ({ ...diagram.nodes.n_oven, id, label: id, ...more })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 96 96"><rect width="96" height="96" fill="#e2674a"/><image href="${far}inside.png" xlink:href="${far}inside-xlink.png" width="96" height="96"/></svg>`
  return {
    ...diagram,
    settings: { ...(diagram as { settings?: object }).settings, backgroundImage: `${far}background.png` },
    cover: { src: `${far}cover`, picture: `${far}cover-picture.png` },
    files: { f_1: { id: 'f_1', name: 'far.png', type: 'image/png', size: 10, src: `${far}file-src.png`, url: `${far}file-url.png` } },
    explanations: { x_1: { id: 'x_1', blocks: [{ block: 'picture', src: `${far}explained.png`, alt: 'A picture' }] } },
    nodes: {
      ...diagram.nodes,
      n_link_far: like('n_link_far', { concept: 'linked-diagram', linkedDiagram: `${far}linked.superglass.json` }),
      n_link_near: like('n_link_near', { concept: 'linked-diagram', linkedDiagram: 'payments.superglass.json', explainedBy: 'x_1' }),
      n_image_far: like('n_image_far', { kind: 'image', imageSrc: `${far}image.png` }),
      n_image_svg: like('n_image_svg', { kind: 'image', imageSrc: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` }),
      n_image_file: like('n_image_file', { kind: 'image', file: 'f_1' }),
    },
  }
}

test('a diagram that names addresses of the web is drawn and nothing is asked: not for a linked diagram, a picture, a file or what an SVG picture names inside', async ({ page }) => {
  const far = await farHost()
  const { asked, may, said } = await opened(page, pageOf(kit.blockOf(diagramThatNames(far.address)).div))
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  // A picture, a name under a shape that links: time for anything that would be asked late.
  await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(page)), OVEN)).toBeGreaterThan(500)
  await page.mouse.move(700, 300)
  await page.mouse.move(720, 320)
  await expect.poll(() => held(stages(page)[0]).then((document) => document.shapes)).toBeGreaterThan(Object.keys(diagram.nodes).length)
  expect(far.hits).toEqual([])
  expect(asked()).toEqual(may)
  // Nothing was refused either: the stage did not try.
  expect(said).toEqual([])
})

test('the policy of the frame refuses an address that the stage is made to ask for', async ({ page }) => {
  const far = await farHost()
  const { asked, may, said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  expect(await stages(page)[0].evaluate((address) => (window as unknown as { __asks: (address: string) => Promise<string> }).__asks(address), `${far.address}asked.json`)).toBe('refused')
  expect(far.hits).toEqual([])
  expect(asked()).toEqual(may)
  expect(said.join(' ')).toContain('Content Security Policy')
})

/** A block whose attribute holds this text as it stands, with a sentence inside. The text is plain ASCII without a single quotation mark. */
const blockHolding = (attribute: string): string => `<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}='${attribute}'>The sentence of whoever made the block.</div>`

test('a text that is no diagram is never a blank frame without a word: it is refused with its sentence left, or the validator repairs it and it is drawn', async ({ page }) => {
  const deep = `${'['.repeat(50_000)}${']'.repeat(50_000)}`
  const REFUSED = /^no diagram$/
  const texts: [what: string, text: string, state: RegExp][] = [
    ['no JSON', 'not JSON at all', /^no JSON$/],
    ['no key of a diagram', '{"drawing":{}}', REFUSED],
    ['a number', '{"diagram":5}', REFUSED],
    ['a later version', '{"diagram":{"format":"superglass","version":999,"name":"From a later version"}}', /^newer$/],
    ['a file of another tool', '{"diagram":{"format":"another tool"}}', REFUSED],
    ['lists in lists, very deep', `{"diagram":${deep}}`, REFUSED],
    ['shapes that are lists in lists, very deep', `{"diagram":{"format":"superglass","version":1,"nodes":${deep}}}`, /^(no diagram|shown)$/],
  ]
  const { asked, may, said } = await opened(page, pageOf(texts.map(([, text]) => blockHolding(text)).join('')))
  for (const [index, [what, , state]] of texts.entries()) {
    const block = blocks(page).nth(index)
    // A frame out of sight draws nothing until it is in sight.
    await block.scrollIntoViewIfNeeded()
    await expect(block, what).toHaveAttribute(STATE_ATTRIBUTE, state, { timeout: 60_000 })
    if ((await block.getAttribute(STATE_ATTRIBUTE)) === 'shown') continue
    await expect(block, what).toContainText('The sentence of whoever made the block.')
    expect(await (await stageOf(block)).evaluate(() => document.querySelectorAll('canvas').length), what).toBe(0)
  }
  expect(said).toEqual([])
  expect(asked()).toEqual(may)
})

test('a diagram with a key named as a prototype is drawn or refused, and nothing in the frame gains what the key held', async ({ page }) => {
  const key = ['__pro', 'to__'].join('')
  const text = JSON.stringify({ diagram: diagram }).replace('{"diagram":{', `{"${key}":{"gained":1},"diagram":{"${key}":{"gained":1},"constructor":{"prototype":{"gained":1}},`).replace(/'/g, '')
  const { said } = await opened(page, pageOf(blockHolding(text)))
  await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, /^(shown|no diagram)$/, { timeout: 60_000 })
  expect(await stages(page)[0].evaluate(() => [({} as { gained?: number }).gained, Object.keys(Object.prototype)])).toEqual([undefined, []])
  expect(said).toEqual([])
})

test('a diagram of one shape more than the bound is refused before the stage is made: the block says that it is too long and keeps its sentence', async ({ page }) => {
  const shapes = Object.fromEntries(Array.from({ length: SHAPES_BOUND + 1 }, (_, index) => [`n_${index}`, { ...diagram.nodes.n_oven, id: `n_${index}`, label: `Step ${index}` }]))
  const { said } = await opened(page, pageOf(kit.blockOf({ ...diagram, nodes: shapes, edges: {} }).div))
  await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, 'too long', { timeout: 60_000 })
  await expect(blocks(page)).toContainText(diagram.name)
  expect(await stages(page)[0].evaluate(() => document.querySelectorAll('canvas').length)).toBe(0)
  expect(said).toEqual([])
})

test('a diagram whose bend points cost more than the budget, and one whose loops do, are refused before the stage is made: each block says that it is too long and keeps its sentence', async ({ page }) => {
  const [connector] = Object.values(diagram.edges)
  const bendPoints = Array.from({ length: Math.ceil(BUDGET / WEIGHTS.bendPoint / 100) }, (_, index) => ({ x: index * 10, z: 40 }))
  const bent = Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`e_${index}`, { ...connector, id: `e_${index}`, waypoints: bendPoints }]))
  // Thirty shapes are the homes and the others the ends, so that no two loops join the same two shapes.
  const loopCount = Math.ceil(BUDGET / WEIGHTS.loop) + 30
  const shapes = Object.fromEntries(Array.from({ length: 30 + Math.ceil(loopCount / 30) }, (_, index) => [`n_${index}`, { ...diagram.nodes.n_oven, id: `n_${index}`, label: `Step ${index}` }]))
  const loops = Object.fromEntries(Array.from({ length: loopCount }, (_, index) => [`h_${index}`, { id: `h_${index}`, home: `n_${index % 30}`, end: `n_${30 + Math.floor(index / 30)}`, color: '#ff8800' }]))
  const { said } = await opened(page, pageOf(`${kit.blockOf({ ...diagram, edges: bent }).div}${kit.blockOf({ ...diagram, nodes: shapes, edges: {}, loops }).div}`))
  for (const block of await blocks(page).all()) {
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'too long', { timeout: 60_000 })
    await expect(block).toContainText(diagram.name)
  }
  expect([await blocks(page).count(), await Promise.all(stages(page).map((stage) => stage.evaluate(() => document.querySelectorAll('canvas').length)))]).toEqual([2, [0, 0]])
  expect(said).toEqual([])
})

test('a drawing of forty shapes whose forty connectors are bent three times each is drawn', async ({ page }) => {
  const [connector] = Object.values(diagram.edges)
  const place = (index: number) => ({ x: (index % 8) * 260, z: Math.floor(index / 8) * 200 })
  const shapes = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`n_${index}`, { ...diagram.nodes.n_oven, id: `n_${index}`, label: `Step ${index}`, position: place(index) }]))
  const bent = Object.fromEntries(
    Array.from({ length: 40 }, (_, index) => {
      const { x, z } = place(index)
      const waypoints = [{ x: x + 110, z: z + 60 }, { x: x + 110, z: z + 100 }, { x: x + 150, z: z + 100 }]
      return [`e_${index}`, { ...connector, id: `e_${index}`, source: { nodeId: `n_${index}`, side: 'auto' }, target: { nodeId: `n_${(index + 1) % 40}`, side: 'auto' }, waypoints }]
    }),
  )
  const { said } = await opened(page, pageOf(kit.blockOf({ ...diagram, nodes: shapes, edges: bent }).div))
  await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(blocks(page))), OVEN)).toBeGreaterThan(500)
  expect(await held(stages(page)[0])).toMatchObject({ shapes: 40, dirty: false })
  expect(said).toEqual([])
  await page.screenshot({ path: test.info().outputPath('forty-bent.png') })
})

test('the routes are worked out in slices under a bound of search steps before the stage is made: rows whose shapes leave connectors no lane say too long with no stage, and the same rows with a lane between them are drawn, their routes worked out once', async ({ page }) => {
  const [connector] = Object.values(diagram.edges)
  /** Shapes of 160 by 100 in rows of fifty, 200 along a row and 140 between the rows, each connector to a shape far along the rows. */
  const rows = (turn: (index: number) => number): object => ({
    ...diagram,
    nodes: Object.fromEntries(
      Array.from({ length: SHAPES_BOUND }, (_, index) => [`n_${index}`, { ...diagram.nodes.n_oven, id: `n_${index}`, label: `S${index}`, position: { x: (index % 50) * 200, z: Math.floor(index / 50) * 140 }, size: { width: 160, depth: 100, height: 28 }, rotation: turn(index) }]),
    ),
    edges: Object.fromEntries(
      Array.from({ length: CONNECTORS_BOUND }, (_, index) => [`e_${index}`, { ...connector, id: `e_${index}`, source: { nodeId: `n_${index % SHAPES_BOUND}`, side: 'auto' }, target: { nodeId: `n_${(index * 7 + 1) % SHAPES_BOUND}`, side: 'auto' } }]),
    ),
  })
  const closed = rows((index) => (index % 7 === 3 && index < 700 ? (index * 17) % 360 || 17 : 0))
  const { said } = await opened(page, pageOf(`${kit.blockOf(closed).div}${kit.blockOf(rows(() => 0)).div}`))
  const [refused, drawn] = await blocks(page).all()
  await expect(refused).toHaveAttribute(STATE_ATTRIBUTE, 'too long', { timeout: 60_000 })
  await expect(refused).toContainText(diagram.name)
  await expect(drawn).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const searched = (stage: Frame): Promise<number> => stage.evaluate(() => (window as unknown as { __searchSteps: () => number }).__searchSteps())
  const [stageOfRefused, stageOfDrawn] = [await stageOf(refused), await stageOf(drawn)]
  expect(await stageOfRefused.evaluate(() => document.querySelectorAll('canvas').length)).toBe(0)
  // No connector takes five million steps: the work ends that near to the bound. The drawing that is shown took the steps of its routes once.
  const [stepsOfRefused, stepsOfDrawn] = [await searched(stageOfRefused), await searched(stageOfDrawn)]
  expect([stepsOfRefused > ROUTE_STEPS_BOUND, stepsOfRefused <= ROUTE_STEPS_BOUND + 5_000_000], `${stepsOfRefused} steps of the refused`).toEqual([true, true])
  expect([stepsOfDrawn > 0, stepsOfDrawn <= 14_500_000], `${stepsOfDrawn} steps of the drawn`).toEqual([true, true])
  expect(await held(stageOfDrawn)).toMatchObject({ shapes: SHAPES_BOUND, dirty: false })
  expect(said).toEqual([])
  await page.screenshot({ path: test.info().outputPath('rows-at-the-bound.png') })
})

test('the frame has no kept memory: the stores of the browser are refused there, the stage stands on its defaults without a word, and a change of a store elsewhere leaves it standing', async ({ page }) => {
  const { said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const [stage] = stages(page)
  const first = await held(stage)
  const stores = await stage.evaluate(() =>
    ['localStorage', 'sessionStorage'].map((store) => {
      try {
        return typeof (window as unknown as Record<string, Storage>)[store].length
      } catch {
        return 'refused'
      }
    }),
  )
  expect(stores).toEqual(['refused', 'refused'])
  // The listeners of the stage hear a store change in another window of the app: here the word comes, and the store behind it is refused.
  const keys = [...BLOCK_CLASS.read.flatMap((word) => ['names', 'theme'].map((kept) => `${word}.${kept}`)), null]
  await stage.evaluate((keys) => {
    for (const key of keys) window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'off' }))
  }, keys)
  await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(page)), OVEN)).toBeGreaterThan(500)
  expect(await held(stage)).toEqual(first)
  expect(said).toEqual([])
})

test('a page of another origin that frames a page of the viewer and steers its frames is handed their ports and never the text of a diagram', async ({ page }) => {
  const person = await served(pageOf(['Orders', 'Billing', 'Stock'].map((name) => kit.blockOf({ ...diagram, name }).div).join('')))
  // A try lasts long enough for the file to be read, its frames to be laid and a steered frame to load the stranger's page.
  const stranger = await serverOf({ '/top.html': asAPage(strangerPage(person, 6, 2500)), '/catch.html': asAPage(CATCH_PAGE) })
  expect(new URL(person).origin).not.toBe(new URL(stranger).origin)
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.goto(`${stranger}top.html`)
  const race = (): Promise<Race> => page.evaluate(() => (window as unknown as { race: Race }).race)
  await expect.poll(async () => (await race()).done, { timeout: 60_000 }).toBe(true)
  // The words that were on their way when the last try ended have arrived.
  await page.waitForTimeout(500)
  const { tries, steered, ports, texts } = await race()
  expect([tries, steered > 0, ports > 0, texts]).toEqual([6, true, true, []])
  test.info().annotations.push({ type: 'the race', description: `${steered} frames steered, ${ports} ports handed to the stranger` })
  expect(asked.filter((address) => ![person, stranger].some((own) => address.startsWith(own)))).toEqual([])
})

test('the page of a frame that holds no token takes no port: handed one and the text of a block it says nothing, while its twin with the token draws', async ({ page }) => {
  const { said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const laid = await framesIn(page).evaluate((frame: HTMLIFrameElement) => frame.srcdoc)
  const bare = laid.replace(new RegExp(`<meta name="${TOKEN_META}"[^>]*>`), '')
  expect(laid.length - bare.length).toBeGreaterThan(32)
  const text = await blocks(page).evaluate((block, names) => names.map((name) => block.getAttribute(name)).find((held) => held !== null), [...BLOCK_ATTRIBUTE.read])
  const heard = await page.evaluate(
    async ({ bare, laid, text, portWord }) => {
      /** A frame of this page's own with that page, handed a port and at once the text; what it says over the port. */
      const frameOf = (srcdoc: string): Promise<unknown[]> =>
        new Promise((resolve) => {
          const frame = document.createElement('iframe')
          frame.setAttribute('sandbox', 'allow-scripts')
          Object.assign(frame, { width: 300, height: 200, srcdoc })
          frame.addEventListener('load', () => {
            const { port1, port2 } = new MessageChannel()
            const words: unknown[] = []
            port1.onmessage = (event) => void words.push(event.data)
            frame.contentWindow!.postMessage(portWord, '*', [port2])
            port1.postMessage(text)
            resolve(words)
          })
          document.body.prepend(frame)
        })
      // The frame without a token is laid and handed over to first, so it has had the longer time when its twin has drawn.
      const withoutAToken = await frameOf(bare)
      const withItsToken = await frameOf(laid)
      await new Promise<void>((drawn) => {
        const look = (): void => (withItsToken.includes('first picture') ? drawn() : void setTimeout(look, 50))
        look()
      })
      return { withoutAToken, withItsToken: withItsToken.map((word) => String(word).replace(/^token:.*/, 'its token')) }
    },
    { bare, laid, text, portWord: PORT_WORD },
  )
  // After its token the twin says that it is here, that its stage is mounted, and that its first picture is drawn, in that order.
  expect(heard).toEqual({ withoutAToken: [], withItsToken: ['its token', 'here', STAGE_MOUNTED, 'first picture'] })
  expect(said).toEqual([])
})

/** A block of the first page's diagram under a name, as its page dressed it: a class of the page beside its own, and words in its tag. */
const blockOfThePage = (name: string, { word = '', dress = '' } = {}): string => kit.blockOf({ ...diagram, name }).div.replace('<div class="', `<div ${dress} class="${word} `)

/** Whether each block of a page takes room on it: a block that its page hides takes none. */
const rendered = (page: Page): Promise<boolean[]> => blocks(page).evaluateAll((all) => all.map((block) => block.getClientRects().length > 0))

test('a block that its page hides stays hidden: by a class, by the attribute, by its own style, by its parent and in print, and when the page hides it after it showed; a block that the page shows later is drawn then', async ({ page }) => {
  test.setTimeout(300_000)
  const hides = '<style>.folded { display: none } @media print { .unprinted { display: none } }</style>'
  const body = [
    blockOfThePage('In sight'),
    blockOfThePage('By a class', { word: 'folded' }),
    blockOfThePage('By the attribute', { dress: 'hidden' }),
    blockOfThePage('By its style', { dress: 'style="display: none"' }),
    `<section class="folded">${blockOfThePage('By its parent')}</section>`,
    blockOfThePage('Not in print', { word: 'unprinted' }),
  ]
  const { said } = await opened(page, pageOf(`${hides}${body.map((block) => `<section style="width: 420px">${block}</section>`).join('')}`))
  const [inSightFirst, , , byItsStyle, , notInPrint] = body.map((_, index) => blocks(page).nth(index))
  // The two that the page shows are drawn; the four that it hides take no room and get no frame.
  await expect(shown(page)).toHaveCount(2, { timeout: 120_000 })
  expect([await rendered(page), await framesIn(page).count()]).toEqual([[true, false, false, false, false, true], 2])
  await page.emulateMedia({ media: 'print' })
  expect(await rendered(page)).toEqual([true, false, false, false, false, false])
  await page.emulateMedia({ media: 'screen' })
  // The page hides the two that show, one by a class and one by the attribute.
  await inSightFirst.evaluate((block) => block.classList.add('folded'))
  await notInPrint.evaluate((block) => block.setAttribute('hidden', ''))
  expect(await rendered(page)).toEqual(body.map(() => false))
  // The page shows one that it hid: its diagram is drawn then.
  await byItsStyle.evaluate((block) => void ((block as HTMLElement).style.display = ''))
  await expect(byItsStyle).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 120_000 })
  expect(await rendered(page)).toEqual([false, false, false, true, false, false])
  expect(said).toEqual([])
})

test('blocks that their page lays as cells, in a line, in a flex row and in a grid stand side by side as the page lays them, and each stands where it stood when its diagram has shown', async ({ page }) => {
  test.setTimeout(300_000)
  const lays = '<style>.cell { display: table-cell; width: 300px } .inline { display: inline-block; width: 300px } .row { display: flex } .row > div { width: 300px } .grid { display: grid; grid-template-columns: 300px 300px }</style>'
  const pair = (kind: string, word = ''): string => [1, 2].map((which) => blockOfThePage(`${kind} ${which}`, { word })).join('')
  const rows = [`<div style="display: table"><div style="display: table-row">${pair('Cell', 'cell')}</div></div>`, `<div>${pair('Inline', 'inline')}</div>`, `<div class="row">${pair('Flex')}</div>`, `<div class="grid">${pair('Grid')}</div>`]
  // The rows stand a window apart: all the frames of a page never stand at one time, and a frame goes only when it is out of sight.
  const { said } = await opened(page, pageOf(`${lays}${rows.join('<p style="height: 1200px">Between.</p>')}`))
  // Every block is taken: each says a state.
  await expect(page.locator(`div.${BLOCK_CLASS.written}[${STATE_ATTRIBUTE}]`)).toHaveCount(2 * rows.length)
  /** Where each block stands in the page, how large it is, and how its page displays it. */
  const boxes = (): Promise<{ left: number; top: number; width: number; height: number; display: string }[]> =>
    blocks(page).evaluateAll((all) =>
      all.map((block) => {
        const box = block.getBoundingClientRect()
        return { left: Math.round(box.left + scrollX), top: Math.round(box.top + scrollY), width: Math.round(box.width), height: Math.round(box.height), display: getComputedStyle(block).display }
      }),
    )
  const taken = await boxes()
  test.info().annotations.push({ type: 'the boxes', description: taken.map(({ left, top, width, height, display }) => `${display} ${left},${top} ${width}x${height}`).join('; ') })
  expect(taken.map(({ display }) => display)).toEqual(['table-cell', 'table-cell', 'inline-block', 'inline-block', 'block', 'block', 'block', 'block'])
  for (const first of [0, 2, 4, 6]) expect([taken[first + 1].left, taken[first + 1].top], `the second block of the row of block ${first}`).toEqual([taken[first].left + 300, taken[first].top])
  // Walked to its foot: every diagram shows once, and no block has moved or changed its size since it was taken.
  for (const index of taken.keys()) {
    const block = blocks(page).nth(index)
    await expect(async () => {
      await block.scrollIntoViewIfNeeded()
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 500 })
    }).toPass({ timeout: 60_000 })
  }
  expect(await boxes()).toEqual(taken)
  expect(said).toEqual([])
})

/** A block walked into sight until its diagram shows. */
async function walkedTo(block: Locator): Promise<void> {
  await expect(async () => {
    await block.scrollIntoViewIfNeeded()
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 500 })
  }).toPass({ timeout: 60_000 })
}

/** What each block of a page bears and holds: its style attribute, how many boxes of the loader stand at its foot, and where it, its place and its frame lie in the page. */
const laid = (page: Page) =>
  blocks(page).evaluateAll(
    (all, { place, foot, frame }) =>
      all.map((block) => {
        const boxOf = (thing: Element | null) => {
          if (thing === null) return null
          const { top, bottom, left, height } = thing.getBoundingClientRect()
          return { top: Math.round(top + scrollY), bottom: Math.round(bottom + scrollY), left: Math.round(left + scrollX), height: Math.round(height) }
        }
        return { style: block.getAttribute('style'), feet: block.querySelectorAll(`[${foot}]`).length, block: boxOf(block)!, place: boxOf(block.querySelector(`[${place}]`)), frame: boxOf(block.querySelector(`iframe[${frame}]`)) }
      }),
    { place: PLACE_ATTRIBUTE, foot: FOOT_ATTRIBUTE, frame: FRAME_ATTRIBUTE },
  )

test('what a page lays over a block stays over it and is pressed: the button of a bar that sticks and an item of its menu, over a block that loads and over its diagram', async ({ page }) => {
  test.setTimeout(300_000)
  const bar = `<style>.bar { position: sticky; top: 0; height: 40px; background: #dfe6ee } .bar button { margin: 8px 0 0 260px } .menu { position: absolute; top: 40px; left: 20px; width: 200px; margin: 0; padding: 0; background: #fff7d6 } .menu li { list-style: none; height: 30px }</style>
<script>heard = { item: 0, button: 0 }</script>
<div class="bar"><button id="bar-button" onclick="heard.button++">Print</button><ul class="menu"><li id="menu-item" onclick="heard.item++">Chapters</li></ul></div>`
  const { said } = await opened(page, pageOf(`${bar}<section style="width: 420px; margin-top: -40px">${blockOfThePage('Under the bar')}</section>`))
  const block = blocks(page).first()
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, /^(waiting|loading)$/, { timeout: 120_000 })
  const middles = await Promise.all(['#menu-item', '#bar-button'].map(async (id) => {
    const { x, y, width, height } = await boxOf(page.locator(id))
    return { x: x + width / 2, y: y + height / 2 }
  }))
  /** A person presses the item of the menu and the button of the bar, where they lie over the block. */
  const pressed = async (): Promise<void> => {
    for (const { x, y } of middles) await page.mouse.click(x, y)
  }
  await pressed()
  const early = await block.getAttribute(STATE_ATTRIBUTE)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 120_000 })
  const under = await boxOf(block)
  await pressed()
  const heard = await page.evaluate(() => (window as unknown as { heard: { item: number; button: number } }).heard)
  test.info().annotations.push({ type: 'the presses', description: `the block said ${early} at the first two; heard ${heard.item} of 2 on the item and ${heard.button} of 2 on the button` })
  // Each press lay over the block, and the first two came before its diagram showed.
  for (const { x, y } of middles) expect([x > under.x && x < under.x + under.width, y > under.y && y < under.y + under.height]).toEqual([true, true])
  expect([early === 'shown', heard]).toEqual([false, { item: 2, button: 2 }])
  expect(said).toEqual([])
})

test('a block bears no word of the loader, and its diagram and what its page positions in it stand where the page lays them: under a badge, in a cell set to its middle and one to its foot, in blocks of items that end at their foot and in a column of items', async ({ page }) => {
  test.setTimeout(300_000)
  const lays =
    '<style>.badge { position: absolute; right: 4px; top: 4px; width: 46px } .cell { display: table-cell; width: 300px } .middle { vertical-align: middle } .foot { vertical-align: bottom } .tall { height: 520px; width: 420px } .grid { display: grid; align-content: end } .wraps { display: flex; flex-wrap: wrap; align-content: flex-end } .column { display: flex; flex-direction: column; width: 420px }</style>'
  const rows = [
    `<div id="wrapper" style="position: relative; width: 700px">${blockOfThePage('Badge', { dress: 'style="width: 420px"' }).replace(/<\/div>$/, '<b class="badge">New</b></div>')}</div>`,
    `<div style="display: table"><div style="display: table-row; height: 600px">${blockOfThePage('Middle', { word: 'cell middle' })}${blockOfThePage('Foot', { word: 'cell foot' })}</div></div>`,
    blockOfThePage('Grid', { word: 'tall grid' }),
    blockOfThePage('Wraps', { word: 'tall wraps' }),
    blockOfThePage('Column', { word: 'column' }),
  ]
  // Every block stands far under the one before, and the first far under the head of the page: each waits until it is walked to.
  const { said } = await opened(page, pageOf(`${lays}${rows.map((row) => `<p style="height: 4000px">Between.</p>${row}`).join('')}`))
  await expect(page.locator(`div.${BLOCK_CLASS.written}[${STATE_ATTRIBUTE}="waiting"]`)).toHaveCount(6)
  const badgeLeft = await page.evaluate(() => Math.round(document.querySelector('.badge')!.getBoundingClientRect().left - document.querySelector('#wrapper')!.getBoundingClientRect().left))
  const waits = await laid(page)
  for (const index of waits.keys()) await walkedTo(blocks(page).nth(index))
  const shows = await laid(page)
  const middleOf = (box: { top: number; bottom: number } | null): number => (box === null ? Number.NaN : (box.top + box.bottom) / 2)
  test.info().annotations.push({ type: 'the places', description: `badge ${badgeLeft}; ${shows.map(({ block, frame }, index) => `block ${block.top} to ${block.bottom}: place ${waits[index].place?.top} frame ${frame?.top} to ${frame?.bottom}`).join('; ')}` })
  // Nothing is written on a block; the block that does not hold its floats alone bears the box at its foot while it waits.
  expect([waits, shows].map((read) => read.map(({ style }) => style))).toEqual([waits, shows].map(() => ['width: 420px', null, null, null, null, null]))
  expect([waits, shows].map((read) => read.map(({ feet }) => feet))).toEqual([[1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]])
  // The badge stands against the box that the page positioned, 4 pixels from its right edge.
  expect(badgeLeft).toBe(650)
  const [, middle, foot, grid, wraps, column] = shows
  // In the cells the room stood where the diagram stands: in the middle of the one and at the foot of the other.
  expect(Math.abs(middleOf(middle.frame) - middleOf(middle.block))).toBeLessThanOrEqual(1)
  expect([foot.frame?.bottom, grid.frame?.bottom, wraps.frame?.bottom, column.frame?.top]).toEqual([foot.block.bottom, grid.block.bottom, wraps.block.bottom, column.block.top])
  expect([waits[1].place?.top, waits[2].place?.top]).toEqual([middle.frame?.top, foot.frame?.top])
  expect(said).toEqual([])
})

test('a block beside a float of its page and a block whose height its page fixes keep no room: each waits as its page lays it, and its frame comes to its foot', async ({ page }) => {
  test.setTimeout(300_000)
  const rows = [`<div style="float: left; width: 100px; height: 500px"></div>${blockOfThePage('Beside a float')}<p style="clear: both">Under the float.</p>`, blockOfThePage('Fixed', { dress: 'style="height: 150px"' }), blockOfThePage('Plain')]
  const { said } = await opened(page, pageOf(rows.map((row) => `<p style="height: 4000px">Between.</p><section style="width: 420px">${row}</section>`).join('')))
  await expect(page.locator(`div.${BLOCK_CLASS.written}[${STATE_ATTRIBUTE}="waiting"]`)).toHaveCount(3)
  const waits = await laid(page)
  // The two keep no box of the loader and are as tall as their page makes them; the plain block beside them keeps its room.
  expect(waits.map(({ style, feet, place }) => [style, feet, place === null])).toEqual([[null, 0, true], ['height: 150px', 0, true], [null, 1, false]])
  expect([waits[0].block.height < 100, waits[1].block.height, waits[2].block.height >= 240]).toEqual([true, 150, true])
  for (const index of waits.keys()) await walkedTo(blocks(page).nth(index))
  const shows = await laid(page)
  expect(shows.map(({ style, feet, place, frame }) => [style, feet, place === null, frame === null])).toEqual([[null, 0, true, false], ['height: 150px', 0, true, false], [null, 0, true, false]])
  // The plain block stands as tall as it stood while it waited.
  expect(shows[2].block.height).toBe(waits[2].block.height)
  expect(said).toEqual([])
})

/** A thing that a page puts into the block of a diagram or beside it, and that a person presses. */
interface Pressed {
  /** The id of the thing in its page. */
  name: string
  /** The section of the thing: its block, with the thing in the sentence of the block or beside it. */
  section: string
  /** Where the press lies in the box of the thing: at its middle, or near its right edge, where the thing has no letter. */
  at: 'middle' | 'right'
}

/** A block of the first page's diagram with a thing of its page after its sentence. */
const blockHoldingAThing = (name: string, thing: string, word = ''): string => blockOfThePage(name, { word }).replace(/<\/div>$/, `${thing}</div>`)

/** What a thing of these pages says when it hears a press or takes the focus: its id, and what its block says then. */
const HEARS = `<script>heard = []; hears = (thing) => { heard.push(thing.id + ' ' + thing.closest('section').querySelector('[${STATE_ATTRIBUTE}]').getAttribute('${STATE_ATTRIBUTE}')); return false }</script>`

/**
 * A page of as many diagrams as may stand at one time, and under them the blocks of the things: a person
 * presses each thing with the mouse while its block waits for a frame, and again while its frame loads.
 * It answers with what the things heard, each with what its block said then, with how tall each of those
 * blocks stood while it waited, and with what the page wrote as an error.
 */
async function pressedWhileItsBlockWaitsAndLoads(page: Page, things: Pressed[], rules = ''): Promise<{ heard: string[]; tall: number[]; said: string[] }> {
  await page.setViewportSize({ width: 1280, height: 1000 })
  const lays = `<style>.row { display: flex; flex-wrap: wrap } .fills section { width: 200px } .pressed section { width: 300px } ${rules}</style>`
  const fills = Array.from({ length: LIVE_AT_ONCE }, (_, index) => `<section>${blockOfThePage(`Fills ${index + 1}`)}</section>`)
  const { said } = await opened(page, pageOf(`${lays}${HEARS}<div class="row fills">${fills.join('')}</div><p style="height: 60px; margin: 0">Between.</p><div class="row pressed">${things.map(({ section }) => `<section>${section}</section>`).join('')}</div><p style="height: 1500px">Under them.</p>`))
  const blocksSaying = (row: string, state: string): Locator => page.locator(`.${row} div.${BLOCK_CLASS.written}[${STATE_ATTRIBUTE}="${state}"]`)
  // Every frame that may stand is taken by the diagrams above: the blocks of the things wait, in sight.
  await expect(blocksSaying('fills', 'shown')).toHaveCount(LIVE_AT_ONCE, { timeout: 180_000 })
  await expect(blocksSaying('pressed', 'waiting')).toHaveCount(things.length)
  const tall = await page.locator(`.pressed div.${BLOCK_CLASS.written}`).evaluateAll((all) => all.map((block) => Math.round(block.getBoundingClientRect().height)))
  /** A person presses a thing with the mouse where the page shows it now; nothing holds the focus before. A thing that left with the sentence of its block, whose diagram shows, is not pressed. */
  const press = async ({ name, at }: Pressed): Promise<void> => {
    const point = await page.evaluate(
      ({ id, where }) => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        const box = document.getElementById(id)?.getBoundingClientRect()
        return box && { x: where === 'middle' ? (box.left + box.right) / 2 : box.right - 6, y: (box.top + box.bottom) / 2 }
      },
      { id: name, where: at },
    )
    if (point) await page.mouse.click(point.x, point.y)
  }
  for (const thing of things) await press(thing)
  // The diagrams above leave the sight and stand farther from it than the blocks of the things: their frames go to those blocks, which load a few at a time.
  await page.evaluate(() => scrollTo(0, document.querySelector('.pressed')!.getBoundingClientRect().top + scrollY - 20))
  /** The things whose block says loading and that have heard no press since it does. */
  const toPress = (): Promise<string[]> =>
    page.evaluate(
      ({ names, state }) => names.filter((name) => document.getElementById(name)?.closest('section')?.querySelector(`[${state}]`)?.getAttribute(state) === 'loading' && !(window as unknown as { heard: string[] }).heard.includes(`${name} loading`)),
      { names: things.map(({ name }) => name), state: STATE_ATTRIBUTE },
    )
  await expect(async () => {
    for (const name of await toPress()) await press(things.find((thing) => thing.name === name)!)
    expect(await blocksSaying('pressed', 'shown').count()).toBe(things.length)
  }).toPass({ timeout: 180_000, intervals: [20] })
  const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard)
  test.info().annotations.push({ type: 'the presses', description: `heard: ${[...new Set(heard)].sort().join(', ')}; the blocks stood ${tall.join(', ')} px tall while they waited` })
  return { heard: [...new Set(heard)].sort(), tall, said }
}

/** What every thing of a page hears where each press is heard: one press while its block waits and one while it loads. */
const heardByAll = (things: Pressed[]): string[] => things.flatMap(({ name }) => [`${name} loading`, `${name} waiting`]).sort()

test('what a page puts into the block of a diagram is pressed while the diagram waits and while it loads: a link floated beside the head of the block, a button in its padding, a text field, the blank part of a summary and a row with a handler in a cell', async ({ page }) => {
  test.setTimeout(420_000)
  const things: Pressed[] = [
    { name: 'floated-link', at: 'middle', section: `<a id="floated-link" href="#" style="float: right" onclick="return hears(this)">Edit</a>${blockOfThePage('A link beside it')}` },
    { name: 'block-button', at: 'right', section: blockHoldingAThing('A button', '<button id="block-button" style="display: block; width: 100%; padding: 12px" onclick="return hears(this)">Open</button>') },
    { name: 'text-field', at: 'middle', section: blockHoldingAThing('A field', '<textarea id="text-field" style="display: block; width: 90%; height: 40px" onfocus="hears(this)"></textarea>') },
    { name: 'summary', at: 'right', section: blockHoldingAThing('A summary', '<details><summary id="summary" onclick="return hears(this)">The source</summary>Text.</details>') },
    { name: 'row-in-a-cell', at: 'right', section: `<div style="display: table"><div style="display: table-row">${blockHoldingAThing('A cell', '<div id="row-in-a-cell" onclick="return hears(this)">Open</div>', 'cell')}</div></div>` },
  ]
  const { heard, tall, said } = await pressedWhileItsBlockWaitsAndLoads(page, things, '.cell { display: table-cell; width: 300px }')
  expect(heard).toEqual(heardByAll(things))
  // Each block kept the room of its frame while its thing was pressed.
  expect(tall.map((height) => height >= 240)).toEqual(things.map(() => true))
  expect(said).toEqual([])
})

test('under a rule of the page that positions the spans of its blocks, a link in the sentence of a block is pressed while the diagram waits and while it loads; the block keeps its room unless the rule takes the room out of it', async ({ page }) => {
  test.setTimeout(420_000)
  const rules = '.relative span { position: relative } .fixed span { position: fixed; left: 0; top: 0; z-index: 7 } .fixed-for-good span { position: fixed !important; left: 0; top: 0; z-index: 7 }'
  const linkIn = (name: string, word: string): Pressed => ({ name, at: 'middle', section: blockHoldingAThing(name, ` <a id="${name}" href="#" onclick="return hears(this)">Open</a>`, word) })
  const things = [linkIn('under-relative', 'relative'), linkIn('under-fixed', 'fixed'), linkIn('under-fixed-for-good', 'fixed-for-good'), linkIn('under-no-rule', '')]
  const { heard, tall, said } = await pressedWhileItsBlockWaitsAndLoads(page, things, rules)
  expect(heard).toEqual(heardByAll(things))
  // A rule that the style of a box of the loader answers leaves the room standing; one that wins over that style leaves none.
  expect(tall.map((height) => height >= 240)).toEqual([true, true, false, true])
  expect(said).toEqual([])
})
