import type { ID, NodeItem, Vec2 } from '../model/types'
import { layerPointAt, previewNode } from '../scene/interaction/create'
import type { Mods } from '../scene/interaction/pointer'
import { landingSpot } from '../scene/overlay/landing'
import type { PlacingSpec } from '../store/uiStore'
import { wouldPile } from './context'
import { inFactory } from './interface'

/**
 * Where a shape that is clicked onto the stage lands in the AI factory interface, for a person
 * to move fast: the clicked point, to the unit, unless that point lies inside another shape
 * (`wouldPile`: a point on a shape's edge is not inside it); then the nearest free place to the point, clear of
 * every shape there and of the names under them. A click with a shape in hand used to land it exactly on the
 * shape under the pointer, and the two shared a place.
 * The Enter key asks the same of the spot under a pointer that rests over the stage (`dropArmedShape` of
 * ./place.ts): the status bar offers the click and the key in one sentence, and the ghost is true for both.
 * That place can be out of sight (beside a shape that stands at the stage's edge): the drop then ends with the
 * shape brought into view, by the click (scene/interaction/gestures/place.ts) as by the key (`finish` of
 * ./place.ts), through the commands' one door, `revealNodes`.
 *
 * A zone is a region shapes are put into: a click on a zone stays a drop on the zone, and a zone that is
 * clicked onto the stage lands where it is clicked, in another zone too. Basic is as it always was.
 *
 * No finder of its own: whether the point is taken is `wouldPile` (./context.ts), and the nearest free place is
 * `landingSpot` (scene/overlay/landing.ts), which finds it for a picture dropped onto the stage as well.
 *
 * @param like the shape as it will land
 */
export function roomNear(layerId: ID, at: Vec2, like: NodeItem): Vec2 {
  if (!inFactory() || like.kind === 'zone' || !wouldPile(layerId, at)) return at
  // `landingSpot` measures the shape it makes of what it is handed: the same shape again, with its name.
  const { kind, art, artSvg, label, size, style } = like
  return landingSpot({ kind, art, artSvg, label, size, style, layerId }, at)
}

/**
 * Where the shape in hand lands for a pointer at this place of the window: the point of the layer under it
 * (snapped as the stage snaps), or the room beside the shape it is on (`roomNear`). Null where the pointer
 * misses the layer. The ONE answer for the ghost that follows the pointer (scene/interaction/controller.ts) and
 * for the click that drops the shape (scene/interaction/gestures/place.ts): the ghost stands where the click
 * will land it.
 */
export function landingAt(spec: PlacingSpec, layerId: ID, clientX: number, clientY: number, mods: Mods): Vec2 | null {
  const at = layerPointAt(clientX, clientY, layerId, mods)
  return at && roomNear(layerId, at, previewNode(spec))
}
