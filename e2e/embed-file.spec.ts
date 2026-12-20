import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE, VIEWER_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SHAPES_BOUND } from '../src/embed/viewer/stillBound.ts'

// The viewer as one file, as a browser runs it: the report page that the build writes beside the file, opened
// by its file address and from a server of plain files on this machine, and small pages of this file's own
// with the same file beside them. The build of this file is the build of `npm run build:viewer` with one
// thing more: the script of its frame ends with a handle that reads the document, so that a case can see
// that no hand changed it, and with a way to ask for an address from inside the frame, so that a case can see
// the frame's policy refuse it. The app is not in these pages, and no page may ask for more than itself and the file.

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
}

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { useDoc } from ${JSON.stringify(join(ROOT, 'src/store/docStore'))}
Object.assign(window, {
  __held: () => {
    const { doc, revision, past, future, dirty } = useDoc.getState()
    return { revision, shapes: Object.keys(doc.nodes).length, stepsBack: past.length, stepsForward: future.length, dirty }
  },
  __asks: (address) => fetch(address).then(() => 'answered', () => 'refused'),
})
`

/** The maker of blocks, loaded while this file runs: it imports its neighbours without their endings, which the type check of this folder does not follow. */
interface BlockKit {
  blockOf: (diagram: object) => { div: string }
}
let kit: BlockKit
let report: string
let diagram: { name: string; nodes: Record<string, Record<string, unknown>> }

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, entry })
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

/** A server of one page and the viewer's file, on this machine alone. The file is answered when `file` lets it go. */
async function served(page: string, file: Promise<void> = Promise.resolve()): Promise<string> {
  const viewer = readFileSync(join(FOLDER, VIEWER_FILE))
  const server = createServer((request, answer) => {
    if (request.url === '/page.html') answer.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page)
    else if (request.url === `/${VIEWER_FILE}`) void file.then(() => answer.writeHead(200, { 'content-type': 'text/javascript' }).end(viewer))
    else answer.writeHead(404).end()
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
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
const held = (stage: Frame): Promise<Held> => stage.evaluate(() => (window as unknown as { __held: () => Held }).__held())

/** How many pixels of a picture of the page are near a colour, inside a box. The picture is read back in the page itself. */
async function pixelsNear(page: Page, box: { x: number; y: number; width: number; height: number }, [red, green, blue]: [number, number, number]): Promise<number> {
  const picture = (await page.screenshot({ clip: box })).toString('base64')
  return page.evaluate(
    async ({ picture, red, green, blue }) => {
      const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
      const canvas = new OffscreenCanvas(drawn.width, drawn.height)
      const pen = canvas.getContext('2d')!
      pen.drawImage(drawn, 0, 0)
      const { data } = pen.getImageData(0, 0, drawn.width, drawn.height)
      let near = 0
      for (let at = 0; at < data.length; at += 4) if (Math.abs(data[at] - red) + Math.abs(data[at + 1] - green) + Math.abs(data[at + 2] - blue) < 30) near++
      return near
    },
    { picture, red, green, blue },
  )
}

/** The fill of the oven of the first page's diagram, which no other thing of the page wears. */
const OVEN: [number, number, number] = [0xe2, 0x67, 0x4a]
const boxOf = async (frame: Locator) => (await frame.boundingBox())!

for (const from of ['file', 'host'] as const) {
  test(`the report page, opened by its ${from} address, shows its diagram in one frame and asks for itself and the file alone`, async ({ page }) => {
    const { asked, may, said } = await opened(page, report, from)
    const block = blocks(page)
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
    await expect(block).toHaveAttribute(VIEWER_ATTRIBUTE, VERSION)
    await expect(framesIn(block)).toHaveAttribute('sandbox', 'allow-scripts')
    expect(await block.evaluate((element) => [element.childNodes.length, element.children[0].tagName])).toEqual([1, 'IFRAME'])
    await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(block)), OVEN)).toBeGreaterThan(500)
    expect(await held(stages(page)[0])).toEqual({ revision: expect.any(Number), shapes: Object.keys(diagram.nodes).length, stepsBack: 0, stepsForward: 0, dirty: false })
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

test('three blocks in one page show, each in a frame of its own', async ({ page }) => {
  const names = ['Orders', 'Billing', 'Stock']
  const { asked, may, said } = await opened(page, pageOf(names.map((name) => `<section style="width: 420px">${kit.blockOf({ ...diagram, name }).div}</section>`).join('<p>Between.</p>')))
  await expect(shown(page)).toHaveCount(3, { timeout: 90_000 })
  await expect(framesIn(page)).toHaveCount(3)
  for (const index of [0, 1, 2]) {
    await framesIn(page).nth(index).scrollIntoViewIfNeeded()
    await expect.poll(async () => pixelsNear(page, await boxOf(framesIn(page).nth(index)), OVEN)).toBeGreaterThan(100)
    expect((await held(stages(page)[index])).shapes).toBe(Object.keys(diagram.nodes).length)
  }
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

test('a div of the class that has no attribute gets no frame: it says that it holds no JSON and keeps its sentence', async ({ page }) => {
  const { said } = await opened(page, pageOf(`<div class="${BLOCK_CLASS.written}">No diagram here.</div>${kit.blockOf(diagram).div}`))
  await expect(shown(page)).toHaveCount(1, { timeout: 60_000 })
  const bare = blocks(page).first()
  await expect(bare).toHaveAttribute(STATE_ATTRIBUTE, 'no JSON')
  await expect(bare).toHaveAttribute(VIEWER_ATTRIBUTE, VERSION)
  await expect(bare).toHaveText('No diagram here.')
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
    ['a later version', '{"diagram":{"format":"superglass","version":999,"name":"From a later version"}}', REFUSED],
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
    expect(await stages(page)[index].evaluate(() => document.querySelectorAll('canvas').length), what).toBe(0)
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
