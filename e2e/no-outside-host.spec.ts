import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * The page asks no host but its own.
 *
 * The scene's text renderer fetches a font from a public CDN for a character its own font lacks, and a text it
 * cannot fetch one for is never drawn again. So no such text is handed to it: it is painted with the system's
 * fonts: a shape's name, a layer's name on its tag, a file's name on its shape. And the app's own server sends the page with a policy
 * that keeps it, and every library inside it, to the page's own address, and lets no page of another address show it in a frame.
 *
 * Every request to another host is refused by the test itself, so nothing leaves the machine it runs on.
 */

/** Three layers in the 3D view, each with its name on a tag: Data, Services and Experience. */
const EXAMPLE = 'sample=layered-system&mode=3d'
/** An arrow, Hebrew and Greek: the label font holds Latin alone. */
const NAME = 'Queue → תור αβγ'
/** The CDN the text renderer asks. */
const FONT_HOST = 'cdn.jsdelivr.net'

async function refuseOtherHosts(page: Page, baseURL: string | undefined): Promise<string[]> {
  const own = new URL(baseURL ?? '').host
  const asked: string[] = []
  await page.context().route(
    (url) => url.host !== own,
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  return asked
}

const nameFirstLayer = (page: Page, name: string) =>
  page.evaluate((to) => {
    const { useDoc, bridge } = window.__app
    const { doc, updateLayer } = useDoc.getState()
    updateLayer(doc.layers[0].id, { name: to })
    bridge.root.invalidate()
  }, name)

interface ScenePart {
  name: string
  userData: { layerId?: string }
  text?: string
  textRenderInfo?: unknown
  _isSyncing?: boolean
  _needsSync?: boolean
  material?: { map?: { isCanvasTexture?: boolean; image?: { width: number; height: number } } }
  traverse: (visit: (part: ScenePart) => void) => void
}

/** A place of the scene that draws words: the first layer's name tag, or a shape. */
type Place = { tag: true } | { shape: string }

/**
 * How the words of a place are drawn: as a picture painted with the system's fonts (a line of words is much
 * wider than it is tall), as text that has been laid out, or as text that still waits.
 */
const wordsAt = (page: Page, place: Place) =>
  page.evaluate((at) => {
    const { useDoc, bridge } = window.__app
    const layerId = useDoc.getState().doc.layers[0].id
    const drawn = { painted: false, laidOut: [] as string[], waiting: [] as string[] }
    bridge.root.scene.traverse((object: ScenePart) => {
      const here = 'shape' in at ? object.name === `node:${at.shape}` : object.name === 'sheet-tab' && object.userData.layerId === layerId
      if (!here) return
      object.traverse((part) => {
        const picture = part.material?.map?.isCanvasTexture ? part.material.map.image : undefined
        if (picture && picture.width > picture.height * 2) drawn.painted = true
        if (typeof part.text !== 'string') return
        const done = !!part.textRenderInfo && !part._isSyncing && !part._needsSync
        ;(done ? drawn.laidOut : drawn.waiting).push(part.text)
      })
    })
    return drawn
  }, place)

test("a layer's name with an arrow, Hebrew and Greek is drawn, and no other host is asked for a font", async ({ page, baseURL }) => {
  const asked = await refuseOtherHosts(page, baseURL)
  await openApp(page, EXAMPLE)

  await nameFirstLayer(page, NAME)
  await expect.poll(() => wordsAt(page, { tag: true })).toEqual({ painted: true, laidOut: [], waiting: [] })
  expect(asked).toEqual([])

  // The tag is not lost to the name it had: a Latin name after it is text again, and is laid out.
  await nameFirstLayer(page, 'Plain name')
  await expect.poll(() => wordsAt(page, { tag: true })).toEqual({ painted: false, laidOut: ['Plain name'], waiting: [] })
  expect(asked).toEqual([])
})

test('the name of a file with such characters is drawn on the shape that shows it, and no other host is asked', async ({ page, baseURL }) => {
  const asked = await refuseOtherHosts(page, baseURL)
  await openApp(page, EXAMPLE)

  // A picture shape that names a file that is no picture says the file's name where its picture would be.
  const shape = await page.evaluate((fileName) => {
    const { useDoc, bridge } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    const id = Object.keys(doc.nodes)[0]
    doc.files = { ...doc.files, report: { name: fileName, type: 'application/pdf', bytes: 1, hash: '0'.repeat(64) } }
    doc.nodes[id] = { ...doc.nodes[id], kind: 'image', label: 'Report', file: 'report', imageSrc: undefined, size: { ...doc.nodes[id].size, width: 240, depth: 180 } }
    useDoc.getState().setDocument(doc)
    bridge.root.invalidate()
    return id
  }, `${NAME}.pdf`)

  // The shape's own Latin name is text, as ever; the file's name beside it is a picture.
  await expect.poll(() => wordsAt(page, { shape })).toEqual({ painted: true, laidOut: ['Report'], waiting: [] })
  expect(asked).toEqual([])
})

/** A frame of box characters, three lines of four: the label font has none of them, the monospace font draws them all. */
const FRAME = '┌──┐\n│ab│\n└──┘'
/** A file of the app's own monospace font, as a page asks for its bytes (a development server also serves, under a query, the module that names it). */
const MONO_FONT = /\/DejaVuSansMono[^/?]*\.ttf$/

interface MonoShape {
  id: string
  kind: 'text' | 'note'
  label: string
  size?: { width: number; depth: number; height: number }
}

/**
 * The file of the drawing that is open, as "Save" writes it, with one more shape whose style says the monospace
 * font: where the drawing's first shape stands, and of its size unless the shape says its own.
 */
const fileWith = (page: Page, shape: MonoShape) =>
  page.evaluate(async (added) => {
    const out = await window.__app.exportApi.exportDiagram('json', {})
    const blob = out instanceof Blob ? out : ((out as { blob?: Blob; data?: Blob }).blob ?? (out as { data: Blob }).data)
    const file = JSON.parse(await blob.text()) as { nodes: Record<string, Record<string, unknown>> }
    const { layerId, position, size, style } = Object.values(file.nodes)[0]
    file.nodes[added.id] = { layerId, position, size, ...added, style: { ...(style as object), font: 'mono' } }
    return JSON.stringify(file)
  }, shape)

/** Opens a drawing's file as a person does: File, Open diagram, and the file in the chooser. */
async function openFile(page: Page, file: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'mono.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
}

/** The font file the laid-out words of a shape are set in, their size, and how wide and how tall their block is in font sizes. */
const setIn = (page: Page, shape: string) =>
  page.evaluate((id) => {
    interface Words {
      name: string
      text?: string
      font?: string
      fontSize?: number
      textRenderInfo?: { blockBounds: number[] }
      traverse: (visit: (part: Words) => void) => void
    }
    let found: { font: string; size: number; wide: number; tall: number } | null = null
    window.__app.bridge.root.scene.traverse((object: Words) => {
      if (object.name !== `node:${id}`) return
      object.traverse((part) => {
        const laid = part.textRenderInfo?.blockBounds
        if (typeof part.text === 'string' && laid && part.font && part.fontSize) found = { font: part.font, size: part.fontSize, wide: (laid[2] - laid[0]) / part.fontSize, tall: (laid[3] - laid[1]) / part.fontSize }
      })
    })
    return found as { font: string; size: number; wide: number; tall: number } | null
  }, shape)

test("a text whose file says the monospace font is drawn in it, from the app's own font file, and no other host is asked", async ({ page, baseURL }) => {
  const asked = await refuseOtherHosts(page, baseURL)
  const fontFiles: string[] = []
  page.on('request', (request) => {
    if (MONO_FONT.test(request.url())) fontFiles.push(request.url())
  })
  await openApp(page, EXAMPLE)
  // No label is set in the font yet: its files are not fetched.
  expect(fontFiles).toEqual([])

  const shape = 'mono_frame'
  await openFile(page, await fileWith(page, { id: shape, kind: 'text', label: FRAME }))

  // The frame is text that is laid out, not a picture painted with the system's fonts, and its file's font is kept.
  await expect.poll(() => wordsAt(page, { shape })).toEqual({ painted: false, laidOut: [FRAME], waiting: [] })
  expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].style.font, shape)).toBe('mono')
  // It is set in the monospace font's own file: four characters are four of its advances wide.
  const words = await setIn(page, shape)
  expect(words?.font).toMatch(MONO_FONT)
  expect(words?.wide).toBeCloseTo(4 * MONO_ADVANCE, 2)
  // The file came from the page's own address, and nothing was asked of another.
  expect(new Set(fontFiles.map((url) => new URL(url).host))).toEqual(new Set([new URL(baseURL ?? '').host]))
  expect(asked).toEqual([])
})

