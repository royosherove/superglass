import type { Object3D } from 'three'
import { bridge } from '../scene/bridge'
import { namesStillArriving } from '../scene/names'
import { wordsComingSince } from '../scene/nodes/wordsComing'
import { inTheMaking } from './capture'

/** What a stage is asked by: its scene, and how many drawings it has been asked for and has not made yet. */
export interface StageAsked {
  scene: Object3D
  internal: { frames: number }
}

/**
 * True once nothing of a stage is still arriving: no drawing is owed, no text that would be drawn is being laid
 * out, no words wait for their font's file (however long they have waited: whoever asks sets the bound), and no
 * readable name is on its way. Until then a picture can lack a layer's name tab, or have a name where the next
 * picture of the same drawing has not. A capture's own patience with text (`textBeingLaidOut`) ends after 0.6 s
 * for a person who waits; this is asked by whoever can wait longer. Pure.
 */
export function hasArrived(stage: StageAsked | null, namesArriving: boolean): boolean {
  if (!stage || stage.internal.frames > 0 || namesArriving) return false
  let arriving = false
  stage.scene.traverseVisible((object) => {
    if (inTheMaking(object) || wordsComingSince(object) !== null) arriving = true
  })
  return !arriving
}

/** Whether the stage of this page has arrived (`hasArrived`). The page of a server is asked it before its picture is taken, in place of a time by the clock. */
export function stageHasArrived(): boolean {
  return hasArrived(bridge.root, namesStillArriving())
}
