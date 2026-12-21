import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { drag, edgeCount, layerCount, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A factory folder written in the Open Factory Spec, drawn. The drawing is that of the made-up folder
 * "ticket-line" as the command line makes it, opened as a file with "Open diagram" in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TICKET_LINE = fileURLToPath(new URL('../src/openFactory/fixtures/ticket-line', import.meta.url))

/** What this file reads of a drawing. */
interface Drawing {
  nodes: Record<string, { id: string; label: string; position: { x: number; z: number }; factory?: { facts?: Record<string, string> } }>
  edges: Record<string, { label?: string }>
  layers: Array<{ name: string }>
  factory?: { picture?: boolean }
  /** The files that the drawing keeps of its folder: each as text, or as base64 where it is none. */
  factoryFolder?: { files: Array<{ path: string; text?: string; base64?: string }> }
}

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number }

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/**
 * The drawing of the folder as a diagram's file, made as `superglass new --from-open-factory` makes it, with the
 * app's own names of the layers and its own rule of the room that a shape takes with its name. The app's modules
 * are loaded through Vite, as the repository's scripts load them: the catalogue of shapes needs it. That Vite
 * keeps its cache apart, so that the server of the page keeps its own: in a folder that is made new for each
 * run, under a name that no other run and nobody else has, and taken away after. `keeping`: the drawing keeps the
 * files of the folder, as the command's does.
 */
async function drawingOfTicketLine(keeping = false): Promise<{ file: string; shapes: number; layers: string[]; bodyOf: (node: unknown) => Rect }> {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'open-factory-read-vite-'))
  const vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const [{ readFactoryFolder }, { readFactory }, { factoryDrawing, drawnKeepingItsFolder }, { createFromOps }, { serializeDocument }, { bodyOf }, { LAYERS }] = await Promise.all(
      ['/cli/factoryFolder.ts', '/src/openFactory/read.ts', '/src/api/openFactory.ts', '/src/api/ops.ts', '/src/model/validate.ts', '/src/api/check.ts', '/src/openFactory/fields.ts'].map((file) => vite.ssrLoadModule(file)),
    )
    const read = readFactoryFolder(TICKET_LINE, { leaveOut: [] })
    if (typeof read === 'string' || 'refused' in read.tree) throw new Error('the made-up folder could not be listed')
    const factory = readFactory(read.files)
    if ('refused' in factory) throw new Error('the made-up folder could not be read')
    const drawing = factoryDrawing(factory)
    if ('tooLarge' in drawing) throw new Error('the made-up folder is too large to draw')
    const made = keeping ? drawnKeepingItsFolder('ticket-line', drawing, factory) : createFromOps('ticket-line', drawing.ops)
    return { file: serializeDocument(made.doc), shapes: drawing.shapes, layers: [...LAYERS], bodyOf }
  } finally {
    await vite.close()
    await rm(cacheDir, { recursive: true, force: true })
  }
}

async function openAsFile(page: Page, file: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'ticket-line.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
}

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** What the page holds of the open diagram. */
const openDiagram = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc) as Promise<Drawing>

/** Where each shape stands on the page, by its id: its body, and with it the name underneath where it has one there. */
function boxesOnPage(page: Page, nodes: ReadonlyArray<Drawing['nodes'][string]>, bodyOf: (node: unknown) => Rect): Promise<Record<string, Box>> {
  const bodies = nodes.map((node) => ({ id: node.id, ...bodyOf(node) }))
  return page.evaluate((all) => {
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number): { x: number; y: number } => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    return Object.fromEntries(
      all.map(({ id, minX, maxX, minZ, maxZ }) => {
        const [a, b] = [onPage(minX, minZ), onPage(maxX, maxZ)]
        return [id, { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) }]
      }),
    )
  }, bodies)
}

const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

for (const [ui, query] of [
  ['the classic UI', 'mode=2d'],
  ['the simple UI', 'mode=2d&shell=lean'],
] as const) {
  test(`${ui}: the drawing of a factory folder stands on its layers, fits the view, and no shape or name lies on a shape`, async ({ page }) => {
    const drawing = await drawingOfTicketLine()
    await openApp(page, query)
    await openAsFile(page, drawing.file)
    await expect.poll(() => nodeCount(page)).toBe(drawing.shapes)
    await viewAtRest(page)

    expect([await nodeCount(page), await edgeCount(page), await layerCount(page)]).toEqual([17, 17, 4])
    const open = await openDiagram(page)
    expect(open.layers.map((layer) => layer.name).reverse()).toEqual(drawing.layers)
    expect(Object.values(open.edges).filter((edge) => (edge.label ?? '') !== '')).toEqual([])
    expect(Object.values(open.nodes).find((node) => node.label === 'linux-small')?.factory?.facts).toMatchObject({ dockerImage: 'node:22-bookworm' })
    expect(Object.keys(open.factory ?? {})).not.toContain('picture')
    await expect(page.getByTestId('factory-rest-chip')).toHaveCount(0)

    const boxes = await boxesOnPage(page, Object.values(open.nodes), drawing.bodyOf)
    expect(Object.values(boxes).filter((box) => !(box.right - box.left > 4 && box.bottom - box.top > 4))).toEqual([])
    const stage = (await page.getByTestId('stage').boundingBox())!
    const outside = Object.entries(boxes).filter(([, box]) => box.left < stage.x || box.top < stage.y || box.right > stage.x + stage.width || box.bottom > stage.y + stage.height)
    expect(outside.map(([id]) => id)).toEqual([])
    const ids = Object.keys(boxes)
    const lying = ids.flatMap((a, at) => ids.slice(at + 1).filter((b) => meet(boxes[a], boxes[b])).map((b) => `${a} on ${b}`))
    expect(lying).toEqual([])
  })
}

test('the classic UI: the page keeps the files of a factory folder: a shape is moved, the move is undone, and the drawing still holds every file', async ({ page }) => {
  const drawing = await drawingOfTicketLine(true)
  await openApp(page, 'mode=2d')
  await openAsFile(page, drawing.file)
  await expect.poll(() => nodeCount(page)).toBe(drawing.shapes)
  await viewAtRest(page)

  const runner = Object.values((await openDiagram(page)).nodes).find((node) => node.label === 'linux-small')!
  const placeOf = async () => (await openDiagram(page)).nodes[runner.id].position
  const from = await shapeOnPage(page, runner.id)
  await drag(page, from, { x: from.x + 90, y: from.y })
  await expect.poll(placeOf).not.toEqual(runner.position)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(placeOf).toEqual(runner.position)

  const kept = (await openDiagram(page)).factoryFolder?.files ?? []
  expect(kept).toHaveLength(11)
  for (const file of kept) {
    const bytes = file.text === undefined ? Buffer.from(file.base64 ?? '', 'base64') : Buffer.from(file.text, 'utf8')
    expect(bytes.equals(await readFile(path.join(TICKET_LINE, file.path))), file.path).toBe(true)
  }
})
