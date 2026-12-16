import { useHandleState } from '../../scene/handles/handleStore'
import { moveLoopPointInHand, removeLoopPointInHand } from '../../scene/handles/loopPoints'
import { currentDoc } from '../context'
import type { CommandDef } from '../meta'
import { directionVector } from '../screenAxes'
import type { ScreenDirection } from '../screenAxes'
import { BIG_NUDGE, DIRECTIONS, nudgeStep } from './edit'
import { CLICK_POINT_FIRST, POINT_IN_HAND_HINT, POINT_REMOVE_TITLE, pointMoveTitle } from './homeLoopWords'

/**
 * The keys of the point of a picked loop in hand (src/scene/handles/loopPoints.ts): Delete and Backspace take that
 * point off, and not the loop; the arrow keys move it the way they point on the screen, one step of a nudge, with
 * Shift five. Each can run only while a point is in hand, so the keys do what they did otherwise.
 */

const pointInHand = (): boolean => useHandleState.getState().loopPointInHand !== null

function move(direction: ScreenDirection, factor: number): void {
  const axis = directionVector(direction)
  const step = nudgeStep(currentDoc()) * factor
  moveLoopPointInHand({ x: axis.x * step, z: axis.z * step })
}

const moveCommand = (direction: ScreenDirection, key: string, big: boolean): CommandDef => ({
  id: `edit.homeLoop.point.${big ? 'nudgeBig' : 'nudge'}.${direction}`,
  title: pointMoveTitle(direction, big),
  group: 'Edit',
  keys: [big ? `Shift+${key}` : key],
  hidden: true,
  repeat: true,
  run: () => move(direction, big ? BIG_NUDGE : 1),
  enabled: pointInHand,
  meta: { unavailable: CLICK_POINT_FIRST },
})

/** Heard before the edit commands: while a point of a loop is in hand the keys are its own, and not the selection's. */
export function homeLoopPointKeyCommands(): CommandDef[] {
  return [
    {
      id: 'edit.homeLoop.point.remove',
      title: POINT_REMOVE_TITLE,
      group: 'Edit',
      keys: ['Backspace', 'Delete'],
      hidden: true,
      run: () => {
        removeLoopPointInHand()
      },
      enabled: pointInHand,
      meta: { hint: POINT_IN_HAND_HINT, unavailable: CLICK_POINT_FIRST },
    },
    ...DIRECTIONS.map(({ id, key }) => moveCommand(id, key, false)),
    ...DIRECTIONS.map(({ id, key }) => moveCommand(id, key, true)),
  ]
}
