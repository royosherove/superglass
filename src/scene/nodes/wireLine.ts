import { CUBIC_IN_SPACE, freehandEdge } from '../../freehand/edge'
import { FREEHAND } from '../../freehand/line'
import { byHand, freehandLoad, freehandPlan } from '../../freehand/on'
import { freehandRing } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { wireEdges } from '../../geometry/wireEdges'
import type { CornerHanded } from '../../model/radiusWord'
import type { ArchDocument, ID, ShapeKind, Size3, Vec2 } from '../../model/types'
import { SIGHT_FROM_SOUTH, flankPlaces } from './wireFlanks'
import type { WireFlanks } from './wireFlanks'

/**
 * The wire of a plain shape as a hand draws it, for the 3D view: plain numbers, no object of the renderer.
 *
 * Under the line round its top (freehandLine.ts) a shape gets the same rings again at its foot and an upright
 * at every corner (src/geometry/wireEdges.ts). A round shape has no corner: it gets two side lines from its top
 * to its foot, which stand where the eye sees its edge (wireFlanks.ts). The pen is asked with the shape's id in
 * the shape's own frame, so a shape keeps its wire when it is moved, turned, hovered or selected.
 */

/** The name of the object that is the wire by hand of a shape, for whoever reads the stage. */
export const WIRE_BY_HAND = 'wire-by-hand'

/** Numbers a piece: where it begins and where it ends, x y z each. */
export const WIRE_PIECE = 6

/** The numbers of the two edges that the side lines of a round shape are drawn by: no upright bears them (an upright bears the number of its corner, from 0 up). */
const FLANK_EDGES = [-1, -2] as const

/** The wire by hand of a shape. */
export interface WireByHand {
  /** Its straight pieces, 6 numbers each (x y z of its start, x y z of its end): the foot rings first, then the uprights, then the side lines. */
  pieces: number[]
  /** What a round shape says of its two side lines, the last pieces of its wire; null for a shape that has none. */
  flanks: WireFlanks | null
}

/** Whether the foot and the upright edges of a shape of that kind are drawn by hand in a drawing (src/freehand/on.ts says so). */
export function wiredByHand(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>, kind: ShapeKind): boolean {
  return byHand(freehandPlan(doc.settings, freehandLoad(doc)), 'edges', kind)
}

/** The text that a ring at the foot of a shape is seeded by: its own, or the foot is the top line again and looks stamped. */
function footOf(id: ID, ring: number): string {
  return `${id}|foot|${ring}`
}

/** One cubic in space (12 numbers from `at`) as straight pieces, added to `out`. */
function cutInSpace(cubics: Float64Array, at: number, out: number[]): void {
  let before = [cubics[at], cubics[at + 1], cubics[at + 2]]
  for (let piece = 1; piece <= FREEHAND.pieces; piece++) {
    const t = piece / FREEHAND.pieces
    const s = 1 - t
    const weights = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
    const here = [0, 1, 2].map((axis) => weights[0] * cubics[at + axis] + weights[1] * cubics[at + 3 + axis] + weights[2] * cubics[at + 6 + axis] + weights[3] * cubics[at + 9 + axis])
    out.push(...before, ...here)
    before = here
  }
}

/**
 * The two side lines of a round ring, added to `pieces`: each is one edge from the foot up to `height`, drawn
 * about a place of nought and moved whole to its home, the place of the sight from the south. Whoever draws
 * the wire moves them from there to where the eye sees the edge.
 */
function flanksByHand(id: ID, ring: readonly Vec2[], height: number, passes: 1 | 2, pieces: number[]): WireFlanks {
  const home = flankPlaces(ring, SIGHT_FROM_SOUTH)
  const first = pieces.length
  home.forEach((place, side) => {
    const edge = freehandEdge(id, FLANK_EDGES[side], { x: 0, y: 0, z: 0 }, { x: 0, y: height, z: 0 }, passes)
    const form: number[] = []
    for (let at = 0; at < edge.length; at += CUBIC_IN_SPACE) cutInSpace(edge, at, form)
    for (let at = 0; at < form.length; at += 3) pieces.push(form[at] + place.x, form[at + 1], form[at + 2] + place.z)
  })
  return { ring, home, each: (pieces.length - first) / 2 }
}

/**
 * The wire by hand of a shape, in the shape's own frame with its foot at a height of nought. `size` is what
 * the outline of the shape is traced by, as for its top line, and `radius` what its style answers for its corners.
 *
 * Nothing where there is no wire to draw: a size that is no size, a shape with no height under its top line,
 * rings that the pen does not draw. The edges of the shape are then the exact ones of its body alone.
 */
export function wireByHand(id: ID, kind: ShapeKind, size: Size3, passes: 1 | 2, radius?: CornerHanded): WireByHand | null {
  const { width, depth } = size
  if (!(width > 0 && depth > 0 && Number.isFinite(width + depth))) return null
  const wire = wireEdges(kind, bodyOutlines(kind, width, depth, radius), outlineHeight(kind, size))
  const pieces: number[] = []
  wire.foot.forEach((ring, r) => {
    for (const stroke of strokesOf(freehandRing(footOf(id, r), ring, passes))) {
      for (let at = 2; at < stroke.length; at += 2) pieces.push(stroke[at - 2], 0, stroke[at - 1], stroke[at], 0, stroke[at + 1])
    }
  })
  wire.uprights.forEach((corner, k) => {
    const edge = freehandEdge(id, k, { x: corner.x, y: 0, z: corner.z }, { x: corner.x, y: wire.height, z: corner.z }, passes)
    for (let at = 0; at < edge.length; at += CUBIC_IN_SPACE) cutInSpace(edge, at, pieces)
  })
  // No kind that wears a wire has two round rings.
  const [round] = wire.round
  const flanks = round ? flanksByHand(id, round, wire.height, passes, pieces) : null
  return pieces.length > 0 ? { pieces, flanks } : null
}
