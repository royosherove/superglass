import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'

// An embedded diagram in a block that changes its size, in a page of a person's own: a made-up page opened by
// its file address with the viewer's file beside it. A drawing that opened with its start view and that its
// reader has not moved shows the same part of itself in the larger block, larger, and the opening view again
// when the block is as it was, flat and through the lens. A view that its reader zoomed keeps its size, as a
// window of the app does, and a drawing with no start view is framed by its stage for every size. The build
// of this file is the build of `npm run build:viewer` with one thing more: the script of its frame ends with a
// handle that says what the stage shows.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-size')

const WITH_A_HANDLE = `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}
import { Vector3 } from 'three'
import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}
import { stageView } from ${JSON.stringify(join(ROOT, 'src/scene/stage/viewState'))}
import { useDoc } from ${JSON.stringify(join(ROOT, 'src/store/docStore'))}
Object.assign(window, {
  __seen: () => {
    const { camera, size } = bridge.store.getState()
    const across = (x: number, z: number) => ((new Vector3(x, 0, z).project(camera).x + 1) / 2) * size.width
    const down = (x: number, z: number) => ((1 - new Vector3(x, 0, z).project(camera).y) / 2) * size.height
    return {
      zoom: stageView.scale,
      centre: [stageView.targetX, stageView.targetZ],
      size: [size.width, size.height],
      shapes: Object.values(useDoc.getState().doc.nodes).map(({ label, position: { x, z }, size: { width } }) => ({
        name: label,
        wide: across(x + width / 2, z) - across(x - width / 2, z),
        inSight: across(x, z) >= 0 && across(x, z) <= size.width && down(x, z) >= 0 && down(x, z) <= size.height,
      })),
    }
  },
})
`

/** What the stage of a frame shows: its zoom in pixels a unit, the place at its centre, its size, and each shape with its width on the screen. */
interface Seen {
  zoom: number
  centre: [number, number]
  size: [number, number]
  shapes: { name: string; wide: number; inSight: boolean }[]
}

const [PRESS, CELLAR, STALL] = ['Apple press', 'Cider cellar', 'Farm stall']
const shape = (id: string, label: string, x: number): object => ({
  id,
  layerId: 'l_yard',
  kind: 'roundedBox',
  label,
  position: { x, z: 0 },
  lift: 0,
  size: { width: 120, depth: 80, height: 28 },
  rotation: 0,
  style: { fill: '#c9d98a', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 },
})

/** The start view of the made-up drawing: flat, over the press and the cellar. The stall lies outside it. */
const START = { zoom: 0.8, over: [-150, 0] as [number, number] }

/** The made-up drawing: three shapes in a row, and no start view. */
const ORCHARD = {
  format: 'superglass',
  version: 1,
  id: 'd_orchard',
  name: 'The orchard in autumn',
  settings: { background: '#16301f', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_yard', name: 'Yard', visible: true, locked: false, color: '#7fae5a' }],
  groundLayerId: 'l_yard',
  views: [] as object[],
  nodes: { n_press: shape('n_press', PRESS, -300), n_cellar: shape('n_cellar', CELLAR, 0), n_stall: shape('n_stall', STALL, 300) },
  edges: {},
}

/** The drawing with a start view from this place over the press and the cellar, flat or through the lens. */
const startingFrom = (position: [number, number, number], projection: 'orthographic' | 'perspective'): typeof ORCHARD => ({
  ...ORCHARD,
  views: [{ id: 'v_press', name: 'The press and the cellar', start: true, pose: { position, target: [START.over[0], 0, START.over[1]], projection, zoom: START.zoom } }],
})

/** How wide the part of the page that holds the block is at first, in pixels: the block is as wide, and five eighths as tall. */
const WIDE = 400

let blockOf: (diagram: object) => { div: string }

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-that-says-what-it-shows.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  ;({ blockOf } = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href))
})

