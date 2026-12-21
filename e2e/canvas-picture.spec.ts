import { deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * The picture that a drawing names for its canvas: it repeats behind the drawing in the flat view and in the 3D
 * view, a tile at the origin stays where it is when the drawing grows, a PNG over the own background of the
 * drawing holds it and a see-through PNG does not. The picture is made here: see-through, with fine lines in an
 * ink that nothing else on the stage wears. Every case asks the page alone.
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

/** A see-through PNG of 32 by 16 with a line of ink three pixels thick along its top edge and along its left edge. */
function madePicture(): string {
  const width = 32
  const height = 16
  const rows: Buffer[] = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4)
    for (let x = 0; x < width; x++) if (x < 3 || y < 3) row.set([INK.red, INK.green, INK.blue, 255], 1 + x * 4)
    rows.push(row)
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part('IHDR', head), part('IDAT', deflateSync(Buffer.concat(rows))), part('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}

/** The open drawing names the made picture for its canvas, a tile `tile` units wide. */
const namePicture = (page: Page, tile: number): Promise<void> =>
  page.evaluate(
    ([data, width]) => {
      const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: Record<string, unknown> & { settings: object } }) => object) => void } }
      const file = { name: 'lines.png', type: 'image/png', bytes: 1, hash: 'c'.repeat(64), data }
      useDoc.setState((state) => ({ doc: { ...state.doc, files: { lines: file }, settings: { ...state.doc.settings, backgroundPicture: 'lines', backgroundPictureTile: width } } }))
    },
    [madePicture(), tile] as const,
  )

/** How many pixels of a PNG of the stage wear the ink of the made picture, and how many are see-through. */
const inAPng = (page: Page, background?: string): Promise<{ ink: number; clear: number }> =>
  page.evaluate(
    async ([asked, ink]) => {
      const { blob } = await window.__app.exportApi.exportDiagram('png', { width: 800, height: 500, ...(asked === null ? {} : { background: asked }) })
      const bitmap = await createImageBitmap(blob)
      const pen = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      pen.drawImage(bitmap, 0, 0)
      const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height)
      const found = { ink: 0, clear: 0 }
      for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3] === 0) found.clear += 1
        else if (Math.abs(data[at] - ink.red) < 40 && data[at + 1] < 60 && Math.abs(data[at + 2] - ink.blue) < 60) found.ink += 1
      }
      return found
    },
    [background ?? null, INK] as const,
  )

/** The mesh of the canvas picture on the stage: whether it shows, and where the origin of the drawing lies in its tile, as two shares of a tile. */
const onStage = (page: Page): Promise<{ shows: boolean; atOrigin: [number, number] } | null> =>
  page.evaluate(() => {
    type Tiled = { visible: boolean; position: { x: number; z: number }; scale: { x: number; y: number }; material: { map: { repeat: { x: number; y: number }; offset: { x: number; y: number } } } }
    const mesh = window.__app.bridge.root!.scene.getObjectByName('ground-picture') as unknown as Tiled | undefined
    if (!mesh) return null
    const { repeat, offset } = mesh.material.map
    const west = mesh.position.x - mesh.scale.x / 2
    const south = mesh.position.z + mesh.scale.y / 2
    const share = (count: number) => Number((((count % 1) + 1) % 1).toFixed(3)) % 1
    return { shows: mesh.visible, atOrigin: [share(offset.x + (repeat.x * (0 - west)) / mesh.scale.x), share(offset.y + (repeat.y * (south - 0)) / mesh.scale.y)] }
  })

test('the canvas picture stands behind the drawing in the flat view and in the 3D view, and a PNG holds it', async ({ page }) => {
  await openApp(page)
  expect(await onStage(page)).toBeNull()
  expect((await inAPng(page)).ink).toBe(0)

  await namePicture(page, 40)
  await expect.poll(() => onStage(page)).toEqual({ shows: true, atOrigin: [0, 0] })
  await expect.poll(async () => (await inAPng(page)).ink).toBeGreaterThan(300)

  await page.evaluate(() => (window.__app.useUI.getState() as { setViewMode: (mode: string) => void }).setViewMode('3d'))
  await expect.poll(async () => (await inAPng(page)).ink).toBeGreaterThan(300)
  expect(await onStage(page)).toEqual({ shows: true, atOrigin: [0, 0] })
})

test('a see-through PNG and a PNG over a colour that was asked leave the canvas picture out, and it is back on the stage after each', async ({ page }) => {
  await openApp(page)
  await namePicture(page, 40)
  await expect.poll(async () => (await inAPng(page)).ink).toBeGreaterThan(300)

  const clear = await inAPng(page, 'transparent')
  expect(clear.ink).toBe(0)
  expect(clear.clear).toBeGreaterThan(1000)
  expect((await onStage(page))?.shows).toBe(true)

  expect((await inAPng(page, '#203040')).ink).toBe(0)
  expect((await onStage(page))?.shows).toBe(true)
  expect((await inAPng(page)).ink).toBeGreaterThan(300)
})

test('a tile at the origin stays where it is after a shape goes far to the west and the ground grows', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await namePicture(page, 40)
  await expect.poll(() => onStage(page)).toEqual({ shows: true, atOrigin: [0, 0] })
  const wide = () => page.evaluate(() => (window.__app.bridge.root!.scene.getObjectByName('ground-picture') as unknown as { scale: { x: number } }).scale.x)
  const before = await wide()

  await page.evaluate(() => {
    type Shape = { position: { x: number; y: number; z: number } }
    const { useDoc } = window.__app as unknown as { useDoc: { setState: (change: (state: { doc: { nodes: Record<string, Shape> } }) => object) => void } }
    useDoc.setState((state) => {
      const [id, shape] = Object.entries(state.doc.nodes)[0]
      return { doc: { ...state.doc, nodes: { ...state.doc.nodes, [id]: { ...shape, position: { ...shape.position, x: -3_017 } } } } }
    })
  })
  await expect.poll(wide).toBeGreaterThan(before + 1_000)
  expect(await onStage(page)).toEqual({ shows: true, atOrigin: [0, 0] })
})
