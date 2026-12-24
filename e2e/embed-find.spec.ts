import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { BAR_WIDE, PLAY_WIDE } from '../src/embed/viewer/readerBarShows.ts'
import { SHAPES_BOUND } from '../src/embed/viewer/stillBound.ts'
import { rested } from './embedKit.ts'

// "Find" of an embedded diagram on the whole screen: a made-up page with the viewer's file beside it. In the
// small frame the bar of the reader has no such word. On the whole screen a press on "Find" opens a field that
// has the keyboard; what is typed lists the names found in the open diagram; Down and Up walk them and Enter
// goes to the marked one: the view moves there and the shape is lit. While the field has the keyboard no key
// turns the view or walks the saved views. Escape closes the field, and leaving the screen puts the view back.
// The drawing is the same after all of it. The build of this file is the build of `npm run build:viewer` with
// one thing more: the script of its frame ends with a handle that says what the drawing is as a file, where
// the camera looks, which shape is lit, where a shape stands in the frame, and how long the finder takes, and that
// goes inside a shape as a press does. The row of a found shape that holds a diagram ends with the word Open: Tab
// reaches it from the field and Enter goes inside.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1000, height: 700 }, colorScheme: 'dark' })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-find')
const from = (file: string): string => JSON.stringify(join(ROOT, file))
const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { shapeInFrame } from ${from('src/embed/viewer/card/shapeInFrame')}
import { goInside } from ${from('src/embed/viewer/wayInside')}
import { MOST_NAMES, namesFound } from ${from('src/embed/viewer/nameFinder')}
import { indexItems } from ${from('src/find/items')}
import { serializeDocument } from ${from('src/model/validate')}
import { bridge } from ${from('src/scene/bridge')}
import { useDoc } from ${from('src/store/docStore')}
import { useUI } from ${from('src/store/uiStore')}
import { asRead } from ${from('src/ui/wrap/words')}
Object.assign(window, {
  __file: () => serializeDocument(useDoc.getState().doc),
  __box: (shape) => shapeInFrame(shape),
  __inside: (shape) => goInside(shape),
  __lit: () => useUI.getState().hoveredNodeId,
  __looks: () => {
    const { projection, position, target, zoom } = bridge.camera.getPose()
    return [projection === 'orthographic' ? 0 : 1, ...target, ...(projection === 'orthographic' ? [zoom * 100] : position)].map((part) => Math.round(part))
  },
  // The slowest of twenty gatherings of the items of the drawing, and of twenty findings of one letter in them, in ms.
  __slowest: (letter) => {
    const doc = useDoc.getState().doc
    const timed = (work) => Math.max(...Array.from({ length: 20 }, () => { const began = performance.now(); work(); return performance.now() - began }))
    const index = indexItems(doc, { words: () => '', order: asRead })
    return { shapes: index.items.length, most: MOST_NAMES, gathered: timed(() => indexItems(doc, { words: () => '', order: asRead })), found: timed(() => namesFound(index, letter, () => true)) }
  },
})
`

interface Drawing {
  layers: { id: string; name: string }[]
  views: object[]
  nodes: Record<string, { id: string; label: string; layerId: string; position: { x: number; z: number } }>
  edges: Record<string, object>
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

/** A page that holds the block. */
async function opened(page: Page, shown: object): Promise<{ frame: Locator; stage: Frame; strange: () => string[]; said: string[] }> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(
    join(FOLDER, name),
    `<!doctype html><meta charset="utf-8"><title>The first bake of the day</title><body style="margin: 0"><p style="height: 80px; margin: 0">The dough was set at four.</p><div>${blockOf(shown, { height: 300 }).div}</div><p style="margin: 0">The van left at six.</p><script async src="${VIEWER_FILE}"></script>`,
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
const word = (stage: Frame): Locator => stage.locator('[data-control="find"]')
const list = (stage: Frame): Locator => stage.locator('[data-open-list="find"]')
const field = (stage: Frame): Locator => list(stage).locator('input')
/** The list as a reader meets it: each name, with whether it is the one that Enter goes to. */
const read = (stage: Frame): Promise<(string | null | undefined)[][]> =>
  list(stage)
    .getByRole('listitem')
    .evaluateAll((all) => all.map((one) => [one.querySelector('bdi')?.textContent, one.querySelector('button')?.getAttribute('aria-current')]))
const onTheScreen = (page: Page): Promise<string | null> => page.evaluate(() => document.fullscreenElement?.tagName ?? null)

/** Where the camera of a stage looks once it has come to rest: two readings a moment apart that agree. */
const looksAt = (stage: Frame): Promise<number[]> => rested(() => asked<number[]>(stage, '__looks'))

/** Presses the control of the whole screen and waits until the frame has it, or has it no more, and the bar has heard so. */
async function turnTheScreen(page: Page, stage: Frame, frame: Locator, to: 'IFRAME' | null): Promise<void> {
  await frame.hover()
  await screenControl(stage).click()
  await expect.poll(() => onTheScreen(page)).toBe(to)
  await expect(screenControl(stage)).toHaveAttribute('aria-pressed', String(to !== null))
}

test('in the small frame the bar has no Find; on the whole screen a press opens a field with the keyboard in it, typing lists the names found, Down and Enter go to one and light it, no key of the field moves the view, Escape closes it, and leaving puts the view back', async ({ page }) => {
  test.setTimeout(120_000)
  const { frame, stage, strange, said } = await opened(page, diagram)
  const before = { controls: await controls(stage), looks: await looksAt(stage), file: await asked<string>(stage, '__file') }
  expect(before.controls).toEqual([...FIVE, 'play', 'screen'])

  await turnTheScreen(page, stage, frame, 'IFRAME')
  expect([await controls(stage), await word(stage).textContent(), await word(stage).getAttribute('aria-expanded'), await list(stage).count()]).toEqual([[...FIVE, 'layers', 'views', 'find', 'play', 'screen'], 'Find', 'false', 0])
  const onScreen = await looksAt(stage)

  await word(stage).click()
  await expect(field(stage)).toBeFocused()
  expect([await word(stage).getAttribute('aria-expanded'), await read(stage)]).toEqual(['true', []])

  // What is typed is the field's: the digits turn no view and the arrows walk no saved view.
  await page.keyboard.type('3')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('PageDown')
  await page.keyboard.press('Backspace')
  expect([await field(stage).inputValue(), await looksAt(stage), await stage.locator('[data-control="space"]').getAttribute('aria-pressed')]).toEqual(['', onScreen, 'false'])

  await page.keyboard.type('co')
  expect(await read(stage)).toEqual([
    ['Cooling rack', 'true'],
    ['Corner cafes', null],
    ['Shop counter', null],
  ])
  await page.screenshot({ path: join(FOLDER, 'found.png') })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  expect((await read(stage)).map(([, marked]) => marked)).toEqual([null, 'true', null])
  await page.keyboard.press('Enter')
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe('n_cafe')
  const there = await looksAt(stage)
  expect([there.join() !== onScreen.join(), await field(stage).evaluate((input) => input === document.activeElement), await list(stage).count()]).toEqual([true, true, 1])
  await page.screenshot({ path: join(FOLDER, 'gone-to.png') })

  // A press on a name goes there too.
  await list(stage).getByRole('listitem').nth(2).locator('button').click()
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe('n_counter')
  expect((await looksAt(stage)).join() !== there.join()).toBe(true)

  await field(stage).focus()
  await page.keyboard.press('Escape')
  await expect(list(stage)).toHaveCount(0)
  await expect(word(stage)).toBeFocused()
  expect([await onTheScreen(page), await asked<string | null>(stage, '__lit'), await word(stage).getAttribute('aria-expanded')]).toEqual(['IFRAME', null, 'false'])

  // Open again: nothing of what was typed is there; found again and gone to, then the screen is left.
  await word(stage).click()
  expect(await field(stage).inputValue()).toBe('')
  await page.keyboard.type('van')
  await page.keyboard.press('Enter')
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe('n_van')
  await looksAt(stage)
  await turnTheScreen(page, stage, frame, null)
  await expect(word(stage)).toHaveCount(0)
  expect([await controls(stage), await list(stage).count(), await asked<string | null>(stage, '__lit'), await looksAt(stage), (await asked<string>(stage, '__file')) === before.file]).toEqual([[...FIVE, 'play', 'screen'], 0, null, before.looks, true])
  expect([strange(), said, await page.evaluate(() => [localStorage.length, sessionStorage.length, location.hash, location.search])]).toEqual([[], [], [0, 0, '', '']])
})

/** A picture of the frame once it stands still, as a page that is read shows it: the pointer under the frame, and two pictures a moment apart that are the same bytes. */
async function pictureOf(page: Page, frame: Locator, file: string): Promise<string> {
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

test('the page takes the whole screen back while the field is open, and again while the word has the keyboard: the field, the light and the bar go, and the frame is the picture that it was', async ({ page }) => {
  test.setTimeout(120_000)
  const { frame, stage, strange, said } = await opened(page, diagram)
  const bar = stage.getByRole('toolbar')
  const before = { picture: await pictureOf(page, frame, 'left-before.png'), looks: await looksAt(stage), bar: await bar.evaluate((it) => getComputedStyle(it).opacity) }

  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await page.keyboard.type('counter')
  await page.keyboard.press('Enter')
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe('n_counter')
  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(() => onTheScreen(page)).toBe(null)
  await expect(word(stage)).toHaveCount(0)
  const left = await pictureOf(page, frame, 'left-with-the-field.png')
  expect([await bar.evaluate((it) => getComputedStyle(it).opacity), await list(stage).count(), await asked<string | null>(stage, '__lit'), await looksAt(stage), left === before.picture]).toEqual([before.bar, 0, null, before.looks, true])

  // The field closed by Escape leaves the keyboard on the word, and the word goes with the screen.
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await page.keyboard.press('Escape')
  await expect(word(stage)).toBeFocused()
  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(() => onTheScreen(page)).toBe(null)
  await expect(word(stage)).toHaveCount(0)
  const leftAgain = await pictureOf(page, frame, 'left-with-the-word.png')
  expect([await bar.evaluate((it) => getComputedStyle(it).opacity), leftAgain === before.picture]).toEqual([before.bar, true])
  expect([before.bar, strange(), said]).toEqual(['0', [], []])
})

test('with a keyboard alone: Enter on the control of the whole screen, Shift and Tab back to Find, Enter opens the field, a name is typed, and Enter brings the card of the shape found; the next key in the field takes the card away', async ({ page }) => {
  const { stage, said } = await opened(page, diagram)
  await screenControl(stage).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => onTheScreen(page)).toBe('IFRAME')
  await expect(word(stage)).toHaveCount(1)
  // Play stands between the two.
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(word(stage)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(stage)).toBeFocused()
  await page.keyboard.type('oven')
  await page.keyboard.press('Enter')
  const card = stage.locator('[data-card="shape"]')
  await expect(card).toBeVisible()
  await expect(card).toContainText('Oven')
  expect(await asked<string | null>(stage, '__lit')).toBe('n_oven')
  await page.screenshot({ path: join(FOLDER, 'card-by-keys.png') })
  await page.keyboard.press('ArrowDown')
  await expect(card).toHaveCount(0)
  expect([await asked<string | null>(stage, '__lit'), await field(stage).evaluate((input) => input === document.activeElement), said]).toEqual([null, true, []])
})

test('inside a shape the field finds the names of the diagram that is open there, and none of the diagram around it', async ({ page }) => {
  const { frame, stage, said } = await opened(page, diagram)
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await asked(stage, '__inside', 'n_oven')
  await looksAt(stage)
  await word(stage).click()
  await page.keyboard.type('o')
  const inside = (await read(stage)).map(([name]) => name)
  expect([inside.includes('Oven door'), inside.some((name) => ['Flour store', 'Shop counter', 'Proofing room'].includes(name ?? ''))]).toEqual([true, false])
  await page.keyboard.press('Enter')
  await expect.poll(() => asked<string | null>(stage, '__lit')).not.toBeNull()
  expect(said).toEqual([])
})

test('a name is text whatever it spells: the list makes no element of it, cuts a long one, and the frame holds one field and nothing else that a page could act on', async ({ page }) => {
  const spells = (...points: number[]): string => String.fromCodePoint(...points)
  const [open, close] = [spells(0x3c), spells(0x3e)]
  const hostile = [`${open}img src=x onerror=alert(1)${close}Oven`, `${open}a href=javascript:alert(1)${close}Oven${open}/a${close}`, `Oven${spells(0x202e)}tfel${spells(0x0a)}line`, 'Oven '.repeat(400)]
  const first = Object.values(diagram.nodes)[0]
  const nodes = Object.fromEntries(hostile.map((label, at) => [`h${at}`, { ...first, id: `h${at}`, label, position: { x: at * 200, z: 0 } }]))
  const { frame, stage, strange, said } = await opened(page, { ...diagram, nodes, edges: {}, diagrams: {} })
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await page.keyboard.type('oven')
  await expect(list(stage).getByRole('listitem')).toHaveCount(4)
  const held = await list(stage).evaluate((laid) => ({
    made: laid.querySelectorAll('img, a, script, iframe, form, link, style').length,
    inTheFrame: ['img', 'a', 'iframe', 'form', 'input', 'textarea'].map((tag) => document.querySelectorAll(tag).length),
    texts: [...laid.querySelectorAll('bdi')].map((name) => [name.childNodes.length, name.firstChild?.nodeType, (name.textContent ?? '').length <= 80, /[\u202a-\u202e\u2066-\u2069\n]/.test(name.textContent ?? '')]),
    attributes: [...new Set([...laid.querySelectorAll('[role="listitem"] *')].flatMap((part) => [...part.attributes].map((one) => one.name)))].sort(),
    inside: [laid.getBoundingClientRect().left >= 0, laid.getBoundingClientRect().right <= innerWidth],
  }))
  expect(held).toEqual({ made: 0, inTheFrame: [0, 0, 0, 0, 1, 0], texts: hostile.map(() => [1, 3, true, false]), attributes: ['aria-current', 'style', 'tabindex', 'title', 'type'], inside: [true, true] })
  await page.keyboard.press('Enter')
  expect([strange(), said]).toEqual([[], []])
})

test(`a drawing of as many shapes as the still stage takes: one letter lists the first names and counts the others; the slowest gathering and finding are written down`, async ({ page }) => {
  test.setTimeout(180_000)
  const first = Object.values(diagram.nodes)[0]
  const nodes = Object.fromEntries(Array.from({ length: SHAPES_BOUND }, (_, at) => [`s${at}`, { ...first, id: `s${at}`, label: `Tray ${at + 1} of the early bake`, position: { x: (at % 30) * 160, z: Math.floor(at / 30) * 120 } }]))
  const { frame, stage, said } = await opened(page, { ...diagram, nodes, edges: {}, diagrams: {}, views: [] })
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await word(stage).click()
  await page.keyboard.type('e')
  const slowest = await asked<{ shapes: number; most: number; gathered: number; found: number }>(stage, '__slowest', 'e')
  await expect(list(stage).getByRole('listitem')).toHaveCount(slowest.most)
  expect([slowest.shapes, await list(stage).textContent()]).toEqual([SHAPES_BOUND, expect.stringContaining(`and ${SHAPES_BOUND - slowest.most} more`)])
  writeFileSync(join(FOLDER, 'slowest.json'), JSON.stringify(slowest))
  expect(said).toEqual([])
})

for (const wide of [400, 620, 768, 900, 1280]) {
  test(`at ${wide} px the bar with Layers, Views and Find stands inside the screen, as wide as its table says where it is on one row, and the open field stands inside the screen`, async ({ page }) => {
    await page.setViewportSize({ width: wide, height: 640 })
    const { frame, stage, said } = await opened(page, diagram)
    await turnTheScreen(page, stage, frame, 'IFRAME')
    const across = (part: Locator): Promise<number[]> => part.evaluate((laid) => [laid.getBoundingClientRect().left, innerWidth - laid.getBoundingClientRect().right, laid.getBoundingClientRect().width, laid.getBoundingClientRect().height].map(Math.round))
    const bar = await across(stage.getByRole('toolbar'))
    await word(stage).click()
    await page.keyboard.type('o')
    await expect(list(stage).getByRole('listitem').first()).toBeVisible()
    const open = await across(list(stage))
    await page.screenshot({ path: join(FOLDER, `bar-${wide}.png`) })
    const oneRow = bar[3] < 50
    expect([bar[0] >= 0 && bar[1] >= 0, open[0] >= 0 && open[1] >= 0, oneRow === wide >= (BAR_WIDE.withBoth + PLAY_WIDE), !oneRow || Math.abs(bar[2] - (BAR_WIDE.withBoth + PLAY_WIDE)) <= 1], `the bar is ${bar[2]} by ${bar[3]} px at ${wide}`).toEqual([true, true, true, true])
    expect(said).toEqual([])
  })
}

test('the bar is as wide as the table of its widths says, within a pixel: with Find alone, with Layers and with Views', async ({ page }) => {
  const wide = async (shown: object): Promise<[(string | null)[], number]> => {
    const { frame, stage } = await opened(page, shown)
    await turnTheScreen(page, stage, frame, 'IFRAME')
    const measured: [(string | null)[], number] = [await controls(stage), (await stage.getByRole('toolbar').boundingBox())!.width]
    await turnTheScreen(page, stage, frame, null)
    return measured
  }
  const oneLayer = { ...diagram, layers: diagram.layers.slice(0, 1), nodes: Object.fromEntries(Object.entries(diagram.nodes).filter(([, node]) => node.layerId === diagram.layers[0].id)), edges: {}, diagrams: {} }
  const [alone, layers, views] = [await wide({ ...oneLayer, views: [] }), await wide({ ...diagram, views: [] }), await wide(oneLayer)]
  expect([alone[0], layers[0], views[0]]).toEqual([[...FIVE, 'find', 'screen'], [...FIVE, 'layers', 'find', 'play', 'screen'], [...FIVE, 'views', 'find', 'screen']])
  expect([Math.abs(alone[1] - BAR_WIDE.withFind) <= 1, Math.abs(layers[1] - (BAR_WIDE.withLayers + PLAY_WIDE)) <= 1, Math.abs(views[1] - BAR_WIDE.withViews) <= 1], `the bar is ${alone[1]}, ${layers[1]} and ${views[1]} px wide`).toEqual([true, true, true])
})

for (const [across, down] of [
  [1280, 800],
  [700, 500],
]) {
  test(`the look at ${across} by ${down}: the whole screen of the first page with the field open and three names found`, async ({ page }) => {
    await page.setViewportSize({ width: across, height: down })
    const { frame, stage, said } = await opened(page, diagram)
    await turnTheScreen(page, stage, frame, 'IFRAME')
    await word(stage).click()
    await page.keyboard.type('co')
    await expect(list(stage).getByRole('listitem')).toHaveCount(3)
    await page.screenshot({ path: join(FOLDER, `look-${across}.png`) })
    expect(said).toEqual([])
  })
}

/** A place of the page, in px. */
interface Place {
  x: number
  y: number
  width: number
  height: number
}
/** How far around the box of a shape its place reaches, in px: room for the outline of a lit shape. */
const RING_ROOM = 12
/** Whether two places share no pixel. */
const apart = (one: Place, other: Place): boolean => one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y

/** A picture of one place of the page once it stands still: two pictures a moment apart that are the same bytes. The pointer stays where it is: on the whole screen a pointer that comes onto a shape lights that shape. */
async function placeAtRest(page: Page, clip: Place, file: string): Promise<Buffer> {
  let earlier: Buffer = Buffer.alloc(0)
  await expect
    .poll(async () => {
      const now = await page.screenshot({ path: join(FOLDER, file), clip })
      const still = now.equals(earlier)
      earlier = now
      return still
    })
    .toBe(true)
  return earlier
}

test('the slash: in the small frame it opens nothing; on the whole screen it opens the field with the keyboard in it and nothing typed, a name is typed and Enter goes to it; from a control of the bar the slash brings the keyboard back into the field with the name still in it, and in the field it is a letter; the stage draws a ring around the found shape for as long as it is lit', async ({ page }) => {
  test.setTimeout(120_000)
  const { frame, stage, strange, said } = await opened(page, diagram)
  const file = await asked<string>(stage, '__file')
  const fit = stage.locator('[data-control="fit"]')

  // In the small frame the key is the page's, also while a control of the bar has the keyboard.
  await fit.focus()
  await page.keyboard.press('/')
  expect([await controls(stage), await list(stage).count()]).toEqual([[...FIVE, 'play', 'screen'], 0])

  await turnTheScreen(page, stage, frame, 'IFRAME')
  await page.keyboard.press('/')
  await expect(field(stage)).toBeFocused()
  expect([await field(stage).inputValue(), await word(stage).getAttribute('aria-expanded'), await read(stage)]).toEqual(['', 'true', []])

  await page.keyboard.type('van')
  await page.keyboard.press('Enter')
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe('n_van')
  await looksAt(stage)

  // The keyboard goes to a control of the bar; the slash brings it back, and the name and the light of the shape stay.
  await fit.focus()
  await expect(fit).toBeFocused()
  await page.keyboard.press('/')
  await expect(field(stage)).toBeFocused()
  expect([await field(stage).inputValue(), await asked<string | null>(stage, '__lit'), await list(stage).count()]).toEqual(['van', 'n_van', 1])

  // In the field the slash is a letter.
  await page.keyboard.press('/')
  expect([await field(stage).inputValue(), await list(stage).count()]).toEqual(['van/', 1])

  // The ring: the stage draws its outline of a lit shape around the shape that Find went to. The place of the shape,
  // clear of its card, is one picture while the shape is lit and another once a key in the field has taken the light
  // and moved nothing.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Enter')
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe('n_van')
  const there = await looksAt(stage)
  const { left, top, right, bottom } = await asked<{ left: number; top: number; right: number; bottom: number }>(stage, '__box', 'n_van')
  const place: Place = { x: Math.floor(left) - RING_ROOM, y: Math.floor(top) - RING_ROOM, width: Math.ceil(right - left) + 2 * RING_ROOM, height: Math.ceil(bottom - top) + 2 * RING_ROOM }
  const card = await stage.locator('[data-card="shape"]').boundingBox()
  expect(card !== null && apart(card, place)).toBe(true)
  // While the shape is lit, dots run along its connectors, which leave this shape above and below: the picture
  // that must stand still is of the left third of the place, where the outline stands and no connector passes.
  const ring: Place = { ...place, width: Math.floor(place.width / 3) }
  const lit = await placeAtRest(page, ring, 'ring-lit.png')
  await page.keyboard.press('Shift')
  await expect.poll(() => asked<string | null>(stage, '__lit')).toBe(null)
  const unlit = await placeAtRest(page, ring, 'ring-unlit.png')
  expect([lit.equals(unlit), await looksAt(stage), await field(stage).inputValue()]).toEqual([false, there, 'van'])

  await turnTheScreen(page, stage, frame, null)
  expect([await list(stage).count(), (await asked<string>(stage, '__file')) === file, strange(), said]).toEqual([0, true, [], []])
})

const plate = (stage: Frame): Locator => stage.getByRole('group', { name: /^Inside / })
/** The words Open of the open list. */
const opens = (stage: Frame): Locator => list(stage).getByRole('button', { name: /^Open the diagram inside / })

/** The first row of the open list as it is laid, in px: how high it is, whether it and its word Open lie inside the list, how wide its name and the word are, and whether the word shows whole on one line. */
const laidWithOpen = (stage: Frame): Promise<{ high: number; inside: boolean; name: number; open: number; whole: boolean }> =>
  list(stage)
    .getByRole('listitem')
    .first()
    .evaluate((row) => {
      const [name, open] = [...row.querySelectorAll('button')]
      const [of, within, word] = [row, row.closest('[data-open-list]')!, open].map((part) => part.getBoundingClientRect())
      const inside = of.left >= within.left && word.right <= within.right && of.top >= within.top && of.bottom <= within.bottom
      return { high: Math.round(of.height), inside, name: Math.round(name.getBoundingClientRect().width), open: Math.round(word.width), whole: open.scrollWidth <= open.clientWidth && word.height < of.height }
    })

test('with a keyboard alone on the whole screen: the slash, a name typed, Enter, Tab to the word Open of the shape found, and Enter goes into the diagram inside it; the word Find then has the keyboard, no name inside has Open, and Backspace brings the reader back', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  const { frame, stage, strange, said } = await opened(page, diagram)
  const file = await asked<string>(stage, '__file')
  const oven = diagram.nodes.n_oven.label
  await turnTheScreen(page, stage, frame, 'IFRAME')

  await page.keyboard.press('/')
  await expect(field(stage)).toBeFocused()
  await page.keyboard.type(oven)
  await page.keyboard.press('Enter')
  await expect(stage.locator('[data-card="shape"]')).toBeVisible()
  await looksAt(stage)
  await page.keyboard.press('Tab')
  await expect(opens(stage)).toHaveCount(1)
  await expect(opens(stage)).toBeFocused()
  await expect(opens(stage)).toHaveText('Open')
  expect([(await read(stage))[0], await opens(stage).getAttribute('aria-label')]).toEqual([[oven, 'true'], `Open the diagram inside ${oven}`])
  const wide = await laidWithOpen(stage)
  await page.screenshot({ path: join(FOLDER, 'open-1280.png') })

  await page.keyboard.press('Enter')
  await expect(plate(stage)).toHaveText(`Inside ${oven}Out`)
  await expect(list(stage)).toHaveCount(0)
  await expect(word(stage)).toBeFocused()
  await looksAt(stage)
  await page.screenshot({ path: join(FOLDER, 'open-inside-1280.png') })

  // Inside, Find lists the names of the diagram that is open there, and none of them holds a diagram.
  await page.keyboard.press('/')
  await page.keyboard.type('o')
  await expect(list(stage).getByRole('listitem').first()).toBeVisible()
  const inside = (await read(stage)).map(([name]) => name)
  expect([inside.includes('Oven door'), await opens(stage).count()]).toEqual([true, 0])
  await page.keyboard.press('Escape')
  await expect(word(stage)).toBeFocused()
  await page.keyboard.press('Backspace')
  await expect(plate(stage)).toHaveCount(0)
  await looksAt(stage)

  // The same row on a narrow screen: a window takes another size only while no frame of it has the screen.
  await turnTheScreen(page, stage, frame, null)
  await page.setViewportSize({ width: 400, height: 640 })
  await turnTheScreen(page, stage, frame, 'IFRAME')
  await page.keyboard.press('/')
  await expect(field(stage)).toBeFocused()
  await page.keyboard.type(oven)
  await expect(opens(stage)).toHaveCount(1)
  const narrow = await laidWithOpen(stage)
  await page.screenshot({ path: join(FOLDER, 'open-400.png') })
  console.log(`the row with Open: at 1280 px the name is ${wide.name} px and the word ${wide.open} px; at 400 px the name is ${narrow.name} px and the word ${narrow.open} px`)
  expect([wide.high, wide.inside, wide.whole, narrow.high, narrow.inside, narrow.whole, await onTheScreen(page)]).toEqual([34, true, true, 34, true, true, 'IFRAME'])

  await page.keyboard.press('Escape')
  await turnTheScreen(page, stage, frame, null)
  expect([await list(stage).count(), (await asked<string>(stage, '__file')) === file, strange(), said]).toEqual([0, true, [], []])
})
