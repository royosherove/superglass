import type { ID } from '../model/types'
import type { ScreenRect } from '../ui/inspector/anchor'

/**
 * What a slide of Basic is about (./slides.ts): the shapes of the diagram on the stage that the saved view in
 * hand shows WHOLE. Every corner of the box of the shape, with the name that lies under it, was answered by the
 * camera and is drawn inside the stage. A shape that the frame cuts, that stands outside it or has a corner
 * behind the camera is of the rest.
 *
 * A zone stands out where a shape that stands in it does, so the floor under a bright shape never steps back;
 * a connector stands out where both its ends do.
 *
 * NOTHING stands out where no shape is whole and where nothing would be left to step back: the whole drawing is
 * then drawn as it is.
 *
 * Pure: boxes in, ids out. Every number is a pixel of the PAGE, the frame too: the stage as it lies on the
 * page, not nought to its width.
 */

/** By how many pixels a box may pass an edge of the stage and still be whole: what rounding leaves of a shape that a view was fitted to. */
export const EDGE_ALLOWANCE = 1

/** A shape on the stage, as the camera of the slide shows it. */
export interface ShapeOnSlide {
  id: ID
  /** Around the corners that the camera answered; null where it answered none. */
  box: ScreenRect | null
  /** How many corners the shape has, and how many of them the camera answered: one behind it is not answered. */
  asked: number
  answered: number
  /** The zone it stands in, where it stands in one. */
  zone: ID | null
}

/** A connector, by the shapes it joins. */
export interface ConnectorOnSlide {
  id: ID
  from: ID
  to: ID
}

/** The shapes and the connectors that stand out on a slide. */
export interface StandsOut {
  nodes: ReadonlySet<ID>
  edges: ReadonlySet<ID>
}

function isWhole(shape: ShapeOnSlide, frame: ScreenRect): boolean {
  const { box } = shape
  if (!box || shape.asked === 0 || shape.answered !== shape.asked) return false
  return (
    box.left >= frame.left - EDGE_ALLOWANCE &&
    box.top >= frame.top - EDGE_ALLOWANCE &&
    box.right <= frame.right + EDGE_ALLOWANCE &&
    box.bottom <= frame.bottom + EDGE_ALLOWANCE
  )
}

/** What stands out of these shapes and connectors in that frame; null where nothing does. One pass over the shapes. */
export function wholeOnSlide(shapes: readonly ShapeOnSlide[], frame: ScreenRect, connectors: readonly ConnectorOnSlide[]): StandsOut | null {
  const nodes = new Set<ID>()
  const zoneOf = new Map<ID, ID | null>()
  for (const shape of shapes) {
    zoneOf.set(shape.id, shape.zone)
    if (isWhole(shape, frame)) nodes.add(shape.id)
  }
  if (nodes.size === 0) return null
  // The zone of a shape that stands out, and the zone around that one: each is walked up to once.
  for (const id of [...nodes]) {
    for (let zone = zoneOf.get(id) ?? null; zone !== null && zoneOf.has(zone) && !nodes.has(zone); zone = zoneOf.get(zone) ?? null) nodes.add(zone)
  }
  if (nodes.size === zoneOf.size) return null
  const edges = new Set<ID>()
  for (const { id, from, to } of connectors) if (nodes.has(from) && nodes.has(to)) edges.add(id)
  return { nodes, edges }
}
