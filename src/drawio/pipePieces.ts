import type { Cell } from './read'
import type { Shape } from './shapes'

/** A page of loose pieces has this many at the least, and they are this share of its shapes. */
const FEWEST_PIECES = 3
const SHARE_OF_SHAPES = 0.5

/**
 * THE LOOSE PIECES OF A PAGE, where they are enough to be the pipes of a drawing: the shapes whose style is that of
 * a piece (`Style.piece`) and that stand on no other shape, which `onShape` answers of the cell of a piece, since a
 * row of a table is such an outline too and stands on its table. None where they are fewer than three, or fewer
 * than half of the shapes. One walk of the shapes, each looked at once.
 */
export function piecesOf(shapes: readonly Shape[], onShape: (cell: Cell) => boolean): ReadonlySet<Shape> | undefined {
  const pieces = new Set<Shape>()
  for (const shape of shapes) {
    const { cell } = shape
    if (cell.style.piece && !onShape(cell)) pieces.add(shape)
  }
  return pieces.size < FEWEST_PIECES || pieces.size < SHARE_OF_SHAPES * shapes.length ? undefined : pieces
}

/** A connector draws a head at one of its ends, as a flow does and the seam between two pieces does not. */
export const hasHead = ({ style: { arrowStart, arrowEnd } }: Cell): boolean => arrowStart !== 'none' || arrowEnd !== 'none'

/** Answers of a cell whether it stands on a shape: the cell that it names as its parent made one. */
export const standsOnShape =
  (byId: ReadonlyMap<string, Cell>, made: ReadonlyMap<Cell, Shape>) =>
  ({ parent }: Cell): boolean => {
    const above = parent ? byId.get(parent) : undefined
    return above !== undefined && made.has(above)
  }
