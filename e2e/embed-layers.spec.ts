import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { BAR_WIDE } from '../src/embed/viewer/readerBarShows.ts'

// The layers of an embedded diagram on the whole screen: a made-up page with the viewer's file beside it. In
// the small frame the bar of the reader has no word for them. On the whole screen it has "Layers" where the
// open diagram shows two layers or more: a press opens a list, the top layer first, each with a tick; a tick
// takes its layer off the stage for this reader and brings it back, "Show all" brings back those of the list,
// the list is read again inside a shape and outside, and leaving the screen brings every layer back. The
// drawing is the same after all of it. The build of this file is the build of `npm run build:viewer` with one
// thing more: the script of its frame ends with a handle that says how much of each layer the stage draws,
// what the drawing is as a file, where the camera stands, and that goes inside a shape as a press on its mark does.
// Zooming takes no layer away: in the 3D view the handle also says with what opacity the scene draws each shape
// and each sheet, which is the same at every step of a deep zoom by the wheel as at the start.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-layers')
const from = (file: string): string => JSON.stringify(join(ROOT, file))

const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { goInside } from ${from('src/embed/viewer/wayInside')}
import { serializeDocument } from ${from('src/model/validate')}
import { bridge } from ${from('src/scene/bridge')}
import { layerPresence } from ${from('src/scene/layerDive')}
import { useDoc } from ${from('src/store/docStore')}
Object.assign(window, {
  __drawn: () => Object.fromEntries(useDoc.getState().doc.layers.map((layer) => [layer.id, Math.round(layerPresence(layer.id) * 100)])),
  __file: () => serializeDocument(useDoc.getState().doc),
  __inside: (shape) => goInside(shape),
  __solid: () => {
    const solid = {}
    bridge.store.getState().scene.traverse((part) => {
      const shape = part.name.startsWith('node:')
      if (!shape && part.name !== 'layer-sheet') return
      const pieces = []
      part.traverse((piece) => {
        for (const material of [piece.material ?? []].flat()) pieces.push(piece.visible ? Math.round(material.opacity * 100) : 0)
      })
      solid[shape ? part.name : 'sheet:' + part.userData.layerId] = (part.visible ? pieces : []).join(' ')
    })
    return solid
  },
  __view: () => {
    const { camera } = bridge.store.getState()
    return [camera.zoom, ...camera.position.toArray()].map((part) => Math.round(part * 100))
  },
})
`

/** What this file reads and turns of the drawing of the first page. */
interface Layer {
  id: string
  name: string
  visible: boolean
  locked: boolean
  color: string
}
interface Drawing {
  layers: Layer[]
  nodes: Record<string, object>
  diagrams: Record<string, { layers: Layer[] }>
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
  // The first page's drawing without its saved views: with them the bar has a word more on the whole screen (e2e/embed-views.spec.ts).
  diagram = { ...JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8')), views: [] }
})

/** How tall the block asks to stand: a small frame in a window of 700. */
const TALL = 300

/** The made-up page about a drawing, opened by its file address, with what it asked for and what it complained of. */
async function opened(page: Page, shown: object): Promise<{ frame: Locator; stage: Frame; strange: () => string[]; said: string[] }> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(
    join(FOLDER, name),
    `<!doctype html><meta charset="utf-8"><title>The first bake of the day</title><body style="margin: 0"><p style="height: 80px; margin: 0">The dough was set at four.</p>${blockOf(shown, { height: TALL }).div}<p style="margin: 0">The van left at six.</p><script async src="${VIEWER_FILE}"></script>`,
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

interface Handle {
  __drawn: () => Record<string, number>
  __file: () => string
  __solid: () => Record<string, string>
  __view: () => number[]
}
const handle = <Read extends keyof Handle>(stage: Frame, read: Read): Promise<ReturnType<Handle[Read]>> =>
  stage.evaluate((name) => (window as unknown as Record<string, () => unknown>)[name](), read) as Promise<ReturnType<Handle[Read]>>
const goInside = (stage: Frame, shape: string): Promise<boolean> => stage.evaluate((id) => (window as unknown as { __inside: (id: string) => Promise<boolean> }).__inside(id), shape)

const controls = (stage: Frame): Promise<(string | null)[]> => stage.getByRole('toolbar').locator('[data-control]').evaluateAll((all) => all.map((control) => control.getAttribute('data-control')))
const FIVE = ['flat', 'space', 'fit', 'zoomOut', 'zoomIn']
const screenControl = (stage: Frame): Locator => stage.locator('[data-control="screen"]')
const word = (stage: Frame): Locator => stage.locator('[data-control="layers"]')
const list = (stage: Frame): Locator => stage.locator('[data-open-list]')
const tick = (stage: Frame, name: string): Locator => list(stage).getByRole('checkbox', { name, exact: true })
const showAll = (stage: Frame): Locator => list(stage).getByRole('button', { name: 'Show all', exact: true })
/** The list as a reader meets it: each layer by its name, with whether its tick is set. */
const read = (stage: Frame): Promise<(string | null | undefined)[][]> =>
  list(stage)
    .getByRole('checkbox')
    .evaluateAll((all) => all.map((one) => [one.querySelector('bdi')?.textContent, one.getAttribute('aria-checked')]))
/** What has the keyboard in the frame, by what it says. */
const held = (stage: Frame): Promise<string | null | undefined> => stage.evaluate(() => document.activeElement?.querySelector('bdi')?.textContent ?? document.activeElement?.textContent)
/** What has the whole screen in the page: the name of its element, or nothing. */
const onTheScreen = (page: Page): Promise<string | null> => page.evaluate(() => document.fullscreenElement?.tagName ?? null)

/** The view of a stage once its camera has come to rest: two readings a moment apart that agree. */
async function atRest(stage: Frame): Promise<number[]> {
  let earlier: number[] = []
  await expect
    .poll(async () => {
      const [before, now] = [earlier, await handle(stage, '__view')]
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

/** How many turns of the wheel a deep zoom is: the camera ends under the upper layer of the first page, just over the lower one. */
const DEEP = 8
/** The turn at which the picture of the stage is taken: the upper layer is larger than the frame, the camera still above it. */
const CLOSE = 3
/** A place of the frame, as shares of its width and height, where the 3D view of the first page shows ground and no shape. */
const GROUND = { across: 0.5, down: 0.5 }

test('in the 3D view a deep zoom by the wheel takes no layer away: every shape and both sheets are drawn at each step as at the start, and after Fit', async ({ page }) => {
  const { frame, stage, strange, said } = await opened(page, diagram)
  await frame.hover()
  await stage.locator('[data-control="space"]').click()
  await expect(stage.locator('[data-control="flat"]')).toHaveAttribute('aria-pressed', 'false')
  const views = [(await atRest(stage)).join()]
  const start = { drawn: await handle(stage, '__drawn'), solid: await handle(stage, '__solid') }
  expect(start.drawn).toEqual({ l_bakehouse: 100, l_sales: 100 })
  expect(Object.keys(start.solid).sort()).toEqual([...Object.keys(diagram.nodes).map((id) => `node:${id}`), 'sheet:l_bakehouse', 'sheet:l_sales'].sort())

  // The wheel turns over the ground beside the shapes, where a zoom is aimed at no thing of a layer.
  const box = (await frame.boundingBox())!
  await page.mouse.move(box.x + box.width * GROUND.across, box.y + box.height * GROUND.down)
  const steps: object[] = []
  for (let step = 1; step <= DEEP; step++) {
    await page.mouse.wheel(0, -240)
    views.push((await atRest(stage)).join())
    steps.push({ drawn: await handle(stage, '__drawn'), solid: await handle(stage, '__solid') })
    if (step === CLOSE) await page.screenshot({ path: join(FOLDER, 'close-3d.png') })
  }
  // Each turn of the wheel moved the camera, and none took anything of a layer away.
  expect(new Set(views).size).toBe(DEEP + 1)
  expect(steps).toEqual(Array(DEEP).fill(start))

  await stage.locator('[data-control="fit"]').click()
  await atRest(stage)
  expect({ drawn: await handle(stage, '__drawn'), solid: await handle(stage, '__solid') }).toEqual(start)
  expect(strange()).toEqual([])
  expect(said).toEqual([])
})

test('in the small frame the bar has no word for layers; on the whole screen a tick takes a layer off the stage, Show all brings it back, the keyboard reaches each tick, and leaving puts all back with the drawing as it was', async ({ page }) => {
  const { frame, stage, strange, said } = await opened(page, diagram)
  await frame.hover()
  expect(await controls(stage)).toEqual([...FIVE, 'screen'])
  const before = { file: await handle(stage, '__file'), drawn: await handle(stage, '__drawn') }
  expect(before.drawn).toEqual({ l_bakehouse: 100, l_sales: 100 })

  await turnTheScreen(page, stage, frame, 'IFRAME')
  expect([await controls(stage), await word(stage).textContent(), await word(stage).getAttribute('aria-expanded'), await list(stage).count()]).toEqual([[...FIVE, 'layers', 'find', 'screen'], 'Layers', 'false', 0])
  await word(stage).click()
  expect([await word(stage).getAttribute('aria-expanded'), await read(stage), await showAll(stage).getAttribute('aria-disabled')]).toEqual(['true', [['Bakehouse', 'true'], ['Sales', 'true']], 'true'])

  // A tick takes its layer off the stage, and the stage says so once the layer has gone.
  await tick(stage, 'Sales').click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 100, l_sales: 0 })
  expect([await read(stage), await showAll(stage).getAttribute('aria-disabled')]).toEqual([[['Bakehouse', 'true'], ['Sales', 'false']], 'false'])
  await page.screenshot({ path: join(FOLDER, 'light.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: join(FOLDER, 'dark.png') })
  await page.emulateMedia({ colorScheme: 'light' })
  await showAll(stage).click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual(before.drawn)

  // The keyboard: Tab goes from the word to each tick and to the foot, Space and Enter press.
  await word(stage).focus()
  await page.keyboard.press('Tab')
  const first = await held(stage)
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  const second = await held(stage)
  await page.keyboard.press('Enter')
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 0, l_sales: 0 })
  await page.keyboard.press('Tab')
  const third = await held(stage)
  await page.keyboard.press('Enter')
  await expect.poll(() => handle(stage, '__drawn')).toEqual(before.drawn)
  expect([first, second, third]).toEqual(['Bakehouse', 'Sales', 'Show all'])

  // Escape is left to the browser: the frame takes no such press, and the list stays as it is.
  await stage.evaluate(() => addEventListener('keydown', (pressed) => void setTimeout(() => Object.assign(window, { __escape: [pressed.key, pressed.defaultPrevented] }))))
  await page.keyboard.press('Escape')
  await expect.poll(() => stage.evaluate(() => (window as unknown as { __escape?: unknown[] }).__escape)).toEqual(['Escape', false])
  expect(await list(stage).count()).toBe(1)

  // Leaving by the control puts every layer back, and the small frame has no word again.
  await tick(stage, 'Bakehouse').click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 0, l_sales: 100 })
  await turnTheScreen(page, stage, frame, null)
  await expect.poll(() => handle(stage, '__drawn')).toEqual(before.drawn)
  expect([await controls(stage), await list(stage).count()]).toEqual([[...FIVE, 'screen'], 0])

  // On the screen again the list is closed. A screen that is taken away from outside the frame, as the browser does at Escape, puts every layer back too.
  await turnTheScreen(page, stage, frame, 'IFRAME')
  expect([await word(stage).getAttribute('aria-expanded'), await list(stage).count()]).toEqual(['false', 0])
  await word(stage).click()
  await tick(stage, 'Sales').click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 100, l_sales: 0 })
  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(() => handle(stage, '__drawn')).toEqual(before.drawn)
  expect([await controls(stage), await handle(stage, '__file') === before.file]).toEqual([[...FIVE, 'screen'], true])

  expect([strange(), said]).toEqual([[], []])
})

/** The oven of the first page holds a diagram of one layer; here it has a second, so that the bar has its word inside and the list something to say. */
function twoLayersInTheOven(drawing: Drawing): Drawing {
  const flue: Layer = { id: 'l_flue', name: 'Flue', visible: true, locked: false, color: '#8a8f98' }
  return { ...drawing, diagrams: { ...drawing.diagrams, g_oven: { ...drawing.diagrams.g_oven, layers: [...drawing.diagrams.g_oven.layers, flue] } } }
}

test('the list is of the open diagram: inside a shape it holds the layers of the diagram there, a diagram that shows one layer has no word, and outside the list is the first again', async ({ page }) => {
  const { frame, stage, said } = await opened(page, twoLayersInTheOven(diagram))
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  // In the 3D view a tick takes its layer off the stage as in the flat one.
  await stage.locator('[data-control="space"]').click()
  await atRest(stage)
  await page.screenshot({ path: join(FOLDER, 'space.png') })
  await tick(stage, 'Sales').click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 100, l_sales: 0 })
  await atRest(stage)
  await page.screenshot({ path: join(FOLDER, 'space-one.png') })
  const outside = await read(stage)

  expect(await goInside(stage, 'n_oven')).toBe(true)
  await expect.poll(() => read(stage)).toEqual([['Flue', 'true'], ['Oven', 'true']])
  expect(await showAll(stage).getAttribute('aria-disabled')).toBe('true')
  await tick(stage, 'Flue').click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_oven: 100, l_flue: 0 })

  await stage.getByRole('button', { name: 'Out', exact: true }).click()
  await expect.poll(() => read(stage)).toEqual(outside)
  expect(outside).toEqual([['Bakehouse', 'true'], ['Sales', 'false']])
  await turnTheScreen(page, stage, frame, null)
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 100, l_sales: 100 })

  // The first page as it is: its oven shows one layer, so the bar has no word inside and has it again outside, with its list open as it was.
  const first = await opened(page, diagram)
  await turnTheScreen(page, first.stage, first.frame, 'IFRAME')
  await word(first.stage).click()
  expect(await goInside(first.stage, 'n_oven')).toBe(true)
  await expect.poll(() => controls(first.stage)).toEqual([...FIVE, 'find', 'screen'])
  expect(await list(first.stage).count()).toBe(0)
  await first.stage.getByRole('button', { name: 'Out', exact: true }).click()
  await expect.poll(() => read(first.stage)).toEqual([['Bakehouse', 'true'], ['Sales', 'true']])
  expect([said, first.said]).toEqual([[], []])
})

test('a tick is of the layer of its diagram: with a layer taken off outside, the diagram inside a shape whose one layer bears the same id is drawn whole, and outside the layer is off as the reader left it', async ({ page }) => {
  const oven = JSON.stringify(diagram.diagrams.g_oven).split('"l_oven"').join('"l_sales"')
  const { frame, stage, said } = await opened(page, { ...diagram, diagrams: { ...diagram.diagrams, g_oven: JSON.parse(oven) } })
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await tick(stage, 'Sales').click()
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 100, l_sales: 0 })

  expect(await goInside(stage, 'n_oven')).toBe(true)
  await expect.poll(() => controls(stage)).toEqual([...FIVE, 'find', 'screen'])
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_sales: 100 })

  await stage.getByRole('button', { name: 'Out', exact: true }).click()
  await expect.poll(() => read(stage)).toEqual([['Bakehouse', 'true'], ['Sales', 'false']])
  await expect.poll(() => handle(stage, '__drawn')).toEqual({ l_bakehouse: 100, l_sales: 0 })
  expect(said).toEqual([])
})

test('a drawing of forty layers with long names: the list stays inside the screen and moves inside itself under the wheel, each name is one line that is cut, and neither the page nor the drawing moves', async ({ page }) => {
  // Names of a stranger: long, and one that spells an element, made of code points so that no such mark stands here.
  const spelled = `${String.fromCodePoint(0x3c)}b${String.fromCodePoint(0x3e)}`
  const storey = (at: number): Layer => ({ ...diagram.layers[0], id: `l_storey_${at}`, name: `${spelled}Storey ${at} of the mill on the east bank, where the sacks are kept until the miller has weighed and marked every one of them` })
  const many = { ...diagram, layers: [...diagram.layers, ...Array.from({ length: 38 }, (_, at) => storey(at + 3))] }
  const { frame, stage, said } = await opened(page, many)
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await expect(list(stage)).toBeVisible()
  await page.screenshot({ path: join(FOLDER, 'many.png') })

  const rows = list(stage).locator('div')
  const laid = await list(stage).evaluate((open) => {
    const { left, top, right, bottom, width } = open.getBoundingClientRect()
    const names = [...open.querySelectorAll('bdi')]
    return {
      inside: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
      width: Math.round(width),
      ticks: names.length,
      first: names[0].textContent?.slice(0, 12),
      oneLine: names.every((name) => name.getBoundingClientRect().height <= 20 && name.scrollWidth > name.clientWidth === (name.textContent ?? '').length > 30),
      made: open.querySelectorAll('b').length,
      footInSight: open.lastElementChild!.getBoundingClientRect().bottom <= bottom,
    }
  })
  expect(laid).toEqual({ inside: true, width: 280, ticks: 40, first: `${spelled}Storey 40`, oneLine: true, made: 0, footInSight: true })

  const view = await handle(stage, '__view')
  expect(await rows.evaluate((ticks) => [ticks.scrollTop, ticks.scrollHeight > ticks.clientHeight])).toEqual([0, true])
  await rows.hover()
  await page.mouse.wheel(0, 300)
  await expect.poll(() => rows.evaluate((ticks) => ticks.scrollTop)).toBe(300)
  expect([await handle(stage, '__view'), await page.evaluate(() => scrollY), await stage.evaluate(() => scrollY)]).toEqual([view, 0, 0])
  expect(said).toEqual([])
})

test('on a screen as narrow as a phone the bar with its word and the open list stand inside the screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const { frame, stage, said } = await opened(page, diagram)
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await page.screenshot({ path: join(FOLDER, 'narrow.png') })
  const across = (part: Locator): Promise<number[]> => part.evaluate((laid) => [laid.getBoundingClientRect().left, innerWidth - laid.getBoundingClientRect().right].map(Math.floor))
  const [bar, open] = [await across(stage.getByRole('toolbar')), await across(list(stage))]
  expect([Math.min(...bar) >= 0, Math.min(...open) >= 0]).toEqual([true, true])
  expect(said).toEqual([])
})

test('the bar is as wide as the table of its widths says, within a pixel: with no word in the small frame, and with the word Layers on the whole screen', async ({ page }) => {
  const { frame, stage, said } = await opened(page, diagram)
  const wide = async (): Promise<number> => (await stage.getByRole('toolbar').boundingBox())!.width
  const small = [await controls(stage), await wide()] as const
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await expect(word(stage)).toHaveCount(1)
  const onTheScreen = [await controls(stage), await wide()] as const
  expect([small[0], Math.abs(small[1] - BAR_WIDE.plain) <= 1, onTheScreen[0], Math.abs(onTheScreen[1] - BAR_WIDE.withLayers) <= 1], `the bar is ${small[1]} px and ${onTheScreen[1]} px wide`).toEqual([[...FIVE, 'screen'], true, [...FIVE, 'layers', 'find', 'screen'], true])
  expect(said).toEqual([])
})

interface Box {
  x: number
  y: number
  width: number
  height: number
}
/** How many px across two boxes of the page share, to a tenth; nought where one stands above the other. */
const sharedAcross = (a: Box, b: Box): number => (a.y + a.height <= b.y || b.y + b.height <= a.y ? 0 : Math.max(0, Math.round((Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * 10) / 10))

test('on the whole screen, inside a diagram that shows two layers under a shape with a name of thirty letters, the plate and the bar with its word share no pixel at 620 to 1000 px, and a press on the middle of 2D turns the view and leaves the reader inside', async ({ page }) => {
  test.setTimeout(240_000)
  const name = 'Great oven beside the far wall'
  const named = twoLayersInTheOven({ ...diagram, nodes: { ...diagram.nodes, n_oven: { ...diagram.nodes.n_oven, label: name } } })
  const stood: Record<number, unknown> = {}
  for (const wide of [620, 700, 768, 900, 1000]) {
    await page.setViewportSize({ width: wide, height: 700 })
    const { frame, stage } = await opened(page, named)
    await turnTheScreen(page, stage, frame, 'IFRAME')
    expect(await goInside(stage, 'n_oven')).toBe(true)
    const [plate, flat] = [stage.getByRole('group'), stage.locator('[data-control="flat"]')]
    await expect(plate).toHaveAttribute('aria-label', `Inside ${name}`)
    await expect(word(stage)).toHaveCount(1)
    await stage.locator('[data-control="space"]').click()
    await expect(flat).toHaveAttribute('aria-pressed', 'false')
    await atRest(stage)
    const [barAt, plateAt, flatAt] = [(await stage.getByRole('toolbar').boundingBox())!, (await plate.boundingBox())!, (await flat.boundingBox())!]
    if (wide === 768) await page.screenshot({ path: join(FOLDER, 'plate-768.png') })
    // A press of the mouse at a place of the page, whatever lies there: not a press on the control by its name.
    await page.mouse.click(flatAt.x + flatAt.width / 2, flatAt.y + flatAt.height / 2)
    await expect.poll(async () => (await flat.getAttribute('aria-pressed')) === 'true' || (await plate.count()) === 0).toBe(true)
    stood[wide] = { shared: sharedAcross(barAt, plateAt), underTheBar: plateAt.y >= barAt.y + barAt.height, flat: await flat.getAttribute('aria-pressed'), inside: await plate.count() }
    // A window that has the whole screen takes no new size.
    await turnTheScreen(page, stage, frame, null)
  }
  expect([name.length, stood]).toEqual([
    30,
    {
      620: { shared: 0, underTheBar: true, flat: 'true', inside: 1 },
      700: { shared: 0, underTheBar: true, flat: 'true', inside: 1 },
      768: { shared: 0, underTheBar: false, flat: 'true', inside: 1 },
      900: { shared: 0, underTheBar: false, flat: 'true', inside: 1 },
      1000: { shared: 0, underTheBar: false, flat: 'true', inside: 1 },
    },
  ])
})
