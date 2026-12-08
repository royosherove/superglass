import type { Vec3 } from '../../model/types'
import type { RimArrow, SeenLine, StagePoint } from './rimLayout'

/**
 * Where a rim arrow's line on to its shape answers the pointer and the press, as entries of the part `tie`
 * (`rimLayout.ts`, `rimHit.ts`: in front of every shape and connector, behind the handles of a selection).
 *
 * That line is the connector itself, drawn fading from its shape toward its plate
 * (`../edges/leavesInside.ts`): it answers along what is drawn of it, from a little way off its shape to where
 * it has faded out, and nowhere between there and the plate, where nothing is drawn. The little way at its shape
 * is laid too, as entries that are `kept`: seen, so that no neighbour answers there, and answering nothing.
 * Where the connector cannot be drawn it is the rim's own straight line from its arrow's inner end to the shape.
 */

/**
 * How much of a fading connector, at its own shape, takes no press: this many pixels of the stage along it,
 * as it is seen in the frame. The line arrives AT the shape and answers in front of every shape for some
 * pixels round it: without this a press on the shape's edge beside the line would leave the diagram, and a
 * drag begun there would not move the shape.
 */
export const SHAPE_KEEPS = 6

/** Where `cut` pixels have been walked along `points`: the place, and which point comes next; null on a line no longer than that. */
function walked(points: readonly StagePoint[], cut: number): { place: StagePoint; next: number } | null {
  let left = cut
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]
    const to = points[i]
    const long = Math.hypot(to.x - from.x, to.y - from.y)
    if (long > left) return { place: { x: from.x + ((to.x - from.x) * left) / long, y: from.y + ((to.y - from.y) * left) / long }, next: i }
    left -= long
  }
  return null
}

/**
 * `points` (a line on the stage, from its shape's end) with its first `cut` pixels taken off: it begins at the
 * point that far along it, and nothing is left of a line no longer than that. Its far end is untouched.
 */
export function pastItsShape(points: readonly StagePoint[], cut: number): StagePoint[] {
  const cutAt = walked(points, cut)
  return cutAt ? [cutAt.place, ...points.slice(cutAt.next)] : []
}

/** The first `cut` pixels of `points`, from its shape's end: what `pastItsShape` takes off. A line no longer than that, whole. */
export function atItsShape(points: readonly StagePoint[], cut: number): StagePoint[] {
  const cutAt = walked(points, cut)
  return cutAt ? [...points.slice(0, cutAt.next), cutAt.place] : [...points]
}

export function tieEntries(
  arrow: Pick<RimArrow, 'key' | 'inner' | 'tie'>,
  /** What is drawn of the fading connector, from its shape, in the diagram's units (`leavingReach`); absent where the rim draws its own line. */
  reach: readonly Vec3[] | undefined,
  /** The height the rim arrow lies at: its own line's height. A fading connector lies at its shape's. */
  y: number,
  onStage: (point: Vec3) => StagePoint,
  words: string,
): SeenLine[] {
  // Every entry runs FROM ITS SHAPE and says how far along the line it begins: of two lines as near the
  // pointer, the one that has come the shortest way answers (`lineUnder`).
  const between = (a: StagePoint, b: StagePoint, along: number): SeenLine => ({ key: arrow.key, part: 'tie', ax: a.x, ay: a.y, bx: b.x, by: b.y, along, words })
  /** One entry for each two points that follow each other, the first of them `from` pixels along the line. */
  const stretches = (points: readonly StagePoint[], from: number): SeenLine[] => {
    let along = from
    return points.slice(1).map((point, i) => {
      const entry = between(points[i], point, along)
      along += Math.hypot(point.x - points[i].x, point.y - points[i].y)
      return entry
    })
  }
  if (reach) {
    const drawn = reach.map(onStage)
    const kept = stretches(atItsShape(drawn, SHAPE_KEEPS), 0).map((entry): SeenLine => ({ ...entry, kept: true }))
    return [...kept, ...stretches(pastItsShape(drawn, SHAPE_KEEPS), SHAPE_KEEPS)]
  }
  if (!arrow.tie) return []
  return [between(onStage({ x: arrow.tie.x, y, z: arrow.tie.z }), onStage({ x: arrow.inner.x, y, z: arrow.inner.z }), 0)]
}
