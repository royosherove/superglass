import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { build } from 'vite'
import { VIEWER_ADDRESS, VIEWER_IS_PUBLISHED } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SHAPES_BOUND } from '../src/embed/viewer/stillBound.ts'
import { EMBED_STACK, EMBED_WORDS, viewerSaid } from '../src/export/dialog/embed/embedWords.ts'
import { openApp } from './helpers.ts'
import { pressChord } from './keys.ts'

// The row Embed in HTML of the Export window, as a person uses it: the block of a made-up drawing and its two
// parts stand as a stack, each copied by its own button, and the copied block, not a letter of it changed, shows
// the drawing in a page of this file's own; so does the whole page that the panel saves, by its file address. That page meets a stand-in of the viewer: the loader of the tree with a stand-in for the
// stage. The address of the viewer is answered by this file, and nothing is asked of any other host.

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const NAME = 'Ferry timetable'
const DREW = 'A stand-in for the stage drew: '

/**
 * The maker of blocks. It is loaded while this file runs: the test kit of the block imports its neighbours
 * without their endings, which the type check of this folder does not follow.
 */
interface Made {
  block: string
  div: string
  scriptLine: string
}
let blockOf: (diagram: object, options?: object) => Made
let marks: (...points: number[]) => string
/** What the two fields of the panel ask of a block, loaded as the maker is. */
let fieldsAsk: (fields: { view: string; height: string }) => { underHeight?: { says: string } }
let bodyOf: (html: string) => HTMLElement
const words = EMBED_WORDS
test.beforeAll(async () => {
  ;({ blockOf, bodyOf, marks } = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href))
  ;({ fieldsAsk } = await import(pathToFileURL(join(ROOT, 'src/export/dialog/embed/embedFields.ts')).href))
})

/** One classic script made of a source file and all that it imports. */
async function scriptOf(entry: string): Promise<string> {
  const made = await build({ root: ROOT, configFile: false, logLevel: 'silent', publicDir: false, build: { write: false, minify: true, lib: { entry, formats: ['iife'], name: 'made' } } })
  const [first] = Array.isArray(made) ? made : [made]
  if (!('output' in first)) throw new Error(`Nothing was built of ${entry}.`)
  return first.output[0].code
}

/** A stand-in of the viewer: the loader of the tree, with a stand-in for the stage laid into it. */
async function standInViewer(folder: string): Promise<string> {
  const script = await scriptOf(join(ROOT, 'src/embed/loader/standInFrame.ts'))
  const hash = `sha256-${createHash('sha256').update(script).digest('base64')}`
  const entry = join(folder, 'viewer-entry.ts')
  mkdirSync(folder, { recursive: true })
  writeFileSync(entry, `import { loadBlocks } from ${JSON.stringify(join(ROOT, 'src/embed/loader/blockLoader.ts'))}\nloadBlocks(document, ${JSON.stringify({ script, hash, version: '0.0.0-stand-in' })})\n`)
  return scriptOf(entry)
}

const servers: Server[] = []
test.afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

