/*
 * The words of the switch between the window's two interfaces: the advanced UI and the simple one, UI-v2 (a
 * second interface that a person can switch to from the one they have, and back). Every word a person meets
 * of the switch is written here and nowhere else, and each that names an interface is made of the two names
 * (./uiNames.ts). The button says what a press does, in the words of the command that it runs.
 */

import { FULL, FULL_UI, leading, SIMPLE_UI } from './uiNames.ts'

/**
 * The command that goes to UI-v2: its title, the line under it in the list of commands, and what the list
 * finds it by besides. A name is one word that IS the command to whoever types it. None of them holds a word
 * the list already leads another row with, and the second line keeps out the other interface's word: "advanced"
 * never finds the command that leaves it.
 */
export const USE_SIMPLE = `Change to ${SIMPLE_UI}`
export const USE_SIMPLE_HINT = 'Still being built'
export const USE_SIMPLE_NAMES: readonly string[] = ['Simple']
export const USE_SIMPLE_KEYWORDS = 'switch streamlined ui-v2 v2 lean'

/** The command that goes back to the advanced UI, in the same four. "Classic" is the name it had: the word typed whole still leads with the way back. */
export const USE_CLASSIC = `Change to ${FULL_UI}`
export const USE_CLASSIC_HINT = 'Every bar and panel'
export const USE_CLASSIC_NAMES: readonly string[] = [leading(FULL), 'Classic']
export const USE_CLASSIC_KEYWORDS = 'switch'

/**
 * On the status bar's button in the advanced UI: the title of the command that it runs, so that the button says
 * what a press does; its short words, for a bar that is short of room for the whole ones; and what it says at a
 * rest of the pointer.
 */
export const TO_SIMPLE = USE_SIMPLE
export const TO_SIMPLE_SHORT = leading(SIMPLE_UI)
export const TO_SIMPLE_SAYS = 'The simple interface. The same corner brings you back.'

/** On the same button in UI-v2, the same three; at a rest: where the person is, then what a press does. */
export const TO_CLASSIC = USE_CLASSIC
export const TO_CLASSIC_SHORT = leading(FULL_UI)
export const TO_CLASSIC_SAYS = `This is the ${SIMPLE_UI}. A press goes back to the ${FULL_UI}.`

/** Why a command of the switch cannot run: its interface is the one in use; or the page is a tutorial's. */
export const IS_SIMPLE = `This is the ${SIMPLE_UI}`
export const IS_CLASSIC = `This is the ${FULL_UI}`
export const TUTORIAL_IS_CLASSIC = `A tutorial runs in the ${FULL_UI}`

/** Said once at each switch: where the person is now, and where the status bar's button stands that goes to the other. */
export const NOW_SIMPLE = `${IS_SIMPLE}.`
export const NOW_CLASSIC = `Back in the ${FULL_UI}. “${TO_SIMPLE}” is in the status bar.`

/** Said where the simple UI's own files could not be fetched, at a load or at a switch: the page stays in the classic UI, and asks for them once only. */
export const SIMPLE_DID_NOT_LOAD = `The ${SIMPLE_UI} could not be loaded. The ${FULL_UI} is still here. Reload the page to try again.`

/** Where the way back stands: the last sentence of what is said at a switch to UI-v2. */
const WAY_BACK = `“${TO_CLASSIC}” is at the window’s foot.`

/**
 * What is said at the first switch to UI-v2 in a page, whose side panel and panel under the drawing are closed
 * until they are asked for: after `NOW_SIMPLE`, where everything of the classic UI still is, then where the way
 * back stands. What can stand at the right of the drawing and under it is named, in every place, by the rows of
 * "More" at the end of the place line: the sentence names that button and no key of a panel. `listKey`: of
 * "Find a command", handed in as the page prints it now; where it has none, the two buttons alone are named
 * (their words are the place line's and the top line's, ./leanLines.ts: this file imports the names of the two
 * interfaces alone, and one case reads all three).
 */
export function nowSimple(listKey: string | undefined): string {
  const everything = listKey === undefined ? 'Everything is still here: More or Menu.' : `Everything is still here: More, Menu, or ${listKey}.`
  return `${NOW_SIMPLE} ${everything} ${WAY_BACK}`
}

/**
 * What is said at every later switch to UI-v2 in the same page: the first and the last sentence of `nowSimple`
 * alone. The whole of it is a help the first time and a wall of words from the second.
 */
export const NOW_SIMPLE_AGAIN = `${NOW_SIMPLE} ${WAY_BACK}`

/**
 * The status bar's sentence in UI-v2's Observe with a run to read. `whole` is the view's own sentence, which
 * stands whole while the Observe tab is in sight; with the tab away, what a click on a piece of work does, then
 * the key that shows what happened at a shape; and for as long as the record is closed (the panel under the
 * drawing, by the name the place line's door gives it), the key that shows it. A key is the page's own print of it, and a part that has no key now is not shown a sentence. With
 * both in sight it is `whole`.
 */
export function observeSaysInSimple(whole: string, tab: { shown: boolean; key?: string }, record: { shown: boolean; key?: string }): string {
  const click = tab.shown ? whole : 'Click a piece of work to follow it.'
  const tabSays = tab.shown || tab.key === undefined ? '' : `${tab.key} shows what happened at a shape.`
  const recordSays = record.shown || record.key === undefined ? '' : `${record.key} shows the record.`
  return [click, tabSays, recordSays].filter((said) => said !== '').join(' ')
}

/** Said by "Put the window back as it opens" in UI-v2, in the place of the classic UI's sentence: there the window opens with its panels closed. */
export const WINDOW_IS_AS_SIMPLE_OPENS = `The window is as the ${SIMPLE_UI} opens it. Your drawing was not changed.`