test("a note's words in the monospace font are drawn at their full size where they fit by the font's own advance", async ({ page, baseURL }) => {
  await refuseOtherHosts(page, baseURL)
  await openApp(page, 'sample=layered-system&mode=2d')
  const fontSize = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes)[0] as { style: { fontSize: number } }).style.fontSize)

  // One line of box characters, 240 wide in the font, on a note 300 wide. Measured by a whole em each, as such
  // characters are in the usual font, the line would not fit, and the words would be drawn smaller.
  const shape = 'mono_note'
  const line = '─'.repeat(Math.floor(240 / (MONO_ADVANCE * fontSize)))
  await openFile(page, await fileWith(page, { id: shape, kind: 'note', label: line, size: { width: 300, depth: 120, height: 6 } }))

  await expect.poll(() => wordsAt(page, { shape })).toEqual({ painted: false, laidOut: [line], waiting: [] })
  const words = await setIn(page, shape)
  expect(words?.size).toBe(fontSize)
  expect(words?.wide).toBeCloseTo(line.length * MONO_ADVANCE, 1)
})

/** A command's title, read from the app. */
/** A title in a frame of box characters: three lines of sixteen. */
const TITLE = '┌──────────────┐\n│  AI factory  │\n└──────────────┘'

/**
 * The frame of box characters in the picture "Export" makes of a drawing that holds it alone: how much of each of
 * its four lines is drawn along its length (the least of the four), and how far its sides and its top and bottom
 * lines are apart, each from middle to middle.
 */
