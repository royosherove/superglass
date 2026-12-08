import { currentDoc, onlySelectedNode } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { offersFor } from '../../model/goesWith'
import type { NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { shapeOnScreen } from '../whatIs/onStage'
import { BESIDE } from './place'
import { openOffersMenu } from './store'
import { HINT, KEYWORDS, nothingGoesWith, SELECT_ONE, TITLE } from './words'

/**
 * The one command of the offers beside a new shape: "Add what goes with this shape…" opens every row of what the
 * shape in hand usually goes with as a menu at the shape. It is the way for a shape of a drawing that was
 * opened, which is offered nothing by itself, and the way by keys for every shape.
 *
 * IN BASIC THE COMMAND DOES NOT EXIST: Basic stays what it is, to the count of its list of commands.
 */

export const SUGGEST_OPEN = 'suggest.open'
const IDS = [SUGGEST_OPEN]

/**
 * Why the command cannot run now, as an instruction; null while it can. A shape whose layer is hidden or locked
 * is let go of by the app, so there the reason is that no shape is in hand.
 */
function whyNot(): string | null {
  const host = onlySelectedNode()
  if (!host) return SELECT_ONE
  return offersFor(currentDoc(), host).length === 0 ? nothingGoesWith(host) : null
}

/** Where the menu opens for a shape: beside its upper right-hand corner, so that the shape is seen beside its rows. */
function besideShape(host: NodeItem): { x: number; y: number } {
  const box = shapeOnScreen(host.id)
  return box ? { x: box.left + box.width + BESIDE, y: box.top } : { x: window.innerWidth / 2, y: window.innerHeight / 3 }
}

/** Opens the menu at the shape in hand. */
function open(): void {
  const host = onlySelectedNode()
  if (host) openOffersMenu({ nodeId: host.id, at: besideShape(host), byKey: true, listOf: null })
}

function defs(): CommandDef[] {
  return [
    {
      id: SUGGEST_OPEN,
      title: TITLE,
      group: 'Insert',
      keywords: KEYWORDS,
      // Not heard while a name is typed: a key that types (Option+R is "®" on a Mac) is the field's, by the app's rule for every key.
      keys: ['Alt+R'],
      enabled: () => whyNot() === null,
      run: open,
      meta: { hint: HINT, unavailable: () => whyNot() ?? undefined },
    },
  ]
}

/** Brings the registry in line with the interface: the command comes with AI factory and goes with Basic. */
function followInterface(): void {
  const there = getCommand(SUGGEST_OPEN) !== undefined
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
export function suggestCommands(): CommandDef[] {
  if (!following) {
    following = true
    useUI.subscribe((now, before) => {
      if (now.appMode !== before.appMode) followInterface()
    })
  }
  return inFactory() ? defs() : []
}
