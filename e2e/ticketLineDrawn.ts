import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/**
 * The made-up factory folder "ticket-line" and its drawing, for the browser files that open one: the file that
 * reads the drawing and the file of the window that lists factory folders.
 */

export const TICKET_LINE = fileURLToPath(new URL('../src/openFactory/fixtures/ticket-line', import.meta.url))

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number }

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/**
 * The drawing of the folder as a diagram's file, made as `superglass new --from-open-factory` makes it, with the
 * app's own names of the layers and its own rule of the room that a shape takes with its name. The app's modules
 * are loaded through Vite, as the repository's scripts load them: the catalogue of shapes needs it. That Vite
 * keeps its cache apart, so that the server of the page keeps its own: in a folder that is made new for each
 * run, under a name that no other run and nobody else has, and taken away after. `keeping`: the drawing keeps the
 * files of the folder, as the command's does.
 */
export async function drawingOfTicketLine(keeping = false): Promise<{ file: string; shapes: number; layers: string[]; bodyOf: (node: unknown) => Rect }> {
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
