import { deflateSync, inflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * A sticky note whose file holds pictures shows them on the canvas, inside its document: whole, never wider than
 * the note, in the flat view and in 3D. A picture that is gone is its place with a sentence. Nothing is asked of
 * any server for a picture, and a note that is too far to be read holds no texture. A picture of more pixels than
 * a note draws says so in its place, a stage holds a texture for forty-eight pictures of notes at once, and a walk
 * across a drawing hands no picture to the browser twice.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What the place of a picture that is gone says: the sentence of the dialog of an explanation. */
const PICTURE_MISSING = 'This picture is missing.'
/** What the place of a picture of more pixels than a note draws says. */
const PICTURE_TOO_LARGE = 'This picture is too large to draw.'
/** What a note says once whose pictures wait for a texture. */
const PICTURES_WAIT = 'Zoom in to see the pictures of this note.'
const RED = [224, 49, 49] as const
const BLUE = [28, 126, 214] as const

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function chunk(kind: string, data: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(kind, 'latin1'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  let sum = 0xffffffff
  for (const byte of named) sum = CRC[(sum ^ byte) & 0xff] ^ (sum >>> 8)
  const check = Buffer.alloc(4)
  check.writeUInt32BE((sum ^ 0xffffffff) >>> 0)
  return Buffer.concat([length, named, check])
}

/** A picture drawn here: two fields side by side, the left one in `left` and the right one in `right`, as the address of a PNG. */
function twoFields(width: number, height: number, left: readonly number[], right: readonly number[]): string {
  const rows = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows.set(x < width / 2 ? left : right, y * (width * 3 + 1) + 1 + x * 3)
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 2, 0, 0, 0], 8)
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${bytes.toString('base64')}`
}

const ONE = twoFields(200, 100, RED, BLUE)
/** Four pictures, each another. */
const FOUR = [60, 64, 68, 72].map((height) => twoFields(240, height, BLUE, RED))

/**
 * A JPEG whose first bytes say `width` by `height` to a reader that takes a fill byte for a marker, and whose
 * frame is that of `jpeg`: one fill byte before its first segment, and a comment that holds a frame header where
 * such a reader lands.
 */
function sayingLess(jpeg: Buffer, width: number, height: number): Buffer {
  const first = 2 + ((jpeg[4] << 8) | jpeg[5])
  const lands = 2 + 2 + ((jpeg[3] << 8) | jpeg[4])
  const words = Buffer.alloc(60_000, 0x20)
  words.set([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255], lands - (2 + 1 + first + 4))
  const comment = Buffer.concat([Buffer.from([0xff, 0xfe, (words.length + 2) >> 8, (words.length + 2) & 255]), words])
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff]), jpeg.subarray(2, 2 + first), comment, jpeg.subarray(2 + first)])
}

/** A JPEG of one colour, `side` pixels a side, as the page's own canvas writes it: its bytes. */
async function flatJpeg(page: Page, side: number): Promise<Buffer> {
  const written = await page.evaluate((pixels) => {
    const canvas = document.createElement('canvas')
    canvas.width = pixels
    canvas.height = pixels
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#1c7ed6'
    pen.fillRect(0, 0, pixels, pixels)
    return canvas.toDataURL('image/jpeg', 0.5).split(',')[1]
  }, side)
  return Buffer.from(written, 'base64')
}

interface Handed {
  /** When the picture was handed to an image element, in milliseconds of the page. */
  at: number
  /** Which picture: its length and its last letters. */
  picture: string
}

const nameOf = (address: string): string => `${address.length}:${address.slice(-24)}`

/** Keeps, from before the app loads, every embedded picture that is handed to an image element of the page. */
async function keepHanded(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const kept: Handed[] = []
    ;(window as unknown as { handedPictures: Handed[] }).handedPictures = kept
    const own = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...own,
      set(value: string) {
        const address = String(value)
        if (address.startsWith('data:image/')) kept.push({ at: performance.now(), picture: `${address.length}:${address.slice(-24)}` })
        own.set!.call(this, value)
      },
    })
  })
}

const handed = (page: Page): Promise<Handed[]> => page.evaluate(() => (window as unknown as { handedPictures: Handed[] }).handedPictures)

interface Note {
  id: string
  x: number
  /** How far south of the first row it stands; in the first row where it says none. */
  z?: number
  width: number
  depth: number
  label: string
  pictures: string[]
}

const NOTES: Note[] = [
  { id: 'one', x: 0, width: 300, depth: 330, label: '# Intake\n\n![two fields](picture 1)\n\nRead it before noon.', pictures: [ONE] },
  { id: 'four', x: 340, width: 300, depth: 560, label: FOUR.map((_, at) => `![week ${at + 1}](picture ${at + 1})`).join('\n\n'), pictures: FOUR },
  { id: 'gone', x: 680, width: 300, depth: 330, label: '# Layout\n\n![the floor plan](picture 1)', pictures: [''] },
]

/** Opens a file that holds these notes by File, Open diagram: its reader passes the pictures. */
async function openTheFile(page: Page, held: Note[] = NOTES): Promise<void> {
  const text = await page.evaluate((notes) => {
    const store = () => window.__app.useDoc.getState() as unknown as { doc: { layers: { id: string }[]; nodes: Record<string, object> }; newDocument(name: string): void; addNode(node: unknown): string }
    store().newDocument('Notes to copy')
    store().addNode({ id: 'model', layerId: store().doc.layers[0].id, kind: 'note', label: 'model', x: 0, z: 0 })
    const doc = JSON.parse(JSON.stringify(store().doc)) as { nodes: Record<string, { size: object }> }
    const model = doc.nodes.model
    doc.nodes = Object.fromEntries(
      notes.map((note) => [note.id, { ...model, id: note.id, label: note.label, labelAs: 'markdown', pictures: note.pictures, position: { x: note.x, z: note.z ?? 0 }, size: { ...model.size, width: note.width, depth: note.depth } }]),
    )
    return JSON.stringify({ ...doc, id: 'd_notes_with_pictures', name: 'Notes with pictures' })
  }, held)
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'notes-with-pictures.superglass.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('Notes with pictures')
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
}

interface OnStage {
  /** The pictures that are drawn, each with where a quarter and three quarters across it are on the page, and whether it lies whole on the face of its note. */
  pictures: { left: { x: number; y: number }; right: { x: number; y: number }; inside: boolean; width: number }[]
  /** The plates that keep the room of a picture that is not loaded. */
  plates: number
  /** The textures that the graphics card holds. */
  textures: number
  words: string
}

const onStage = (page: Page): Promise<OnStage> =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const camera = root.camera
    camera.updateMatrixWorld()
    const rect = root.gl.domElement.getBoundingClientRect()
    const point = camera.position.clone()
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as { position: { x: number; z: number }; size: { width: number; depth: number } }[]
    const found: OnStage = { pictures: [], plates: 0, textures: root.gl.info.memory.textures, words: '' }
    root.scene.updateMatrixWorld(true)
    root.scene.traverse((object: Object3D) => {
      const text = (object as unknown as { text?: unknown }).text
      if (typeof text === 'string') found.words += ` ${text}`
      if (object.name !== 'note-picture') return
      if ((object as unknown as { material: { map: unknown } }).material.map === null) {
        found.plates++
        return
      }
      const at = (across: number, down: number) => object.localToWorld(point.clone().set(across, down, 0))
      const onPage = (across: number) => {
        const seen = at(across, 0).project(camera)
        return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
      }
      const corners = [at(-0.5, -0.5), at(0.5, -0.5), at(-0.5, 0.5), at(0.5, 0.5)]
      const inside = nodes.some((node) => corners.every((corner) => Math.abs(corner.x - node.position.x) <= node.size.width / 2 && Math.abs(corner.z - node.position.z) <= node.size.depth / 2))
      found.pictures.push({ left: onPage(-0.25), right: onPage(0.25), inside, width: object.scale.x })
    })
    return found
  })

/** The colour of one pixel of the page. */
async function colourAt(page: Page, { x, y }: { x: number; y: number }): Promise<number[]> {
  const shot = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })
  let data = Buffer.alloc(0)
  for (let at = 8; at < shot.length; ) {
    const length = shot.readUInt32BE(at)
    if (shot.toString('latin1', at + 4, at + 8) === 'IDAT') data = Buffer.concat([data, shot.subarray(at + 8, at + 8 + length)])
    at += 12 + length
  }
  // One pixel: the byte of its row's filter, then its red, green and blue.
  return [...inflateSync(data).subarray(1, 4)]
}

const near = (colour: readonly number[], other: readonly number[]): boolean => colour.every((part, at) => Math.abs(part - other[at]) <= 40)

for (const mode of ['2d', '3d'] as const) {
  test(`${mode}: the pictures of a sticky note are drawn whole inside its document, in their own colours; one that is gone says so; nothing is asked of a server`, async ({ page, baseURL }) => {
    const asked: string[] = []
    page.on('request', (request) => {
      const url = request.url()
      if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) asked.push(url)
    })
    const errors = await openApp(page, `sample=tiny&mode=${mode}`)
    await openTheFile(page)

    // The count is read once it stands still: a picture is drawn a moment after its page is.
    await expect.poll(async () => (await onStage(page)).pictures.length, { timeout: 30_000 }).toBe(5)
    await viewAtRest(page)
    const stage = await onStage(page)
    expect(stage.plates).toBe(0)
    expect(stage.pictures.every((picture) => picture.inside)).toBe(true)
    // Never wider than the room of the note, and no larger than the picture itself.
    expect(Math.max(...stage.pictures.map((picture) => picture.width))).toBeLessThanOrEqual(240)
    const [one] = stage.pictures.filter((picture) => picture.width === 200)
    expect(near(await colourAt(page, one.left), RED)).toBe(true)
    expect(near(await colourAt(page, one.right), BLUE)).toBe(true)
    expect(stage.words.replace(/\s+/g, ' ')).toContain(PICTURE_MISSING)

    expect(asked).toEqual([])
    expect(errors).toEqual([])
  })
}

test('a note that is too far to be read holds no picture: its textures are given back, and come again when it is near', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await openTheFile(page)
  await expect.poll(async () => (await onStage(page)).pictures.length, { timeout: 30_000 }).toBe(5)
  const held = (await onStage(page)).textures

  await page.evaluate(() => window.__app.bridge.camera.zoomTo(0.1, { animate: false }))
  await expect.poll(async () => (await onStage(page)).pictures.length, { timeout: 30_000 }).toBe(0)
  await expect.poll(async () => (await onStage(page)).textures, { timeout: 30_000 }).toBeLessThanOrEqual(held - 5)

  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await expect.poll(async () => (await onStage(page)).pictures.length, { timeout: 30_000 }).toBe(5)
  await viewAtRest(page)
  expect((await onStage(page)).textures).toBe(held)
  expect(errors).toEqual([])
})

test('a picture of more pixels than a note draws says in its place that it is too large to draw: by its first bytes it is never handed to the browser, by what the browser read it is handed once and let go', async ({ page }) => {
  await keepHanded(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const large = twoFields(2049, 2048, RED, BLUE)
  const lie = `data:image/jpeg;base64,${sayingLess(await flatJpeg(page, 3000), 600, 400).toString('base64')}`
  await openTheFile(page, [
    { id: 'large', x: 0, width: 300, depth: 330, label: '![](picture 1)', pictures: [large] },
    { id: 'lie', x: 340, width: 300, depth: 330, label: '![](picture 1)', pictures: [lie] },
  ])
  await expect.poll(async () => (await onStage(page)).words.split(PICTURE_TOO_LARGE).length - 1, { timeout: 30_000 }).toBe(2)
  await viewAtRest(page)
  const stage = await onStage(page)
  expect(stage.pictures).toEqual([])
  expect(stage.plates).toBe(1)
  const names = (await handed(page)).map((one) => one.picture)
  expect(names.filter((name) => name === nameOf(large))).toEqual([])
  expect(names.filter((name) => name === nameOf(lie))).toHaveLength(1)
  expect(errors).toEqual([])
})

test('of sixty notes with a picture each that are near at once, forty-eight hold a texture and each of the others says once to zoom in', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const sixty: Note[] = Array.from({ length: 60 }, (_, at) => ({ id: `note ${at}`, x: (at % 10) * 240, z: Math.floor(at / 10) * 220, width: 220, depth: 200, label: `![chart ${at + 1}](picture 1)`, pictures: [twoFields(160 + at, 120, RED, BLUE)] }))
  await openTheFile(page, sixty)
  // The count is read once it stands still.
  await expect.poll(async () => (await onStage(page)).pictures.length, { timeout: 30_000 }).toBe(48)
  await viewAtRest(page)
  const stage = await onStage(page)
  expect(stage.pictures).toHaveLength(48)
  expect(stage.plates).toBe(12)
  expect(stage.words.split(PICTURES_WAIT).length - 1).toBe(12)
  expect(errors).toEqual([])
})

test('in a walk across a drawing no picture is handed to the browser twice within a second', async ({ page }) => {
  await keepHanded(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const row: Note[] = Array.from({ length: 24 }, (_, at) => ({ id: `note ${at}`, x: at * 340, width: 300, depth: 330, label: `![chart ${at + 1}](picture 1)`, pictures: [twoFields(200 + at, 100, RED, BLUE)] }))
  await openTheFile(page, row)
  const frames = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  const pan = async (pixels: number): Promise<void> => {
    await page.evaluate((dx) => window.__app.bridge.camera.panBy(dx, 0, { animate: false }), pixels)
    await frames()
  }
  // At the size at which a page is read, one way along the row, with a swing to and fro at every tenth step.
  await page.evaluate(() => window.__app.bridge.camera.zoomTo(100, { animate: false }))
  await frames()
  for (let step = 0; step < 40; step++) {
    await pan(100)
    if (step % 10 === 9) for (const swing of [-60, 60, -60, 60, -60, 60]) await pan(swing)
  }
  await viewAtRest(page)
  const mine = new Set(row.map((note) => nameOf(note.pictures[0])))
  const times = new Map<string, number[]>()
  for (const { at, picture } of await handed(page)) if (mine.has(picture)) times.set(picture, [...(times.get(picture) ?? []), at])
  expect(times.size).toBeGreaterThan(8)
  const soonAgain = [...times.values()].flatMap((at) => at.slice(1).map((later, before) => later - at[before])).filter((apart) => apart < 1000)
  expect(soonAgain).toEqual([])
  expect(errors).toEqual([])
})
