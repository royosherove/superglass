import { isInsideSubDiagram } from '../../model/diagrams'
import { opensTurning, startViewOf, turnStartView } from '../../model/startView'
import { useDoc } from '../../store/docStore'
import { poseViewMode } from '../../ui/inspector/views'
import { currentDoc, toast, untoast } from '../context'
import type { CommandDef } from '../meta'
import { getCommand } from '../registry'
import { flatStartView, NO_TURN_INSIDE, noStartView, SLOW_TURN_COMMAND, SLOW_TURN_TITLE, TURN_SWITCHED } from './slowTurnWords'

/**
 * "Open with a slow turn": ONE switch on the start view of the drawing (`SavedView.slowTurn`, model/startView.ts).
 * Switched on, the drawing turns once round its start view each time it is opened; the command itself starts no
 * turn. Only a 3D start view of the drawing itself turns (ui/canvas/turnsOnce.ts), so the row is greyed inside a
 * shape, without a start view and on a flat one, and says which. It is a row of the list of commands with a
 * tick: it has no key and no button of its own.
 */

/** The command that makes a start view, by its id: a greyed row names it by the title it has. */
export const SETS_START_VIEW = 'view.startView'

/** Why the switch cannot be turned now, in one sentence; nothing where it can. */
function whyNot(): string | undefined {
  const drawing = currentDoc()
  if (isInsideSubDiagram(drawing)) return NO_TURN_INSIDE
  const start = startViewOf(drawing.views)
  const setsOne = getCommand(SETS_START_VIEW)?.title ?? ''
  if (!start) return noStartView(setsOne)
  if (poseViewMode(start.pose) !== '3d') return flatStartView(setsOne)
  return undefined
}

/** Lays the word on the start view or takes it off, in one step of Undo, and says how the drawing opens from now on. */
function switchSlowTurn(): void {
  const on = !opensTurning(currentDoc().views)
  useDoc.getState().apply((drawing) => void turnStartView(drawing.views, on))
  untoast(on ? TURN_SWITCHED.off : TURN_SWITCHED.on)
  toast(on ? TURN_SWITCHED.on : TURN_SWITCHED.off, 'success')
}

export function slowTurnCommands(): CommandDef[] {
  return [
    {
      id: SLOW_TURN_COMMAND,
      title: SLOW_TURN_TITLE,
      group: 'View',
      keywords: 'orbit spin rotate revolve camera intro entrance animate animation motion checkbox',
      run: switchSlowTurn,
      enabled: () => whyNot() === undefined,
      checked: () => opensTurning(currentDoc().views),
      meta: {
        // No word of “start view” or “turn round” here: those words lead to other commands in the list (palette/firstRows.ts).
        hint: 'The camera circles the drawing once each time it is opened',
        unavailable: whyNot,
      },
    },
  ]
}
