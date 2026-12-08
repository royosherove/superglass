import { getCommand } from '../../commands/registry'
import { MESSAGE_NAMES, messageOwed } from '../../pointer/scroll'
import type { Scroll, ScrollMessage } from '../../pointer/scroll'
import { saidOnce } from '../../pointer/scrollWords'
import { messageLife, useUI } from '../../store/uiStore'
import { paletteKeyLabel } from '../chrome/usePaletteChord'
import { isSaid, keepSaid } from './scrollChoices'
import type { ScrollHearer } from './scrollChoices'

/**
 * The three messages that are said once in a browser (src/pointer/scroll.ts), each to the person a choice of
 * scrolling surprises, each naming the command that gives the other way. A message counts as said when it has
 * lived its life on the screen: one that newer messages took down sooner stays owed, and is said at the next
 * such scroll. None is said while presenting.
 */

/** How often one message is raised in one loading of the page: after that it is owed to the next loading. */
const MOST_TIMES = 3

/** How long before the end of its life a message is asked whether it is still up, in milliseconds. */
const BEFORE_ITS_END = 100

/** How often each message was raised in this loading of the page. */
const raised = new Map<ScrollMessage, number>()
/** The messages that are up, as far as their own timers know. */
const up = new Set<ScrollMessage>()

/** A message's sentence as things stand, or null while the list of commands has no key or the command is not there to be named. */
function sentence(message: ScrollMessage, commandOf: (scroll: Scroll) => string): string | null {
  const listKey = paletteKeyLabel()
  const title = getCommand(commandOf(MESSAGE_NAMES[message]))?.title
  return listKey && title ? saidOnce(message, listKey, title) : null
}

/**
 * The hearer of the stage's scrolls that says the message a scroll calls for, if it is still owed.
 * @param commandOf the id of the command that makes a choice: the message reads its title from the command
 */
export function saysOnce(commandOf: (scroll: Scroll) => string): ScrollHearer {
  return (choice, device, did) => {
    const message = messageOwed(choice, device, did)
    if (message === null || up.has(message) || isSaid(message)) return
    if (useUI.getState().presenting || (raised.get(message) ?? 0) >= MOST_TIMES) return
    const said = sentence(message, commandOf)
    if (said === null) return
    raised.set(message, (raised.get(message) ?? 0) + 1)
    up.add(message)
    useUI.getState().toast(said)
    setTimeout(() => {
      up.delete(message)
      if (useUI.getState().toasts.some((toast) => toast.message === said)) keepSaid(message)
    }, messageLife(said) - BEFORE_ITS_END)
  }
}
