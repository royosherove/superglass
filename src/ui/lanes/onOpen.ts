import { currentDoc, toast } from '../../commands/context'
import { FIND_A_COMMAND } from '../../commands/defs/findACommandId'
import { shortcutLabel } from '../../commands/registry'
import { stageScope } from '../../factory/runStore'
import { standsInLanes } from '../../lanes/words'
import { useUI } from '../../store/uiStore'
import { laidHere } from './memory'

/**
 * As a drawing opens in the lanes a press of this browser left it in (after a reload, the next morning, its tab
 * come to the front): ONE passing message says so, with the way back. A view's lens is not kept with the
 * drawing, so after a reload no title is on the stage to say it; where the titles do say it (the lens is Teams)
 * nothing is added. Not in Basic, and not before a room.
 */
export function sayLanesOnOpen(): void {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.presenting || ui.lens[ui.factoryView] === 'teams') return
  if (laidHere(currentDoc(), stageScope()) !== null) toast(standsInLanes(shortcutLabel(FIND_A_COMMAND) ?? ''))
}
