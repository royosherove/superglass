import { LOOKS } from '../../../factory/observe'
import type { Look } from '../../../factory/observe'

/**
 * The words of Observe's looks, in their one place. A look highlights some of the run on the stage and narrows
 * the list under the drawing to it. Its five commands, the button of the bar and of the dock, the rows of the
 * bar's menu and the two ways back read what they say here, so that the window says one word for it:
 * "Highlight" (until 24 November 2026 "Look at").
 */

/** The title of `observe.look.all`, and the two ways back: the dock's tooltip and the button of its empty state. */
export const STOP_HIGHLIGHTING = 'Stop highlighting'

/** The title of `observe.look.next`, and the last row of the bar's menu. */
export const HIGHLIGHT_NEXT = 'Highlight the next thing'

/** What a look does beside the stage: the second line of the command that turns it on. */
export const LOOK_NARROWS = 'The list under the drawing then shows only those'

/** What the way back does beside the stage: the second line of `observe.look.all`. */
export const LOOK_SHOWS_ALL = 'The list under the drawing shows everything again'

/** Why the way back is greyed: there is nothing to stop. */
export const NOTHING_HIGHLIGHTED = 'Nothing is highlighted'

/** What is highlighted, as a row of the bar's menu names it: "Nothing" with no look in force, else the look's own name. */
export function lookName(look: Look): string {
  return look === 'all' ? 'Nothing' : LOOKS[look].name
}

/** The title of a look's command: "Highlight people"; with no look in force, the way back. */
export function lookTitle(look: Look): string {
  return look === 'all' ? STOP_HIGHLIGHTING : `Highlight ${lookName(look).toLowerCase()}`
}

/** What the button of the bar and of the dock says of what is highlighted: "Highlight: people". */
export function highlighting(name: string): string {
  return `Highlight: ${name}`
}