/** A server of one page and nothing else, on this machine alone: the address of its folder. */
async function served(page: string): Promise<string> {
  const server = createServer((request, answer) => {
    if (request.url === '/report.html') answer.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page)
    else answer.writeHead(404).end()
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

type App = { __app: { useDoc: { getState: () => { newDocument: (name: string) => void; addNode: (input: object) => unknown; doc: { layers: { id: string }[] } } } } }

/** Lays a made-up drawing of three shapes into the app. */
const drawn = (page: Page, name: string): Promise<void> =>
  page.evaluate((title) => {
    const { useDoc } = (window as unknown as App).__app
    useDoc.getState().newDocument(title)
    const layerId = useDoc.getState().doc.layers[0].id
    for (const [index, label] of ['Pier', 'Ferry', 'Island'].entries()) useDoc.getState().addNode({ kind: 'box', layerId, x: index * 6, z: 0, label })
  }, name)

const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText())

/** What the attribute of a copied block holds: the diagram and the options beside it. */
const heldBy = (block: string): Record<string, unknown> => JSON.parse(bodyOf(block).querySelector('div')!.getAttribute(BLOCK_ATTRIBUTE.written)!) as Record<string, unknown>

/** The Export window with the row Embed in HTML in hand, over a made-up drawing. */
async function rowInHand(page: Page, name: string) {
  await drawn(page, name)
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  await dialog.getByRole('option', { name: new RegExp(`^${words.row}`) }).click()
  const copyBlock = async (): Promise<string> => {
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await dialog.getByRole('button', { name: words.copyBlock, exact: true }).click()
    await expect.poll(() => clipboard(page)).not.toBe('')
    return clipboard(page)
  }
  return { dialog, field: dialog.getByRole('textbox', { name: words.field }), copyBlock }
}

test('the block of a drawing is copied whole and in its two parts, and the copied block shows the drawing in a page of its own', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  await drawn(page, NAME)

  // First the drawing as a file: what the block must hold.
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  await dialog.locator('[role="option"][data-format="json"]').click()
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: /^Export JSON/ }).click()])
  const made = blockOf(JSON.parse(readFileSync(await download.path(), 'utf8')) as object)
  await expect(dialog).toBeHidden()

  // The row in hand: the panel stands, the foot holds Close alone, and each button copies its part to the letter.
  await pressChord(page, 'Mod+E', 'windows')
  await dialog.getByRole('option', { name: new RegExp(`^${words.row}`) }).click()
  await expect(dialog.getByRole('textbox', { name: words.field })).toContainText(made.scriptLine)
  await expect(dialog.getByRole('button', { name: /^Export/ })).toHaveCount(0)
  await expect(dialog.getByText(words.close, { exact: true })).toBeVisible()
  const copied: Record<string, string> = {}
  for (const [button, part] of EMBED_STACK.map((card) => [card.copy, made[card.part]] as const)) {
    await dialog.getByRole('button', { name: button, exact: true }).click()
    await expect.poll(() => clipboard(page)).toBe(part)
    copied[button] = await clipboard(page)
  }
  await page.screenshot({ path: test.info().outputPath('row-in-hand.png') })
  expect(errors).toEqual([])

  // The copied block in a page of its own, between two paragraphs. The address of its script line is answered
  // here, by the stand-in, once the sentence of the block was read; any other address outside this machine is stopped.
  const block = copied[words.copyBlock]
  const base = await served(`<!doctype html><meta charset="utf-8"><title>Harbour notes</title><body><p>Before.</p>${block}<p>After.</p>`)
  const viewer = await standInViewer(test.info().outputPath('stand-in'))
  const report = await context.newPage()
  const asked: [address: string, answered: string][] = []
  const stopped: string[] = []
  let viewerMayCome = (): void => {}
  const sentenceRead = new Promise<void>((resolve) => (viewerMayCome = resolve))
  await report.route('**/*', async (route) => {
    const address = route.request().url()
    if (address === VIEWER_ADDRESS) {
      asked.push([address, 'this file, with the stand-in'])
      await sentenceRead
      return route.fulfill({ contentType: 'text/javascript', body: viewer })
    }
    if (address.startsWith(base)) {
      asked.push([address, 'the server of this file'])
      return route.continue()
    }
    stopped.push(address)
    return route.abort()
  })
  await report.goto(`${base}report.html`, { waitUntil: 'domcontentloaded' })
  const shown = report.locator(`div.${BLOCK_CLASS.written}`)
  await expect(shown).toHaveText(bodyOf(made.div).querySelector('div')!.textContent)
  await expect(shown).not.toHaveAttribute(STATE_ATTRIBUTE, 'shown')
  viewerMayCome()
  await expect(shown).toHaveAttribute(STATE_ATTRIBUTE, 'shown')
  const standIn = shown.frameLocator('iframe').locator('body')
  await expect(standIn).toHaveText(`${DREW}${NAME}`)
  expect(asked.filter(([address]) => address === VIEWER_ADDRESS)).toHaveLength(1)
  expect(stopped).toEqual([])
  await report.screenshot({ path: test.info().outputPath('page-of-its-own.png') })

  const said = {
    blockLength: block.length,
    clipboard: Object.entries(copied).map(([button, text]) => ({ button, length: text.length, begins: text.slice(0, 80) })),
    state: await shown.getAttribute(STATE_ATTRIBUTE),
    standInDrew: await standIn.innerText(),
    asked: asked.map(([address, answered]) => ({ address: address === VIEWER_ADDRESS ? 'the address of the script line' : address.slice(base.length - 1), answered })),
    stopped,
  }
  writeFileSync(test.info().outputPath('said.json'), JSON.stringify(said, null, 2))
})