/** What the stage shows once it is this wide and has this zoom, looked at in every picture. */
const seenAt = async (stage: Frame, wide: number, zoom: number): Promise<Seen> =>
  (
    await stage.waitForFunction(
      (asked) => {
        const seen = (window as unknown as { __seen: () => Seen }).__seen()
        return seen.size[0] === asked.wide && Math.abs(seen.zoom / asked.zoom - 1) < 1e-3 ? seen : false
      },
      { wide, zoom },
      { polling: 'raf', timeout: 30_000 },
    )
  ).jsonValue() as Promise<Seen>

/** What the stage shows once it is this wide and has shown one view at that width for twenty pictures. */
const seenAtRest = async (stage: Frame, wide: number): Promise<Seen> =>
  (
    await stage.waitForFunction(
      (asked) => {
        const kept = window as unknown as { __seen: () => Seen; __rested?: { zoom: number; wide: number; pictures: number } }
        const seen = kept.__seen()
        const still = kept.__rested?.zoom === seen.zoom && kept.__rested.wide === seen.size[0]
        kept.__rested = { zoom: seen.zoom, wide: seen.size[0], pictures: still ? kept.__rested!.pictures + 1 : 0 }
        return seen.size[0] === asked && kept.__rested.pictures >= 20 ? seen : false
      },
      wide,
      { polling: 'raf', timeout: 30_000 },
    )
  ).jsonValue() as Promise<Seen>

/** Lets the stage draw so many pictures. */
const pictures = (stage: Frame, count: number): Promise<void> =>
  stage.evaluate(
    (left) =>
      new Promise<void>((done) => {
        const draw = (): void => void (left-- > 0 ? requestAnimationFrame(draw) : done())
        draw()
      }),
    count,
  )

const inSight = (seen: Seen): string[] => seen.shapes.filter((one) => one.inSight).map((one) => one.name)
const wideOf = (seen: Seen, name: string): number => seen.shapes.find((one) => one.name === name)!.wide

/** The made-up page with one block of the drawing, in a part of the page whose width a case sets; what the page complained of comes with it. */
async function opened(page: Page, drawing: object): Promise<{ stage: Frame; plotIs: (wide: number) => Promise<void>; said: string[] }> {
  const said: string[] = []
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  const name = `page-${test.info().testId}.html`
  writeFileSync(
    join(FOLDER, name),
    `<!doctype html><meta charset="utf-8"><title>The orchard in week forty</title><body style="margin: 0"><div id="plot" style="width: ${WIDE}px">${blockOf(drawing).div}</div><script async src="${VIEWER_FILE}"></script>`,
  )
  await page.goto(`${pathToFileURL(`${FOLDER}/`).href}${name}`, { waitUntil: 'domcontentloaded' })
  const block = page.locator(`div.${BLOCK_CLASS.written}`)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const stage = (await (await block.locator(`iframe[${FRAME_ATTRIBUTE}]`).elementHandle())!.contentFrame())!
  const plotIs = (wide: number): Promise<void> => page.locator('#plot').evaluate((plot, pixels) => void ((plot as HTMLElement).style.width = `${pixels}px`), wide)
  return { stage, plotIs, said }
}

