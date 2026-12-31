import { footprintCorners, nodeStandingHeight } from '../../model/geometry'
import type { NodeItem, Vec3 } from '../../model/types'
import type { NameDrawnAt } from '../names'
import type { NamePlace } from '../names/nameRules'
import type { EditorBox, Placement, Projector } from './labelPlacement'

/**
 * The field of a shape's name that the stage shows on a plate beside the shape: a small name that is drawn once
 * more at a readable size, or a name that the next shape hides where it lies (`src/scene/names`). The field opens
 * over the plate, at the size of its letters, and stays by the shape as the plate would: as far in pixels from the
 * side of the shape that it stood at, wherever the view turns or zooms. Pure: the plate and the projection are
 * handed in.
 */

interface P2 {
  x: number
  y: number
}

/** A shape as it is seen: the box round it, and the corners of its footprint (north-west, north-east, south-east, south-west). */
interface Seen {
  left: number
  right: number
  top: number
  bottom: number
  corners: readonly P2[]
}

const across = ({ left, right }: Seen): number => (left + right) / 2
const down = ({ top, bottom }: Seen): number => (top + bottom) / 2

/**
 * For each place of a plate (`namePlaces` of names/nameRules.ts): the point of its shape that it keeps its distance
 * from, and which way the field grows with what is typed, so that it grows away from the shape: 1 to the right or
 * down, -1 to the left or up, 0 both ways.
 */
const STANDS: Record<NamePlace, { by: (seen: Seen) => P2; growX: number; growY: number }> = {
  over: { by: (seen) => ({ x: across(seen), y: seen.top }), growX: 0, growY: -1 },
  'by-sign': { by: (seen) => ({ x: across(seen), y: seen.top }), growX: 1, growY: -1 },
  under: { by: (seen) => ({ x: across(seen), y: seen.bottom }), growX: 0, growY: 1 },
  right: { by: (seen) => ({ x: seen.right, y: down(seen) }), growX: 1, growY: 0 },
  left: { by: (seen) => ({ x: seen.left, y: down(seen) }), growX: -1, growY: 0 },
  face: { by: (seen) => ({ x: across(seen), y: down(seen) }), growX: 0, growY: 0 },
  corner: { by: ({ corners }) => corners[0], growX: 1, growY: 1 },
  above: { by: ({ corners }) => corners[0], growX: 0, growY: -1 },
  'north-east': { by: ({ corners }) => corners[1], growX: -1, growY: 1 },
  'south-west': { by: ({ corners }) => corners[3], growX: 1, growY: 1 },
}

/** How a shape that stands on `base` is seen. Null where a corner of it is behind the eye. */
function seenShape(node: NodeItem, base: number, project: Projector): Seen | null {
  const top = base + nodeStandingHeight(node)
  const at = (y: number): (P2 | null)[] =>
    footprintCorners(node).map(({ x, z }) => {
      const seen = project({ x, y, z } satisfies Vec3)
      return seen && !seen.behind ? seen : null
    })
  const [foot, crown] = [at(base), at(top)]
  const all = [...foot, ...crown].filter((seen) => seen !== null)
  if (all.length < foot.length + crown.length) return null
  const [xs, ys] = [all.map(({ x }) => x), all.map(({ y }) => y)]
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), corners: all.slice(0, foot.length) }
}

/** Where a field that opened over a plate stands. */
export interface PlateField {
  /** Pixels per unit of the drawing that its letters, its room and its padding are sized by: the plate's, at every zoom. */
  scale: number
  /** The place of the field of this size, for the shape as it is seen now. Null where the shape is not in sight. */
  place: (node: NodeItem, base: number, project: Projector, box: EditorBox) => Placement | null
}

/**
 * The field for a name that the stage shows on this plate. `fontSize`: how large
 * the letters of the name are in the drawing; `project` sees the shape as the drawing that has the plate saw it.
 * Null where the shape is not in sight.
 */
export function fieldOnPlate({ place, box: plate, size }: NameDrawnAt, node: NodeItem, base: number, fontSize: number, project: Projector): PlateField | null {
  const { by, growX, growY } = STANDS[place]
  const opened = seenShape(node, base, project)
  if (!opened) return null
  const from = by(opened)
  const [awayX, awayY] = [plate.x + plate.width / 2 - from.x, plate.y + plate.height / 2 - from.y]
  const scale = size / fontSize
  /** The size of the field as it opened, over the middle of the plate. */
  let first: EditorBox | null = null
  return {
    scale,
    place: (now, at, seen, box) => {
      const shape = seenShape(now, at, seen)
      if (!shape) return null
      first ??= box
      const { x, y } = by(shape)
      return { x: x + awayX + (growX * (box.width - first.width)) / 2, y: y + awayY + (growY * (box.height - first.height)) / 2, scale, angle: 0, inView: true }
    },
  }
}