test('the stack stands in the order of a page, each button copies its own part, and the saved page is a whole page that shows the drawing by its file address', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  const { dialog, copyBlock } = await rowInHand(page, NAME)
  const block = await copyBlock()
  const [div, scriptLine] = block.split('\n')
  const parts = { block, div, scriptLine }

  // The cards from the top: the whole block, then part 1 and part 2, each with its name, where it goes, its field and its button.
  const cards = dialog.locator('.xd__embed-card')
  await expect(cards).toHaveCount(EMBED_STACK.length)
  let above = Number.NEGATIVE_INFINITY
  for (const [index, card] of EMBED_STACK.entries()) {
    const drawn = cards.nth(index)
    await expect(drawn).toHaveAccessibleName(card.name)
    await expect(drawn.getByText(card.goes, { exact: true })).toBeVisible()
    expect(await drawn.getByRole('textbox', { name: card.field }).innerText()).toBe(parts[card.part])
    const box = (await drawn.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(above)
    above = box.y + box.height
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await drawn.getByRole('button', { name: card.copy, exact: true }).click()
    await expect.poll(() => clipboard(page)).toBe(parts[card.part])
  }
  // The drawn page beside the stack marks the two numbered places, the first above the second.
  const places = dialog.locator('.xd__embed-sheet .xd__embed-number')
  await expect(places).toHaveText(['1', '2'])
  expect((await places.nth(0).boundingBox())!.y).toBeLessThan((await places.nth(1).boundingBox())!.y)
  await page.screenshot({ path: test.info().outputPath('stack.png') })

  // The page that is saved: named after the drawing, a whole page from its first line, with the block to the letter.
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: words.savePage, exact: true }).click()])
  expect(download.suggestedFilename()).toBe(`${NAME}.html`)
  const file = test.info().outputPath(download.suggestedFilename())
  await download.saveAs(file)
  const text = readFileSync(file, 'utf8')
  expect(text.startsWith('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n')).toBe(true)
  expect(text).toContain(`<title>${NAME}</title>`)
  expect(text.endsWith(`<h1>${NAME}</h1>\n${block}\n</body>\n</html>\n`)).toBe(true)
  expect(errors).toEqual([])

  // The saved file opened by its file address. The address of its script line is answered here, by the stand-in;
  // any other address outside this machine is stopped.
  const viewer = await standInViewer(test.info().outputPath('stand-in'))
  const saved = await context.newPage()
  const stopped: string[] = []
  await saved.route('**/*', (route) => {
    const address = route.request().url()
    if (address === VIEWER_ADDRESS) return route.fulfill({ contentType: 'text/javascript', body: viewer })
    if (address.startsWith('file:')) return route.continue()
    stopped.push(address)
    return route.abort()
  })
  await saved.goto(pathToFileURL(file).href)
  await expect(saved).toHaveTitle(NAME)
  await expect(saved.getByRole('heading', { level: 1 })).toHaveText(NAME)
  const shown = saved.locator(`div.${BLOCK_CLASS.written}`)
  await expect(shown).toHaveAttribute(STATE_ATTRIBUTE, 'shown')
  await expect(shown.frameLocator('iframe').locator('body')).toHaveText(`${DREW}${NAME}`)
  expect(stopped).toEqual([])
  await saved.screenshot({ path: test.info().outputPath('saved-page.png') })
})

test('the two fields write the view and the height into the copied block, and a height outside its bounds is said and not written', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  const { dialog, field, copyBlock } = await rowInHand(page, NAME)
  const height = dialog.getByRole('textbox', { name: words.height })

  // At rest the block holds the diagram alone.
  const bare = heldBy(await copyBlock())
  expect(Object.keys(bare)).toEqual(['diagram'])

  await dialog.getByRole('radio', { name: '3D', exact: true }).click()
  await height.fill('480')
  await expect(field).toContainText('"height":480')
  const withBoth = await copyBlock()
  expect(heldBy(withBoth)).toEqual({ ...bare, view: '3d', height: 480 })
  expect(withBoth).toBe(blockOf(bare.diagram as object, { view: '3d', height: 480 }).block)
  await page.screenshot({ path: test.info().outputPath('two-fields.png') })

  // A height that a block does not take: the sentence stands under the field, and the block keeps the view alone.
  await height.fill('4001')
  await expect(dialog.getByText(fieldsAsk({ view: '3d', height: '4001' }).underHeight!.says, { exact: true })).toBeVisible()
  await expect(field).not.toContainText('"height":480')
  expect(heldBy(await copyBlock())).toEqual({ ...bare, view: '3d' })
  await page.screenshot({ path: test.info().outputPath('height-refused.png') })

  // An empty field asks for the usual box again.
  await height.fill('')
  await dialog.getByRole('radio', { name: 'Its own view', exact: true }).click()
  expect(heldBy(await copyBlock())).toEqual(bare)
  expect(errors).toEqual([])
})

