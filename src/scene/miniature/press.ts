import type { ThreeEvent } from '@react-three/fiber'
import { Mesh } from 'three'
import type { Intersection, Raycaster } from 'three'
import type { ID } from '../../model/types'
import { goInsideByPress } from '../../ui/linked/goInside'
import { interaction } from '../interaction'
import { stageIsAReaders } from '../readersStage'
import { NO_RAY_MS, PRESS_FROM } from './measures'

/**
 * The ray test of the unseen box that takes the press for a small model: the box as it stands, answering from
 * `PRESS_FROM`. Nothing until `NO_RAY_MS` after the model began to come (`cameAt`, on the clock of
 * `performance.now()`): a press that was on its way to what is behind lands there. Nothing either while the
 * model has no place in the frame, and nothing once it has begun to go or while it glides to another side of
 * its shape (`goes`): what it passes over stays the thing under the pointer.
 */
export function rayTaker(cameAt: number, goes: () => boolean): Mesh['raycast'] {
  return function (this: Mesh, raycaster: Raycaster, hits: Intersection[]): void {
    if (!this.parent?.visible || goes() || performance.now() - cameAt < NO_RAY_MS) return
    const from = hits.length
    Mesh.prototype.raycast.call(this, raycaster, hits)
    if (hits.length === from) return
    hits.length = from + 1
    hits[from].distance = PRESS_FROM
  }
}

/** What the unseen box of a small model does with the pointer. */
export interface ModelPress {
  handlers: {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => void
    onClick: (e: ThreeEvent<MouseEvent>) => void
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => void
    onPointerMove: (e: ThreeEvent<PointerEvent>) => void
    onPointerOut: () => void
  }
  /** Whether this press went down on the model and was taken for it. */
  owns: (press: Event) => boolean
  /** The model goes: what it said of the pointer is taken back. */
  letGo: () => void
}

/**
 * The pointer on the small model over a shape. A click goes inside the shape by the door of the mark in its
 * corner, and makes no diagram; on the stage of a reader it opens nothing. While the model is the first thing under the pointer its shape is the one
 * pointed at and nothing behind the model is; `says` hears when that begins and ends.
 */
export function createModelPress(nodeId: ID, says: (onModel: boolean) => void): ModelPress {
  let on = false
  let own: Event | null = null
  const leave = () => {
    if (!on) return
    on = false
    says(false)
    interaction.nodePointerLeave(nodeId)
  }
  return {
    handlers: {
      onPointerDown(e) {
        // A press the stage does not hand over (the Hand tool, a busy stage) goes on to what is behind.
        // On the stage of a reader the click opens nothing: the way in there is the mark in the shape's corner.
        if (interaction.takePress(e, () => void (stageIsAReaders() || goInsideByPress(nodeId, { create: false })))) own = e.nativeEvent
      },
      onClick: (e) => e.stopPropagation(),
      onDoubleClick: (e) => e.stopPropagation(),
      onPointerMove(e) {
        // A handle or a connection dot in front takes the press: the pointer is on that, not on the model.
        if (e.intersections[0]?.object !== e.object) return leave()
        e.stopPropagation()
        if (!on) says(true)
        on = true
        interaction.nodePointerEnter(nodeId)
      },
      onPointerOut: leave,
    },
    owns: (press) => press === own,
    letGo: leave,
  }
}
