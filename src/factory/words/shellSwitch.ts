/*
 * The words of the switch between the window's two interfaces: the classic UI and the simple one, UI-v2 (a
 * second interface that a person can switch to from the one they have, and back). Every word a person meets
 * of the switch is written here and nowhere else. "Classic" is the word for the interface that was there
 * first; a button names where a press goes.
 */

/** On the status bar's button in the classic UI, and what it says at a rest of the pointer. */
export const TO_SIMPLE = 'Simple UI'
export const TO_SIMPLE_SAYS = 'The simple interface. The same corner brings you back.'

/** On the same button in UI-v2, and what it says at a rest: where the person is, then what a press does. */
export const TO_CLASSIC = 'Classic UI'
export const TO_CLASSIC_SAYS = 'This is the simple UI. A press goes back to the classic UI.'

/**
 * The command that goes to UI-v2: its title, the line under it in the list of commands, and what the list
 * finds it by besides. A name is one word that IS the command to whoever types it. None of them holds a word
 * the list already leads another row with, and the second line keeps out the other interface's word: "classic"
 * never finds the command that leaves it.
 */
export const USE_SIMPLE = 'Use the simple UI'
export const USE_SIMPLE_HINT = 'Still being built'
export const USE_SIMPLE_NAMES: readonly string[] = ['Simple']
export const USE_SIMPLE_KEYWORDS = 'switch streamlined ui-v2 v2 lean'

/** The command that goes back to the classic UI, in the same four. */
export const USE_CLASSIC = 'Use the classic UI'
export const USE_CLASSIC_HINT = 'Every bar and panel'
export const USE_CLASSIC_NAMES: readonly string[] = ['Classic']
export const USE_CLASSIC_KEYWORDS = 'switch'

/** Why a command of the switch cannot run: its interface is the one in use; or the page is a tutorial's. */
export const IS_SIMPLE = 'This is the simple UI'
export const IS_CLASSIC = 'This is the classic UI'
export const TUTORIAL_IS_CLASSIC = 'A tutorial runs in the classic UI'

/** Said once at each switch: where the person is now, and where the status bar's button stands that goes to the other. */
export const NOW_SIMPLE = 'This is the simple UI.'
export const NOW_CLASSIC = 'Back in the classic UI. “Simple UI” in the status bar goes to the simple UI.'

/** Said where the simple UI's own files could not be fetched, at a load or at a switch: the page stays in the classic UI, and asks for them once only. */
export const SIMPLE_DID_NOT_LOAD = 'The simple UI could not be loaded. The classic UI is still here. Reload the page to try again.'

/** Where the way back stands: the last sentence of what is said at a switch to UI-v2. */
const WAY_BACK = '“Classic UI” at the foot of the window goes back.'

/**
 * What is said at the first switch to UI-v2 in a page, whose side panel and panel under the drawing are closed
 * until they are asked for: after `NOW_SIMPLE`, where everything of the classic UI still is, then where the way
 * back stands. What can stand at the right of the drawing and under it is named, in every place, by the rows of
 * "More" at the end of the place line: the sentence names that button and no key of a panel. `listKey`: of
 * "Find a command", handed in as the page prints it now; where it has none, the two buttons alone are named
 * (their words are the place line's and the top line's, ./leanLines.ts: this file imports nothing, and one case
 * reads all three).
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
export const WINDOW_IS_AS_SIMPLE_OPENS = 'The window is as the simple UI opens it. Your drawing was not changed.'
