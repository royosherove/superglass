import { withSankeysSettled } from '../../geometry/sankeySettle'
import { joinsLook } from '../../look/joins'
import { createEdge } from '../../model/defaults'
import type { NewEdgeInput } from '../../model/defaults'
import { sankeyMade, withSankeyParts } from '../../model/sankeyMade'
import type { SankeyNewAsk } from '../../model/sankeyMade'
import { readSankeyTable } from '../../model/sankeyTable'
import type { ArchDocument, ID } from '../../model/types'
import type { Point } from '../builder'

/**
 * A Sankey for a built example: a table of from, to and amount, as a person would paste it, is read by the
 * reader of tables and made by the maker of Sankeys, so an example holds what a paste of its table would make.
 *
 * The builder has no call for a Sankey, so it is laid on the document it built. Its ids are written from the
 * names of its table and never made up, so that an example is the same document at every load: a bar is
 * `n_<key>` and a band `e_<key>_to_<key>`, as the builder writes the ids of a shape and of a connector.
 */

/** What a Sankey of an example is laid with. */
export interface SankeyOfTable {
  /** Rows of from, to and amount between commas, one a line. An amount may say its unit. */
  table: string
  /** The key of the layer that its bars stand on. */
  layer: string
  /** The middle of its frame on the sheet: its corner then stands on the grid of 20, so the middle is held to within half a step. */
  middle: Point
  /**
   * How long its frame is along the flow. Left out: as long as the maker makes it. A shorter frame opens
   * larger, so the amounts beside its bars are read as the drawing opens.
   */
  along?: number
  /** The bars that stand on another layer, by their keys: the key of that layer. */
  onLayers?: Readonly<Record<string, string>>
  /** The bars that stand in a column of their own choosing, by their keys: the column, the first is 0. */
  columns?: Readonly<Record<string, number>>
}

/** The grid that the corner of a frame stands on. */
const GRID = 20

/**
 * The least room of a frame across the flow: in less, the maker's gap between two bars of a column is under
 * the clearance that the examples ask between two shapes of a layer.
 */
const LEAST_ACROSS = 400

/** The key of a bar: the words of its name in small letters, joined by underscores. */
export const barKey = (name: string): string =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '')
    .join('_')

function fail(drawing: ArchDocument, message: string): never {
  throw new Error(`Sample "${drawing.name}": ${message}`)
}

const onGrid = (value: number): number => Math.round(value / GRID) * GRID

/**
 * Lays the Sankey of a table on a document the builder built and returns the document that holds it, settled as
 * the store settles a Sankey: every bar has its size and every band its sides. A mistake is refused loudly, as
 * the builder refuses its own: a table that does not read whole, and a layer that is not there.
 */
export function withSankeyOf(drawing: ArchDocument, { table, layer, middle, along: asked, onLayers = {}, columns = {} }: SankeyOfTable): ArchDocument {
  const read = readSankeyTable(table)
  if (!read.ok || read.leftOut.length > 0) fail(drawing, 'the table of its Sankey does not read whole as rows of from, to and amount')
  const layerOf = (key: string): ID => drawing.layers.find((one) => one.id === `l_${key}`)?.id ?? fail(drawing, `its Sankey names the unknown layer "${key}"`)
  // The maker asks for the id of a bar for each name, in the order in which the rows name them, and of a band for each row.
  const ids = {
    n: [...new Set(read.rows.flatMap((row) => [barKey(row.from), barKey(row.to)]))].map((key) => `n_${key}`),
    e: read.rows.map((row) => `e_${barKey(row.from)}_to_${barKey(row.to)}`),
  }
  const ask = (at: SankeyNewAsk['at']): SankeyNewAsk => {
    const next = { n: 0, e: 0 }
    return { rows: read.rows, layer: layerOf(layer), newId: (prefix) => ids[prefix][next[prefix]++], drawing: drawing.settings, at, ...(read.unit !== undefined && { unit: read.unit }) }
  }
  // The maker is asked twice: once for the room of the frame, then for the Sankey whose frame has that middle.
  const room = sankeyMade(drawing, ask({ x: 0, z: 0 }))
  if (!room.ok) fail(drawing, `the maker of Sankeys refuses its table (${room.why})`)
  const along = asked ?? room.sankey.along
  const across = Math.max(room.sankey.across, LEAST_ACROSS)
  const made = sankeyMade(drawing, ask({ x: onGrid(middle[0] - along / 2), z: onGrid(middle[1] - across / 2) }))
  if (!made.ok) fail(drawing, `the maker of Sankeys refuses its table (${made.why})`)
  const bars = made.bars.map((bar) => {
    const key = bar.id.slice('n_'.length)
    return joinsLook(Object.hasOwn(onLayers, key) ? { ...bar, layerId: layerOf(onLayers[key]) } : bar, drawing.settings)
  })
  const set = Object.entries(columns).map(([key, column]) => [`n_${key}`, column] as const)
  for (const [id] of set) if (!bars.some((bar) => bar.id === id)) fail(drawing, `a column is set for "${id}", which is no bar of its Sankey`)
  const sankey = { ...made.sankey, along, across, ...(set.length > 0 && { columns: Object.fromEntries(set) }) }
  return withSankeysSettled(undefined, withSankeyParts(drawing, { ...made, sankey, bars }))
}

/**
 * Lays a plain connector between two shapes of a document that holds a Sankey, by their keys: the builder
 * cannot, for a bar is made after it built. Its id is written as the builder writes one.
 */
export function withConnector(drawing: ArchDocument, from: string, to: string, input: Omit<NewEdgeInput, 'id' | 'source' | 'target'> = {}): ArchDocument {
  const [source, target] = [from, to].map((key) => (Object.hasOwn(drawing.nodes, `n_${key}`) ? `n_${key}` : fail(drawing, `a connector names the unknown shape "${key}"`)))
  const edge = createEdge({ ...input, id: `e_${from}_to_${to}`, source, target })
  return { ...drawing, edges: { ...drawing.edges, [edge.id]: edge } }
}
