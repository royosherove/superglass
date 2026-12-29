import { breadcrumbs, trailOf } from '../../model/diagrams'
import type { Joined } from '../../model/neighbours'
import type { ArchDocument, DiagramFrame, ID, NodeItem } from '../../model/types'
import { SIDE_AT } from './map'
import type { Side } from './map'

/**
 * THE SHAPES OUTSIDE THE OPEN DIAGRAM on the small map of a shape inside it (a shape of an inner diagram that
 * is joined to shapes outside it shows those shapes on its map, and each of them can be pressed):
 * one row for each outside shape on the side its connector gives, and
 * which of them get a tile in the rows a side has. Pure: the ways are handed in (./doorway.ts reads them as the
 * stage's rim shows them), and every sentence is ./words.ts'.
 */

/** One shape outside the open diagram on one side of the map: every connector of the diagram above that joins it to the shape that way. */
export interface OutsideRow {
  other: NodeItem
  /** Its connectors that way, in the order they were handed in: the tile's stroke is drawn as the first, and a press leaves by it. */
  ways: Joined[]
  side: Side
}

/**
 * The rows of the shapes outside that lead to a shape of the open diagram, or that it leads to, by the side
 * their end at the doorway gives: two connectors from one outside shape the same way are ONE row, and a shape
 * joined both ways stands on both sides. `drawnOf` answers a shape as the stage draws it, for its name and picture.
 */
export function outsideRows(ways: readonly Joined[], drawnOf: (shape: NodeItem) => NodeItem = (shape) => shape): Record<Side, OutsideRow[]> {
  const sides: Record<Side, Map<ID, OutsideRow>> = { in: new Map(), out: new Map() }
  for (const way of ways) {
    const side = SIDE_AT[way.end]
    const row = sides[side].get(way.other.id)
    if (row) row.ways.push(way)
    else sides[side].set(way.other.id, { other: drawnOf(way.other), ways: [way], side })
  }
  return { in: [...sides.in.values()], out: [...sides.out.values()] }
}

/** What a side shows of its shapes outside. */
export interface OutsideShown {
  /** The shapes that have a tile, in their order: one at the least where the side has any. */
  rows: OutsideRow[]
  /** The side has no row free: its first outside shape stands as a slim tile, on the line the card keeps free under the line that counts them. */
  slim: boolean
  /** How many shapes outside have no tile: the line over them counts them all, and a press on it lists them. */
  behind: number
}

/**
 * Which shapes outside get a tile on a side that lists its neighbours in `sideRows` rows, `inside` of them: the
 * neighbours inside come first and keep every row; each row they leave free takes one outside shape; where
 * none is free the first outside shape stands as a slim tile. So an outside shape is never wholly left out, and
 * no neighbour inside gives way to one.
 */
export function outsideShown(rows: readonly OutsideRow[], inside: number, sideRows: number): OutsideShown {
  const free = Math.max(0, sideRows - inside)
  const shown = rows.slice(0, Math.max(1, free))
  return { rows: shown, slim: free < 1 && shown.length > 0, behind: rows.length - shown.length }
}

/** The diagram directly above the open one, through whose shape the person came, with the name a person knows it by; null at the top diagram. */
export function diagramAbove(doc: ArchDocument): { frame: DiagramFrame; name: string } | null {
  const trail = trailOf(doc)
  const frame = trail[trail.length - 1]
  if (!frame) return null
  const crumbs = breadcrumbs(doc)
  return { frame, name: crumbs[crumbs.length - 2].name }
}
