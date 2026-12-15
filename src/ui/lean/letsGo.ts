import { keyHint, toast } from '../../commands/context'
import { getCommand, shortcutLabel } from '../../commands/registry'
import { AGENTS_LAYERS_AGAIN, backTo, closedPanel, EVERY_LAYER_AGAIN, LAYERS_ABOVE_AGAIN, outOf } from '../../factory/words/leanLines'
import type { ArchDocument } from '../../model/types'
import { hiddenByPersonNamed } from '../../remote/viewReach'
import { dockOnScreen } from '../../scene/stageRoom/fixedOnPage'
import { leanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { agentIsWorking } from '../agent/actions'
import { layEscDoor, placeNow } from '../chrome/leanPlace'
import type { ClosedByEsc, LetGo } from '../chrome/leanPlace'
import { lineSpeaks } from '../chrome/leanStands'
import { staysHiddenSays } from '../chrome/statusText'
import { sheetPage, sidePanelOnScreen, toggleSidePanel } from '../sidePanel/away'
import type { SheetPage } from '../sidePanel/away'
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
 * its command: its row of "More" is the one other road to it; of the pages Layers and Properties their key too,
 * which is otherwise learnt two presses deep, in "More". The classic UI's own two sentences (adding to the selection; "show only")
 * are the command's, as they always were; a selection, a drag and a shape in the hand say nothing.
 *
 * THE LAYERS THAT STAND AGAIN are said as every layer only where every layer does: Escape leaves a layer that the
 * person hid in this window themselves, and where one stays the sentence says what came back, which layer
 * stays and the way back (`layersAgain`).
 */

/** The Select tool's command: every tool goes back to it, and the sentence names it by its own title. */
const SELECT_TOOL = 'tool.select'
/** The command that opens a page at the right again, for the two pages that have a key of their own. */
const PAGE_COMMAND: Partial<Record<SheetPage, string>> = { layers: 'view.panel.layers', properties: 'view.panel.inspector' }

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
    say(closedPanel(panelName(place), shortcutLabel(PANEL_UNDER)))
    return 'panel'
  }
  const page = sheetPage(ui)
  if (page === null || !sidePanelOnScreen() || (page === 'agent' && agentIsWorking())) return null
  toggleSidePanel()
  const opens = PAGE_COMMAND[page]
  say(closedPanel(pageName(page, place), opens && shortcutLabel(opens)))
  return 'page'
}

/** The command that brings back a layer that the person hid themselves: the sentence names it with its key. */
const SHOW_EVERYTHING = 'view.showAll'

/**
 * What is said of the layers that stand again, after the layers an agent set aside came back ('aside') or a
 * pinned cut was let go ('cut'): that every layer shows, or, where layers that the person hid in this window
 * stay hidden, what came back and then which layers stay, with the way back. Read after the press, from what
 * is hidden then.
 */
function layersAgain(what: 'aside' | 'cut'): string {
  const stay = hiddenByPersonNamed()
  if (stay.length === 0) return EVERY_LAYER_AGAIN
  const back = what === 'aside' ? AGENTS_LAYERS_AGAIN : LAYERS_ABOVE_AGAIN
  return `${back} ${staysHiddenSays(stay.map((name) => ({ name })), keyHint(SHOW_EVERYTHING))}`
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
  return what === 'aside' || what === 'cut' ? layersAgain(what) : undefined
}

/** Started once, as the folder's file loads: Escape's door is laid for the page's life. */
export function startLetsGo(): void {
  layEscDoor({ closeNext, letGo: (what, before) => say(drawingSays(what, before)) })
}