const frameInPicture = (page: Page) =>
  page.evaluate(async () => {
    const { blob } = await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 720, scale: 1 })
    const bitmap = await createImageBitmap(blob as Blob)
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(bitmap, 0, 0)
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    // How far a pixel's colour is from the paper's, which the picture's first pixel has.
    const off = (x: number, y: number) => [0, 1, 2].reduce((sum, channel) => sum + Math.abs(data[(y * width + x) * 4 + channel] - data[channel]), 0)
    let ink = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) ink = Math.max(ink, off(x, y))
    const drawn = (x: number, y: number) => off(x, y) > ink / 2
    let [left, top, right, bottom] = [width, height, -1, -1]
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (drawn(x, y)) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
    /** The share of a row's pixels that are drawn between the frame's sides, and of a column's between its top and its bottom. */
    const ofRow = (y: number) => {
      let pixels = 0
      for (let x = left; x <= right; x++) if (drawn(x, y)) pixels++
      return pixels / (right - left + 1)
    }
    const ofColumn = (x: number) => {
      let pixels = 0
      for (let y = top; y <= bottom; y++) if (drawn(x, y)) pixels++
      return pixels / (bottom - top + 1)
    }
    /**
     * One of the frame's four lines, read from the frame's edge inwards: the rows (or columns) that are drawn along
     * more than half their length, where their middle is, and how much of the fullest of them is drawn. A soft row
     * or two at the very edge is passed over.
     */
    const lineFrom = (edge: number, step: number, share: (at: number) => number) => {
      let first = edge
      for (let soft = 0; soft < 3 && share(first) <= 0.5; soft++) first += step
      let rows = 0
      let fullest = 0
      for (; rows < 40 && share(first + rows * step) > 0.5; rows++) fullest = Math.max(fullest, share(first + rows * step))
      return { middle: first + (step * (rows - 1)) / 2, fullest }
    }
    const lines = { top: lineFrom(top, 1, ofRow), bottom: lineFrom(bottom, -1, ofRow), left: lineFrom(left, 1, ofColumn), right: lineFrom(right, -1, ofColumn) }
    return {
      drawn: Math.min(lines.top.fullest, lines.bottom.fullest, lines.left.fullest, lines.right.fullest),
      wide: lines.right.middle - lines.left.middle,
      tall: lines.bottom.middle - lines.top.middle,
    }
  })

test('an exported picture shows a title in the monospace font as the stage draws it: its frame drawn along all four lines, in the same proportions', async ({ page, baseURL }) => {
  await refuseOtherHosts(page, baseURL)
  await openApp(page, 'sample=tiny&mode=2d')

  // A new drawing that holds the title alone: the picture's ink is its frame.
  const shape = 'mono_title'
  await page.evaluate(
    ({ id, label }) => {
      const { useDoc, runCommand } = window.__app
      const store = () => useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string }
      store().newDocument('Title')
      store().addNode({ id, layerId: store().doc.layers[0].id, kind: 'text', label, size: { width: 420, depth: 130, height: 0 }, style: { fontSize: 30, font: 'mono' } })
      runCommand('view.fit')
    },
    { id: shape, label: TITLE },
  )

  // The picture is asked for at once: an export waits until the words are laid out, which they are only once the
  // font's own file has come.
  const frame = await frameInPicture(page)
  const words = await setIn(page, shape)
  expect(words?.font).toMatch(MONO_FONT)
  expect(words?.wide).toBeCloseTo(16 * MONO_ADVANCE, 2)

  // The frame is as wide for its height as on the stage: its sides stand in the middle of the first and the last
  // of sixteen characters, its top and bottom lines in the middle of the first and the last of three lines.
  const onStage = ((15 / 16) * (words?.wide ?? 0)) / ((2 / 3) * (words?.tall ?? 0))
  // Said before it is held, so that a red run says its figures too.
  test.info().annotations.push({ type: 'the frame in the exported picture', description: `drawn ${frame.drawn.toFixed(4)} of its least line; ${frame.wide} px by ${frame.tall} px, ${(frame.wide / frame.tall).toFixed(4)} where the stage has ${onStage.toFixed(4)}` })
  // The frame is in the picture: each of its four lines is drawn along its length. (Where two box characters
  // meet the stage may draw a hairline, and a picture shows what the stage shows.)
  expect(frame.drawn).toBeGreaterThan(0.9)
  // (Whole pixels: a frame 115 px tall is read to half a pixel. In the usual font it would be a quarter narrower.)
  expect(Math.abs(frame.wide / frame.tall - onStage)).toBeLessThan(0.15)
})

