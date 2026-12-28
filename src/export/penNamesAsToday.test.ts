import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { freehandSet } from '../freehand/on'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { renderSvg } from './svg'

/**
 * Made-up drawings under the set whose lines are drawn by hand, each as an SVG, held to the letter against the
 * file beside this one: the names of their shapes and the labels of their connectors are written as that file
 * says. Every id is said here, so the lines of the pen are the same at every run.
 */

const LAYER = 'layer-yard'

/** A text as its length and sixteen letters that change with any letter of it. */
function said(text: string): string {
  return `${text.length} ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`
}

type Shape = Pick<NodeItem, 'id' | 'kind' | 'label'> & { x: number; z: number; style?: Partial<NodeItem['style']>; size?: Partial<NodeItem['size']>; layerId?: string }

function drawing(id: string, shapes: readonly Shape[], connectors: readonly EdgeItem[] = [], lower = false): ArchDocument {
  const doc = createDocument(`Made up: ${id}`)
  doc.id = `drawing-${id}`
  doc.layers[0].id = LAYER
  doc.groundLayerId = LAYER
  if (lower) doc.layers.push(createLayer('Cellar', 1, 'layer-cellar'))
  doc.settings.shapeTheme = freehandSet() ?? doc.settings.shapeTheme
  for (const { layerId = LAYER, ...shape } of shapes) doc.nodes[shape.id] = createNode({ ...shape, layerId })
  for (const connector of connectors) doc.edges[connector.id] = connector
  return doc
}

const zones = drawing('zones', [
  { id: 'zone-whole', kind: 'zone', label: 'Goods yard', x: 0, z: 0 },
  { id: 'zone-faint', kind: 'zone', label: 'Cold store', x: 400, z: 0, style: { labelOpacity: 0.5 } },
  { id: 'zone-tab', kind: 'zone', label: 'Loading bay', x: 800, z: 0, style: { titleAs: 'tab' } },
])

const names = drawing('names', [
  { id: 'on-face', kind: 'box', label: 'Weigh', x: 0, z: 0 },
  { id: 'shrunk', kind: 'box', label: 'Weigh and label every tray of the morning twice', x: 300, z: 0, size: { width: 90, depth: 50 } },
  { id: 'two-lines', kind: 'box', label: 'Sort by door\nthen by van', x: 600, z: 0 },
  { id: 'slanted', kind: 'box', label: 'Held for a signature', x: 900, z: 0, style: { italic: true } },
  { id: 'under', kind: 'person', label: 'Night porter', x: 0, z: 300 },
  { id: 'free-text', kind: 'text', label: 'Vans leave at six', x: 300, z: 300 },
  { id: 'a-note', kind: 'note', label: 'Ask the yard before nine', x: 600, z: 300 },
  { id: 'in-mono', kind: 'box', label: 'bay_04', x: 900, z: 300, style: { font: 'mono' } },
  { id: 'two-inks', kind: 'box', label: 'const trays = 4', x: 0, z: 600, style: { font: 'mono', inks: 'code' } },
  { id: 'past-ascii', kind: 'box', label: `Caf${String.fromCharCode(0xe9)} of the yard`, x: 300, z: 600 },
  { id: 'another-writing', kind: 'box', label: `Yard ${String.fromCharCode(1488)}`, x: 600, z: 600 },
])

const lines = drawing(
  'lines',
  [
    { id: 'porter', kind: 'box', label: 'Porter', x: 0, z: 0 },
    { id: 'clerk', kind: 'box', label: 'Clerk', x: 500, z: 0 },
    { id: 'driver', kind: 'box', label: 'Driver', x: 500, z: 400 },
    { id: 'stoker', kind: 'box', label: 'Stoker', x: 0, z: 0, layerId: 'layer-cellar' },
  ],
  [
    createEdge({ id: 'hands-over', source: 'porter', target: 'clerk', label: 'hands over' }),
    createEdge({ id: 'no-plate', source: 'clerk', target: 'driver', label: 'signs for it', style: { textPlate: 'none' } }),
    createEdge({ id: 'goes-down', source: 'clerk', target: 'stoker', label: 'sends coal' }),
  ],
  true,
)

describe('made-up drawings under the set by hand as an SVG', () => {
  it('every drawing is written to the letter as the file beside this row says', async () => {
    const said_: string[] = []
    for (const doc of [zones, names, lines]) {
      await officialArtReady(doc)
      said_.push(`${doc.id} ${said(renderSvg(doc).svg)}`)
    }
    await expect(`${said_.join('\n')}\n`).toMatchFileSnapshot('./penNamesAsToday.txt')
  }, 60_000)
})
