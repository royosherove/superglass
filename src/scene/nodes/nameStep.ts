import type { ID } from '../../model/types'

/**
 * Where the name under a lit shape lies ("Spotlight", docs/design/ai-factory-spec.md 2.8). While someone presents,
 * the name that lies under a lit shape steps south, out of the way of the ring the shape wears (`ClearOfLitRing`
 * of NodeLabel.tsx, the one writer). How far it lies from where it rests is kept here, shape by shape, in the
 * drawing's units along the shape's own south. What hangs under that name (the line of the shape's numbers,
 * `StationBadges.tsx`) asks here as the frame is drawn, and hangs under the name where it is.
 */
const stepped = new Map<ID, number>()

/** The name under this shape lies `step` units south of where it rests; 0: it rests there, or is taken down. */
export function setNameStep(id: ID, step: number): void {
  if (step > 0) stepped.set(id, step)
  else stepped.delete(id)
}

/** How many units south of where it rests the name under this shape lies: 0 for a name that rests, and where no name lies under the shape. */
export function nameStep(id: ID): number {
  return stepped.get(id) ?? 0
}