/**
 * How faint the faintest pixel is along the four lines of a frame of box characters that a picture of the page
 * holds alone, as a share of the ink (the paper's own colour is 0): of each line its fullest row or column is read
 * from end to end, but for four pixels at each end, where the line turns.
 */
const faintestOfFrame = (page: Page, picture: Buffer) =>
  page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(bitmap, 0, 0)
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    const off = (x: number, y: number) => [0, 1, 2].reduce((sum, channel) => sum + Math.abs(data[(y * width + x) * 4 + channel] - data[channel]), 0)
    let ink = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) ink = Math.max(ink, off(x, y))
    const drawn = (x: number, y: number) => off(x, y) > ink / 2
    let [left, top, right, bottom] = [width, height, -1, -1]
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (drawn(x, y)) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
    /** A line of the frame, read from the frame's edge inwards: its fullest row (a column for a side), then the faintest pixel along it. */
    const faintest = (edge: number, step: number, level: boolean) => {
      const [from, to] = level ? [left, right] : [top, bottom]
      const at = (line: number, along: number): [number, number] => (level ? [along, line] : [line, along])
      let [fullest, most] = [edge, -1]
      for (let line = edge; Math.abs(line - edge) < 12; line += step) {
        let pixels = 0
        for (let along = from; along <= to; along++) if (drawn(...at(line, along))) pixels++
        if (pixels > most) [fullest, most] = [line, pixels]
      }
      let least = ink
      for (let along = from + 4; along <= to - 4; along++) least = Math.min(least, off(...at(fullest, along)))
      return least / ink
    }
    return { faintest: Math.min(faintest(top, 1, true), faintest(bottom, -1, true), faintest(left, 1, false), faintest(right, -1, false)), wide: right - left + 1 }
  }, picture.toString('base64'))

test('a frame of box characters in the monospace font reads as one line at 50, 100 and 200 per cent, wherever it falls between two pixels', async ({ page, baseURL }) => {
  await refuseOtherHosts(page, baseURL)
  // The page shows the stage alone, so that a picture of it holds the frame alone.
  await openApp(page, 'sample=tiny&mode=2d&ui=0')
  const shape = 'mono_frame_alone'
  await page.evaluate(
    ({ id, label }) => {
      const { useDoc, runCommand } = window.__app
      const store = () => useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string; updateSettings(patch: unknown): void }
      store().newDocument('Frame')
      store().updateSettings({ showGrid: false })
      store().addNode({ id, layerId: store().doc.layers[0].id, kind: 'text', label, size: { width: 420, depth: 130, height: 0 }, style: { fontSize: 30, font: 'mono' } })
      runCommand('view.fit')
    },
    { id: shape, label: TITLE },
  )
  // The title's words are laid out, as text and not as a picture, and none of them still waits.
  const laidOut = async () => {
    const words = await wordsAt(page, { shape })
    return !words.painted && words.laidOut.length === 1 && words.waiting.length === 0
  }
  await expect.poll(laidOut).toBe(true)
  // The fit glides to its place, and a zoom is reckoned from the per cent shown: set on the way, it would rest beside the per cent asked.
  await viewAtRest(page)

  for (const percent of [50, 100, 200]) {
    await page.evaluate((to) => {
      const camera = window.__app.bridge.camera
      camera.zoomBy(to / camera.getZoomPercent(), { animate: false })
    }, percent)
    await expect.poll(() => page.evaluate(() => Math.round(window.__app.bridge.camera.getZoomPercent()))).toBe(percent)
    // The frame at five places of a pixel's width, across and down: where two characters meet falls differently on the pixels at each.
    let least = 1
    let wide = 0
    for (const part of [0, 0.2, 0.4, 0.6, 0.8]) {
      await page.evaluate(
        ({ id, by }) => {
          const { useDoc, bridge } = window.__app
          ;(useDoc.getState() as unknown as { updateNode(id: string, patch: unknown): void }).updateNode(id, { position: { x: by, z: by } })
          bridge.root.invalidate()
        },
        { id: shape, by: part / (percent / 100) },
      )
      await expect.poll(laidOut).toBe(true)
      await viewAtRest(page)
      const seen = await faintestOfFrame(page, await page.screenshot())
      least = Math.min(least, seen.faintest)
      wide = seen.wide
    }
    // Said before it is held, so that a red run says its figures too.
    test.info().annotations.push({ type: `the frame at ${percent} per cent`, description: `faintest ${least.toFixed(3)} of the ink at its faintest place; ${wide} px wide` })
    // Along each of the frame's four lines no pixel is of the paper's colour: the characters meet.
    expect(least, `at ${percent} per cent`).toBeGreaterThan(0.05)
  }
})

