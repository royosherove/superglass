import { createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { BOUNDARY_LINE } from './lines'
import { made } from './testing'
import type { Made } from './testing'

/** How a boundary line of a row lies: the pack's own size (40 wide, 260 long down the plan) and no turn where nothing is said. */
interface Lying {
  width?: number
  depth?: number
  rotation?: number
}

/** Lays a trust boundary drawn as a line into a drawing of a row, its middle at a place of the plan, and answers its id. */
export function lineIn(d: Made, id: ID, layer: ID, x: number, z: number, { width = 40, depth = 260, rotation = 0 }: Lying = {}): ID {
  const line = createNode({ id, kind: 'box', layerId: layer, x, z, size: { width, depth }, label: id })
  // Said after the making, as the zones of a row are: a row may come before its pack.
  line.concept = BOUNDARY_LINE
  line.rotation = rotation
  d.doc.nodes[id] = line
  return id
}

/**
 * So many shapes in one row, a hundred apart, with a flow from each to the next, and so many boundary lines,
 * each between two neighbours: `l0` between `s0` and `s1`, and so on. Each line is crossed by one flow.
 */
export function rowWithLines(shapes: number, lines: number): ArchDocument {
  const d = made()
  for (let at = 0; at < shapes; at++) d.shape(`s${at}`, 'ground', at * 100, 0)
  for (let at = 1; at < shapes; at++) d.flow(`s${at - 1}`, `s${at}`)
  for (let at = 0; at < lines; at++) lineIn(d, `l${at}`, 'ground', at * 100 + 50, 0)
  return d.doc
}
