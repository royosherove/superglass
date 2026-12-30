import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { startServer } from '../../server'
import { ArchClient, numberTooLargeSaid } from '../client'

/**
 * Batches of operations that hold a number written too large to be a number (JSON reads 1e999 as no finite
 * number), each as the text that a person or an agent sends and with what it is answered, and a server with one
 * drawing to send them to: for the rows of the command line and of the MCP server.
 */

export const DRAWING = 'sizes'

/** The drawing says 20 for the text on its shapes and 16 for the text on its connectors. */
const BEFORE = [
  { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 300, z: 0 } },
  { op: 'connect', from: 'A', to: 'B', label: 'hands on' },
  { op: 'setSettings', shapeFontSize: 20, connectorFontSize: 16, layerFontSize: 20 },
]

/** A text that turns the direction of a line and starts an order to a terminal, as JSON writes it. */
const MARKS = JSON.stringify(String.fromCodePoint(0x202e, 0x1b, 0x5b, 0x32, 0x4a))

export const TOO_LARGE: ReadonlyArray<{ what: string; ops: string; refused: string }> = [
  { what: 'the text size on shapes', ops: '[{"op":"setSettings","shapeFontSize":1e999}]', refused: numberTooLargeSaid(0, 'setSettings', 'shapeFontSize') },
  { what: 'the text size on shapes, under nought', ops: '[{"op":"setSettings","shapeFontSize":-1e999}]', refused: numberTooLargeSaid(0, 'setSettings', 'shapeFontSize') },
  { what: 'the text size on connectors', ops: '[{"op":"setSettings","connectorFontSize":1e999}]', refused: numberTooLargeSaid(0, 'setSettings', 'connectorFontSize') },
  { what: 'the text size of one shape', ops: '[{"op":"updateShape","shape":"A","style":{"fontSize":1e999}}]', refused: numberTooLargeSaid(0, 'updateShape', 'style.fontSize') },
  { what: 'the lift of a new shape', ops: '[{"op":"addShape","kind":"roundedBox","label":"C","lift":1e999}]', refused: numberTooLargeSaid(0, 'addShape', 'lift') },
  { what: 'a field that takes a text', ops: '[{"op":"addShape","kind":"roundedBox","label":1e999}]', refused: numberTooLargeSaid(0, 'addShape', 'label') },
  { what: 'a number in a list', ops: '[{"op":"connect","from":"A","to":"B","waypoints":[{"x":0,"z":0},{"x":-1e999,"z":0}]}]', refused: numberTooLargeSaid(0, 'connect', 'waypoints[1].x') },
  { what: 'the size beside a text that holds marks', ops: `[{"op":"updateShape","shape":"A","label":${MARKS},"style":{"fontSize":1e999}}]`, refused: numberTooLargeSaid(0, 'updateShape', 'style.fontSize') },
  {
    what: 'the third operation, after two good ones',
    ops: '[{"op":"addShape","kind":"roundedBox","label":"First"},{"op":"addShape","kind":"roundedBox","label":"Second"},{"op":"updateShape","shape":"A","style":{"fontSize":-1e999}}]',
    refused: numberTooLargeSaid(2, 'updateShape', 'style.fontSize'),
  },
]

export interface ServerWithDrawing {
  url: string
  /** Every file of the workspace with what it holds, and what the drawing says of itself. */
  stands: () => Promise<unknown>
  close: () => Promise<void>
}

export async function serverWithDrawing(): Promise<ServerWithDrawing> {
  const root = await mkdtemp(path.join(tmpdir(), 'too-large-'))
  const dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'dist')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  const running = await startServer({ dir, port: 0, appDir })
  const client = new ArchClient(running.url)
  await client.create({ id: DRAWING, ops: BEFORE })
  return {
    url: running.url,
    stands: async () => {
      const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
      const { revision, document } = await client.get(DRAWING)
      return { files: await Promise.all(files.map(async (file) => [path.relative(dir, file), await readFile(file, 'latin1')])), revision, settings: document.settings, shapes: Object.values(document.nodes).map((node) => [node.label, node.style?.fontSize]) }
    },
    close: async () => {
      await running.close()
      await rm(root, { recursive: true, force: true })
    },
  }
}