const titleOf = (page: Page, id: string) => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)

/** Opens the list of commands, types the words, goes `down` rows from the one that leads and presses Enter on the row, which is the command's. */
async function runByWords(page: Page, words: string, id: string, down = 0): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  for (let row = 0; row < down; row++) await page.keyboard.press('ArrowDown')
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(await titleOf(page, id))
  await page.keyboard.press('Enter')
}

const fontOf = (page: Page, shape: string) => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].style.font as string | undefined, shape)

/** Where the laid-out words of a shape begin and end on the page, in pixels. */
const wordsOnPage = (page: Page, shape: string) =>
  page.evaluate((id) => {
    interface Laid {
      name: string
      text?: string
      textRenderInfo?: { blockBounds: number[] }
      traverse: (visit: (part: Laid) => void) => void
      localToWorld: (point: { project: (camera: unknown) => { x: number } }) => { project: (camera: unknown) => { x: number } }
    }
    const { root } = window.__app.bridge
    root.camera.updateMatrixWorld()
    const stage = root.gl.domElement.getBoundingClientRect()
    let found: { left: number; right: number } | null = null
    root.scene.traverse((object: Laid) => {
      if (object.name !== `node:${id}`) return
      object.traverse((part) => {
        const laid = part.textRenderInfo?.blockBounds
        if (typeof part.text !== 'string' || !laid) return
        const onPage = (x: number): number => stage.left + ((part.localToWorld(root.camera.position.clone().set(x, (laid[1] + laid[3]) / 2, 0)).project(root.camera).x + 1) / 2) * stage.width
        found = { left: onPage(laid[0]), right: onPage(laid[2]) }
      })
    })
    return found as { left: number; right: number } | null
  }, shape)

/**
 * The field one types a shape's words in: its font and how it sets a line, and where the caret stands on the
 * page after each character of its words, read from a copy of the field's own line in the field's own font.
 */
