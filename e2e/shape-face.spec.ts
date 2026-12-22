import { deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * The picture that a plain shape wears on its flat top: a drawing whose file names one picture on the six plain
 * kinds, on a turned shape, on a shape that says a gradient too, on an icon shape and on a zone. The plain shapes
 * show it in the 3D view and in the flat view; the icon shape and the zone show their colour; the shape with a
 * gradient draws the picture alone; and all of them are one texture more on the card. The picture is made here,
 * with lines in an ink that nothing else on the stage wears. Every case asks the page alone.
 */

/** The ink of the made picture's lines. */
const INK = { red: 255, green: 0, blue: 200 }

/** The sum that closes a part of a PNG. */
function sumOf(bytes: Buffer): number {
  let sum = 0xffffffff
  for (const byte of bytes) {
    sum ^= byte
    for (let bit = 0; bit < 8; bit++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1
  }
  return (sum ^ 0xffffffff) >>> 0
}

/** One part of a PNG: its length, its name, what it holds and its sum. */
function part(name: string, holds: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(holds.length)
  const named = Buffer.concat([Buffer.from(name, 'latin1'), holds])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(sumOf(named))
  return Buffer.concat([length, named, sum])
}

/** A see-through PNG of 32 by 16 with a line of ink four pixels thick along its top edge and along its left edge. */
function madePicture(): string {
  const width = 32
  const height = 16
  const rows: Buffer[] = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4)
    for (let x = 0; x < width; x++) if (x < 4 || y < 4) row.set([INK.red, INK.green, INK.blue, 255], 1 + x * 4)
    rows.push(row)
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part('IHDR', head), part('IDAT', deflateSync(Buffer.concat(rows))), part('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}

/** The shapes of the drawing: what each is, beside the place that its turn in this list gives it. */
const LAID = [
  { id: 'face-box', kind: 'box' },
  { id: 'face-rounded', kind: 'roundedBox' },
  { id: 'face-ellipse', kind: 'ellipse' },
  { id: 'face-hexagon', kind: 'hexagon' },
  { id: 'face-diamond', kind: 'diamond' },
  { id: 'face-slanted', kind: 'parallelogram' },
  { id: 'face-turned', kind: 'box', rotation: 30 },
  // A fill that runs is drawn while the one fill is the middle of its two ends.
  { id: 'face-gradient', kind: 'box', style: { fill: '#7f7f7f', fillFrom: '#000000', fillTo: '#fefefe', fillDirection: 'right' } },
  { id: 'face-icon', kind: 'art', art: 'tiles/planning' },
  { id: 'face-zone', kind: 'zone' },
] as const

/** The ids of the shapes that draw the picture on their tops. */
const TILED = LAID.slice(0, 8).map(({ id }) => id)

/** The open drawing holds the shapes of `LAID` alone, five in a row, none of them with a picture yet. */
const layShapes = (page: Page): Promise<void> =>
  page.evaluate((laid) => {
    type Shape = Record<string, unknown> & { position: { x: number; y: number; z: number }; style: object }
    const { useDoc, runCommand } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { nodes: Record<string, Shape> } }) => object) => void }; runCommand: (id: string) => void }
    useDoc.setState((state) => {
      const [like] = Object.values(state.doc.nodes)
      const nodes: Record<string, Shape> = {}
      laid.forEach((shape, at) => {
        nodes[shape.id] = {
          ...like,
          ...shape,
          label: '',
          rotation: 'rotation' in shape ? shape.rotation : 0,
          size: { width: 170, depth: 120, height: 24 },
          position: { ...like.position, x: (at % 5) * 240, z: Math.floor(at / 5) * 200 },
          style: { ...like.style, ...('style' in shape ? shape.style : {}) },
        }
      })
      return { doc: { ...state.doc, nodes, edges: {} } }
    })
    runCommand('view.fit')
  }, LAID)

/** Every shape of the drawing names the made picture, a tile 40 units wide. */
const namePicture = (page: Page): Promise<void> =>
  page.evaluate((data) => {
    type Shape = { style: object }
    const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { nodes: Record<string, Shape> } }) => object) => void } }
    const file = { name: 'lines.png', type: 'image/png', bytes: 1, hash: 'd'.repeat(64), data }
    useDoc.setState((state) => ({
      doc: { ...state.doc, files: { lines: file }, nodes: Object.fromEntries(Object.entries(state.doc.nodes).map(([id, shape]) => [id, { ...shape, style: { ...shape.style, picture: 'lines', pictureTile: 40 } }])) },
    }))
  }, madePicture())

/** What the stage holds: the shapes with a face, the shapes whose body paints by the colours of its corners, and the textures on the card. */
const onStage = (page: Page): Promise<{ faces: string[]; runs: string[]; textures: number }> =>
  page.evaluate(() => {
    type Thing = { name: string; isMesh?: boolean; parent: Thing | null; children: Thing[]; geometry?: { attributes: Record<string, unknown> }; traverse: (visit: (thing: Thing) => void) => void }
    const { scene, gl } = window.__app.bridge.root as unknown as { scene: Thing; gl: { info: { memory: { textures: number } } } }
    const faces: string[] = []
    const runs: string[] = []
    scene.traverse((thing) => {
      if (!thing.name.startsWith('node:')) return
      const id = thing.name.slice('node:'.length)
      thing.traverse((piece) => {
        if (piece.name === 'shape-face') faces.push(id)
      })
      if (thing.children.some((piece) => piece.isMesh === true && piece.geometry?.attributes.color !== undefined)) runs.push(id)
    })
    return { faces: faces.sort(), runs: runs.sort(), textures: gl.info.memory.textures }
  })

