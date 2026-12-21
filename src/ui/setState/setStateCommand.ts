import type { CommandDef } from '../../commands/meta'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { besideShapes } from '../whatIs/onStage'
import { openStateMenu } from './stateMenuStore'
import { SET_STATE, SET_STATE_HINT } from './stateMenuWords'

/**
 * "Set state…" opens, beside the selected shapes, the menu of the states (./SetStateMenu.tsx): the ready ones,
 * those that the drawing uses and a field for a word of one's own. In both interfaces, with no key of its own:
 * it is found in the list of commands. It writes what the row "State" of the properties panel writes, so a
 * connector in the selection is left alone. A script, the command line and an agent set a state by the operation
 * `updateShape`.
 */

export const SET_STATE_ID = 'shape.setState'

const selectedShapes = (): ID[] => useUI.getState().selection.nodeIds

export function setStateCommands(): CommandDef[] {
  return [
    {
      id: SET_STATE_ID,
      title: SET_STATE,
      group: 'Style',
      enabled: () => selectedShapes().length > 0,
      run: () => openStateMenu(besideShapes(selectedShapes())),
      meta: { hint: SET_STATE_HINT },
    },
  ]
}
