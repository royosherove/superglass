import { KINDS } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import type { Tally } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import type { Cell, Reading } from './read'

/** A shape that is made of a cell: its kind, the place of its middle and its sides, and which shape of the file it is. */
export interface Shape {
  cell: Cell
  row: number
  kind: ShapeKind
  x: number
  z: number
  width: number
  depth: number
}

/** The shapes in the order of the file, the shape that each cell made, and the cells that are left out with all that stands under them. */
export interface Placed {
  shapes: Shape[]
  made: Map<Cell, Shape>
  leftOut: Set<Cell>
}

/** Where a cell stands: the corner that its children add their places to, how many parents a child of it has, and whether it is left out. */
interface Stand {
  x: number
  z: number
  deep: number
  leftOut: boolean
}

const GROUND: Stand = { x: 0, z: 0, deep: 0, leftOut: false }

const within = (value: number, bound: number): number => Math.max(-bound, Math.min(bound, value))

/** The kind that a shape of this style is drawn as, and what is counted where that is a plain box in place of something else. */
function kindOf(cell: Cell, tally: Tally): ShapeKind {
  switch (cell.style.outline) {
    case 'ellipse':
      return 'ellipse'
    case 'diamond':
      return 'diamond'
    case 'plain':
      return cell.style.rounded ? 'roundedBox' : 'box'
    case 'picture':
      tally.pictures++
      return 'box'
    case 'icon':
      tally.icons++
      return 'box'
    default:
      tally.otherShapes++
      return 'box'
  }
}

/**
 * The shapes of the cells that were read. A shape stands where its numbers say, the corners of its parents added.
 * A cell with more parents than are added, with a parent that is itself, one of a ring or not there, stands on the
 * one layer at its own numbers. Every cell is placed once, a parent before its children, in steps that grow with
 * the count of cells alone.
 */
export function shapesOf(reading: Reading): Placed {
  const { tally, first } = reading
  const placed: Placed = { shapes: [], made: new Map(), leftOut: new Set() }
  /** Where each cell stands; null while its parents are placed, which a ring of parents meets. */
  const stands = new Map<Cell, Stand | null>()
  const parentOf = (cell: Cell): Cell | undefined => (cell.parent ? reading.byId.get(cell.parent) : undefined)
  let layers = 0

  const onTheLayer = (): Stand => {
    tally.merged++
    return GROUND
  }

  /** What a cell adds its place to: its parent, or the one layer where its parent is not there, is itself, is one of a ring or has too many parents of its own. */
  const under = (parent: Cell | undefined): Stand => {
    if (parent === first && first) return GROUND
    const above = parent ? stands.get(parent) : undefined
    return above && above.deep <= DRAWIO_LIMITS.parents ? above : onTheLayer()
  }

  const layer = (cell: Cell): Stand => {
    if (cell.hidden) tally.notRead++
    else if (++layers > 1) tally.merged++
    return { ...GROUND, leftOut: cell.hidden }
  }

  /** A shape at the place and of the sides that its numbers say; where one of them is no number, of the usual size of its kind at the top left of its parent. */
  const shape = (cell: Cell, base: Stand): Shape => {
    const kind = kindOf(cell, tally)
    const usual = KINDS[kind].size
    let asWritten = [cell.x, cell.y, cell.width, cell.height].every(Number.isFinite)
    const numbers = asWritten ? cell : { x: 0, y: 0, width: usual.width, height: usual.depth }
    const side = (value: number, usually: number): number => {
      if (value >= DRAWIO_LIMITS.leastSide && value <= DRAWIO_LIMITS.mostSide) return value
      asWritten = false
      return value < DRAWIO_LIMITS.leastSide ? usually : DRAWIO_LIMITS.mostSide
    }
    const width = side(numbers.width, usual.width)
    const depth = side(numbers.height, usual.depth)
    const middle = (corner: number, own: number, across: number): number => {
      const at = corner + own + across / 2
      if (Math.abs(at) <= DRAWIO_LIMITS.place) return at
      asWritten = false
      return within(corner + across / 2, DRAWIO_LIMITS.place)
    }
    const x = middle(base.x, numbers.x, width)
    const z = middle(base.z, numbers.y, depth)
    if (!asWritten) tally.notRead++
    if (cell.style.looksNotCarried) tally.styles++
    return { cell, row: 0, kind, x, z, width, depth }
  }

  const stand = (cell: Cell): Stand => {
    if (cell === first) return GROUND
    const parent = parentOf(cell)
    if (parent?.edge) {
      // A label of a connector that is a cell of its own, and what stands under it.
      tally.notRead++
      return { ...GROUND, leftOut: true }
    }
    if (parent === first && first && !cell.vertex) return layer(cell)
    const base = under(parent)
    if (base.leftOut || cell.hidden || !cell.vertex) {
      // What is hidden, with all under it, and a cell that is neither a shape nor a connector.
      tally.notRead++
      return { x: base.x, z: base.z, deep: base.deep + 1, leftOut: base.leftOut || cell.hidden }
    }
    if (cell.style.outline === 'group') {
      tally.merged++
      const corner = (from: number, own: number): number => within(from + (Number.isFinite(own) ? own : 0), DRAWIO_LIMITS.place)
      return { x: corner(base.x, cell.x), z: corner(base.z, cell.y), deep: base.deep + 1, leftOut: false }
    }
    const made = shape(cell, base)
    placed.made.set(cell, made)
    return { x: made.x - made.width / 2, z: made.z - made.depth / 2, deep: base.deep + 1, leftOut: false }
  }

  for (const cell of reading.cells) {
    if (cell.edge) continue
    const climbed: Cell[] = []
    for (let at: Cell | undefined = cell; at && !at.edge && !stands.has(at); at = parentOf(at)) {
      stands.set(at, null)
      climbed.push(at)
    }
    for (let at = climbed.length - 1; at >= 0; at--) stands.set(climbed[at], stand(climbed[at]))
  }
  for (const cell of reading.cells) {
    const made = placed.made.get(cell)
    if (made) made.row = placed.shapes.push(made)
    else if (stands.get(cell)?.leftOut) placed.leftOut.add(cell)
  }
  return placed
}
