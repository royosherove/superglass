import { lineUnseen } from './looks'
import type { Cell, Reading } from './read'
import type { Placed, Shape } from './shapes'

/** A connector that is made of a cell: the two shapes that it joins, and its label, its own or else that of the cell that stands on it as its label. */
export interface Connector {
  cell: Cell
  source: Shape
  target: Shape
  label: string
}

/**
 * The connectors of the cells that were read, in the order of the file: each whose two ends are shapes that were
 * made. One that is hidden, or lies on what is left out, is left out; so is one that lies on a hidden layer and
 * joins two shapes of layers that show, which a diagram would draw whole; so is one with an end that is no shape.
 * A connector that is left out is counted, and so is the label that a cell of its own would have given it.
 */
export function connectorsOf(reading: Reading, placed: Placed): Connector[] {
  const { tally, byId } = reading
  const shows = (cell: Cell | undefined): boolean => !placed.layers[placed.layerOf(cell)].hidden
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
    else if (!shows(on) && shows(source.cell) && shows(target.cell)) tally.notRead++
    else {
      const label = cell.value || (placed.labels.get(cell) ?? '')
      // A connector has no turn: the one that its style says is counted. So is a width, or a see-through, that is not kept as said.
      if (cell.style.looksNotCarried || cell.style.lineCut || cell.style.rotated !== 0 || lineUnseen(cell.style, label !== '')) tally.styles++
      // The points that a connector bends at are not read.
      if (cell.bends) tally.notRead++
      connectors.push({ cell, source, target, label })
      continue
    }
    // The label that a cell of its own would have given a connector that is not drawn is not read either.
    if (placed.labels.has(cell)) tally.notRead++
  }
  return connectors
}
