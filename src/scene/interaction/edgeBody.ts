import { connectorTextSize } from '../../model/textSize'
import type { SaysTextSize } from '../../model/textSize'
import type { EdgeItem, EdgeStyle, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { arrowSize, dotRadius, EDGE_LABEL, estimateLabel } from '../edges/look'
import type { Approach } from './pick'

/**
 * What is drawn of a connector, as far as the pointer goes while it is over a shape.
 *
 * The scene gives a connector a generous target: several pixels either side of a thin line and round its ends
 * (edges/EdgeHit.tsx), and this module adds the reach of its ends (ends.ts). Over empty space that slack is what
 * makes a line easy to catch. Over a shape it would take presses that are plainly on the shape, so there a
 * connector is only as big as it looks: its line, its arrowheads and its label, with a few pixels to spare
 * (pick.ts `shapeKeepsPointer` asks here). It is the rule the selection handles follow over the shape they
 * belong to (handles/crowding.ts). Pure.
 */

/** Over a shape, how far beyond the edge of what is drawn of a connector the pointer is still on it, in screen pixels. */
export const ON_LINE_PX = 3

export interface DrawnConnector {
  edge: Pick<EdgeItem, 'label' | 'style'>
  /** Where its line starts and ends: the first and the last point of its route. */
  source: Vec3
  target: Vec3
}

function apart(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** A connector as far as the font of its text goes: one with no style says none. */
interface SaysFont {
  style?: Pick<EdgeStyle, 'font'>
}

/** How much larger than its estimate a label's plate is taken to be: the text renderer may set it wider. */
const LABEL_MARGIN = 1.25

/**
 * Where the pointer is from the middle of a connector's label, as the label is seen: across the screen and up
 * it, in world units at the label. The plate lies flat and north-up in the flat view and faces the camera in
 * the 3D view, so on screen it is an upright rectangle either way.
 */
export interface FromLabel {
  across: number
  up: number
}

/**
 * True when the pointer is on the plate of the connector's label. The plate's real size is the text renderer's
 * to know; this is the estimate the plate itself starts from. A press there is never a pull on the line: it
 * selects and holds (controller.ts `edgePointerDown`).
 *
 * A press is asked of a plate a quarter larger than the estimate, because the text renderer may set it wider.
 * With `spare` the plate is asked AS IT IS DRAWN instead (the estimate itself) and that many world units round
 * it: what a handle that would be drawn there is asked, so that one right beside a text is not taken for one
 * under it (handles/labelDrag.ts `underLabel`).
 */
export function onLabel(edge: Pick<EdgeItem, 'label'> & SaysTextSize & SaysFont, fromLabel: FromLabel | null, spare?: number): boolean {
  const text = edge.label.trim()
  if (text === '' || !fromLabel) return false
  const block = estimateLabel(text, connectorTextSize(edge, useDoc.getState().doc.settings), edge.style?.font)
  const reach = (half: number): number => (spare === undefined ? half * LABEL_MARGIN : half + spare)
  const halfWidth = reach(block.width / 2 + EDGE_LABEL.padX)
  const halfHeight = reach(block.height / 2 + EDGE_LABEL.padY)
  return Math.abs(fromLabel.across) <= halfWidth && Math.abs(fromLabel.up) <= halfHeight
}

/**
 * True when a pointer ray is on the connector where a piece of work of a run is under the pointer as well.
 *
 * Work rides on connectors and waits in line right beside them, a little above the sheet, so a tile is drawn
 * in front of whatever the pointer ray passes of the connector it stands at: the slack round its line, and the
 * arrowhead that lies flat on the sheet under the first tile at a door. There a connector is its line at its own
 * width and its label, with nothing to spare: all that can be drawn across a tile from in front of it.
 */
export function onConnectorOverWork(connector: DrawnConnector, approach: Approach, fromLabel: FromLabel | null = null): boolean {
  if (onLabel(connector.edge, fromLabel)) return true
  return !approach.atEnd && approach.distance <= Math.max(0.1, connector.edge.style.width) / 2
}

/**
 * True when a pointer ray is on what is drawn of the connector. `approach` is where the ray comes nearest to
 * the connector's line (`rayToPolyline`), `unitsPerPixel` how much of the diagram a screen pixel covers there,
 * and `fromLabel` where the pointer is from the middle of the connector's label (null when that is not known).
 */
export function onDrawnConnector(
  connector: DrawnConnector,
  approach: Approach,
  unitsPerPixel: number,
  fromLabel: FromLabel | null = null,
): boolean {
  const { edge } = connector
  // On its label a connector keeps all of its reach: the plate is part of it and far wider than the line.
  if (onLabel(edge, fromLabel)) return true
  // Past the end of the line there is nothing of it to be on.
  if (approach.atEnd) return false
  const width = Math.max(0.1, edge.style.width)
  let half = width / 2
  const heads = [
    { kind: edge.style.arrowStart, at: connector.source },
    { kind: edge.style.arrowEnd, at: connector.target },
  ]
  for (const { kind, at } of heads) {
    if (kind === 'none') continue
    // A bar as an end: as wide across as an arrowhead, and only as long as the line is thick.
    const across = kind === 'arrow' || kind === 'bar' ? arrowSize(width).width : 2 * dotRadius(width)
    const along = kind === 'arrow' ? arrowSize(width).length : kind === 'bar' ? width : 2 * dotRadius(width)
    if (apart(approach.point, at) <= along) half = Math.max(half, across / 2)
  }
  return approach.distance <= half + ON_LINE_PX * unitsPerPixel
}
