import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, PLAYS_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { INSIDE_WORDS } from '../src/embed/viewer/insideWords.ts'
import { heardOf, rested, ROOT, viewerWith } from './embedKit.ts'
import type { ViewerBuilt } from './embedKit.ts'
import { tellPlatform } from './keys.ts'

// The reader of an embedded diagram turns its 3D view and plays it: a made-up page with the viewer's file beside
// it. The view cube stands in the corner of the 3D view and turns it by a click and by a drag; a line beside it
// says how to turn the view on the keyboard at hand, each gesture that it names is made here, and it goes after
// the first turn; Play sets the dots of the data flow in motion and Stop takes them away, and nothing of it
// changes the drawing. The script of the frame ends with a handle that says which way the camera looks.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const FOLDER = join(ROOT, 'test-results', 'embed-turn-play')
const from = (file: string): string => JSON.stringify(join(ROOT, file))
const HANDLE = `import { bridge } from ${from('src/scene/bridge')}
import { useSim } from ${from('src/sim/simStore')}
import { useDoc } from ${from('src/store/docStore')}
Object.assign(window, {
  __looks: () => {
    const { camera } = bridge.store.getState()
    return camera.getWorldDirection(camera.position.clone()).toArray().map((part) => Math.round(part * 1000))
  },
  __far: () => bridge.camera.getPose().position.reduce((sum, at, axis) => sum + (at - bridge.camera.getPose().target[axis]) ** 2, 0) ** 0.5,
  __at: () => bridge.camera.getPose().target.map(Math.round),
  __dots: () => useSim.getState().stats.inFlight,
  __file: () => JSON.stringify([useDoc.getState().revision, useDoc.getState().dirty, useDoc.getState().doc]),
})
`

let built: ViewerBuilt
test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  built = await viewerWith(FOLDER, HANDLE)
})

interface Place {
  x: number
  y: number
}

interface Shown {
  frame: Locator
  stage: Frame
  box: { x: number; y: number; width: number; height: number }
  said: string[]
}

