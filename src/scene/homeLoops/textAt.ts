import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ID } from '../../model/types'
import type { HitPlate } from '../edges/EdgeHit'
import { hitPlate } from '../edges/hitTest'
import type { PickPlate } from '../edges/hitTest'
import type { Ray3 } from '../interaction/pick'
import type { HomeLoopFound } from './homeLoopAt'

/**
 * The text of a loop under the pointer. The text of a trip does not always lie on the line of its trip: on a
 * short loop it stands across the line, and in the 3D view over its place (labelPlace.ts). So the drawn text is
 * itself a place of its trip: a press on its plate is a press on its loop, wherever the plate stands.
 */

/** A text of a loop as the stage draws it: its loop, its trip and its plate where it stands. */
export interface HomeLoopTextDrawn {
  id: ID
  trip: HomeLoopTrip
  plate: HitPlate
}

/**
 * The drawn text of a loop through whose plate the pointer's line of sight passes, or null. It answers as the
 * line of a loop does (`homeLoopAt`): the loop, the trip that the text is of and, as the piece under the pointer,
 * the place where the sight meets the plate, a piece of no length. `asSeen` says how a plate is seen: lying flat
 * with north up, or facing the camera. A text of a loop that `reacts` says no to is passed by. Of two plates
 * under the pointer the one nearer to the eye answers.
 */
export function homeLoopTextAt(texts: Iterable<HomeLoopTextDrawn>, ray: Ray3, asSeen: (plate: HitPlate) => PickPlate, reacts: (id: ID) => boolean): HomeLoopFound | null {
  let best: { text: HomeLoopTextDrawn; distance: number; point: HomeLoopFound['piece'][0] } | null = null
  for (const text of texts) {
    const hit = hitPlate(ray, asSeen(text.plate))
    if (!hit || (best && hit.distance >= best.distance) || !reacts(text.id)) continue
    best = { text, ...hit }
  }
  return best && { id: best.text.id, piece: [best.point, best.point], trip: best.text.trip }
}
