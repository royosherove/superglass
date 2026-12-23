import { currentDoc, keyHint, onlySelectedNode, toast, untoast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { offersFor } from '../../model/goesWith'
import type { NodeItem } from '../../model/types'
import { shapeOnScreen } from '../whatIs/onStage'
import { BESIDE } from './place'
import { openOffersMenu, setOffersOn, useOffers } from './store'
import { HINT, KEYWORDS, nothingGoesWith, OFFERS_ON_SAID, offersOffSaid, SELECT_ONE, SWITCH_HINT, SWITCH_KEYWORDS, SWITCH_TITLE, TITLE } from './words'

/**
 * The two commands of the offers beside a new shape. "Add what goes with this shape…" opens every row of what the
 * shape in hand usually goes with as a menu at the shape. It is the way for a shape of a drawing that was
 * opened, which is offered nothing by itself, and the way by keys for every shape.
 *
 * IT IS A COMMAND OF BOTH INTERFACES. Basic draws no offer beside a shape, so there the command is the way to
 * what goes with a shape: the list of commands, the right press on a shape, the key.
 *
 * "Offer what goes with an added shape" is the switch of the offers that come by themselves: a row of the list of
 * commands with a tick and no key. The list opens whether it is on or off.
 */

export const SUGGEST_OPEN = 'suggest.open'
export const SUGGEST_SWITCH = 'suggest.switch'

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

/**
 * Turns the offers beside a new shape on or off and says once how things stand now; what was said of the other
 * state is taken back.
 */
export function switchOffers(on: boolean): void {
  setOffersOn(on)
  const off = offersOffSaid(keyHint(SUGGEST_OPEN))
  untoast(on ? off : OFFERS_ON_SAID)
  toast(on ? OFFERS_ON_SAID : off)
}

/** The commands for the app's list (`commandDefs`). */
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
    {
      id: SUGGEST_SWITCH,
      title: SWITCH_TITLE,
      group: 'Insert',
      keywords: SWITCH_KEYWORDS,
      run: () => switchOffers(!useOffers.getState().on),
      checked: () => useOffers.getState().on,
      meta: { hint: SWITCH_HINT },
    },
  ]
}
