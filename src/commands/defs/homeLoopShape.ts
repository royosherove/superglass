import { HOME_LOOP_TRIPS, homeLoopBends, homeLoopWide } from '../../model/homeLoop'
import type { HomeLoop } from '../../model/types'
import { addLoopPoint, loopTakesPoint } from '../../scene/handles/loopPoints'
import { loopsStandArched } from '../../scene/homeLoops/arched'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { CommandDef } from '../meta'
import { pickedLoop, whyNotText } from './homeLoop'
import { ADD_POINT_KEYWORDS, ADD_POINT_TITLE, BEND_IN_2D, NO_ROOM_FOR_POINT, PLAIN_ALREADY, PLAIN_KEYWORDS, PLAIN_TITLE } from './homeLoopWords'

/**
 * "Put the loop back to its plain shape": the picked loop gets the shape again that it has by itself, in the 2D
 * view and in the 3D view alike. The way back from a loop that was made thinner or rounder, or whose sides points
 * bend, for the keyboard and for a loop that shows no square to drag.
 *
 * "Add a point to the loop": the picked loop gets one point more on a side, in the 2D view, where the points of a
 * loop are shown. The way to lay a point without the pointer: the point is in hand, the arrow keys move it and
 * Delete takes it off (./homeLoopPointKeys.ts).
 */

export const PLAIN_SHAPE = 'edit.homeLoop.plainShape'

/** Whether this loop was shaped: it says a width of its own, or a point that bends one of its sides. The one question of what the command takes back. */
export function loopIsShaped(loop: HomeLoop): boolean {
  return homeLoopWide(loop) !== undefined || HOME_LOOP_TRIPS.some((trip) => homeLoopBends(loop, trip).length > 0)
}

/** Puts the loop back to its plain shape: its width and the points of its two sides go together, in one undo step, and the loop stays picked. */
export function putLoopPlain(loop: HomeLoop): void {
  useDoc.getState().updateHomeLoop(loop.id, { wide: null, outBends: null, backBends: null })
}

/** Why the picked loop cannot be put back now, as a person reads it; null while it can. Neither the view nor the tool is asked. */
function whyNotPlain(): string | null {
  const why = whyNotText()
  if (why !== null) return why
  const loop = pickedLoop()
  return loop && loopIsShaped(loop) ? null : PLAIN_ALREADY
}

function run(): void {
  const loop = pickedLoop()
  if (loop) putLoopPlain(loop)
}

export const ADD_POINT = 'edit.homeLoop.addPoint'

/** Why no point can be added to the picked loop now, as a person reads it; null while one can. */
function whyNoPoint(): string | null {
  const why = whyNotText()
  if (why !== null) return why
  if (loopsStandArched(useUI.getState().viewMode)) return BEND_IN_2D
  const loop = pickedLoop()
  return loop && loopTakesPoint(loop.id) ? null : NO_ROOM_FOR_POINT
}

function addPoint(): void {
  const loop = pickedLoop()
  if (loop) addLoopPoint(loop.id)
}

/** The commands that shape a picked loop, for the app's list (`commandDefs`). */
export function homeLoopShapeCommands(): CommandDef[] {
  return [
    {
      id: PLAIN_SHAPE,
      title: PLAIN_TITLE,
      group: 'Edit',
      keywords: PLAIN_KEYWORDS,
      enabled: () => whyNotPlain() === null,
      run,
      meta: { unavailable: () => whyNotPlain() ?? undefined },
    },
    {
      id: ADD_POINT,
      title: ADD_POINT_TITLE,
      group: 'Edit',
      keywords: ADD_POINT_KEYWORDS,
      enabled: () => whyNoPoint() === null,
      run: addPoint,
      meta: { unavailable: () => whyNoPoint() ?? undefined },
    },
  ]
}
