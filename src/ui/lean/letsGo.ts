import { toast } from '../../commands/context'
import { formatChord, getCommand, liveChord } from '../../commands/registry'
import { backTo, closedIt, closedPanel, EVERY_LAYER_AGAIN, outOf } from '../../factory/words/leanLines'
import type { ArchDocument } from '../../model/types'
import { dockOnScreen } from '../../scene/stageRoom/fixedOnPage'
import { leanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { agentIsWorking } from '../agent/actions'
import { layEscDoor, placeNow } from '../chrome/leanPlace'
import type { ClosedByEsc, LetGo } from '../chrome/leanPlace'
import { lineSpeaks } from '../chrome/leanStands'
import { sheetPage, sidePanelOnScreen, toggleSidePanel } from '../sidePanel/away'
import { pageName, PANEL_UNDER, panelName } from './moreRows'
import { openShapeName } from './openDiagram'

/*
 * WHAT ESCAPE LETS GO IN THE SIMPLE UI (UI-v2) AFTER THE DRAWING'S OWN, AND WHAT IT SAYS. The command keeps its
 * classic order to the letter (src/commands/defs/tools.ts). Where the drawing has nothing left to let go it asks
 * the door this file lays (../chrome/leanPlace.ts), and one press closes ONE thing: the panel under the drawing
 * where it is on the screen; else the page at the right where a person sees it, never a chat whose agent is at
 * work. With the interface hidden neither is on the screen and neither is closed. A page that stood under the
 * chat is laid again as the turn ends by who keeps the places (./placesKeep.ts): the next press closes it.
 *
 * EACH PRESS SAYS WHAT IT LET GO where the place line speaks, and there alone, by the commands' own `toast`:
 * five forms of this folder's words; of a panel under the drawing also the key that opens it again, read from
 * its command: its row of "More" is the one other road to it. The classic UI's own two sentences (adding to the selection; "show only")
 * are the command's, as they always were; a selection, a drag and a shape in the hand say nothing.
 */

/** The Select tool's command: every tool goes back to it, and the sentence names it by its own title. */
const SELECT_TOOL = 'tool.select'

function say(sentence: string | undefined): void {
  if (sentence !== undefined && lineSpeaks()) toast(sentence)
}

/** Closes the one thing of the simple UI's that Escape lets go next, says so, and answers what it was. */
function closeNext(): ClosedByEsc | null {
  if (!leanInUse()) return null
  const ui = useUI.getState()
  const place = placeNow()
  if (dockOnScreen(ui)) {
    ui.setDock({ open: false })
    const key = liveChord(PANEL_UNDER)
    say(closedPanel(panelName(place), key && formatChord(key)))
    return 'panel'
  }
  const page = sheetPage(ui)
  if (page === null || !sidePanelOnScreen() || (page === 'agent' && agentIsWorking())) return null
  toggleSidePanel()
  say(closedIt(pageName(page, place)))
  return 'page'
}

/** What a rung of the drawing's own says in the simple UI: nothing where the command says its own sentence, or the rung is a silent one. */
function drawingSays(what: LetGo, before: ArchDocument): string | undefined {
  if (what === 'tool') {
    const select = getCommand(SELECT_TOOL)
    return select && backTo(select.title)
  }
  if (what === 'out') {
    const shape = openShapeName(before)
    return shape === undefined ? undefined : outOf(shape)
  }
  return what === 'aside' || what === 'cut' ? EVERY_LAYER_AGAIN : undefined
}

/** Started once, as the folder's file loads: Escape's door is laid for the page's life. */
export function startLetsGo(): void {
  layEscDoor({ closeNext, letGo: (what, before) => say(drawingSays(what, before)) })
}
