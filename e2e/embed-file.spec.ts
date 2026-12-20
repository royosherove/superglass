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
import { FRAME_ATTRIBUTE, PORT_WORD, STAGE_MOUNTED, STATE_ATTRIBUTE, TOKEN_META, VIEWER_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SENTENCES } from '../src/embed/loader/viewerSentences.ts'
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
let diagram: { name: string; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, unknown>> }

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

test('a press on a shape selects nothing and leaves the picture as it was, and a drag that begins on the shape moves the view', async ({ page }) => {
  const { said } = await opened(page, report)
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const box = await boxOf(framesIn(page))
  const [stage] = stages(page)
  await expect.poll(() => pixelsNear(page, box, OVEN)).toBeGreaterThan(500)
  const oven = (await nearIn(page, box, OVEN)).middle
  await page.mouse.move(oven.x, oven.y)
  // The picture with the pointer at rest on the oven: two pictures in a row that are the same.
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
  await page.mouse.dblclick(oven.x, oven.y)
  expect((await held(stage)).selected, 'after a press and a double press').toBe(0)
  await expect.poll(async () => (await page.screenshot({ clip: box })).equals(before), { message: 'the picture after the press is the picture before it' }).toBe(true)

  const leftHalf = { ...box, width: box.width / 2 - 40 }
  expect(await pixelsNear(page, leftHalf, OVEN)).toBe(0)
  await page.mouse.down()
  for (const step of [1, 2, 3, 4]) await page.mouse.move(oven.x - step * 60, oven.y)
  await page.mouse.up()
  await expect.poll(() => pixelsNear(page, leftHalf, OVEN)).toBeGreaterThan(500)
  expect(await held(stage)).toEqual({ revision: expect.any(Number), shapes: Object.keys(diagram.nodes).length, stepsBack: 0, stepsForward: 0, dirty: false, selected: 0 })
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