/** A page with one block, once it shows its diagram. */
async function opened(page: Page, block: string, wide = '100%'): Promise<Shown> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(
    join(FOLDER, name),
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>The night bakery</title><body style="margin: 0"><p style="height: 60px; margin: 0">Loaves were counted at the door.</p><div style="width: ${wide}">${block}</div><p style="height: 1400px">The count was entered at noon.</p><script async src="${VIEWER_FILE}"></script>`,
  )
  const said = heardOf(page)
  await page.goto(`${pathToFileURL(`${FOLDER}/`).href}${name}`, { waitUntil: 'domcontentloaded' })
  const holder = page.locator(`div.${BLOCK_CLASS.written}`)
  await expect(holder).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const frame = holder.locator(`iframe[${FRAME_ATTRIBUTE}]`)
  return { frame, stage: (await (await frame.elementHandle())!.contentFrame())!, box: (await frame.boundingBox())!, said }
}

const in3d = (page: Page): Promise<Shown> => opened(page, built.blockOf(built.diagram, { view: '3d', height: 480 }).div)
const asked = <T>(stage: Frame, what: '__at' | '__far' | '__looks' | '__dots' | '__file'): Promise<T> => stage.evaluate((name) => (window as unknown as Record<string, () => T>)[name](), what)
const looks = (stage: Frame): Promise<number[]> => rested(() => asked<number[]>(stage, '__looks'))
const line = (stage: Frame): Locator => stage.getByRole('note')
const play = (stage: Frame): Locator => stage.locator('[data-control="play"]')
/** The middle of the cube, which stands 60 px in from the foot and the right of a frame of this size. */
const cubeIn = ({ box }: Shown): { x: number; y: number } => ({ x: box.x + box.width - 60, y: box.y + box.height - 60 })

async function drag(page: Page, at: { x: number; y: number }, across: number, down: number, button: 'left' | 'right' = 'left'): Promise<void> {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ button })
  await page.mouse.move(at.x + across, at.y + down, { steps: 6 })
  await page.mouse.up({ button })
}

test('the cube stands in the 3D view: a click on it looks from there, a drag on it turns the view, and in the flat view it is gone', async ({ page }) => {
  const shown = await in3d(page)
  const { stage, said } = shown
  const cube = cubeIn(shown)
  const [first, file] = [await looks(stage), await asked<string>(stage, '__file')]
  // The face at the top, near the upper corner of the cube.
  await page.mouse.click(cube.x, cube.y - 22)
  await expect.poll(async () => (await asked<number[]>(stage, '__looks'))[1]).toBeLessThan(-990)
  const fromAbove = await looks(stage)
  await drag(page, cube, -40, -50)
  const dragged = await looks(stage)
  expect([fromAbove.join() !== first.join(), dragged.join() !== fromAbove.join(), await asked<string>(stage, '__file')]).toEqual([true, true, file])

  // In the flat view the same place is the drawing's: a click there turns nothing.
  // The end of a press on the cube is lost, as to a menu of the system: a move with no button held turns nothing, and the next drag moves the view.
  await stage.evaluate(() => window.addEventListener('pointerup', (up) => up.stopImmediatePropagation(), { capture: true, once: true }))
  await page.mouse.move(cube.x, cube.y)
  await page.mouse.down()
  await page.mouse.up()
  const rest = await looks(stage)
  await page.mouse.move(cube.x - 40, cube.y - 30, { steps: 4 })
  expect(await looks(stage)).toEqual(rest)
  const at = await asked<number[]>(stage, '__at')
  await drag(page, { x: shown.box.x + 300, y: shown.box.y + 250 }, 90, 0)
  await expect.poll(() => asked<number[]>(stage, '__at')).not.toEqual(at)

  // The key turns the view with the pointer on the cube: the hand of the cursor goes with the cube.
  const cursor = () => stage.locator('canvas').evaluate((canvas) => canvas.style.cursor)
  await page.mouse.move(cube.x + 1, cube.y)
  await expect.poll(cursor).toBe('pointer')
  await page.keyboard.press('2')
  await expect(stage.locator('[data-turn-hint]')).toHaveCount(0)
  expect(await cursor()).toBe('')
  const flat = await looks(stage)
  await page.mouse.click(cube.x, cube.y - 22)
  expect([await looks(stage), said]).toEqual([flat, []])
})

for (const [platform, key] of [
  ['mac', 'Option'],
  ['windows', 'Alt'],
] as const) {
  test(`on ${platform} the line names ${key} and the right button, and both turn the view; it goes after the first turn, and the question mark brings it back`, async ({ page }) => {
    await tellPlatform(page, platform)
    const shown = await in3d(page)
    const { stage, box, said } = shown
    // The diagram holds a shape with a diagram in it, so the line ends with how to go inside.
    await expect(line(stage)).toHaveText(`To turn the diagram, hold ${key} and drag, or right-drag. Or drag the cube. ${INSIDE_WORDS.click}`)
    const at = { x: box.x + 300, y: box.y + 260 }
    const first = await looks(stage)
    // A plain drag moves the view and turns nothing: the line stays.
    await drag(page, at, 60, 10)
    expect(await looks(stage)).toEqual(first)
    await expect(line(stage)).toHaveCount(1)
    await page.keyboard.down('Alt')
    await drag(page, at, 120, 10)
    await page.keyboard.up('Alt')
    const turned = await looks(stage)
    await expect(line(stage)).toHaveCount(0)
    await drag(page, at, 120, 10, 'right')
    expect([turned.join() !== first.join(), (await looks(stage)).join() !== turned.join()]).toEqual([true, true])

    await stage.getByRole('button', { name: 'How to turn the diagram' }).click()
    await expect(line(stage)).toHaveCount(1)
    await stage.getByRole('button', { name: 'Close this hint' }).click()
    await expect(line(stage)).toHaveCount(0)
    expect(said).toEqual([])
  })
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 700 } })

  test('the line says a finger drawn sideways and the cube, and both turn the view; nothing over the drawing lies on another', async ({ page }) => {
    const { stage, box, said } = await opened(page, built.blockOf(built.diagram, { view: '3d', height: 420 }).div)
    await expect(line(stage)).toHaveText(`To turn the diagram, drag one finger sideways. Or tap the cube. ${INSIDE_WORDS.tap}`)
    const boxes = await stage.locator('[role="toolbar"], [data-turn-hint]').evaluateAll((stood) => stood.map((one) => one.getBoundingClientRect()).map(({ left, top, right, bottom }) => [left, top, right, bottom]))
    const [bar, hint] = boxes[0][1] < boxes[1][1] ? boxes : [boxes[1], boxes[0]]
    expect([bar[0] >= 0, bar[2] <= box.width, bar[3] < hint[1], hint[0] >= 0, hint[2] <= box.width - 79, hint[3] <= box.height]).toEqual([true, true, true, true, true, true])

    const touch = await page.context().newCDPSession(page)
    const fingers = async (from: Place[], to: Place[]): Promise<void> => {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: from })
      for (let step = 1; step <= 8; step += 1) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: from.map((at, finger) => ({ x: at.x + ((to[finger].x - at.x) * step) / 8, y: at.y + ((to[finger].y - at.y) * step) / 8 })) })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    // Two fingers, one of them on the cube, zoom as anywhere on the drawing.
    const onTheCube = { x: box.x + box.width - 42, y: box.y + box.height - 42 }
    const beside = { x: onTheCube.x - 60, y: onTheCube.y - 120 }
    const near = await asked<number>(stage, '__far')
    await fingers([onTheCube, beside], [onTheCube, { x: beside.x - 80, y: beside.y - 80 }])
    await expect.poll(() => asked<number>(stage, '__far')).toBeLessThan(near * 0.9)
    // A finger that scrolls the page is no turn of the reader's: the line stays.
    await fingers([{ x: box.x + 60, y: box.y + 250 }], [{ x: box.x + 62, y: box.y + 90 }])
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
    await expect(line(stage)).toHaveCount(1)
    // The page comes to rest before it is laid at its head again: after a finger lets go it glides on for a moment.
    await page.evaluate(async () => {
      let before = -1
      while (before !== scrollY) {
        before = scrollY
        await new Promise((done) => setTimeout(done, 120))
      }
      scrollTo(0, 0)
    })
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
    const first = await looks(stage)
    const at = { x: box.x + 60, y: box.y + 200 }
    await fingers([at], [{ x: at.x + 160, y: at.y + 8 }])
    const turned = await looks(stage)
    await expect(line(stage)).toHaveCount(0)
    await page.touchscreen.tap(box.x + box.width - 42, box.y + box.height - 42 - 16)
    await expect.poll(async () => (await asked<number[]>(stage, '__looks')).join()).not.toBe(turned.join())
    expect([turned.join() !== first.join(), await page.evaluate(() => scrollY), said]).toEqual([true, 0, []])
  })
})

test('Play sets the dots in motion and Stop takes them away, by the control and by the space bar; it starts by nothing else, and the drawing is as it was', async ({ page }) => {
  const { frame, stage, box, said } = await opened(page, built.blockOf(built.diagram, { view: '2d', height: 480 }).div)
  await page.mouse.move(box.x + 30, box.y + box.height - 20)
  const picture = () => page.screenshot({ clip: { ...box, y: box.y + 60, height: box.height - 60 } })
  const file = await asked<string>(stage, '__file')
  await expect(play(stage)).toHaveAttribute('aria-label', 'Play the diagram')
  let before = await picture()
  await expect.poll(async () => { const now = await picture(); const same = now.equals(before); before = now; return same }).toBe(true)
  expect(await asked<number>(stage, '__dots')).toBe(0)

  await play(stage).click()
  await expect(play(stage)).toHaveAttribute('aria-label', 'Stop playing')
  await expect.poll(() => asked<number>(stage, '__dots')).toBeGreaterThan(0)
  const [one, other] = [await picture(), await page.waitForTimeout(300).then(picture)]
  expect(one.equals(other)).toBe(false)

  await play(stage).click()
  await expect(play(stage)).toHaveAttribute('aria-label', 'Play the diagram')
  await page.mouse.move(box.x + 30, box.y + box.height - 20)
  await expect.poll(async () => (await picture()).equals(before)).toBe(true)

  // The keyboard is in the frame, on no control.
  await page.mouse.click(box.x + 30, box.y + box.height - 20)
  await page.keyboard.press('Space')
  await expect(play(stage)).toHaveAttribute('aria-label', 'Stop playing')
  await page.keyboard.press('Space')
  await expect(play(stage)).toHaveAttribute('aria-label', 'Play the diagram')
  expect([await asked<string>(stage, '__file'), await page.evaluate(() => scrollY), await frame.count(), said]).toEqual([file, 0, 1, []])
})

test('a block that asks to play by itself plays as it opens, with Stop in sight; one press stops it and it stays stopped, in the flat view too', async ({ page }) => {
  const { frame, stage, box, said } = await opened(page, built.blockOf(built.diagram, { view: '3d', play: 'auto', height: 480 }).div)
  await expect.poll(() => asked<number>(stage, '__dots')).toBeGreaterThan(0)
  expect(await page.locator(`div.${BLOCK_CLASS.written}[${PLAYS_ATTRIBUTE}]`).count()).toBe(1)
  await expect(stage.getByRole('toolbar')).toHaveCSS('opacity', '1')
  await play(stage).click()
  await page.mouse.move(box.x + 5, box.y + box.height + 40)
  await expect(play(stage)).toHaveAttribute('aria-label', 'Play the diagram')
  await stage.getByRole('button', { name: '2D view' }).click()
  await page.waitForTimeout(600)
  expect([await asked<number>(stage, '__dots'), await frame.count(), said]).toEqual([0, 1, []])
  await expect(stage.getByRole('toolbar')).toHaveCSS('opacity', '1')
})

test('a diagram that its reader stopped stays stopped when the browser takes its graphics away and it is laid anew', async ({ page }) => {
  const { frame, stage } = await opened(page, built.blockOf(built.diagram, { view: '3d', play: 'auto', height: 480 }).div)
  await expect.poll(() => asked<number>(stage, '__dots')).toBeGreaterThan(0)
  await play(stage).click()
  await stage.evaluate(() => (document.querySelector('canvas')!.getContext('webgl2') as WebGL2RenderingContext).getExtension('WEBGL_lose_context')!.loseContext())
  await expect.poll(async () => (await (await frame.elementHandle())?.contentFrame()) !== stage).toBe(true)
  await expect(page.locator(`div.${BLOCK_CLASS.written}`)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  await page.waitForTimeout(600)
  const anew = (await (await frame.elementHandle())!.contentFrame())!
  await expect(play(anew)).toHaveAttribute('aria-label', 'Play the diagram')
  expect(await asked<number>(anew, '__dots')).toBe(0)
})

test.describe('where less motion is asked', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('a block that asks to play by itself stands still, with Play there to press', async ({ page }) => {
    const { stage, said } = await opened(page, built.blockOf(built.diagram, { view: '3d', play: 'auto', height: 480 }).div)
    await page.waitForTimeout(600)
    expect(await asked<number>(stage, '__dots')).toBe(0)
    await play(stage).click()
    await expect.poll(() => asked<number>(stage, '__dots')).toBeGreaterThan(0)
    expect(said).toEqual([])
  })
})

test('a drawing with nothing to play has no Play, and the space bar plays nothing', async ({ page }) => {
  const { stage, box, said } = await opened(page, built.blockOf({ ...built.diagram, edges: {}, diagrams: {} }, { view: '2d', play: 'auto', height: 480 }).div)
  await page.mouse.click(box.x + 30, box.y + box.height - 20)
  expect([await play(stage).count(), await page.locator(`[${PLAYS_ATTRIBUTE}]`).count()]).toEqual([0, 0])
  await page.keyboard.press('Space')
  expect([await asked<number>(stage, '__dots'), said]).toEqual([0, []])
})

test('a low frame says unasked how to turn the view alone, on a plate no higher than that of a diagram that holds none; the question mark brings how to go inside too', async ({ page }) => {
  const low = async (diagram: object): Promise<{ stage: Frame; said: string[]; tall: number }> => {
    const { stage, said } = await opened(page, built.blockOf(diagram, { view: '3d', height: 240 }).div, '366px')
    await expect(line(stage)).toHaveText(/^To turn the diagram, .* Or drag the cube\.$/)
    return { stage, said, tall: (await stage.locator('[data-turn-hint]').boundingBox())!.height }
  }
  const flat = await low({ ...built.diagram, nodes: Object.fromEntries(Object.entries(built.diagram.nodes).map(([id, { explodesTo: _inside, ...node }]) => [id, node])) })
  const holds = await low(built.diagram)
  expect(holds.tall).toBe(flat.tall)
  await holds.stage.getByRole('button', { name: 'Close this hint' }).click()
  await holds.stage.getByRole('button', { name: 'How to turn the diagram' }).click()
  await expect(line(holds.stage)).toContainText(INSIDE_WORDS.click)
  expect([...flat.said, ...holds.said]).toEqual([])
})

test('a frame too small for the cube has neither the cube nor the line', async ({ page }) => {
  const { stage, box, said } = await opened(page, built.blockOf(built.diagram, { view: '3d', height: 170 }).div, '270px')
  await expect(stage.locator('[data-turn-hint]')).toHaveCount(0)
  const before = await looks(stage)
  await page.mouse.click(box.x + box.width - 42, box.y + box.height - 42)
  expect([await looks(stage), said]).toEqual([before, []])
})

// The blocks that were pasted into pages before there was a cube, a line or a Play, each to the letter.
for (const kept of ['pastedEveryOption', 'pastedViewsAndLayers', 'pastedDiagramInside', 'pastedSmallest', 'pastedNotShownAtFirst', 'pastedStoredModel']) {
  test(`the kept block ${kept} is shown, asks for nothing and says nothing`, async ({ page }) => {
    const [div] = readFileSync(join(ROOT, 'src/embed/pastedV1', `${kept}.html`), 'utf8').split('\n')
    const { stage, said } = await opened(page, div)
    await expect(stage.getByRole('toolbar')).toHaveCount(1)
    expect([await asked<number>(stage, '__dots'), said]).toEqual([0, []])
  })
}
