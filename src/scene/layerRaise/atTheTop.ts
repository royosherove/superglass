import { listCannotStand } from '../../commands/defs/layerHide'
import { layerIndex } from '../../model/layers'
import type { ArchDocument, ID } from '../../model/types'
import { layersOnStage } from '../../remote/viewReach'
import { stageOrigin } from '../interaction/stage'

/**
 * The top of the stage for a drag of a layer's name (drag.ts): a name that is let go there hides its layer in
 * this window with the layers above it, as "Hide layer here" hides. One question says whether the pointer is at
 * the top, for the card at the hand and for the letting go alike, and one answer says which layers go.
 */

/** How far under the top edge of the stage the pointer may be, in px. Over that edge it is at the top too. */
export const TOP_BAND = 40
/** How far up the page the pointer must have gone from the press, in px: a short raise of a name that was pressed near the top hides nothing. */
export const TRAVEL_UP = 80

/**
 * Whether a drag of a name is at the top: the pointer is in the band under the top edge of the stage, or over
 * that edge, and has gone up far enough from where the name was pressed. Both are heights on the page, in
 * client px. Never where the list "Layers hidden here" cannot stand: nothing there would show the way back.
 */
export function atTheTop(pointerY: number, pressedY: number): boolean {
  return pointerY - stageOrigin().top <= TOP_BAND && pressedY - pointerY >= TRAVEL_UP && listCannotStand() === undefined
}

/**
 * The layers that go when the name of that layer is let go at the top, bottom to top: the layer itself and every
 * layer above it that is on the stage. Those ride up with it and would come down through its place; a layer
 * above that is off the stage already stays as it is.
 */
export function goesToTheTop(doc: ArchDocument, layerId: ID): ID[] {
  const from = layerIndex(doc, layerId)
  const above = layersOnStage(doc).filter((layer) => layerIndex(doc, layer.id) > from)
  return [layerId, ...above.map((layer) => layer.id)]
}