const fieldOnPage = (page: Page) =>
  page.evaluate(() => {
    const field = document.querySelector<HTMLTextAreaElement>('[data-testid="label-editor"] textarea')!
    const look = getComputedStyle(field)
    const box = field.getBoundingClientRect()
    // The session may draw the field's box scaled: what is read of its lay-out is brought to the page's pixels.
    const scale = new DOMMatrixReadOnly(getComputedStyle(field.parentElement!).transform).a
    const line = document.createElement('span')
    line.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${look.font};letter-spacing:${look.letterSpacing};text-rendering:${look.textRendering}`
    document.body.append(line)
    const first = box.left + (parseFloat(look.borderLeftWidth) + parseFloat(look.paddingLeft)) * scale
    const carets = Array.from(field.value, (_, at) => {
      line.textContent = field.value.slice(0, at + 1)
      return first + line.getBoundingClientRect().width * scale
    })
    line.remove()
    return { family: look.fontFamily, align: look.textAlign, size: parseFloat(look.fontSize) * scale, wide: box.width, tall: box.height, first, carets, loaded: document.fonts.check(look.font) }
  })

test('"Monospace font" in the list of commands sets a selected text in the font, its field types in the font, and "Usual font" takes it back', async ({ page, baseURL }) => {
  const asked = await refuseOtherHosts(page, baseURL)
  await openApp(page, 'sample=layered-system&mode=2d')
  const shape = 'mono_typed'
  const typed = '┌──────────────┐'
  // The text stands on a free place under the drawing, so that the pointer meets it and nothing else.
  const file = JSON.parse(await fileWith(page, { id: shape, kind: 'text', label: 'Title', size: { width: 420, depth: 60, height: 0 } })) as {
    nodes: Record<string, { position: { x: number; z: number }; size: { depth: number } }>
  }
  const lowest = Math.max(...Object.values(file.nodes).map((node) => node.position.z + node.size.depth / 2))
  file.nodes[shape].position = { x: file.nodes[shape].position.x, z: lowest + 200 }
  await openFile(page, JSON.stringify(file))
  await expect.poll(() => wordsAt(page, { shape })).toEqual({ painted: false, laidOut: ['Title'], waiting: [] })
  await page.evaluate((id) => {
    window.__app.useUI.getState().select({ nodeIds: [id] })
    window.__app.runCommand('view.fitSelection')
  }, shape)
  await viewAtRest(page)

  // Typed "mono", the list leads with "Monospace font" and "Usual font" stands right under it. "Usual font" takes
  // the font the file gave and leaves no key; "Monospace font" sets it again, in one undo step.
  await runByWords(page, 'mono', 'look.font.usual', 1)
  expect(await page.evaluate((id) => 'font' in window.__app.useDoc.getState().doc.nodes[id].style, shape)).toBe(false)
  await expect.poll(async () => (await setIn(page, shape))?.font).not.toMatch(MONO_FONT)
  await runByWords(page, 'mono', 'look.font.mono')
  expect(await fontOf(page, shape)).toBe('mono')
  await expect.poll(async () => (await setIn(page, shape))?.font).toMatch(MONO_FONT)
  await page.keyboard.press('ControlOrMeta+Z')
  expect(await fontOf(page, shape)).toBeUndefined()
  await page.keyboard.press('ControlOrMeta+Shift+Z')
  expect(await fontOf(page, shape)).toBe('mono')

  // A double-click types in the same font, from the left: sixteen characters, then Enter.
  const at = await shapeOnPage(page, shape)
  await page.mouse.dblclick(at.x, at.y)
  const field = page.getByTestId('label-editor').locator('textarea')
  await expect(field).toBeFocused()
  await expect.poll(async () => (await fieldOnPage(page)).loaded).toBe(true)
  const oneLine = (await fieldOnPage(page)).tall
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(typed)
  await expect(field).toHaveValue(typed)
  const typing = await fieldOnPage(page)
  expect(typing.family).toMatch(/^"?DejaVu Sans Mono"?,/)
  expect(typing.align).toBe('left')
  // The sixteen stand on the one line the field had: the box that holds them is as wide as they are set.
  expect(typing.tall).toBeCloseTo(oneLine, 0)
  // The caret after each character stands one advance of the font further: the sixteenth at sixteen advances.
  const steps = typing.carets.map((caret, i) => (caret - typing.first) / ((i + 1) * typing.size))
  for (const step of steps) expect(step).toBeCloseTo(MONO_ADVANCE, 3)
  await page.keyboard.press('Enter')
  await expect.poll(() => wordsAt(page, { shape })).toEqual({ painted: false, laidOut: [typed], waiting: [] })
  expect((await setIn(page, shape))?.wide).toBeCloseTo(typed.length * MONO_ADVANCE, 1)

  // Opened again, the field's first character and its caret after the last stand where the scene drew the words:
  // for the sixteen, and for two, which are narrower than the least width a field of the usual font has.
  for (const words of [typed, '┌┐']) {
    if (words !== typed) {
      await page.keyboard.press('ControlOrMeta+A')
      await page.keyboard.type(words)
      await page.keyboard.press('Enter')
      await expect.poll(() => wordsAt(page, { shape })).toEqual({ painted: false, laidOut: [words], waiting: [] })
    }
    const drawn = await wordsOnPage(page, shape)
    await page.mouse.dblclick(at.x, at.y)
    await expect(field).toBeFocused()
    await expect.poll(async () => (await fieldOnPage(page)).carets.length).toBe(words.length)
    const again = await fieldOnPage(page)
    const apart = { first: again.first - drawn!.left, last: again.carets[words.length - 1] - drawn!.right }
    const figures = `the field against the scene for ${words.length} characters, in pixels: ${JSON.stringify({ ...apart, size: again.size, wide: drawn!.right - drawn!.left })}`
    test.info().annotations.push({ type: 'caret', description: figures })
    expect(Math.abs(apart.first), figures).toBeLessThan(1)
    expect(Math.abs(apart.last), figures).toBeLessThan(1)
  }
  // Emptied, the field stays wide enough to see and click into.
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await expect.poll(async () => { const empty = await fieldOnPage(page); return empty.wide / (empty.size * MONO_ADVANCE) }).toBeGreaterThan(3.9)
  await page.keyboard.press('Escape')
  expect(asked).toEqual([])
})

/** The colours the page draws at places of a shape of the open diagram: each place is a share of the shape's own box, across and down from its top left corner. */
async function coloursAt(page: Page, shape: string, places: Array<[number, number]>): Promise<number[][]> {
  const points = await page.evaluate(
    ({ id, shares }) => {
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number }; size: { width: number; depth: number } }
      const camera = bridge.root.camera
      camera.updateMatrixWorld()
      const rect = bridge.root.gl.domElement.getBoundingClientRect()
      return shares.map(([across, down]) => {
        const seen = camera.position
          .clone()
          .set(node.position.x + (across - 0.5) * node.size.width, 0, node.position.z + (down - 0.5) * node.size.depth)
          .project(camera)
        return [Math.round(rect.left + ((seen.x + 1) / 2) * rect.width), Math.round(rect.top + ((1 - seen.y) / 2) * rect.height)]
      })
    },
    { id: shape, shares: places },
  )
  const picture = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ({ base64, at }) => {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      context.drawImage(bitmap, 0, 0)
      return at.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)))
    },
    { base64: picture, at: points },
  )
}

/** True where two colours of the page are one colour to the eye. */
const sameColour = (one: number[], other: number[]): boolean => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0) < 24

test('"Icons in one colour" in the list of commands draws the selected tiles in one ink on their own fill, and "Icons as made" gives their pictures back', async ({ page, baseURL }) => {
  await refuseOtherHosts(page, baseURL)
  await openApp(page, 'sample=tiny&mode=2d')
  // Three tiles: a figure whose head its picture draws in a colour of its own, a tile whose sign stands on a plate, and a maker's picture.
  const tiles = ['icon_figure', 'icon_plate', 'icon_maker']
  await page.evaluate(([figure, plate, maker]) => {
    const { useDoc, runCommand } = window.__app
    const store = () => useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string }
    store().newDocument('Icons')
    const layerId = store().doc.layers[0].id
    store().addNode({ id: figure, layerId, concept: 'developer', theme: 'tiles', x: 0, z: 0 })
    store().addNode({ id: plate, layerId, concept: 'always-on-agent', theme: 'tiles', x: 220, z: 0 })
    store().addNode({ id: maker, layerId, concept: 'aws-lambda', theme: 'tiles', x: 440, z: 0 })
    runCommand('view.fit')
  }, tiles)
  await viewAtRest(page)
  const select = (ids: string[]) => page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds }), ids)
  const modes = () => page.evaluate((ids) => ids.map((id) => (window.__app.useDoc.getState().doc.nodes[id].style as { iconMode?: string }).iconMode ?? null), tiles)
  const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  /** The figure's head and a place of its body beside its sign, as the page draws them with nothing selected. */
  const headAndBody = async () => {
    await select([])
    await viewAtRest(page)
    return coloursAt(page, tiles[0], [
      [0.5, 0.17],
      [0.15, 0.8],
    ])
  }

  // As made, the figure's head has a colour of its own.
  const [madeHead, madeBody] = await headAndBody()
  expect(sameColour(madeHead, madeBody)).toBe(false)

  // Typed "icons in", the list leads with "Icons in one colour": Enter draws the three so, in one undo step.
  await select(tiles)
  const before = await steps()
  await runByWords(page, 'icons in', 'look.icons.mono')
  expect(await modes()).toEqual(['mono', 'mono', 'mono'])
  expect(await steps()).toBe(before + 1)
  // One ground: the head is drawn in the body's colour, and that is the tile's own fill, as it was.
  const [head, body] = await headAndBody()
  expect(sameColour(head, body)).toBe(true)
  expect(sameColour(body, madeBody)).toBe(true)

  // "Icons as made" gives the pictures back and leaves no key.
  await select(tiles)
  await runByWords(page, 'icons as', 'look.icons.made')
  expect(await modes()).toEqual([null, null, null])
  expect(await page.evaluate((id) => 'iconMode' in window.__app.useDoc.getState().doc.nodes[id].style, tiles[0])).toBe(false)
  const [backHead, backBody] = await headAndBody()
  expect(sameColour(backHead, madeHead)).toBe(true)
  expect(sameColour(backHead, backBody)).toBe(false)

  // "mono icons" leads with "Icons in one colour" too.
  await select(tiles)
  await runByWords(page, 'mono icons', 'look.icons.mono')
  expect(await modes()).toEqual(['mono', 'mono', 'mono'])
})

/**
 * What the page's policy refuses, as the browser names it: the directive, and what was refused (an address, or a
 * word such as "inline" or "eval" for a thing that has none). Asked for before the page is opened.
 */
async function refusedByPolicy(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const refused: string[] = []
    document.addEventListener('securitypolicyviolation', (event) => refused.push(`${event.effectiveDirective} ${event.blockedURI}`))
    Object.assign(window, { refusedByPolicy: refused })
  })
  return () => page.evaluate(() => (window as unknown as { refusedByPolicy: string[] }).refusedByPolicy)
}

/**
 * A case of the policy runs only where the page comes with one. A development or preview server sends none: there
 * the case is skipped, and says so in the run's output, so that a run that never met the policy is not read as one
 * that held it.
 */
function needsPolicy(answer: { headers(): Record<string, string> } | null): void {
  const sent = answer?.headers()['content-security-policy'] !== undefined
  if (!sent) console.warn(`NOT TRIED: "${test.info().title}". This server sends the page with no policy: run the app's own server (node dist-server/server.js) and name its port in SUPERGLASS_E2E_PORT.`)
  test.skip(!sent, "A development or preview server sends no policy: it is the app's own server's.")
}

async function openUnderPolicy(page: Page, query: string): Promise<void> {
  needsPolicy(await page.goto(`/?${query}`))
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
}

test("the app's own server sends the page with a policy that keeps it to its own address", async ({ page, baseURL }) => {
  const asked = await refuseOtherHosts(page, baseURL)
  const refused = await refusedByPolicy(page)
  await openUnderPolicy(page, EXAMPLE)

  // The app comes up under it and draws its text: nothing of its own is refused.
  await nameFirstLayer(page, 'Plain name')
  await expect.poll(() => wordsAt(page, { tag: true })).toEqual({ painted: false, laidOut: ['Plain name'], waiting: [] })
  expect(await refused()).toEqual([])

  // What a library could try: a fetch from the font CDN, a picture from it, a base address there, a form posted to it.
  await page.evaluate(async (host) => {
    await fetch(`https://${host}/`).catch(() => undefined)
    await new Promise<void>((over) => {
      const picture = new Image()
      picture.onload = picture.onerror = () => over()
      picture.src = `https://${host}/picture.png`
    })
    const base = document.createElement('base')
    base.href = `https://${host}/`
    document.head.append(base)
    const form = document.createElement('form')
    form.method = 'post'
    form.action = `https://${host}/form`
    document.body.append(form)
    form.submit()
  }, FONT_HOST)
  await expect.poll(refused).toEqual([`connect-src https://${FONT_HOST}/`, `img-src https://${FONT_HOST}/picture.png`, `base-uri https://${FONT_HOST}/`, `form-action https://${FONT_HOST}/form`])
  expect(asked).toEqual([])
})

test('under the policy the design document still prints through a hidden frame of the page', async ({ page, baseURL, context }) => {
  const asked = await refuseOtherHosts(page, baseURL)
  const refused = await refusedByPolicy(page)
  // The print window itself is the browser's: here every frame's `print` says in the top window whose page it printed.
  await context.addInitScript(() => {
    window.print = () => {
      const top = window.top as unknown as { printed?: string[] }
      top.printed = [...(top.printed ?? []), document.querySelector('h1')?.textContent ?? 'the app']
    }
  })
  await openUnderPolicy(page, 'sample=ai-software-factory')

  await page.evaluate(() => window.__app.runCommand('deliver.document'))
  await expect(page.locator('[data-deliver="holds"]')).toContainText('shapes')
  await page.keyboard.press('Control+p')
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed?: string[] }).printed)).toEqual(['AI software factory'])
  expect(await refused()).toEqual([])
  expect(asked).toEqual([])
})

