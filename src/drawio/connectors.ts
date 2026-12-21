import type { Vec2 } from '../model/types'
import { DRAWIO_LIMITS } from './limits'
import { coloursUnseen } from './looks'
import type { Cell, Point, Reading } from './read'
import type { Placed, Shape } from './shapes'

/** A connector that is made of a cell: the two shapes that it joins, and its label, its own or else that of the cell that stands on it as its label. */
export interface Connector {
  cell: Cell
  source: Shape
  target: Shape
  label: string
}

/** An end of a connector: the shape that the file ties it to, or else the point of the page at which it lies free. */
export type End = { shape: Shape } | { at: Vec2 }

/**
 * A connector with a free end: one of its ends, or each, is tied to no shape and lies at a point of the page. How
 * far down its shape a tied end stands is said by the style of its cell (`leaves`, `meets`).
 */
export interface FreeConnector {
  cell: Cell
  source: End
  target: End
  label: string
}

/** The connectors of a page, each kind in the order of the file: those that join two shapes, and those with a free end. */
export interface Connectors {
  joined: Connector[]
  free: FreeConnector[]
}

/**
 * An end of a connector: its shape, or else the point that its geometry names for that end, in the measures of
 * the page, which adds the corner of what the connector lies on. None where it has neither, where a number of the
 * point is none, and where the point lies farther from the middle than a shape may stand.
 */
function endOf(shape: Shape | undefined, point: Point | null, corner: Vec2): End | undefined {
  if (shape) return { shape }
  if (!point) return undefined
  const at = { x: corner.x + point.x, z: corner.z + point.y }
  return Math.abs(at.x) <= DRAWIO_LIMITS.place && Math.abs(at.z) <= DRAWIO_LIMITS.place ? { at } : undefined
}

/**
 * The connectors of the cells that were read, in the order of the file: each whose two ends are shapes that were
 * made, and beside them each with an end that is no shape and lies at a point. One that is hidden, or lies on what
 * is left out, is left out; so is one that lies on a hidden layer and joins two shapes of layers that show, which
 * a diagram would draw whole; so is one with an end that is no shape and has no point. A connector that is left
 * out is counted, and so is the label that a cell of its own would have given it. Of a connector with a free end
 * nothing is counted here: whoever does not draw it says so (`leftOutFree`).
 */
export function connectorsOf(reading: Reading, placed: Placed): Connectors {
  const { tally, byId } = reading
  const shows = (cell: Cell | undefined): boolean => !placed.layers[placed.layerOf(cell)].hidden
  const named = (id: string | null): Cell | undefined => (id ? byId.get(id) : undefined)
  const shapeAt = (id: string): Shape | undefined => {
    const cell = named(id)
    return cell && placed.made.get(cell)
  }
  const connectors: Connectors = { joined: [], free: [] }
  for (const cell of reading.cells) {
    if (!cell.edge) continue
    const on = named(cell.parent)
    const source = shapeAt(cell.source)
    const target = shapeAt(cell.target)
    const label = cell.value || (placed.labels.get(cell) ?? '')
    if (cell.hidden || (on && placed.leftOut.has(on))) tally.notRead++
    else if (!source || !target) {
      const corner = placed.cornerOf(on)
      const from = endOf(source, cell.sourceAt, corner)
      const to = endOf(target, cell.targetAt, corner)
      if (from && to) {
        connectors.free.push({ cell, source: from, target: to, label })
        continue
      }
      tally.looseConnectors++
    } else if (!shows(on) && shows(source.cell) && shows(target.cell)) tally.notRead++
    else {
      // A connector has no turn: the one that its style says is counted. So is a width, or a see-through, that is not kept as said, and a colour of its line or of its label that is not kept.
      if (cell.style.looksNotCarried || cell.style.lineCut || cell.style.rotated !== 0 || coloursUnseen(cell, label)) tally.styles++
      // The points that a connector bends at are not read.
      if (cell.bends) tally.notRead++
      connectors.joined.push({ cell, source, target, label })
      continue
    }
    // The label that a cell of its own would have given a connector that is not drawn is not read either.
    if (placed.labels.has(cell)) tally.notRead++
  }
  return connectors
}

/**
 * The connectors with a free end of a page that draws none of them are left out: each is counted with the
 * connectors that end on no shape, and so is the label that a cell of its own would have given it.
 */
export function leftOutFree(free: readonly FreeConnector[], { tally }: Reading, placed: Placed): void {
  for (const { cell } of free) {
    tally.looseConnectors++
    if (placed.labels.has(cell)) tally.notRead++
  }
}
