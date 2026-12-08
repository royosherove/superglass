import type { Gestures } from './gestures'
import type { Scroll, ScrollMessage } from './scroll'
import { inSentence } from './words'

/**
 * How the choice of what scrolling on the diagram does (./scroll.ts) is said to a person: each sentence held
 * once, for Settings, the commands and the messages that are said once. Pure: the word of the key that is Cmd
 * on a Mac and Ctrl elsewhere is handed in (`mod`), and so are the key of the list of commands and the title of
 * a command a sentence names.
 */

/** The row's name in Settings. */
export const SCROLL_ROW = 'Scrolling on the diagram'

/** A value's name in the row: what a person gets, not how the app does it. */
export const SCROLL_NAMES: Readonly<Record<Scroll, string>> = {
  zoom: 'Zooms',
  pan: 'Pans, as on a track pad',
  byDevice: 'Mouse zooms, track pad pans',
}

/**
 * What scrolling does under a value, and how the other of zoom and pan is reached: the row's second line, and
 * the message after a command. The pan's gesture is read from the table of gestures: a person may have moved it.
 */
export function scrollSays(scroll: Scroll, gestures: Gestures, mod: string): string {
  if (scroll === 'zoom') return `Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, ${inSentence(gestures.pan, mod)}.`
  if (scroll === 'pan') return `Scrolling pans, with a mouse wheel too. To zoom, pinch, or hold ${mod} and scroll.`
  return 'A mouse wheel zooms and two fingers on a track pad pan. A Magic Mouse or a smooth wheel is taken for a track pad.'
}

/** The row of the sheet of keys that zooms: what the hand does under a value. */
export function zoomOnSheet(scroll: Scroll, mod: string): string {
  if (scroll === 'pan') return `Pinch or ${mod} + scroll`
  return scroll === 'byDevice' ? 'Mouse wheel or pinch' : 'Scroll or pinch'
}

/** That row's second part: what happens, and what a scroll alone does where it does not zoom. */
export function zoomedOnSheet(scroll: Scroll): string {
  const zooms = 'Zooms about the pointer.'
  if (scroll === 'pan') return `${zooms} Scrolling alone pans.`
  return scroll === 'byDevice' ? `${zooms} Two fingers on a track pad pan.` : zooms
}

/**
 * A message that is said once (./scroll.ts): what the scroll just did and why, and the command that gives the
 * other way, named as the list of commands finds it: the list's key and the command's title.
 */
export function saidOnce(message: ScrollMessage, listKey: string, title: string): string {
  const command = `press ${listKey} and choose “${title}”`
  // No fingers presumed: a Magic Mouse and a smooth wheel are taken for a track pad too.
  if (message === 'zoomed') return `Scrolling zooms the diagram. For a track pad's two fingers to pan as before: ${command}.`
  if (message === 'panned') return `That scroll was taken for a track pad, so it panned. For every scroll to zoom: ${command}.`
  return `Scrolling is set to pan, so the mouse wheel panned. For the wheel to zoom and two fingers to pan: ${command}.`
}