test("a page of another address cannot show the app in a frame, and a page of the app's own address can", async ({ page, baseURL }) => {
  await refuseOtherHosts(page, baseURL)
  needsPolicy(await page.request.get('/'))
  const app = new URL(baseURL ?? '').origin
  const holdsTheApp = `<!doctype html><title>A page that frames the app</title><iframe src="${app}/?${EXAMPLE}" width="1280" height="720"></iframe>`
  // The frame has the size of a window: in a frame of the browser's own small size the simple UI, which a new
  // browser opens in, has no room for the stage, and the stage is what says here that the app runs.
  // Another address on this machine: a server of the test's own on a port of its own, let through to the browser.
  const other = createServer((_request, answer) => answer.writeHead(200, { 'Content-Type': 'text/html' }).end(holdsTheApp))
  await new Promise<void>((listening) => other.listen(0, '127.0.0.1', listening))
  const elsewhere = `http://127.0.0.1:${(other.address() as AddressInfo).port}/`
  await page.route(elsewhere, (route) => route.continue())
  await page.route(`${app}/own-page`, (route) => route.fulfill({ contentType: 'text/html', body: holdsTheApp }))
  const frames = () => page.frames().filter((one) => one !== page.mainFrame())
  /** Whether the frame of the page that is open holds the running app. */
  const appInFrame = async () => (await frames()[0]?.evaluate(() => !!window.__app?.bridge?.root).catch(() => false)) ?? false

  try {
    await page.goto(`${app}/own-page`)
    await expect.poll(appInFrame).toBe(true)

    // The browser shows its own page of a refusal where the app would be.
    await page.goto(elsewhere)
    await expect.poll(() => frames().map((one) => new URL(one.url()).protocol)).toEqual(['chrome-error:'])
    expect(await appInFrame()).toBe(false)
  } finally {
    other.close()
  }
})
