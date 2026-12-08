import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A PLY file of a person's own becomes a shape that STANDS IN THE COLOURS OF ITS CORNERS: a binary PLY chosen
 * with Insert, From a file, Any file… is read and is then one shape whose solid shows, in 3D, the red and the
 * blue that the file gives its corners. A PLY with no faces, a scanner's cloud of points, is told so and kept as
 * a file. The files are made here, byte by byte; everything after the chooser is the real page at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const RED = [220, 40, 40]
const BLUE = [40, 70, 220]
/** The corners of each ring of the tower, and the rings of each of its two halves. */
const AROUND = 16
const RINGS = 5

const HEADER = ['property float x', 'property float y', 'property float z']

function plyOf(lines: string[], rows: Buffer): Buffer {
  return Buffer.concat([Buffer.from(['ply', 'format binary_little_endian 1.0', 'comment made by a browser case', ...lines, 'end_header', ''].join('\n'), 'latin1'), rows])
}

/**
 * A binary PLY of a tower with sixteen sides, Z up as a printer's file is: 20 across and 40 tall, its lower half
 * red and its upper half blue, coloured at its corners. Its sides are faces of four corners and its two ends are
 * faces of sixteen: 284 triangles once each face is cut into its fan.
 */
function towerPly(): Buffer {
  const corners: Array<{ place: number[]; colour: number[] }> = []
  const faces: number[][] = []
  const ring = (z: number, colour: number[]): number => {
    for (let step = 0; step < AROUND; step++) corners.push({ place: [10 * Math.cos((2 * Math.PI * step) / AROUND), 10 * Math.sin((2 * Math.PI * step) / AROUND), z], colour })
    return corners.length - AROUND
  }
  for (const [from, colour] of [
    [0, RED],
    [20, BLUE],
  ] as const) {
    let below = ring(from, [...colour])
    for (let band = 1; band < RINGS; band++) {
      const above = ring(from + (20 * band) / (RINGS - 1), [...colour])
      for (let step = 0; step < AROUND; step++) faces.push([below + step, below + ((step + 1) % AROUND), above + ((step + 1) % AROUND), above + step])
      below = above
    }
  }
  faces.push(Array.from({ length: AROUND }, (_, step) => AROUND - 1 - step))
  faces.push(Array.from({ length: AROUND }, (_, step) => corners.length - AROUND + step))

  const rows = Buffer.alloc(15 * corners.length + faces.reduce((bytes, face) => bytes + 1 + 4 * face.length, 0))
  let at = 0
  for (const { place, colour } of corners) {
    place.forEach((value, axis) => rows.writeFloatLE(value, at + 4 * axis))
    rows.set(colour, at + 12)
    at += 15
  }
  for (const face of faces) {
    rows.writeUInt8(face.length, at)
    face.forEach((corner, n) => rows.writeInt32LE(corner, at + 1 + 4 * n))
    at += 1 + 4 * face.length
  }
  const coloured = [...HEADER, 'property uchar red', 'property uchar green', 'property uchar blue']
  return plyOf([`element vertex ${corners.length}`, ...coloured, `element face ${faces.length}`, 'property list uchar int vertex_indices'], rows)
}

/** A binary PLY of three points and no face: what a scanner writes. */
function cloudPly(): Buffer {
  const rows = Buffer.alloc(36)
  ;[0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, n) => rows.writeFloatLE(value, 4 * n))
  return plyOf(['element vertex 3', ...HEADER], rows)
}

interface Stood {
  id: string
  kind: string
  label: string
  file?: string
  height: number
}

const shapes = (page: Page): Promise<Stood[]> =>
  page.evaluate(() => {
    const { nodes } = (window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, { id: string; kind: string; label: string; file?: string; size: { height: number } }> } }).doc
    return Object.values(nodes).map((node) => ({ id: node.id, kind: node.kind, label: node.label, file: node.file, height: node.size.height }))
  })

/** Every sentence the app has said since `listen`, in the order it said them. */
const saidSoFar = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { saidSoFar: string[] }).saidSoFar)

async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    type Said = { toasts: Array<{ message: string }> }
    const heard: string[] = ((window as unknown as { saidSoFar: string[] }).saidSoFar = [])
    const before = new Set((window.__arch3d.useUI.getState() as unknown as Said).toasts.map((toast) => toast.message))
    window.__arch3d.useUI.subscribe((state: Said) => {
      for (const { message } of state.toasts) if (!before.has(message) && !heard.includes(message)) heard.push(message)
    })
  })
}

/** Chooses a file with Insert, From a file, Any file…, as a person does with the keys. */
async function choose(page: Page, name: string, buffer: Buffer): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__arch3d.runCommand('insert.file'))])
  await chooser.setFiles([{ name, mimeType: 'application/octet-stream', buffer }])
}

