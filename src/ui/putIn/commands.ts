import { currentDoc } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { whyNot } from '../../model/putIn'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { BESIDE } from '../suggest/place'
import { shapeOnScreen } from '../whatIs/onStage'
import { openPutInMenu } from './store'
import type { PutInMenuAt } from './store'
import { HINT, KEYWORDS, TITLE } from './words'

/**
 * The one command of "Put in…": it opens, beside what is selected, the menu of the surrounding kinds that fit
 * it (./PutInMenu.tsx). Every door runs it: the key, the Insert menu, the bar over a selection, the right click on a shape.
 *
 * IN BASIC THE COMMAND DOES NOT EXIST: Basic stays what it is, to the count of its list of commands.
 */

export const PUT_IN = 'shape.putIn'
const IDS = [PUT_IN]

const selectedShapes = (): ID[] => useUI.getState().selection.nodeIds

/** Why the command cannot run now, as an instruction; undefined while it can. */
function unavailable(): string | undefined {
  return whyNot(currentDoc(), selectedShapes()) ?? undefined
}

/**
 * Where the menu opens: beside the upper right-hand corner of what is selected, so that the shapes are seen
 * beside its rows; in the window's upper middle where the stage shows none of them.
 */
function besideSelection(): PutInMenuAt {
  const boxes = selectedShapes().flatMap((id) => shapeOnScreen(id) ?? [])
  if (boxes.length === 0) return { x: window.innerWidth / 2, y: window.innerHeight / 3 }
  return { x: Math.max(...boxes.map((box) => box.left + box.width)) + BESIDE, y: Math.min(...boxes.map((box) => box.top)) }
}

function defs(): CommandDef[] {
  return [
    {
      id: PUT_IN,
      title: TITLE,
      group: 'Insert',
      keywords: KEYWORDS,
      // Not heard while a name is typed: a key that types (Option+I is "ˆ" on a Mac) is the field's, by the app's rule for every key.
      keys: ['Alt+I'],
      enabled: () => unavailable() === undefined,
      run: () => openPutInMenu(besideSelection()),
      meta: { hint: HINT, unavailable },
    },
  ]
}

/** Brings the registry in line with the interface: the command comes with AI factory and goes with Basic. */
function followInterface(): void {
  const there = getCommand(PUT_IN) !== undefined
  if (inFactory() && !there) registerCommands(splitDefs(defs()))
  else if (!inFactory() && there) {
    unregisterCommands(IDS)
    forgetCommandMeta(IDS)
  }
}

let following = false

/**
 * The command for the app's list (`commandDefs`): there in AI factory, not in Basic. From the first time the
 * list is built it follows the interface whenever that changes.
 */
export function putInCommands(): CommandDef[] {
  if (!following) {
    following = true
    useUI.subscribe((now, before) => {
      if (now.appMode !== before.appMode) followInterface()
    })
  }
  return inFactory() ? defs() : []
}
