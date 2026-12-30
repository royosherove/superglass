import type { Object3D } from 'three'
import { bridge, invalidate } from '../scene/bridge'
import { endNamesOpening, holdNamesOpening, namesStillArriving } from '../scene/names'
import { picturesOnTheirWay } from '../scene/nodes/imageTextures'
import { wordsComingSince } from '../scene/nodes/wordsComing'
import { inTheMaking } from './capture'

/** What a stage is asked by: its scene, and how many drawings it has been asked for and has not made yet. */
export interface StageAsked {
  scene: Object3D
  internal: { frames: number }
}

/**
 * True once nothing of a stage is still arriving: no drawing is owed, no text that would be drawn is being laid
 * out, no words wait for their font's file and no shape for its picture (however long they have waited: whoever
 * asks sets the bound), and no readable name is on its way. Until then a picture can lack a layer's name tab, or have a name where the next
 * picture of the same drawing has not. A capture's own patience with text (`textBeingLaidOut`) ends after 0.6 s
 * for a person who waits; this is asked by whoever can wait longer. Pure.
 */
export function hasArrived(stage: StageAsked | null, namesArriving: boolean): boolean {
  if (!stage || stage.internal.frames > 0 || namesArriving || picturesOnTheirWay(stage.scene)) return false
  let arriving = false
  stage.scene.traverseVisible((object) => {
    if (inTheMaking(object) || wordsComingSince(object) !== null) arriving = true
  })
  return !arriving
}

/** Whether the stage of this page has arrived (`hasArrived`). */
export function stageHasArrived(): boolean {
  return hasArrived(bridge.root, namesStillArriving())
}

/** How many looks in a row found nothing on its way but the names. */
let onlyNames = 0

/**
 * Whether the stage of this page has arrived, asked again and again by a page that is there for one picture: the
 * page of a server, in place of a time by the clock. While anything else is on its way the opening of the
 * readable names is held; once two looks in a row find nothing but them it is ended, and the drawing that it ends
 * with is asked for.
 */
export function bringStageToRest(): boolean {
  if (!hasArrived(bridge.root, false)) {
    onlyNames = 0
    holdNamesOpening()
    return false
  }
  onlyNames += 1
  if (!namesStillArriving()) return true
  if (onlyNames >= 2) {
    endNamesOpening()
    invalidate()
  }
  return false
}
