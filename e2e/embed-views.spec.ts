import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { BAR_WIDE } from '../src/embed/viewer/readerBarShows.ts'

// The saved views of an embedded diagram on the whole screen: a made-up page with the viewer's file beside it.
// In the small frame the bar of the reader has no word for them and the arrows are the page's. On the whole
// screen it has "Views" where the open diagram has two saved views or more: a press opens a list of the views
// by name, a press on a name goes there, Right, Left, the Page keys and Home walk them, and leaving the screen
// puts the view back. With fewer than two saved views the arrows move the drawing. The drawing is the same
// after all of it. The build of this file is the build of `npm run build:viewer` with one thing more: the
// script of its frame ends with a handle that says what the drawing is as a file and where the camera looks,
// and that goes inside a shape and out as a press does.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 }, colorScheme: 'dark' })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-views')
const from = (file: string): string => JSON.stringify(join(ROOT, file))
const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { goInside, goOut } from ${from('src/embed/viewer/wayInside')}
import { serializeDocument } from ${from('src/model/validate')}
import { bridge } from ${from('src/scene/bridge')}
import { useDoc } from ${from('src/store/docStore')}
Object.assign(window, {
  __file: () => serializeDocument(useDoc.getState().doc),
  __inside: (shape) => goInside(shape),
  __out: () => goOut(),
  __looks: () => {
    const { projection, position, target, zoom } = bridge.camera.getPose()
    return [projection === 'orthographic' ? 0 : 1, ...target, ...(projection === 'orthographic' ? [zoom * 100] : position)].map((part) => Math.round(part))
  },
})
`

interface Pose {
  position: [number, number, number]
  target: [number, number, number]
  projection: 'orthographic' | 'perspective'
  zoom: number
}
interface View {
  id: string
  name: string
  pose: Pose
  start?: true
}
interface Layer {
  id: string
  name: string
  visible: boolean
  locked: boolean
  color: string
}
interface Drawing {
  views: View[]
  nodes: Record<string, { label: string }>
  diagrams: Record<string, { layers: Layer[]; views: View[] }>
}

let blockOf: (diagram: object, options?: { height?: number }) => { div: string }
let diagram: Drawing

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

const TALL = 300

/** A page that holds the block: in a box as narrow as said, or as wide as the page. */
async function opened(page: Page, shown: object, box?: number): Promise<{ frame: Locator; stage: Frame; strange: () => string[]; said: string[] }> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(
    join(FOLDER, name),
    `<!doctype html><meta charset="utf-8"><title>The first bake of the day</title><body style="margin: 0"><p style="height: 80px; margin: 0">The dough was set at four.</p><div${box ? ` style="width: ${box}px"` : ''}>${blockOf(shown, { height: TALL }).div}</div><p style="margin: 0">The van left at six.</p><script async src="${VIEWER_FILE}"></script>`,
  )
  const home = pathToFileURL(`${FOLDER}/`).href
  const asked: string[] = []
  const said: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  await page.goto(`${home}${name}`, { waitUntil: 'domcontentloaded' })
  const block = page.locator(`div.${BLOCK_CLASS.written}`)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const frame = block.locator(`iframe[${FRAME_ATTRIBUTE}]`)
  const stage = (await (await frame.elementHandle())!.contentFrame())!
  return { frame, stage, strange: () => asked.filter((address) => !address.startsWith(home)), said }
}

const asked = <Answer>(stage: Frame, read: string, told?: string): Promise<Answer> => stage.evaluate(({ read, told }) => (window as unknown as Record<string, (told?: string) => unknown>)[read](told), { read, told }) as Promise<Answer>
const controls = (stage: Frame): Promise<(string | null)[]> => stage.getByRole('toolbar').locator('[data-control]').evaluateAll((all) => all.map((control) => control.getAttribute('data-control')))
const FIVE = ['flat', 'space', 'fit', 'zoomOut', 'zoomIn']
const screenControl = (stage: Frame): Locator => stage.locator('[data-control="screen"]')
const word = (stage: Frame): Locator => stage.locator('[data-control="views"]')
const list = (stage: Frame): Locator => stage.locator('[data-open-list="views"]')
/** The list as a reader meets it: each view by its name, with whether it is the one last gone to. */
const read = (stage: Frame): Promise<(string | null | undefined)[][]> =>
  list(stage)
    .getByRole('listitem')
    .evaluateAll((all) => all.map((one) => [one.querySelector('bdi')?.textContent, one.querySelector('button')?.getAttribute('aria-current')]))
/** What has the whole screen in the page: the name of its element, or nothing. */
const onTheScreen = (page: Page): Promise<string | null> => page.evaluate(() => document.fullscreenElement?.tagName ?? null)

/** Where the camera of a stage looks once it has come to rest: two readings a moment apart that agree. Flat: 0, the place looked at and the zoom in per cent; through the lens: 1, the place looked at and where the camera stands. */
async function looksAt(stage: Frame): Promise<number[]> {
  let earlier: number[] = []
  await expect
    .poll(async () => {
      const [before, now] = [earlier, await asked<number[]>(stage, '__looks')]
      earlier = now
      return before.join() === now.join()
    })
    .toBe(true)
  return earlier
}

/** Presses the control of the whole screen and waits until the frame has it, or has it no more, and the bar has heard so. */
async function turnTheScreen(page: Page, stage: Frame, frame: Locator, to: 'IFRAME' | null): Promise<void> {
  await frame.hover()
  await screenControl(stage).click()
  await expect.poll(() => onTheScreen(page)).toBe(to)
  await expect(screenControl(stage)).toHaveAttribute('aria-pressed', String(to !== null))
}

/** A key that comes down while a control of the bar has the keyboard of the frame. */
async function key(page: Page, stage: Frame, typed: string): Promise<void> {
  await stage.locator('[data-control="fit"]').focus()
  await page.keyboard.press(typed)
}

const flat = (id: string, name: string, over: [number, number], zoom: number): View => ({ id, name, pose: { position: [over[0], 900, over[1]], target: [over[0], 0, over[1]], projection: 'orthographic', zoom } })
const OVENS = flat('v_ovens', 'The ovens', [260, -120], 2)
const COUNTER = flat('v_counter', 'The counter', [260, 140], 3)
const YARD: View = { id: 'v_yard', name: 'The yard through the gate', pose: { position: [0, 420, 700], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }
const LOOKS = { ovens: [0, 260, 0, -120, 200], counter: [0, 260, 0, 140, 300], yard: [1, 0, 0, 0, 0, 420, 700] }

test('in the small frame the bar has no word for views and the arrows are the page’s; on the whole screen a press on a name goes to its view, the keys walk the views and stop at the ends, and leaving puts the view back', async ({ page }) => {
  test.setTimeout(120_000)
  // The drawing opens with a view of its own, a little off the ovens.
  const { frame, stage, strange, said } = await opened(page, { ...diagram, views: [{ ...flat('v_start', 'The whole floor', [0, 0], 0.5), start: true }, OVENS, COUNTER, YARD] })
  const before = { controls: await controls(stage), looks: await looksAt(stage), file: await asked<string>(stage, '__file') }
  expect([before.controls, before.looks]).toEqual([[...FIVE, 'screen'], [0, 0, 0, 0, 50]])

  await turnTheScreen(page, stage, frame, 'IFRAME')
  await expect(word(stage)).toHaveCount(1)
  // The frame is taller on the screen and no wider: its opening view shows the same part at the same size.
  expect(await looksAt(stage)).toEqual(before.looks)
  expect([await controls(stage), await word(stage).textContent(), await word(stage).getAttribute('aria-expanded'), await list(stage).count()]).toEqual([[...FIVE, 'layers', 'views', 'find', 'screen'], 'Views', 'false', 0])
  await word(stage).click()
  expect([await word(stage).getAttribute('aria-expanded'), await read(stage)]).toEqual(['true', [['The whole floor', null], ['The ovens', null], ['The counter', null], ['The yard through the gate', null]]])
  await list(stage).getByRole('button', { name: 'The counter', exact: true }).click()
  const pressed = [await looksAt(stage), (await read(stage)).map(([, marked]) => marked), await stage.getByRole('toolbar').locator('[aria-live="polite"]').textContent()]
  await page.screenshot({ path: join(FOLDER, 'counter.png') })
  expect(pressed).toEqual([LOOKS.counter, [null, null, 'true', null], 'The counter'])

  const walk: unknown[] = []
  for (const typed of ['ArrowRight', 'ArrowRight', 'PageUp', 'ArrowLeft', 'Home', 'ArrowLeft', 'PageDown']) {
    await key(page, stage, typed)
    walk.push([typed, await looksAt(stage), await stage.locator('[data-control="space"]').getAttribute('aria-pressed')])
  }
  const start = [0, 0, 0, 0, 50]
  expect(walk).toEqual([
    ['ArrowRight', LOOKS.yard, 'true'],
    ['ArrowRight', LOOKS.yard, 'true'],
    ['PageUp', LOOKS.counter, 'false'],
    ['ArrowLeft', LOOKS.ovens, 'false'],
    ['Home', start, 'false'],
    ['ArrowLeft', start, 'false'],
    ['PageDown', LOOKS.ovens, 'false'],
  ])
  await key(page, stage, 'ArrowRight')
  await key(page, stage, 'ArrowRight')
  expect(await looksAt(stage)).toEqual(LOOKS.yard)

  await turnTheScreen(page, stage, frame, null)
  expect([await controls(stage), await list(stage).count(), await looksAt(stage), (await asked<string>(stage, '__file')) === before.file]).toEqual([[...FIVE, 'screen'], 0, before.looks, true])
  for (const typed of ['ArrowRight', 'PageDown', 'Home', 'ArrowDown']) await key(page, stage, typed)
  expect([await looksAt(stage), strange(), said]).toEqual([before.looks, [], []])
})

test('the first page: its two saved views are in the list; the stage had framed the drawing by itself, and frames it again once the reader has gone to a view and left the whole screen', async ({ page }) => {
  test.setTimeout(120_000)
  const pictures: Record<string, unknown> = {}
  for (const [wide, tall] of [
    [1280, 800],
    [700, 500],
  ]) {
    await page.setViewportSize({ width: wide, height: tall })
    const { frame, stage, said } = await opened(page, diagram)
    const before = await looksAt(stage)
    await turnTheScreen(page, stage, frame, 'IFRAME')
    await word(stage).click()
    const names = (await read(stage)).map(([name]) => name)
    await page.keyboard.press('ArrowRight')
    const first = await looksAt(stage)
    await page.keyboard.press('ArrowRight')
    const second = await looksAt(stage)
    await page.screenshot({ path: join(FOLDER, `first-page-${wide}.png`) })
    await page.keyboard.press('Home')
    await looksAt(stage)
    await page.screenshot({ path: join(FOLDER, `first-page-${wide}-above.png`) })
    await turnTheScreen(page, stage, frame, null)
    pictures[wide] = { names, first: first.slice(0, 4), second: second[0], back: (await looksAt(stage)).join() === before.join(), said }
  }
  const met = { names: ['Bakehouse from above', 'Shop front'], first: [0, 0, 0, -120], second: 1, back: true, said: [] }
  expect(pictures).toEqual({ 1280: met, 700: met })
})

test('where the open diagram has fewer than two saved views the bar has no word for them, and the arrows move the drawing on the whole screen: as far back as forth', async ({ page }) => {
  const { frame, stage, said } = await opened(page, { ...diagram, views: [OVENS] })
  await turnTheScreen(page, stage, frame, 'IFRAME')
  const at = await looksAt(stage)
  const moved: number[][] = []
  for (const typed of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
    await key(page, stage, typed)
    moved.push(await looksAt(stage))
  }
  const [right, down, left, up] = moved
  expect([await controls(stage), right[1] !== at[1], right[3] === at[3], down[3] !== right[3], left[1] === at[1], up]).toEqual([[...FIVE, 'layers', 'find', 'screen'], true, true, true, true, at])
  for (const typed of ['PageDown', 'Home']) await key(page, stage, typed)
  expect([await looksAt(stage), said]).toEqual([at, []])
})

/** The oven of the first page holds a diagram of one layer and no view; here it has two views, and a second layer where asked. */
function viewsInTheOven(drawing: Drawing, twoLayers = false): Drawing {
  const flue: Layer = { id: 'l_flue', name: 'Flue', visible: true, locked: false, color: '#8a8f98' }
  const oven = drawing.diagrams.g_oven
  const views = [flat('v_burner', 'The burner', [-260, 0], 2), flat('v_door', 'The oven door', [260, 0], 2)]
  return { ...drawing, diagrams: { ...drawing.diagrams, g_oven: { ...oven, layers: twoLayers ? [...oven.layers, flue] : oven.layers, views } } }
}

test('the list is of the open diagram: inside a shape it holds the views of the diagram there, and outside the list is the first again with no view marked; the bar is as wide as the table of its widths says with Views, and with both words', async ({ page }) => {
  test.setTimeout(120_000)
  const { frame, stage, said } = await opened(page, viewsInTheOven({ ...diagram, views: [OVENS, COUNTER] }))
  const wide = async (): Promise<number> => (await stage.getByRole('toolbar').boundingBox())!.width
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await list(stage).getByRole('button', { name: 'The counter', exact: true }).click()
  const outside = [await controls(stage), await read(stage), await wide()] as const
  expect(await asked<boolean>(stage, '__inside', 'n_oven')).toBe(true)
  await expect.poll(async () => (await read(stage)).map(([name]) => name)).toEqual(['The burner', 'The oven door'])
  await list(stage).getByRole('button', { name: 'The oven door', exact: true }).click()
  const inside = [await controls(stage), await read(stage), await looksAt(stage), await wide()] as const
  expect(await asked<boolean>(stage, '__out')).toBe(true)
  await expect.poll(() => read(stage)).toEqual([
    ['The ovens', null],
    ['The counter', null],
  ])
  expect([outside[0], outside[1], inside[0], inside[1], inside[2]], `the bar is ${outside[2]} px with both words and ${inside[3]} px with Views`).toEqual([
    [...FIVE, 'layers', 'views', 'find', 'screen'],
    [
      ['The ovens', null],
      ['The counter', 'true'],
    ],
    [...FIVE, 'views', 'find', 'screen'],
    [
      ['The burner', null],
      ['The oven door', 'true'],
    ],
    [0, 260, 0, 0, 200],
  ])
  expect([Math.abs(outside[2] - BAR_WIDE.withBoth) <= 1, Math.abs(inside[3] - BAR_WIDE.withViews) <= 1, said], `the bar is ${outside[2]} px with both words and ${inside[3]} px with Views`).toEqual([true, true, []])
})

test('a drawing of two hundred views with long names: the list stays inside the screen and moves inside itself under the wheel, each name is one line that is cut, and the page does not move', async ({ page }) => {
  const many = Array.from({ length: 200 }, (_, at) => flat(`v_${at}`, `Stop ${at + 1} of the long round through every room of the bakehouse and the yard behind it`, [at, 0], 1))
  const { frame, stage, said } = await opened(page, { ...diagram, views: many })
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  const rows = list(stage).getByRole('list')
  const box = (await list(stage).boundingBox())!
  const room = await rows.evaluate((all) => [all.childElementCount, all.scrollHeight > all.clientHeight, all.scrollTop, ...[...all.children].slice(0, 3).map((row) => row.getBoundingClientRect().height)])
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => rows.evaluate((all) => all.scrollTop)).toBe(300)
  await page.screenshot({ path: join(FOLDER, 'two-hundred.png') })
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => rows.evaluate((all) => all.scrollTop)).toBe(0)
  expect([room, box.x >= 0 && box.y >= 0 && box.x + box.width <= 1000 && box.y + box.height <= 700, box.width <= 280, await page.evaluate(() => [scrollX, scrollY]), said]).toEqual([[200, true, 0, 34, 34, 34], true, true, [0, 0], []])
})

/** A picture of the frame once it stands still: two pictures a moment apart that are the same bytes. */
async function pictureOf(page: Page, frame: Locator, file: string): Promise<string> {
  // The pointer stands under the frame, so the bar of the reader is as it is for a page that is read.
  await page.mouse.move(700, 600)
  let earlier = ''
  await expect
    .poll(async () => {
      const now = createHash('sha256').update(await frame.screenshot({ path: join(FOLDER, file) })).digest('hex')
      const still = now === earlier
      earlier = now
      return still
    })
    .toBe(true)
  return earlier
}

test('leaving the whole screen gives the small frame the view that it showed, round after round, with a view gone to in each and with none, and the whole screen shows in each round what it showed in the first: a start view through the lens, a flat one, a drawing that the stage framed and a view that the reader placed, in a wide frame and in one that grows both ways', async ({ page }) => {
  test.setTimeout(300_000)
  const lens = diagram.views.map((view): View => (view.pose.projection === 'perspective' ? { ...view, start: true } : view))
  const kinds: Record<string, { views: View[]; placed?: true }> = {
    lens: { views: lens },
    flat: { views: [{ ...flat('v_start', 'The whole floor', [0, 0], 0.5), start: true }, OVENS, COUNTER, YARD] },
    framed: { views: diagram.views },
    placed: { views: diagram.views, placed: true },
  }
  const stood: Record<string, unknown> = {}
  const table: string[] = []
  for (const box of [undefined, 400]) {
    for (const [kind, { views, placed }] of Object.entries(kinds)) {
      const { frame, stage, said } = await opened(page, { ...diagram, views }, box)
      // A view of the reader's own, placed in the small frame: through the lens and nearer.
      if (placed) {
        await frame.hover()
        for (const control of ['space', 'zoomIn']) await stage.locator(`[data-control="${control}"]`).click()
      }
      const small = await looksAt(stage)
      const picture = kind === 'lens' && !box ? await pictureOf(page, frame, 'lens-before.png') : ''
      const rounds: boolean[] = []
      const onTheScreenAs: string[] = []
      for (const presses of [1, 2, 3, 0]) {
        await turnTheScreen(page, stage, frame, 'IFRAME')
        const grown = await looksAt(stage)
        onTheScreenAs.push(grown.join())
        for (let pressed = 0; pressed < presses; pressed += 1) await key(page, stage, 'ArrowRight')
        const gone = await looksAt(stage)
        await turnTheScreen(page, stage, frame, null)
        const left = await looksAt(stage)
        rounds.push(left.join() === small.join())
        table.push(`${box ?? 1000} by ${TALL} | ${kind} | ${presses} views gone to | small ${small.join()} | on the screen ${grown.join()} | gone to ${gone.join()} | left ${left.join()}`)
      }
      const after = picture ? await pictureOf(page, frame, 'lens-after.png') : ''
      stood[`${kind} in ${box ?? 1000}`] = { rounds, onTheScreen: new Set(onTheScreenAs).size, samePicture: after === picture, said }
    }
  }
  writeFileSync(join(FOLDER, 'rounds.txt'), `${table.join('\n')}\n`)
  const back = { rounds: [true, true, true, true], onTheScreen: 1, samePicture: true, said: [] }
  expect(stood).toEqual(Object.fromEntries(Object.keys(stood).map((name) => [name, back])))
  expect(Object.keys(stood)).toHaveLength(8)
})

test('a reader who went to a view, went inside a shape and left the whole screen there comes out, in the small frame, to the diagram as the small frame showed it', async ({ page }) => {
  const { frame, stage, said } = await opened(page, viewsInTheOven({ ...diagram, views: [OVENS, COUNTER] }))
  const small = await looksAt(stage)
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await key(page, stage, 'ArrowRight')
  const gone = await looksAt(stage)
  expect(await asked<boolean>(stage, '__inside', 'n_oven')).toBe(true)
  await looksAt(stage)
  await turnTheScreen(page, stage, frame, null)
  await looksAt(stage)
  expect(await asked<boolean>(stage, '__out')).toBe(true)
  await expect.poll(() => looksAt(stage)).toEqual(small)
  expect([gone, said]).toEqual([LOOKS.ovens, []])
})

interface Box {
  x: number
  y: number
  width: number
  height: number
}
/** How many px across two boxes of the page share, to a tenth; nought where one stands above the other. */
const sharedAcross = (a: Box, b: Box): number => (a.y + a.height <= b.y || b.y + b.height <= a.y ? 0 : Math.max(0, Math.round((Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * 10) / 10))

test('on the whole screen, inside a diagram of two layers and two views under a shape with a name of thirty letters, the plate and the bar with both words share no pixel at 360 to 1280 px, and in a screen narrower than itself the bar folds onto a second row and stays inside the screen', async ({ page }) => {
  test.setTimeout(300_000)
  const name = 'Great oven beside the far wall'
  const named = viewsInTheOven({ ...diagram, nodes: { ...diagram.nodes, n_oven: { ...diagram.nodes.n_oven, label: name } } }, true)
  const stood: Record<number, unknown> = {}
  for (const wide of [360, 400, 480, 620, 700, 768, 900, 1000, 1280]) {
    // A window that has the whole screen takes no new size: each width is a page of its own.
    await page.setViewportSize({ width: wide, height: 700 })
    const { frame, stage } = await opened(page, named)
    await turnTheScreen(page, stage, frame, 'IFRAME')
    expect(await asked<boolean>(stage, '__inside', 'n_oven')).toBe(true)
    const plate = stage.getByRole('group')
    await expect(plate).toHaveAttribute('aria-label', `Inside ${name}`)
    await expect(word(stage)).toHaveCount(1)
    await looksAt(stage)
    const [barAt, plateAt] = [(await stage.getByRole('toolbar').boundingBox())!, (await plate.boundingBox())!]
    if ([360, 620, 700, 768, 900].includes(wide)) await page.screenshot({ path: join(FOLDER, `plate-${wide}.png`) })
    stood[wide] = { controls: (await controls(stage)).slice(5).join(), shared: sharedAcross(barAt, plateAt), underTheBar: plateAt.y >= barAt.y + barAt.height, inTheScreen: barAt.x >= 0 && barAt.x + barAt.width <= wide, rows: Math.round(barAt.height / 37) }
    await turnTheScreen(page, stage, frame, null)
  }
  const beside = { controls: 'layers,views,find,screen', shared: 0, underTheBar: false, inTheScreen: true, rows: 1 }
  const under = { ...beside, underTheBar: true }
  const folded = { ...under, rows: 2 }
  expect([name.length, stood]).toEqual([30, { 360: folded, 400: folded, 480: under, 620: under, 700: under, 768: under, 900: beside, 1000: beside, 1280: beside }])
})
