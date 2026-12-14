import { AXIS_BLIND_COSINE } from '../handles/metrics'
import { sightSine } from '../interaction/pointer'
import { stageElement } from '../interaction/stage'

/**
 * The camera looks down the stack, so no travel on the screen can mean a height. ONE answer for the whole
 * window, the sight line through the middle of the stage: a pointer near the edge of a view from above looks
 * along a slanted line of its own, and must not find a height there that the middle has not. A shape that is
 * carried to another layer and a layer that is dragged by its name both ask here.
 */
export function looksDownTheStack(): boolean {
  const box = stageElement()?.getBoundingClientRect()
  const sine = box ? sightSine(box.left + box.width / 2, box.top + box.height / 2) : null
  return sine === null || sine > AXIS_BLIND_COSINE
}
