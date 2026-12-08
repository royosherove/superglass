import type { ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { shownNameBox } from '../../scene/breakpoints/nameOf'
import { textBoxesOf } from '../../scene/factory/stageText'

/**
 * Where the readable name of `shape` may stand on the stage at this moment, in pixels of the stage: its name
 * as the stage shows it at rest, and the names in hand (the selected shape's, the one under the pointer). The
 * hover of a stop says that name in its head, and is drawn over it rather than say fewer rows
 * (./WatchHover.tsx). The names in hand are among them because the stage's book says
 * of no box whose it is, and as the pointer comes to the stop's sign the shape's name is on its way to a new
 * place: its plate is not yet where the book has it, and no reader of one shape's name finds it. A name in
 * hand that is not this shape's is a passing thing (lit by the pointer on its road) and goes home a moment later.
 */
export function ownNamesOnStage(shape: ID): { x: number; y: number; width: number; height: number }[] {
  const scene = bridge.root?.scene
  const shown = scene ? shownNameBox(scene, shape) : null
  return [...textBoxesOf('hand'), ...(shown ? [shown] : [])]
}
