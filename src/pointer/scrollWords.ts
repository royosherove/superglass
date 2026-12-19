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

/** A value as the closed line "Mouse and track pad" of Settings says it, where the row's name does not stand over it. */
export const SCROLL_ON_LINE: Readonly<Record<Scroll, string>> = {
  zoom: 'Scroll zooms',
  pan: 'Scroll pans',
  byDevice: 'Track pad pans',
}

/** What scrolling does under a value. */
const SCROLL_DOES: Readonly<Record<Scroll, string>> = {
  zoom: 'Scrolling zooms about the pointer, with any mouse and with two fingers.',
  pan: 'Scrolling pans, with a mouse wheel too.',
  byDevice: 'A mouse wheel zooms and two fingers on a track pad pan.',
}

/**
 * The row's one line in Settings: how the other of zoom and pan is reached under a value, or what the value
 * takes for a track pad. The pan's gesture is read from the table of gestures: a person may have moved it.
 */
export function scrollHint(scroll: Scroll, gestures: Gestures, mod: string): string {
  if (scroll === 'zoom') return `To pan, ${inSentence(gestures.pan, mod)}.`
  if (scroll === 'pan') return `To zoom, pinch, or hold ${mod} and scroll.`
  return 'A Magic Mouse or a smooth wheel is taken for a track pad.'
}

/** The message after a command: what scrolling does under a value, then the row's line. */
export function scrollSays(scroll: Scroll, gestures: Gestures, mod: string): string {
  return `${SCROLL_DOES[scroll]} ${scrollHint(scroll, gestures, mod)}`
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
