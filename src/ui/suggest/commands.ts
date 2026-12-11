import { currentDoc, onlySelectedNode } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { offersFor } from '../../model/goesWith'
import type { NodeItem } from '../../model/types'
import { shapeOnScreen } from '../whatIs/onStage'
import { BESIDE } from './place'
import { openOffersMenu } from './store'
import { HINT, KEYWORDS, nothingGoesWith, SELECT_ONE, TITLE } from './words'

/**
 * The one command of the offers beside a new shape: "Add what goes with this shape…" opens every row of what the
 * shape in hand usually goes with as a menu at the shape. It is the way for a shape of a drawing that was
 * opened, which is offered nothing by itself, and the way by keys for every shape.
 *
 * IT IS A COMMAND OF BOTH INTERFACES. Basic draws no offer beside a shape, so there the command is the way to
 * what goes with a shape: the list of commands, the right press on a shape, the key.
 */

export const SUGGEST_OPEN = 'suggest.open'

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

/** The command for the app's list (`commandDefs`). */
export function suggestCommands(): CommandDef[] {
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