test('a name with markup is drawn as text and copied to the letter, and the block follows a drawing that changes under the open panel', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  const name = `${marks(0x27, 0x3e, 0x3c)}img src=x onerror=alert(1)${marks(0x3e, 0x3c)}/div${marks(0x3e, 0x3c)}script${marks(0x3e)}`
  const { field, copyBlock } = await rowInHand(page, name)

  await expect(field.locator('*')).toHaveCount(2)
  await expect(field.locator('img, script, iframe, a')).toHaveCount(0)
  const copied = await copyBlock()
  expect((heldBy(copied).diagram as { name: string }).name).toBe(name)
  expect(await field.innerText()).toBe(copied)

  // A shape laid into the drawing while the panel is open, as an agent lays one.
  await expect(field).not.toContainText('Lighthouse')
  await page.evaluate(() => {
    const { useDoc } = (window as unknown as App).__app
    useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.layers[0].id, x: 18, z: 0, label: 'Lighthouse' })
  })
  await expect(field).toContainText('Lighthouse')
  expect(JSON.stringify(heldBy(await copyBlock()).diagram)).toContain('Lighthouse')
  expect(errors).toEqual([])
})

test('the panel says of the viewer what the fact beside its address says, at its head and by the button that saves a page, and both buttons work', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  const { dialog, copyBlock } = await rowInHand(page, NAME)
  const [said, other] = [viewerSaid(VIEWER_IS_PUBLISHED), viewerSaid(!VIEWER_IS_PUBLISHED)]
  const save = dialog.getByRole('button', { name: words.savePage, exact: true })

  // The sentence at the head stands above the fields; the one of the page is the one sentence beside its button.
  const [head, opensIn] = [dialog.getByText(said.head, { exact: true }), dialog.getByText(words.opensIn, { exact: true })]
  await expect(head).toBeVisible()
  const [above, under] = [(await head.boundingBox())!, (await opensIn.boundingBox())!]
  expect(above.y + above.height).toBeLessThanOrEqual(under.y)
  await expect(save.locator('xpath=..').locator('p')).toHaveText([said.byPage])
  for (const sentence of [other.head, other.byPage]) await expect(dialog.getByText(sentence, { exact: true })).toHaveCount(0)

  // Whatever the fact, the block is copied and the page is saved.
  expect(await copyBlock()).toContain(VIEWER_ADDRESS)
  await save.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('viewer-said.png') })
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
  expect(download.suggestedFilename()).toBe(`${NAME}.html`)
  expect(errors).toEqual([])
})

test('a drawing of more shapes than the embedded viewer draws is said in a sentence above the block, and the block is copied all the same', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  const { dialog, field, copyBlock } = await rowInHand(page, NAME)
  const sentence = dialog.getByText(words.pastViewer, { exact: true })
  await expect(sentence).toHaveCount(0)

  // As many shapes more as the viewer draws at the most, laid under the open panel in rows of fifty.
  await page.evaluate((count) => {
    const { useDoc } = (window as unknown as App).__app
    const layerId = useDoc.getState().doc.layers[0].id
    for (let index = 0; index < count; index++) useDoc.getState().addNode({ kind: 'box', layerId, x: (index % 50) * 6, z: 6 + Math.floor(index / 50) * 6, label: '' })
  }, SHAPES_BOUND)
  await expect(sentence).toBeVisible()
  const [said, block] = [(await sentence.boundingBox())!, (await field.boundingBox())!]
  expect(said.y + said.height).toBeLessThanOrEqual(block.y)
  await page.screenshot({ path: test.info().outputPath('past-the-viewer.png') })
  const held = heldBy(await copyBlock()).diagram as { nodes: object }
  expect(Object.keys(held.nodes)).toHaveLength(SHAPES_BOUND + 3)
  expect(errors).toEqual([])
})

/** The windows in which the panel is short of room, each with the text size that the person keeps. */
const SHORT_OF_ROOM = [
  { width: 1280, height: 720, text: '150' },
  { width: 760, height: 720, text: '150' },
  { width: 520, height: 720, text: '150' },
  { width: 520, height: 720, text: '100' },
] as const