/** What the stage holds once two looks a frame apart say the same: a count is read when it stands still. */
async function settled(page: Page): Promise<Awaited<ReturnType<typeof onStage>>> {
  let before = await onStage(page)
  await expect
    .poll(async () => {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
      const now = await onStage(page)
      const still = JSON.stringify(now) === JSON.stringify(before)
      before = now
      return still
    })
    .toBe(true)
  return before
}

/** How many pixels of the window wear the ink of the made picture. */
async function inkInWindow(page: Page): Promise<number> {
  const shot = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ([png, ink]) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
      const pen = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      pen.drawImage(bitmap, 0, 0)
      const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height)
      let found = 0
      for (let at = 0; at < data.length; at += 4) if (Math.abs(data[at] - ink.red) < 40 && Math.abs(data[at + 1] - ink.green) < 40 && Math.abs(data[at + 2] - ink.blue) < 40) found++
      return found
    },
    [shot, INK] as const,
  )
}

test('the plain shapes wear the picture in the 3D view and in the flat view; an icon shape and a zone keep their colour', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await layShapes(page)
  const bare = await settled(page)
  expect(bare.faces).toEqual([])
  expect(await inkInWindow(page)).toBe(0)

  await namePicture(page)
  await expect.poll(async () => (await onStage(page)).faces).toEqual([...TILED].sort())
  await expect.poll(() => inkInWindow(page)).toBeGreaterThan(2000)

  await page.evaluate(() => (window.__app.useUI.getState() as { setViewMode: (mode: string) => void }).setViewMode('2d'))
  await expect.poll(() => inkInWindow(page)).toBeGreaterThan(2000)
  expect((await settled(page)).faces).toEqual([...TILED].sort())
})

test('the shapes of one picture are one texture more on the card, and a gradient on the same shape is not drawn', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await layShapes(page)
  const bare = await settled(page)
  // The relief of an icon paints by the colours of its corners with a picture or without.
  expect(bare.runs).toEqual(['face-gradient', 'face-icon'])

  await namePicture(page)
  await expect.poll(async () => (await onStage(page)).faces.length).toBe(TILED.length)
  const tiled = await settled(page)
  expect(tiled.textures - bare.textures).toBe(1)
  expect(tiled.runs).toEqual(['face-icon'])
})

/** The bytes of a text under a type that says a PNG: they prove no picture, so no shape draws them. */
const NO_PICTURE = `data:image/png;base64,${Buffer.from('made of letters').toString('base64')}`

/** The open drawing holds `count` boxes alone, each naming a picture of its own that proves no picture. */
const layRefused = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    ([data, most]) => {
      type Shape = Record<string, unknown> & { position: { x: number; y: number; z: number }; style: object }
      const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { nodes: Record<string, Shape> } }) => object) => void } }
      useDoc.setState((state) => {
        const [like] = Object.values(state.doc.nodes)
        const nodes: Record<string, Shape> = {}
        const files: Record<string, object> = {}
        for (let at = 0; at < most; at++) {
          files[`refused-${at}`] = { name: `refused-${at}.png`, type: 'image/png', bytes: 15, hash: at.toString(16).padStart(64, 'e'), data }
          nodes[`refused-${at}`] = {
            ...like,
            id: `refused-${at}`,
            kind: 'box',
            label: '',
            rotation: 0,
            size: { width: 60, depth: 40, height: 12 },
            position: { ...like.position, x: (at % 20) * 80, z: Math.floor(at / 20) * 60 },
            style: { ...like.style, picture: `refused-${at}` },
          }
        }
        return { doc: { ...state.doc, files, nodes, edges: {} } }
      })
    },
    [NO_PICTURE, count] as const,
  )

test('300 different pictures that no shape draws are one sentence, and the page reports no error', async ({ page }) => {
  test.slow()
  const thrown: string[] = []
  const inRed: string[] = []
  page.on('pageerror', (error) => thrown.push(error.stack ?? error.message))
  page.on('console', (line) => void (line.type() === 'error' && inRed.push(line.text().slice(0, 600))))
  await openApp(page, 'sample=tiny&mode=3d')
  await layRefused(page, 300)
  const sentences = page.locator('.chrome-toast__text')
  await expect(sentences.filter({ hasText: '300 pictures are not drawn on their shapes' })).toHaveCount(1, { timeout: 90_000 })
  await expect(sentences).toHaveCount(1)
  await expect(sentences).toContainText('"refused-0.png"')

  // The drawing is replaced while the sentence is up: its shapes wear the first picture alone, and the sentence says that one in its place.
  await layShapes(page)
  await expect(sentences).toHaveText(['The picture "refused-0.png" is not drawn on its shapes: its file is not a PNG, JPEG, GIF or WebP picture. The shapes keep their colour.'])

  // No shape wears a picture: the sentence leaves with the last of them, and nothing was reported.
  await page.evaluate(() => (window.__app as unknown as { useDoc: { setState: (change: (state: { doc: object }) => object) => void } }).useDoc.setState((state) => ({ doc: { ...state.doc, files: {} } })))
  await expect(sentences).toHaveCount(0)
  expect(thrown).toEqual([])
  expect(inRed).toEqual([])
})
