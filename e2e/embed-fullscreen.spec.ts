import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'

// An embedded diagram on the whole screen: a made-up page with the viewer's file beside it. The last control of
// the reader's bar asks the browser for the whole screen inside its press; the frame then fills the screen, the
// control says how to leave, and the way back ends in the same frame, as tall as before, with the same view
// and the same document. Where the page around the frame keeps the whole screen from it, by a rule of its own
// or by standing in a frame that was allowed none, the bar has no such control. A key pressed by the runner
// never reaches the browser's own Escape, so that way back is not tried here. The build of this file is the
// build of `npm run build:viewer` with one thing more: the script of its frame ends with a handle that says
// where the camera of the stage stands and what the two names of the control are.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-fullscreen')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { SCREEN_WORDS } from ${JSON.stringify(join(ROOT, 'src/embed/viewer/readerBarWords'))}
Object.assign(window, {
  __names: SCREEN_WORDS,
  __view: () => {
    const { camera } = bridge.store.getState()
    return [camera.zoom, ...camera.position.toArray()].map((part) => Math.round(part * 100))
  },
})
`

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object, options?: { height?: number }) => { div: string }
let diagram: object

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

/** How tall the block asks to stand: a small frame in a window of 700. */
const TALL = 300
/** The made-up page: a line of text, the block, a line of text, with the script line last. */
const report = (): string =>
  `<!doctype html><meta charset="utf-8"><title>The tide tables of the west quay</title><body style="margin: 0"><p style="height: 80px; margin: 0">High water was read at the lock gate.</p>${blockOf(diagram, { height: TALL }).div}<p style="margin: 0">The readings were entered at noon.</p>${SCRIPT_LINE}`

/** Lays a page in the folder of the viewer's file and answers its file address. */
function written(name: string, text: string): string {
  writeFileSync(join(FOLDER, name), text)
  return `${pathToFileURL(`${FOLDER}/`).href}${name}`
}

/** What a page says on its console that is an error or a warning, and what it throws, from here on. */
function heardOf(page: Page): string[] {
  const said: string[] = []
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  return said
}

/** The frame of the one block of a page, or of a page that stands in a frame of the page, once it shows its diagram. */
async function shownIn(within: Page | Frame): Promise<{ frame: Locator; stage: Frame }> {
  const block = within.locator(`div.${BLOCK_CLASS.written}`)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const frame = block.locator(`iframe[${FRAME_ATTRIBUTE}]`)
  return { frame, stage: (await (await frame.elementHandle())!.contentFrame())! }
}

const bar = (stage: Frame): Locator => stage.getByRole('toolbar')
const controls = (stage: Frame): Promise<(string | null)[]> => bar(stage).locator('button').evaluateAll((all) => all.map((control) => control.getAttribute('data-control')))
const FIVE = ['flat', 'space', 'fit', 'zoomOut', 'zoomIn']
const screenControl = (stage: Frame): Locator => stage.locator('[data-control="screen"]')
/** What the control of the whole screen says and shows: its name, whether it is pressed, and which picture it wears. */
const face = (stage: Frame): Promise<(string | null | undefined)[]> =>
  screenControl(stage).evaluate((control) => [control.getAttribute('aria-label'), control.getAttribute('aria-pressed'), /lucide-(expand|shrink)/.exec(control.querySelector('svg')?.getAttribute('class') ?? '')?.[1]])
/** The two names of the control, as the built file has them from the table of the app. */
const namesOf = (stage: Frame): Promise<{ ask: string; leave: string }> => stage.evaluate(() => (window as unknown as { __names: { ask: string; leave: string } }).__names)
const view = (stage: Frame): Promise<number[]> => stage.evaluate(() => (window as unknown as { __view: () => number[] }).__view())

/** The view of a stage once its camera has come to rest: two readings a moment apart that agree. */
async function atRest(stage: Frame): Promise<number[]> {
  let earlier: number[] = []
  await expect
    .poll(async () => {
      const [before, now] = [earlier, await view(stage)]
      earlier = now
      return before.join() === now.join()
    })
    .toBe(true)
  return earlier
}

/** Where the frame stands in its page and how large, and the size of the window of the page. */
const placed = (frame: Locator): Promise<{ box: number[]; window: number[] }> =>
  frame.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { box: [left, top, width, height].map(Math.round), window: [innerWidth, innerHeight] }
  })
/** What has the whole screen in the page: the name of its element, or nothing. */
const onTheScreen = (page: Page): Promise<string | null> => page.evaluate(() => document.fullscreenElement?.tagName ?? null)

test('the last control of the bar shows the diagram on the whole screen and brings the reader back to the same frame with the same view; nothing is loaded anew and no address is asked', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  const said = heardOf(page)
  await page.goto(written('tides.html', report()), { waitUntil: 'domcontentloaded' })
  const { frame, stage } = await shownIn(page)
  const names = await namesOf(stage)
  expect(names.ask).not.toBe(names.leave)
  await frame.hover()
  await expect(bar(stage)).toHaveCSS('opacity', '1')
  expect([await controls(stage), await face(stage), await screenControl(stage).getAttribute('aria-keyshortcuts')]).toEqual([[...FIVE, 'screen'], [names.ask, 'false', 'expand'], null])
  // Whatever the page says, no frame has the screen before a press.
  expect(await onTheScreen(page)).toBeNull()
  const before = { ...(await placed(frame)), view: await atRest(stage) }
  expect(before.box[3]).toBe(TALL)
  await stage.evaluate(() => Object.assign(window, { __sinceTheFirstLoad: true }))

  await screenControl(stage).click()
  await expect.poll(() => onTheScreen(page)).toBe('IFRAME')
  const filled = await placed(frame)
  expect(filled.box).toEqual([0, 0, ...filled.window])
  expect(await face(stage)).toEqual([names.leave, 'true', 'shrink'])
  // Nothing in the frame can be pressed to leave for another page while it has the screen.
  expect(await stage.locator('a[href], area[href], form').count()).toBe(0)

  await screenControl(stage).click()
  await expect.poll(() => onTheScreen(page)).toBeNull()
  expect([await placed(frame), await atRest(stage), await face(stage)]).toEqual([{ box: before.box, window: before.window }, before.view, [names.ask, 'false', 'expand']])

  // A screen that is taken away from outside the frame, as the browser does at Escape, turns the control back too.
  // The frame is small again and the pointer stands where the control was on the screen: it comes back over the frame.
  await frame.hover()
  await screenControl(stage).click()
  await expect.poll(() => onTheScreen(page)).toBe('IFRAME')
  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(() => face(stage)).toEqual([names.ask, 'false', 'expand'])
  expect([await placed(frame), await atRest(stage)]).toEqual([{ box: before.box, window: before.window }, before.view])

  expect(await stage.evaluate(() => (window as unknown as { __sinceTheFirstLoad?: boolean }).__sinceTheFirstLoad)).toBe(true)
  expect(asked.filter((address) => !address.startsWith(pathToFileURL(`${FOLDER}/`).href))).toEqual([])
  expect(said).toEqual([])
})

test('a page that keeps the whole screen from its frames by a rule of its own: the bar has its five controls and no sixth', async ({ page, baseURL }) => {
  // The page is answered by the runner under an address of its own, with the rule in its answer: no server is asked.
  const home = `${baseURL}/embed-fullscreen/`
  await page.route(`${home}**`, (route) =>
    route.request().url().endsWith(VIEWER_FILE)
      ? route.fulfill({ path: join(FOLDER, VIEWER_FILE), contentType: 'text/javascript' })
      : route.fulfill({ headers: { 'content-type': 'text/html', 'permissions-policy': 'fullscreen=()' }, body: report() }),
  )
  const said = heardOf(page)
  await page.goto(`${home}tides.html`, { waitUntil: 'domcontentloaded' })
  const { frame, stage } = await shownIn(page)
  await frame.hover()
  await expect(bar(stage)).toHaveCSS('opacity', '1')
  expect([await controls(stage), await frame.getAttribute('allowfullscreen')]).toEqual([FIVE, ''])
  expect(said).toEqual([])
})

test('a page that stands in a frame of another page that allows it no whole screen: no sixth control either', async ({ page }) => {
  written('tides-inside.html', report())
  const said = heardOf(page)
  await page.goto(written('almanac.html', `<!doctype html><meta charset="utf-8"><title>The almanac of the harbour</title><body style="margin: 0"><iframe id="tides" allow="fullscreen 'none'" src="tides-inside.html" style="width: 900px; height: 600px; border: 0"></iframe>`), { waitUntil: 'domcontentloaded' })
  const inner = (await (await page.locator('#tides').elementHandle())!.contentFrame())!
  const { frame, stage } = await shownIn(inner)
  await frame.hover()
  await expect(bar(stage)).toHaveCSS('opacity', '1')
  expect(await controls(stage)).toEqual(FIVE)
  expect(said).toEqual([])
})

test('the built text of the viewer draws no link that can be pressed and opens no window: a document of a stranger cannot come to stand in a frame that may have the screen', () => {
  const built = readFileSync(join(FOLDER, VIEWER_FILE), 'utf8')
  // An element is drawn by a call whose first word is its name: an anchor or an area of a map is never one.
  expect(built.match(/\(\s*["'`](?:a|area)["'`]\s*,\s*[{\w]/g)).toBeNull()
  expect(built.match(/\b(?:window|self|globalThis|top|parent)\.open\s*\(/g)).toBeNull()
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  /** A page that is taller than its window, so that there is a page to scroll under a finger. */
  const longReport = (): string => report().replace(SCRIPT_LINE, `<p style="height: 1400px; margin: 0">The log of the night watch follows.</p>${SCRIPT_LINE}`)
  /** How far the page has been scrolled down. */
  const scrolled = (page: Page): Promise<number> => page.evaluate(() => Math.round(scrollY))
  /** What script has written of style on the frame's root and on the box of its canvas, the count of the frame's sheets, and what the root says of a touch. */
  const styled = (stage: Frame): Promise<{ written: (string | null | undefined)[]; sheets: number; root: string }> =>
    stage.evaluate(() => ({
      written: [document.documentElement.getAttribute('style'), document.querySelector('canvas')?.parentElement?.getAttribute('style')],
      sheets: document.adoptedStyleSheets.length,
      root: getComputedStyle(document.documentElement).touchAction,
    }))

  /** How far the drawing went on the screen between two views that look straight down, in pixels: the way of the camera over the ground by its zoom. */
  const wentBy = ([zoom, x, , z]: number[], [, toX, , toZ]: number[]): number => Math.round((Math.hypot(toX - x, toZ - z) / 100) * (zoom / 100))
  /** How far a finger is drawn up, in pixels, and in how many moves. */
  const DRAWN = { by: 200, moves: 10 }

  /** One finger laid on the middle of the frame, drawn up and lifted, as the browser's own door for touches makes it. */
  async function fingerDrawnUp(page: Page, frame: Locator): Promise<void> {
    const box = (await frame.boundingBox())!
    const at = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
    const hand = await page.context().newCDPSession(page)
    await hand.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
    for (let move = 1; move <= DRAWN.moves; move += 1) await hand.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y - (move * DRAWN.by) / DRAWN.moves }] })
    await hand.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await hand.detach()
  }

  test('one finger drawn up over the diagram scrolls the page while the frame is small and moves the drawing while the frame has the whole screen; the sheet of the frame says so alone', async ({ page }) => {
    const said = heardOf(page)
    await page.goto(written('tides-long.html', longReport()), { waitUntil: 'domcontentloaded' })
    const { frame, stage } = await shownIn(page)
    const small = { view: await atRest(stage), styled: await styled(stage) }
    expect(small.styled.root).toBe('pan-y')

    // In the small frame the finger is the page's: the page goes up, and the browser takes the touch from the stage after its first move.
    await fingerDrawnUp(page, frame)
    await expect.poll(() => scrolled(page)).toBeGreaterThan(150)
    expect(wentBy(small.view, await atRest(stage))).toBeLessThanOrEqual((2 * DRAWN.by) / DRAWN.moves)
    await page.evaluate(() => scrollTo(0, 0))

    await frame.hover()
    await expect(bar(stage)).toHaveCSS('opacity', '1')
    await screenControl(stage).click()
    await expect.poll(() => onTheScreen(page)).toBe('IFRAME')
    // The browser turned the rule of the root on: nothing was written on an element and no sheet came.
    expect(await styled(stage)).toEqual({ ...small.styled, root: 'none' })
    const filled = { view: await atRest(stage), scrolled: await scrolled(page) }

    // On the whole screen the same finger is the stage's: the drawing goes with it the whole way and the page stays.
    await fingerDrawnUp(page, frame)
    await expect.poll(async () => wentBy(filled.view, await view(stage))).toBeGreaterThan(150)
    expect(await scrolled(page)).toBe(filled.scrolled)

    await frame.hover()
    await expect(bar(stage)).toHaveCSS('opacity', '1')
    await screenControl(stage).click()
    await expect.poll(() => onTheScreen(page)).toBeNull()
    expect(await styled(stage)).toEqual(small.styled)

    // Small again, the finger is the page's again.
    await page.evaluate(() => scrollTo(0, 0))
    const back = await atRest(stage)
    await fingerDrawnUp(page, frame)
    await expect.poll(() => scrolled(page)).toBeGreaterThan(150)
    expect(wentBy(back, await atRest(stage))).toBeLessThanOrEqual((2 * DRAWN.by) / DRAWN.moves)
    expect(said).toEqual([])
  })
})
