import { useSyncExternalStore } from 'react'
import { DEFAULT_SCROLL, SCROLLS } from '../../pointer/scroll'
import type { Scroll, ScrollDevice, ScrollDid, ScrollMessage } from '../../pointer/scroll'
import { browserKey, declaredKey, removeItem, savedChoice, savedSwitch, saveSwitch, saveText } from '../../store/browserMemory'

/**
 * What scrolling on the diagram does (src/pointer/scroll.ts), as this browser keeps a person's choice of it:
 * the plain word under one key, and nothing at the default. It is theirs and not the drawing's: no file, no
 * export, no agent and nothing of the page's API reads or sets it. Beside it, which of the three messages that
 * are said once have been said here; and the one place where the stage tells what a scroll just did, so that it
 * needs to know nothing of who says a word about it.
 */

const KEY = browserKey('scroll')

/** Under which key each message is kept as said. */
const SAID_KEYS: Readonly<Record<ScrollMessage, string>> = {
  zoomed: browserKey('scrollSaid'),
  panned: browserKey('scrollPanSaid'),
  wheelPanned: browserKey('scrollWheelSaid'),
}

/** Every key that this file keeps something under. */
const OWN_KEYS: readonly string[] = [KEY, ...Object.values(SAID_KEYS)]

let inUse: Scroll | null = null
/** What the browser kept of each message, as far as it was asked: the stage asks at every scroll. */
const said = new Map<ScrollMessage, boolean>()
/** Who says the choice: told whenever it changes. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader for the stage, Settings and the commands. The browser's memory is read once. */
export function scrollInUse(): Scroll {
  inUse ??= savedChoice(KEY, SCROLLS, DEFAULT_SCROLL)
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onScrollChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that says it: drawn again when the choice changes. */
export function useScroll(): Scroll {
  return useSyncExternalStore(onScrollChange, scrollInUse)
}

/** Whether a message was said in this browser, to its end. */
export function isSaid(message: ScrollMessage): boolean {
  if (!said.has(message)) said.set(message, savedSwitch(SAID_KEYS[message], false))
  return said.get(message) === true
}

/** A message is said for good: never again in this browser. */
export function keepSaid(message: ScrollMessage): void {
  said.set(message, true)
  saveSwitch(SAID_KEYS[message], true)
}

// A second window of this browser follows a choice made in the first, and what was said there: the browser tells
// every other window which key changed (none when all it kept was cleared). What is kept is read anew.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    const heard = declaredKey(key)
    if (key !== null && (heard === null || !OWN_KEYS.includes(heard))) return
    inUse = null
    said.clear()
    for (const reader of [...readers]) reader()
  })
}

/** Who hears what a scroll with no key held did: the choice in force, what its device was taken for, what it did. */
export type ScrollHearer = (choice: Scroll, device: ScrollDevice, did: ScrollDid) => void

const hearers = new Set<ScrollHearer>()

/** Tells a hearer of every scroll with no key held that the stage carries out; the answer ends the telling. */
export function onScrollCarriedOut(hearer: ScrollHearer): () => void {
  hearers.add(hearer)
  return () => hearers.delete(hearer)
}

/** The stage's word, at each scroll with no key held, once it has done what the choice says. */
export const scrollCarriedOut: ScrollHearer = (choice, device, did) => {
  for (const hear of [...hearers]) hear(choice, device, did)
}

/** The choice from now on: the stage asks at its next scroll, the word is kept unless it is the default, and whoever says the choice is told. */
function put(scroll: Scroll): void {
  inUse = scroll
  if (scroll === DEFAULT_SCROLL) removeItem(KEY)
  else saveText(KEY, scroll)
  for (const reader of [...readers]) reader()
}

/**
 * Makes the choice, at once. Who chose here, whatever they chose, has found the choice: the word about the
 * default is not owed to them any more.
 */
export function chooseScroll(scroll: Scroll): void {
  keepSaid('zoomed')
  if (scrollInUse() !== scroll) put(scroll)
}

/** Back to the default: nothing is kept of the choice. What was said stays said. */
export function resetScroll(): void {
  if (scrollInUse() !== DEFAULT_SCROLL) put(DEFAULT_SCROLL)
}
