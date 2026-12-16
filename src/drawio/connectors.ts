import type { Cell, Reading } from './read'
import type { Placed, Shape } from './shapes'

/** A connector that is made of a cell: the two shapes that it joins. */
export interface Connector {
  cell: Cell
  source: Shape
  target: Shape
}

/**
 * The connectors of the cells that were read, in the order of the file: each whose two ends are shapes that were
 * made. One that is hidden, or lies on what is hidden, is left out; so is one with an end that is no shape.
 */
export function connectorsOf(reading: Reading, placed: Placed): Connector[] {
  const { tally, byId } = reading
  const named = (id: string | null): Cell | undefined => (id ? byId.get(id) : undefined)
  const shapeAt = (id: string): Shape | undefined => {
    const cell = named(id)
    return cell && placed.made.get(cell)
  }
  const connectors: Connector[] = []
  for (const cell of reading.cells) {
    if (!cell.edge) continue
    const on = named(cell.parent)
    const source = shapeAt(cell.source)
    const target = shapeAt(cell.target)
    if (cell.hidden || (on && placed.leftOut.has(on))) tally.notRead++
    else if (!source || !target) tally.looseConnectors++
    else {
      if (cell.style.looksNotCarried) tally.styles++
      // The points that a connector bends at are not read.
      if (cell.bends) tally.notRead++
      connectors.push({ cell, source, target })
    }
  }
  return connectors
}