type Box = { x: number; y: number; width: number; height: number }

/** The pixels over which the foot of the panel fades while more stands under it (xd-cut of the stylesheet of the window). */
const FADE = 28

/** Whether two boxes share no pixel. */
const apart = (a: Box, b: Box): boolean => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

/** For each part, whether its words are whole: every run of its text lies inside the box of the part, and nothing inside it cuts what it holds. */
const textsWhole = (parts: Locator): Promise<boolean[]> =>
  parts.evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect()
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      for (let text = texts.nextNode(); text; text = texts.nextNode()) {
        const range = document.createRange()
        range.selectNodeContents(text)
        const run = range.getBoundingClientRect()
        if (run.left < box.left - 1 || run.right > box.right + 1 || run.top < box.top - 1 || run.bottom > box.bottom + 1) return false
      }
      const cuts = (inner: Element) => getComputedStyle(inner).overflowX !== 'visible' && inner.scrollWidth > inner.clientWidth + 1
      return ![element, ...element.querySelectorAll('*')].some(cuts)
    }),
  )

/** The box of the words of each part: what the part holds, without its own padding and lines. */
const wordBoxes = (parts: Locator): Promise<Box[]> =>
  parts.evaluateAll((elements) =>
    elements.map((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const { x, y, width, height } = range.getBoundingClientRect()
      return { x, y, width, height }
    }),
  )

/** Whether the pixel at the middle of a part, and at each end of its middle line, is drawn by the part itself. */
const onTop = (part: Locator): Promise<boolean> =>
  part.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const across = [box.left + 2, box.left + box.width / 2, box.right - 2]
    return across.every((x) => element.contains(document.elementFromPoint(x, box.top + box.height / 2)))
  })

for (const { width, height, text } of SHORT_OF_ROOM) {
  test(`in a window of ${width} by ${height} with text at ${text} in a hundred, the sentence under Height is in sight and the words of the switch and of the buttons are whole`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), text)
    const errors = await openApp(page)
    if (text !== '100') await expect(page.locator('html')).toHaveAttribute('data-text-size', text)
    const { dialog, field } = await rowInHand(page, NAME)
    await dialog.getByRole('textbox', { name: words.height }).fill('4001')
    const sentence = dialog.getByText(fieldsAsk({ view: 'own', height: '4001' }).underHeight!.says, { exact: true })
    await expect(sentence).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`short-of-room-${width}-${text}.png`) })
    const [said, block] = [(await sentence.boundingBox())!, (await field.boundingBox())!]
    await test.info().attach('boxes', { body: JSON.stringify({ sentence: said, block }) })

    // The sentence: whole in the window, under no other box, and clear of the field of the block.
    await expect.soft(sentence).toBeInViewport({ ratio: 1 })
    expect.soft(apart(said, block)).toBe(true)
    expect.soft(await onTop(sentence)).toBe(true)
    // Where more of the panel stands under the sentence, the sentence is clear of the fade at the foot.
    const panel = dialog.getByRole('group', { name: words.row })
    const atItsEnd = await panel.evaluate((scrolls) => scrolls.scrollTop + scrolls.clientHeight >= scrolls.scrollHeight - 1)
    const room = (await panel.boundingBox())!
    expect.soft(atItsEnd || said.y + said.height <= room.y + room.height - FADE + 1).toBe(true)

    // The words of Opens in: each inside its own choice, and none over the words of another.
    const choices = panel.getByRole('radio')
    await expect(choices).toHaveCount(3)
    expect.soft(await textsWhole(choices)).toEqual([true, true, true])
    const boxes = await wordBoxes(choices)
    expect.soft([apart(boxes[0], boxes[1]), apart(boxes[1], boxes[2]), apart(boxes[0], boxes[2])]).toEqual([true, true, true])

    // The names of the cards and of the buttons, down to the one that saves a page.
    expect.soft(await textsWhole(panel.locator('.xd__embed-name'))).toEqual(EMBED_STACK.map(() => true))
    for (const name of [...EMBED_STACK.map((card) => card.copy), words.savePage]) {
      const button = dialog.getByRole('button', { name, exact: true })
      await button.scrollIntoViewIfNeeded()
      expect.soft(await textsWhole(button), name).toEqual([true])
    }
    expect(errors).toEqual([])
  })
}
