import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { TOUCH_STANDS } from '../src/embed/viewer/readerBarShows.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SHAPES_BOUND } from '../src/embed/viewer/stillBound.ts'
import { TECH } from '../src/name.mjs'
import { CLICK_TRAVEL, DEFAULT_GESTURES, give } from '../src/pointer/gestures.ts'

// A diagram as a guest in a page of a person's own: a made-up report with two diagrams, text above, between
// and under them, opened by its file address with the viewer's file beside it. The build of this file is the
// build of `npm run build:viewer` with one thing more: the script of its frame ends with a handle that reads
// where the camera stands, which camera it is and the revision of the drawing, so that a case can see whether a
// wheel or a control of the bar moved the view, and that nothing changed the drawing; and with it which way the
// camera looks, where a place of the ground is drawn, which shape the pointer is on and which diagram is open.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-manners')
const SCRIPT_LINE = `<script async src="${VIEWER_FILE}"></script>`

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { useDoc } from ${JSON.stringify(join(ROOT, 'src/store/docStore'))}
import { useUI } from ${JSON.stringify(join(ROOT, 'src/store/uiStore'))}
const drawnAt = (place) => {
  const { camera, gl } = bridge.store.getState()
  const box = gl.domElement.getBoundingClientRect()
  place.project(camera)
  return { x: box.left + ((place.x + 1) / 2) * box.width, y: box.top + ((1 - place.y) / 2) * box.height }
}
Object.assign(window, {
  __looks: () => {
    const { camera } = bridge.store.getState()
    return camera.getWorldDirection(camera.position.clone()).toArray().map((part) => Math.round(part * 1000))
  },
  __ground: ({ x, y }) => {
    const { camera, gl } = bridge.store.getState()
    const box = gl.domElement.getBoundingClientRect()
    const through = (depth) => camera.position.clone().set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2, depth).unproject(camera)
    const [near, far] = [through(-1), through(1)]
    const part = near.y / (near.y - far.y)
    return { x: near.x + (far.x - near.x) * part, z: near.z + (far.z - near.z) * part }
  },
  __drawnAt: ({ x, z }) => drawnAt(bridge.store.getState().camera.position.clone().set(x, 0, z)),
  __marks: () => {
    const at = []
    bridge.store.getState().scene.traverse((thing) => {
      if (thing.name === 'node-badge') at.push(drawnAt(thing.getWorldPosition(thing.position.clone())))
    })
    return at
  },
  __hovered: () => useUI.getState().hoveredNodeId,
  __open: () => useDoc.getState().doc.openDiagramId ?? null,
  __camera: () => bridge.store.getState().camera.type,
  __revision: () => useDoc.getState().revision,
  __view: () => {
    const { camera } = bridge.store.getState()
    return [camera.zoom, ...camera.position.toArray()].map((part) => Math.round(part * 100))
  },
})
`

/** What this file reads of the sources while it runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
let blockOf: (diagram: object) => { div: string }
let sentences: Record<'no JSON' | 'no diagram' | 'too long' | 'newer' | 'no graphics', string>
let diagram: { name: string; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, unknown>> }

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  const source = (file: string) => import(pathToFileURL(join(ROOT, 'src/embed', file)).href)
  ;({ blockOf } = await source('block/blockTestkit.ts'))
  ;({ SENTENCES: sentences } = await source('loader/viewerSentences.ts'))
  diagram = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
})

const paragraphs = (count: number): string => '<p style="height: 280px; margin: 0 16px">Loaves baked on Tuesday were counted at the oven door.</p>'.repeat(count)

/** The made-up report: what stands in its body between a short text above and a long text under, with the script line last. */
const reportOf = (...parts: string[]): string =>
  `<!doctype html><meta charset="utf-8"><title>The bakery in week nine</title><body style="margin: 0"><h1>The bakery in week nine</h1>${parts.join('<p>The second line was added in spring.</p>')}${paragraphs(8)}${SCRIPT_LINE}`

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
const view = (stage: Frame): Promise<number[]> => stage.evaluate(() => (window as unknown as { __view: () => number[] }).__view())
const scrolled = (page: Page): Promise<number> => page.evaluate(() => Math.round(window.scrollY))
/** How many lines a frame says at this moment. */
const saidNow = (stage: Frame): Promise<number> => stage.locator('[role="status"]').count()
const bar = (stage: Frame): Locator => stage.getByRole('toolbar')
const control = (stage: Frame, name: 'flat' | 'space' | 'fit' | 'zoomOut' | 'zoomIn'): Locator => stage.locator(`[data-control="${name}"]`)
const cameraOf = (stage: Frame): Promise<string> => stage.evaluate(() => (window as unknown as { __camera: () => string }).__camera())
const revisionOf = (stage: Frame): Promise<number> => stage.evaluate(() => (window as unknown as { __revision: () => number }).__revision())

/** How near the camera of a stage is to its drawing in the flat view, at this moment. */
const nearness = async (stage: Frame): Promise<number> => (await view(stage))[0]

/**
 * The view of a stage once its camera has come to rest: two readings a moment apart that agree. A camera that
 * was told to move may not have begun: a case waits for the move itself first, then asks this.
 */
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

/** The report with two diagrams, both shown, the pointer over the middle of the first. */
async function twoDiagrams(page: Page): Promise<{ first: Frame; second: Frame; at: { x: number; y: number }; said: string[] }> {
  const errors = await opened(page, reportOf(blockOf(diagram).div, blockOf({ ...diagram, name: 'The second line' }).div))
  // A frame out of sight draws nothing until it is in sight, and the second is out of sight once the first has its frame.
  for (const index of [0, 1]) {
    await blocks(page).nth(index).scrollIntoViewIfNeeded()
    await expect(blocks(page).nth(index)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  const box = (await frameIn(blocks(page).nth(0)).boundingBox())!
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x, at.y)
  return { first: await stageOf(blocks(page).nth(0)), second: await stageOf(blocks(page).nth(1)), at, said: errors }
}

/** A wait in which a camera that was told to zoom would have moved. */
const A_MOVE = 600

test('the plain wheel over a diagram zooms it about the pointer, as on the canvas of the app; the page stands where it stood, the other diagram as it was, and no line is said', async ({ page }) => {
  const { first, second, at, said: errors } = await twoDiagrams(page)
  const before = { first: await atRest(first), second: await view(second) }
  // Off the middle of the diagram: a zoom about the pointer moves the camera sideways too.
  await page.mouse.move(at.x - 200, at.y - 60)
  await page.mouse.wheel(0, -240)
  await expect.poll(() => nearness(first)).toBeGreaterThan(before.first[0])
  const near = await atRest(first)
  expect(near.slice(1)).not.toEqual(before.first.slice(1))
  await page.mouse.wheel(0, 480)
  await expect.poll(() => nearness(first)).toBeLessThan(near[0])
  expect([await scrolled(page), await view(second), await saidNow(first)]).toEqual([0, before.second, 0])
  expect(errors).toEqual([])
})

/** Turns the wheel over a diagram, away from it, until its camera comes no farther; answers with the view at that end. */
async function zoomedOutToTheEnd(page: Page, stage: Frame): Promise<number[]> {
  let [earlier, now] = [[] as number[], await atRest(stage)]
  for (let turn = 0; turn < 40 && earlier.join() !== now.join(); turn += 1) {
    earlier = now
    for (let step = 0; step < 5; step += 1) await page.mouse.wheel(0, 240)
    await page.waitForTimeout(A_MOVE)
    now = await atRest(stage)
  }
  expect(now, 'the zoom out has an end').toEqual(earlier)
  return now
}

test('a wheel beside a diagram scrolls the page; over the diagram at its farthest zoom out, and over a control of its bar, it moves neither the page nor the diagram', async ({ page }) => {
  const { first, at, said: errors } = await twoDiagrams(page)
  const box = (await frameIn(blocks(page).nth(0)).boundingBox())!
  // Over the heading above the diagram.
  await page.mouse.move(at.x, box.y / 2)
  await page.mouse.wheel(0, 240)
  await expect.poll(() => scrolled(page)).toBe(240)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.mouse.move(at.x, at.y)
  const end = await zoomedOutToTheEnd(page, first)
  await page.mouse.wheel(0, 240)
  await page.waitForTimeout(A_MOVE)
  expect([await scrolled(page), await view(first)]).toEqual([0, end])
  await control(first, 'fit').hover()
  await page.mouse.wheel(0, 240)
  await page.waitForTimeout(A_MOVE)
  expect([await scrolled(page), await view(first), errors]).toEqual([0, end, []])
})

for (const [key, held] of [
  ['Ctrl', 'Control'],
  ['Cmd', 'Meta'],
] as const) {
  test(`${key} with the wheel zooms the diagram and not the page, and the diagram says no line`, async ({ page }) => {
    const { first, second, said: errors } = await twoDiagrams(page)
    const before = { first: await view(first), second: await view(second) }
    await page.keyboard.down(held)
    await page.mouse.wheel(0, -240)
    await page.keyboard.up(held)
    await expect.poll(() => view(first)).not.toEqual(before.first)
    expect([await scrolled(page), await view(second)]).toEqual([0, before.second])
    expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1)
    expect(await saidNow(first)).toBe(0)
    expect(errors).toEqual([])
  })
}

test('a right press on a diagram gives the menu of the browser; after a right drag the camera keeps the menu away', async ({ page }) => {
  const { first } = await twoDiagrams(page)
  /** Whether the ask for a menu, after a right press that moved so far, was refused by nobody. */
  const menuAfter = (moved: number): Promise<boolean> =>
    first.evaluate((moved) => {
      const canvas = document.querySelector('canvas')!
      const at = { clientX: 200, clientY: 200, bubbles: true, cancelable: true, button: 2, pointerId: 9, pointerType: 'mouse' }
      canvas.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 2 }))
      canvas.dispatchEvent(new PointerEvent('pointerup', { ...at, clientX: 200 + moved }))
      return canvas.dispatchEvent(new MouseEvent('contextmenu', { ...at, clientX: 200 + moved }))
    }, moved)
  expect([await menuAfter(0), await menuAfter(60), await menuAfter(1)]).toEqual([true, false, true])
})

type Point = { x: number; y: number }
/** A place of the ground of a drawing. */
type Place = { x: number; z: number }

/** What the handle of a frame answers beside the view, the camera and the revision. */
interface Handle {
  /** Which way the camera looks, in thousandths. */
  __looks: () => number[]
  /** The place of the ground that is drawn at a point of the frame. */
  __ground: (at: Point) => Place
  /** Where in the frame a place of the ground is drawn. */
  __drawnAt: (place: Place) => Point
  /** Where in the frame the marks of the shapes with a diagram inside are drawn. */
  __marks: () => Point[]
  __hovered: () => string | null
  __open: () => string | null
}

const asked = <Read extends keyof Handle>(stage: Frame, read: Read, ...told: Parameters<Handle[Read]>): Promise<ReturnType<Handle[Read]>> =>
  stage.evaluate(([read, told]) => ((window as unknown as Handle)[read] as (...all: unknown[]) => unknown)(...told), [read, told] as const) as Promise<ReturnType<Handle[Read]>>

/** The first diagram of the report in the view asked, at rest, with the way from a place of its ground to the page and back. */
async function diagramIn(page: Page, shown: 'flat' | 'space') {
  const { first: stage, at: middle, said } = await twoDiagrams(page)
  const box = (await frameIn(blocks(page).nth(0)).boundingBox())!
  if (shown === 'space') {
    const flat = await cameraOf(stage)
    await control(stage, 'space').click()
    await expect.poll(() => cameraOf(stage)).not.toBe(flat)
  }
  await atRest(stage)
  const drawnAt = async (place: Place): Promise<Point> => {
    const at = await asked(stage, '__drawnAt', place)
    return { x: box.x + at.x, y: box.y + at.y }
  }
  const under = (at: Point): Promise<Place> => asked(stage, '__ground', { x: at.x - box.x, y: at.y - box.y })
  return { stage, box, middle, said, drawnAt, under }
}

/** A press that travels: a few moves of the mouse with a button down, and a key held where one is named. */
async function dragged(page: Page, from: Point, by: Point, how: { button?: 'left' | 'right'; held?: 'Control' | 'Meta' } = {}): Promise<void> {
  if (how.held) await page.keyboard.down(how.held)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button: how.button })
  for (const step of [1, 2, 3, 4]) await page.mouse.move(from.x + (by.x * step) / 4, from.y + (by.y * step) / 4)
  await page.mouse.up({ button: how.button })
  if (how.held) await page.keyboard.up(how.held)
}

/** How far a point of the page lies from another, in pixels. */
const apart = (one: Point, other: Point): number => Math.hypot(one.x - other.x, one.y - other.y)

/** How far from the pointer a place may be drawn after a drag that began on it: the first pixels of a press are no drag yet. */
const WITH_THE_POINTER = 12

test.describe('with a mouse the view moves as on the canvas of the app', () => {
  for (const [name, shown] of [
    ['2D', 'flat'],
    ['3D', 'space'],
  ] as const) {
    test(`a left drag that begins on a shape pans the ${name} view and turns nothing, with Ctrl or Cmd held too, and the drawing stays as it was`, async ({ page }) => {
      const { stage, drawnAt, said } = await diagramIn(page, shown)
      const [revision, looked] = [await revisionOf(stage), await asked(stage, '__looks')]
      const proofing = diagram.nodes.n_proof.position as Place
      for (const [held, by] of [
        [undefined, { x: -200, y: 40 }],
        ['Control', { x: 200, y: -40 }],
        ['Meta', { x: -200, y: 40 }],
      ] as const) {
        const from = await drawnAt(proofing)
        await page.mouse.move(from.x, from.y)
        await expect.poll(() => asked(stage, '__hovered'), { message: 'the press begins on the shape' }).toBe('n_proof')
        await dragged(page, from, by, { held })
        await atRest(stage)
        expect(apart(await drawnAt(proofing), { x: from.x + by.x, y: from.y + by.y }), `${held ?? 'no key'}: the shape went with the pointer`).toBeLessThan(WITH_THE_POINTER)
        expect(await asked(stage, '__looks'), `${held ?? 'no key'}: the view did not turn`).toEqual(looked)
      }
      expect([await revisionOf(stage), said]).toEqual([revision, []])
    })

    test(`the wheel with no key zooms the ${name} view about the pointer: far from the middle of the frame, the place under the pointer stays under it`, async ({ page }) => {
      const { stage, box, drawnAt, under, said } = await diagramIn(page, shown)
      const pointer = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.7 }
      await page.mouse.move(pointer.x, pointer.y)
      for (const turn of [-240, 480]) {
        const [before, place] = [await atRest(stage), await under(pointer)]
        await page.mouse.wheel(0, turn)
        await expect.poll(() => view(stage)).not.toEqual(before)
        await atRest(stage)
        expect(apart(await drawnAt(place), pointer), `after a wheel of ${turn}`).toBeLessThanOrEqual(2)
      }
      expect([await scrolled(page), said]).toEqual([0, []])
    })
  }

  test('a right drag moves the flat view, which never turns, and turns the 3D view', async ({ page }) => {
    const { stage, middle, drawnAt, said } = await diagramIn(page, 'flat')
    const proofing = diagram.nodes.n_proof.position as Place
    const [looked, from] = [await asked(stage, '__looks'), await drawnAt(proofing)]
    await dragged(page, middle, { x: -120, y: 0 }, { button: 'right' })
    await atRest(stage)
    expect(apart(await drawnAt(proofing), { x: from.x - 120, y: from.y })).toBeLessThan(WITH_THE_POINTER)
    expect(await asked(stage, '__looks')).toEqual(looked)
    await control(stage, 'space').click()
    await expect.poll(() => cameraOf(stage)).not.toBe('OrthographicCamera')
    await atRest(stage)
    const inSpace = await asked(stage, '__looks')
    await dragged(page, middle, { x: -120, y: 0 }, { button: 'right' })
    await expect.poll(() => asked(stage, '__looks')).not.toEqual(inSpace)
    expect(said).toEqual([])
  })

  test('an arrangement of the gestures and a choice of scrolling that the browser keeps for the page change nothing in a diagram', async ({ page }) => {
    const arranged = JSON.stringify(give(DEFAULT_GESTURES, 'orbit', 'drag').gestures)
    const kept = Object.fromEntries(
      TECH.browserPrefix.read.flatMap((prefix: string) => [
        [`${prefix}pointer`, arranged],
        [`${prefix}scroll`, 'pan'],
      ]),
    )
    // Runs in the page and in every frame before its own script. A frame that has no storage keeps nothing.
    await page.addInitScript((kept) => {
      try {
        for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value)
      } catch {
        // Nothing to keep in.
      }
    }, kept)
    const { stage, box, middle, drawnAt, under, said } = await diagramIn(page, 'space')
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(kept)
    const looked = await asked(stage, '__looks')
    await dragged(page, middle, { x: -120, y: 30 })
    await atRest(stage)
    expect(await asked(stage, '__looks'), 'the left drag turned nothing').toEqual(looked)
    const pointer = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.7 }
    await page.mouse.move(pointer.x, pointer.y)
    const [before, place] = [await atRest(stage), await under(pointer)]
    await page.mouse.wheel(0, -240)
    await expect.poll(() => view(stage)).not.toEqual(before)
    await atRest(stage)
    expect(apart(await drawnAt(place), pointer), 'the wheel zoomed about the pointer').toBeLessThanOrEqual(2)
    await dragged(page, middle, { x: -120, y: 0 }, { button: 'right' })
    await expect.poll(() => asked(stage, '__looks'), { message: 'the right drag turned the view' }).not.toEqual(looked)
    expect(said).toEqual([])
  })

  test('a press on the mark of a shape that travels is a drag and opens nothing; a click on the mark still goes into its diagram', async ({ page }) => {
    const { stage, box, said } = await diagramIn(page, 'flat')
    const mark = async (): Promise<Point> => {
      const marks = await asked(stage, '__marks')
      expect(marks).toHaveLength(1)
      return { x: box.x + marks[0].x, y: box.y + marks[0].y }
    }
    for (const travel of [CLICK_TRAVEL + 2, 200]) {
      const from = await mark()
      await dragged(page, from, { x: -travel, y: 0 })
      await atRest(stage)
      // A press that opens a diagram would have begun to by now.
      await page.waitForTimeout(A_MOVE)
      expect(await asked(stage, '__open'), `after a press that travelled ${travel} pixels`).toBeNull()
    }
    const now = await mark()
    await page.mouse.click(now.x, now.y)
    await expect.poll(() => asked(stage, '__open')).toBe(diagram.nodes.n_oven.explodesTo)
    expect(said).toEqual([])
  })
})

test.describe('the bar of a reader', () => {
  test('stands only while the pointer is over its diagram: each of two diagrams has a bar of its own', async ({ page }) => {
    const { first, second, at } = await twoDiagrams(page)
    await expect(bar(first)).toHaveCSS('opacity', '1')
    await expect(bar(second)).toHaveCSS('opacity', '0')
    await page.mouse.move(at.x, 12)
    await expect(bar(first)).toHaveCSS('opacity', '0')
    await expect(bar(first)).toHaveCSS('pointer-events', 'none')
  })

  test('3D turns the diagram and 2D turns it back, in its own diagram alone, and says which is in use', async ({ page }) => {
    const { first, second, said: errors } = await twoDiagrams(page)
    const flat = await cameraOf(first)
    await control(first, 'space').click()
    await expect(control(first, 'space')).toHaveAttribute('aria-pressed', 'true')
    await expect(control(first, 'flat')).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => cameraOf(first)).not.toBe(flat)
    expect([await cameraOf(second), await control(second, 'space').getAttribute('aria-pressed')]).toEqual([flat, 'false'])
    await control(first, 'flat').click()
    await expect(control(first, 'flat')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => cameraOf(first)).toBe(flat)
    expect(errors).toEqual([])
  })

  test('the zooms bring the diagram nearer and farther and Fit frames it whole again; the page stays where it was and the drawing as it was', async ({ page }) => {
    const { first, said: errors } = await twoDiagrams(page)
    const revision = await revisionOf(first)
    await control(first, 'fit').click()
    const fitted = await atRest(first)
    await control(first, 'zoomIn').click()
    await expect.poll(() => nearness(first)).toBeGreaterThan(fitted[0])
    await atRest(first)
    await control(first, 'zoomOut').click()
    await control(first, 'zoomOut').click()
    await expect.poll(() => nearness(first)).toBeLessThan(fitted[0])
    await control(first, 'fit').click()
    await expect.poll(() => view(first)).toEqual(fitted)
    expect([await scrolled(page), await revisionOf(first), errors]).toEqual([0, revision, []])
  })

  test('the keyboard reaches the bar: it stands while a control has the focus, its keys turn, fit and zoom, and it goes when the focus moves on', async ({ page }) => {
    const { first, second, at } = await twoDiagrams(page)
    await page.mouse.move(at.x, 12)
    await expect(bar(first)).toHaveCSS('opacity', '0')
    await page.keyboard.press('Tab')
    await expect(control(first, 'flat')).toBeFocused()
    await expect(bar(first)).toHaveCSS('opacity', '1')
    const flat = await cameraOf(first)
    await page.keyboard.press('3')
    await expect(control(first, 'space')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('2')
    await expect.poll(() => cameraOf(first)).toBe(flat)
    await page.keyboard.press('1')
    const fitted = await atRest(first)
    await page.keyboard.press('=')
    await expect.poll(() => nearness(first)).toBeGreaterThan(fitted[0])
    await atRest(first)
    await page.keyboard.press('-')
    await page.keyboard.press('-')
    await expect.poll(() => nearness(first)).toBeLessThan(fitted[0])
    for (const name of ['space', 'fit', 'zoomOut', 'zoomIn'] as const) {
      await page.keyboard.press('Tab')
      await expect(control(first, name)).toBeFocused()
    }
    await page.keyboard.press('Enter')
    // The last control, which shows the diagram on the whole screen, has no key of its own: Tab reaches it.
    await page.keyboard.press('Tab')
    await expect(first.locator('[data-control="screen"]')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(control(second, 'flat')).toBeFocused()
    await expect(bar(first)).toHaveCSS('opacity', '0')
    await expect(bar(second)).toHaveCSS('opacity', '1')
  })
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  test('one finger drawn up over a diagram scrolls the page: the canvas and all that it stands in hand the browser their up and down', async ({ page }) => {
    const { first, at } = await twoDiagrams(page)
    const handed = await first.locator('canvas').evaluate((canvas) => {
      const said = new Set<string>()
      for (let within: Element | null = canvas; within; within = within.parentElement) said.add(getComputedStyle(within).touchAction)
      return [...said]
    })
    expect(handed).toEqual(['pan-y'])
    const hand = await page.context().newCDPSession(page)
    await hand.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
    for (let step = 1; step <= 10; step += 1) await hand.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y - step * 20 }] })
    await hand.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => scrolled(page)).toBeGreaterThan(150)
  })

  test('a touch on a diagram brings its bar for a while: a touch on 3D turns the diagram, and the bar goes once the finger has rested', async ({ page }) => {
    const { first, at } = await twoDiagrams(page)
    await page.mouse.move(at.x, 12)
    await expect(bar(first)).toHaveCSS('opacity', '0')
    await page.touchscreen.tap(at.x, at.y)
    await expect(bar(first)).toHaveCSS('opacity', '1')
    await control(first, 'space').tap()
    await expect(control(first, 'space')).toHaveAttribute('aria-pressed', 'true')
    await expect(bar(first)).toHaveCSS('opacity', '1')
    await expect(bar(first)).toHaveCSS('opacity', '0', { timeout: TOUCH_STANDS + 4000 })
  })

  test('the touch that brings the bar presses no control: a touch where 3D stands leaves the diagram flat, and the next touch there turns it', async ({ page }) => {
    const { first, at } = await twoDiagrams(page)
    await page.mouse.move(at.x, 12)
    await expect(bar(first)).toHaveCSS('opacity', '0')
    const place = (await control(first, 'space').boundingBox())!
    const on3d = { x: place.x + place.width / 2, y: place.y + place.height / 2 }
    await page.touchscreen.tap(on3d.x, on3d.y)
    await expect(bar(first)).toHaveCSS('opacity', '1')
    // The press that a browser makes of a touch comes after the touch has ended.
    await page.waitForTimeout(A_MOVE)
    await expect(control(first, 'flat')).toHaveAttribute('aria-pressed', 'true')
    await page.touchscreen.tap(on3d.x, on3d.y)
    await expect(control(first, 'space')).toHaveAttribute('aria-pressed', 'true')
  })
})

/** A block whose attribute holds this text as it stands, with a sentence inside. The text is plain ASCII without a single quotation mark. */
const blockHolding = (attribute: string): string => `<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}='${attribute}'>Made by the baker.</div>`

test.describe('a diagram that cannot be shown', () => {
  test('says why in one sentence in the place of the diagram, and its block says the state: damaged, no diagram, too large, made by a newer version', async ({ page }) => {
    const tooMany = Object.fromEntries(Array.from({ length: SHAPES_BOUND + 1 }, (_, index) => [`n_${index}`, { ...diagram.nodes.n_oven, id: `n_${index}`, label: `Tray ${index}` }]))
    const made: [state: keyof typeof sentences, block: string][] = [
      ['no JSON', blockHolding('{"diagram": {"format"')],
      ['no diagram', blockHolding('{"diagram":{"format":"a sheet of sums"}}')],
      ['too long', blockOf({ ...diagram, nodes: tooMany, edges: {} }).div],
      ['newer', blockOf({ ...diagram, version: 999 }).div],
    ]
    const errors = await opened(page, reportOf(...made.map(([, block]) => block)))
    for (const [index, [state]] of made.entries()) {
      const block = blocks(page).nth(index)
      await block.scrollIntoViewIfNeeded()
      await expect(block, state).toHaveAttribute(STATE_ATTRIBUTE, state, { timeout: 60_000 })
      const stage = await stageOf(block)
      await expect(stage.locator('body'), state).toHaveText(sentences[state])
      expect(await stage.evaluate(() => document.querySelectorAll('canvas').length), state).toBe(0)
      await frameIn(block).screenshot({ path: test.info().outputPath(`${state.replace(' ', '-')}.png`) })
    }
    expect(new Set(Object.values(sentences)).size).toBe(5)
    expect(errors).toEqual([])
  })

  /** The report with one diagram, in a browser that makes no 3D graphics: the block, once it has said so. */
  async function withoutGraphics(page: Page): Promise<Locator> {
    // Runs in every frame before its own script: this browser hands out no graphics of the kind the stage draws with.
    await page.addInitScript(() => {
      const made = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith('webgl') ? null : (made as (...all: unknown[]) => unknown).call(this, kind, ...rest)
      } as typeof made
    })
    await opened(page, reportOf(blockOf(diagram).div))
    const block = blocks(page).first()
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'no graphics', { timeout: 60_000 })
    return block
  }

  test('in a browser that makes no 3D graphics the diagram says so in its place', async ({ page }) => {
    const block = await withoutGraphics(page)
    await expect((await stageOf(block)).locator('body')).toHaveText(sentences['no graphics'])
  })

  test('a plain wheel over the sentence scrolls the page, and the frame says nothing about a zoom and has no bar', async ({ page }) => {
    const block = await withoutGraphics(page)
    const box = (await frameIn(block).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 60)
    await page.mouse.wheel(0, 240)
    await expect.poll(() => scrolled(page)).toBe(240)
    // The frame hears the wheel a moment after the page has scrolled.
    await page.waitForTimeout(A_MOVE)
    const frame = await stageOf(block)
    expect([await saidNow(frame), await bar(frame).count()]).toEqual([0, 0])
    await expect(frame.locator('body')).toHaveText(sentences['no graphics'])
  })

  test('a block that the page’s own script refuses says the same sentence under the sentence of whoever made it: no attribute, and a text past the bound', async ({ page }) => {
    const errors = await opened(page, reportOf(`<div class="${BLOCK_CLASS.written}">Made by the baker.</div>`, blockHolding(`{"diagram":"${'a'.repeat(BLOCK_BOUND)}"}`)))
    for (const [index, state] of (['no JSON', 'too long'] as const).entries()) {
      const block = blocks(page).nth(index)
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, state)
      await expect(block.locator('p')).toHaveText([sentences[state]])
      await expect(block).toHaveText(`Made by the baker.${sentences[state]}`)
      await expect(frameIn(block)).toHaveCount(0)
    }
    expect(errors).toEqual([])
  })
})

test.describe('the look', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`the bar over a diagram in 2D and in 3D, and in a narrow page, ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.emulateMedia({ colorScheme: scheme })
      const dark = scheme === 'dark' ? 'background: #16181d; color: #e6e6e6' : ''
      await opened(page, reportOf(blockOf(diagram).div).replace('<body style="margin: 0"', `<body style="margin: 0; ${dark}"`))
      const block = blocks(page).first()
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
      const stage = await stageOf(block)
      const pointerOver = async (): Promise<void> => {
        const box = (await frameIn(block).boundingBox())!
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
      }
      await pointerOver()
      await expect(bar(stage)).toHaveCSS('opacity', '1')
      await atRest(stage)
      const flat = await cameraOf(stage)
      await page.screenshot({ path: join(FOLDER, `look-bar-2d-${scheme}.png`) })
      await control(stage, 'space').click()
      await pointerOver()
      await expect.poll(() => cameraOf(stage)).not.toBe(flat)
      await atRest(stage)
      await page.screenshot({ path: join(FOLDER, `look-bar-3d-${scheme}.png`) })
      await page.setViewportSize({ width: 320, height: 640 })
      await pointerOver()
      await expect(bar(stage)).toHaveCSS('opacity', '1')
      await atRest(stage)
      await page.screenshot({ path: join(FOLDER, `look-bar-narrow-${scheme}.png`) })
    })
  }

  for (const scheme of ['light', 'dark'] as const) {
    test(`two of the sentences under a diagram, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      const dark = scheme === 'dark' ? 'background: #16181d; color: #e6e6e6' : ''
      const text = reportOf(blockOf(diagram).div, blockOf({ ...diagram, version: 999 }).div, blockHolding('{"diagram": {"format"')).replace('<body style="margin: 0"', `<body style="margin: 0; ${dark}"`)
      await opened(page, text)
      await expect(blocks(page).first()).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
      await blocks(page).nth(2).scrollIntoViewIfNeeded()
      for (const index of [1, 2]) await expect(blocks(page).nth(index)).toHaveAttribute(STATE_ATTRIBUTE, /^(newer|no JSON)$/, { timeout: 60_000 })
      // A window tall enough for both sentences.
      await page.setViewportSize({ width: 1000, height: 1400 })
      await blocks(page).nth(2).scrollIntoViewIfNeeded()
      // A frame that came into sight this moment is in the picture a moment later.
      await page.waitForTimeout(A_MOVE)
      await page.screenshot({ path: join(FOLDER, `look-sentences-${scheme}.png`) })
    })
  }
})