/** What a drawing keeps of a file: its name, its bytes, and what it says of the model in it. */
const keptOf = (page: Page, file: string): Promise<{ name: string; bytes: number; triangles?: number; plain?: boolean; inside: boolean }> =>
  page.evaluate((hash) => {
    const entry = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { name: string; bytes: number; data?: string; solid?: { triangles: number; plain?: boolean } }> } }).doc.files[hash]
    return { name: entry.name, bytes: entry.bytes, triangles: entry.solid?.triangles, plain: entry.solid?.plain, inside: entry.data !== undefined }
  }, file)

/** The solid that is drawn of a shape: how tall it is, where its lowest corner is, and its triangles; null where none is drawn. */
const solidOf = (page: Page, id: string): Promise<{ height: number; bottom: number; triangles: number } | null> =>
  page.evaluate((nodeId) => {
    type Drawn = { geometry?: { getAttribute(name: string): { count: number } | undefined; boundingBox: { min: { y: number }; max: { y: number } } | null; computeBoundingBox(): void }; scale: { x: number } }
    let solid = null
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as Drawn
      // The solid is the one mesh of the shape that holds a colour and a normal for each of its many corners.
      const colours = mesh.geometry?.getAttribute('color')
      if (!mesh.geometry || !colours || !mesh.geometry.getAttribute('normal') || colours.count < 100) return
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      solid = { height: (max.y - min.y) * mesh.scale.x, bottom: min.y * mesh.scale.x, triangles: colours.count / 3 }
    })
    return solid
  }, id)

/** The mean red, green and blue of a small square of the page around the point that is `up` above the middle of a shape's base. */
async function colourAbove(page: Page, id: string, up: number): Promise<number[]> {
  const at = await page.evaluate(
    ({ nodeId, up }) => {
      const { useDoc, bridge } = window.__arch3d
      const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(node.position.x, up, node.position.z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { nodeId: id, up },
  )
  const shot = await page.screenshot({ clip: { x: Math.round(at.x) - 4, y: Math.round(at.y) - 4, width: 8, height: 8 } })
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 8, 8)
    return [0, 1, 2].map((part) => data.reduce((sum, value, n) => (n % 4 === part ? sum + value : sum), 0) / 64)
  }, shot.toString('base64'))
}

test('a coloured binary PLY becomes one shape that stands in 3D, red below and blue above as the file colours its corners', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)

  // BY THE KEYS: it says at once that it reads, then what it made. Every face's fan is there, and the form is a painted one.
  await choose(page, 'tower.ply', towerPly())
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [tower] = await shapes(page)
  expect(tower).toMatchObject({ kind: 'art', label: 'Tower' })
  const kept = await keptOf(page, tower.file!)
  expect(kept).toMatchObject({ name: 'tower.ply.solid', triangles: 284, bytes: 32 + 20 * 284 })
  expect(kept.plain).toBeUndefined()
  await expect.poll(() => saidSoFar(page)).toEqual(['Reading “tower.ply”…', `“tower.ply” was added as the 3D model “Tower”, and a small form of it ${kept.inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}.`])

  // IN 3D IT STANDS: the solid is as tall as the shape says, on its base.
  await page.evaluate(() => window.__arch3d.runCommand('view.3d'))
  await expect.poll(() => solidOf(page, tower.id)).not.toBeNull()
  const solid = (await solidOf(page, tower.id))!
  expect(solid.triangles).toBe(284)
  expect(solid.height).toBeGreaterThan(tower.height - 2)
  expect(solid.height).toBeLessThanOrEqual(tower.height + 0.5)
  expect(solid.bottom).toBeCloseTo(0, 1)

  // IN ITS OWN COLOURS: a fifth of the way up the page shows the file's red, seven tenths of the way up its blue.
  await page.keyboard.press('Escape')
  await viewAtRest(page)
  const [lowRed, , lowBlue] = await colourAbove(page, tower.id, tower.height * 0.2)
  const [highRed, , highBlue] = await colourAbove(page, tower.id, tower.height * 0.7)
  expect(lowRed - lowBlue).toBeGreaterThan(60)
  expect(highBlue - highRed).toBeGreaterThan(60)
  expect(errors).toEqual([])
})

test('a PLY of points with no face is told that it is a cloud of points, and is kept as a file', async ({ page }) => {
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)
  await choose(page, 'scan.ply', cloudPly())
  await expect.poll(async () => (await shapes(page)).length).toBe(1)
  const [card] = await shapes(page)
  expect(card).toMatchObject({ kind: 'image', label: 'Scan' })
  const kept = await keptOf(page, card.file!)
  expect(kept).toMatchObject({ name: 'scan.ply', bytes: cloudPly().length })
  expect(kept.triangles).toBeUndefined()
  await expect.poll(() => saidSoFar(page)).toEqual([
    'Reading “scan.ply”…',
    `“scan.ply” was added as the file “Scan”${kept.inside ? ', kept inside this drawing' : ' and uploaded to the Superglass server'}. It is a cloud of points with no faces to draw: it is kept as a file.`,
  ])
  expect(errors).toEqual([])
})