test('a diagram that opened with its start view shows the same part twice as large in a block twice as wide and as tall, and its opening view again in the block as it was; a view that its reader zoomed keeps its size', async ({ page }) => {
  const { stage, plotIs, said } = await opened(page, startingFrom([START.over[0], 900, START.over[1]], 'orthographic'))

  // The drawing opens with its start view: the press and the cellar, and the stall outside the frame.
  const first = await seenAt(stage, WIDE, START.zoom)
  expect(first.size).toEqual([WIDE, (WIDE * 5) / 8])
  expect(first.centre).toEqual(START.over)
  expect(inSight(first)).toEqual([PRESS, CELLAR])
  await page.screenshot({ path: test.info().outputPath('as-it-opens.png') })

  // Twice as wide and twice as tall: the same shapes, the same place at the centre, everything twice as large.
  await plotIs(WIDE * 2)
  await stage.waitForFunction((wide) => (window as unknown as { __seen: () => Seen }).__seen().size[0] === wide, WIDE * 2, { polling: 'raf' })
  await pictures(stage, 5)
  await page.screenshot({ path: test.info().outputPath('twice-as-large.png') })
  const twice = await seenAt(stage, WIDE * 2, START.zoom * 2)
  expect(twice.size).toEqual([WIDE * 2, (WIDE * 2 * 5) / 8])
  expect(twice.centre).toEqual(first.centre)
  expect(inSight(twice)).toEqual(inSight(first))
  expect(wideOf(twice, PRESS) / wideOf(first, PRESS)).toBeCloseTo(2, 2)

  // Back: as at first.
  await plotIs(WIDE)
  const back = await seenAt(stage, WIDE, START.zoom)
  expect([back.centre, inSight(back)]).toEqual([first.centre, inSight(first)])
  expect(wideOf(back, PRESS)).toBeCloseTo(wideOf(first, PRESS), 3)

  // One step of the wheel with the key that zooms: the view is the reader's now.
  await page.mouse.move(WIDE / 2, (WIDE * 5) / 16)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await page.keyboard.up('Control')
  await stage.waitForFunction((opening) => (window as unknown as { __seen: () => Seen }).__seen().zoom > opening * 1.01, START.zoom, { polling: 'raf' })
  const zoomed = await seenAtRest(stage, WIDE)

  // The same change of size: the drawing keeps its size on the screen, as in a window of the app.
  await plotIs(WIDE * 2)
  const rested = await seenAtRest(stage, WIDE * 2)
  expect(rested.zoom).toBeCloseTo(zoomed.zoom, 6)
  expect(wideOf(rested, PRESS)).toBeCloseTo(wideOf(zoomed, PRESS), 3)
  writeFileSync(test.info().outputPath('seen.json'), JSON.stringify({ first, twice, back, zoomed, rested }, null, 1))
  expect(said).toEqual([])
})

test('a diagram that opened with a start view through the lens shows the same part twice as large in a block twice as wide and as tall, and as at first in the block as it was', async ({ page }) => {
  const { stage, plotIs, said } = await opened(page, startingFrom([START.over[0], 420, 560], 'perspective'))
  const first = await seenAtRest(stage, WIDE)
  expect(inSight(first)).toEqual([PRESS, CELLAR])

  await plotIs(WIDE * 2)
  const twice = await seenAtRest(stage, WIDE * 2)
  expect(inSight(twice)).toEqual(inSight(first))
  expect(twice.zoom / first.zoom).toBeCloseTo(2, 3)
  expect(wideOf(twice, PRESS) / wideOf(first, PRESS)).toBeCloseTo(2, 2)
  for (const axis of [0, 1]) expect(twice.centre[axis]).toBeCloseTo(first.centre[axis], 6)

  await plotIs(WIDE)
  const back = await seenAtRest(stage, WIDE)
  expect(back.zoom).toBeCloseTo(first.zoom, 6)
  expect(wideOf(back, PRESS)).toBeCloseTo(wideOf(first, PRESS), 3)
  writeFileSync(test.info().outputPath('seen.json'), JSON.stringify({ first, twice, back }, null, 1))
  expect(said).toEqual([])
})

test('a diagram with no start view is framed by its stage for every size of its block, all of it in sight', async ({ page }) => {
  const { stage, plotIs, said } = await opened(page, ORCHARD)
  const first = await seenAtRest(stage, WIDE)
  expect(inSight(first)).toEqual([PRESS, CELLAR, STALL])

  await plotIs(WIDE * 2)
  const twice = await seenAtRest(stage, WIDE * 2)
  expect(inSight(twice)).toEqual(inSight(first))
  expect(wideOf(twice, PRESS)).toBeGreaterThan(wideOf(first, PRESS) * 1.5)

  await plotIs(WIDE)
  const back = await seenAtRest(stage, WIDE)
  expect(wideOf(back, PRESS)).toBeCloseTo(wideOf(first, PRESS), 3)
  writeFileSync(test.info().outputPath('seen.json'), JSON.stringify({ first, twice, back }, null, 1))
  expect(said).toEqual([])
})
