import { useSyncExternalStore } from 'react'
import { useKeeping } from '../../persistence/status'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'

/**
 * The welcome card of the AI factory interface, without its looks (docs/design/ai-factory-spec.md, 2.11 and 2.9):
 * whether it is due, decided once for each page load; that this browser remembers it the moment it appears; that
 * a button, an edit of the diagram or another diagram on the stage dismisses it for good; and where on the
 * stage it stands. `Welcome.tsx` draws what this file says.
 */

/** Where this browser remembers that the card was shown (2.9). Any value there means it was. */
export const WELCOME_KEY = browserKey('factoryWelcome')

/**
 * The three ways the app starts (`chooseStart` in src/persistence/startup.ts): on the diagram this browser
 * kept, which is the person's own; on the first-run sample, in a browser that kept nothing; on an example
 * named by a `?sample=` link.
 */
export type WelcomeStart = 'restored' | 'firstRun' | 'example'

/**
 * Whether the card is shown in this page load, and whether the browser is to remember that it was. Pure.
 *
 * - `restored`: the card is for a browser that has a diagram of its own. Shown when it was not seen before, and
 *   remembered the moment it appears, so that a reload does not bring it back.
 * - `firstRun`: where the app starts on the first-run sample the card is not shown, and that counts as shown:
 *   it is remembered at once.
 * - `example`: not shown and not remembered. The person's own diagram is still to come, and the card with it.
 *
 * `remember` is false where the browser remembers already.
 */
export function welcomeFor(seen: boolean, start: WelcomeStart): { show: boolean; remember: boolean } {
  if (seen || start === 'example') return { show: false, remember: false }
  return { show: start === 'restored', remember: true }
}

/* ------------------------------------------------------------------ where it stands */

/** A box on the stage, in the stage's own pixels. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Where the card stands and how wide it is, in the stage's own pixels. */
export interface WelcomePlace {
  left: number
  top: number
  width: number
}

/** The widest the card is: the two lines of the specification's drawing. */
export const WELCOME_WIDTH = 520
/** The narrowest it is made to stand beside something; with less room than this it goes under, where that place is free. */
export const WELCOME_LEAST = 320
/** The narrowest it is made at all, where no wider place is free: its first button still on one line. */
export const WELCOME_NARROWEST = 240
/** What every card keeps from the edge of the stage, and from what it stands beside or under (`--sp-3`). */
export const WELCOME_GAP = 12
/**
 * What it keeps from a side of the stage when something stands on its other side. Further than a card that
 * stands along a side does (16 px at the most: `EDGE_REACH` in src/scene/stage/freePart.ts): the stage's fit
 * reads such a card as a column of its own, as the open view's card is, and would frame the diagram into the
 * sliver left between two columns. Further in, the card hangs from the top and the diagram is framed under it.
 */
export const WELCOME_SIDE = 20
/** A card whose height nobody told reaches this far down: what begins nearer the stage's top is in its way. */
const TOP_ZONE = 96

/**
 * The top centre of the stage, on nothing else. `others` is whatever else floats on the stage: the open view's
 * card and the breadcrumb at the top left, the view cube's corner at the top right, the legend and the bars at
 * the bottom. With room for it between what stands at the top the card stands there, as near the centre as it
 * can and as wide as the room lets it be; with less room than its least width it keeps its width and stands
 * under whatever is in its way.
 *
 * `heightAt` says how tall the card is when it is so many pixels wide (a narrower card is taller) and
 * `stage.height` how tall the stage is. Told so, the card keeps off what stands lower too: where the place
 * under is taken (by the legend, in a low stage) or runs off the stage it stands beside after all, as narrow
 * as the room is, as high as such a place is free: at the top, or under what stands in a corner (the view
 * cube). Not told, whatever begins within 108 px of the stage's top is in its way and nothing else. Pure.
 */
export function placeWelcome(
  stage: { width: number; height?: number },
  others: readonly Box[],
  heightAt?: (width: number) => number,
): WelcomePlace {
  const edge = WELCOME_GAP
  const room = Math.max(0, stage.width - 2 * edge)
  const boxes = others.filter((box) => box.right > box.left && box.bottom > box.top)
  const tall = (width: number) => (heightAt ? heightAt(width) : TOP_ZONE - WELCOME_GAP)

  /**
   * The place at this height between what stands there in the left half of the stage and what stands in the
   * right half: as near the centre and as wide as the room lets it be. Null with less room than `least`.
   */
  const beside = (top: number, least: number): WelcomePlace | null => {
    let width = Math.min(WELCOME_WIDTH, room)
    // A narrower card is taller and may reach something more, which may make it narrower still.
    for (let pass = 0; pass <= boxes.length; pass++) {
      const bottom = top + tall(width)
      let from = edge
      let to = stage.width - edge
      for (const box of boxes) {
        if (box.top >= bottom + WELCOME_GAP || box.bottom + WELCOME_GAP <= top) continue
        if ((box.left + box.right) / 2 < stage.width / 2) from = Math.max(from, box.right + WELCOME_GAP)
        else to = Math.min(to, box.left - WELCOME_GAP)
      }
      // Pushed over by something on one side only, it keeps off the stage's other side (`WELCOME_SIDE`).
      const pushedRight = from > edge
      const pushedLeft = to < stage.width - edge
      if (pushedRight && !pushedLeft) to = stage.width - WELCOME_SIDE
      if (pushedLeft && !pushedRight) from = WELCOME_SIDE
      if (to - from < Math.min(least, room)) return null
      if (to - from >= width) {
        const centred = Math.round((stage.width - width) / 2)
        return { left: Math.min(Math.max(centred, from), to - width), top, width }
      }
      width = to - from
    }
    return null
  }

  /** Its own width and its centre, under whatever stands at the top in its way there. */
  const under = (): WelcomePlace => {
    const width = Math.min(WELCOME_WIDTH, room)
    const left = Math.round((stage.width - width) / 2)
    const reach = edge + tall(width) + WELCOME_GAP
    let top = edge
    for (const box of boxes) {
      if (box.top >= reach) continue
      if (box.right + WELCOME_GAP > left && box.left - WELCOME_GAP < left + width) top = Math.max(top, box.bottom + WELCOME_GAP)
    }
    return { left, top, width }
  }

  /** Nothing else stands where the card would, and the stage is tall enough for it there. */
  const free = (place: WelcomePlace): boolean => {
    const bottom = place.top + tall(place.width)
    if (stage.height !== undefined && bottom > stage.height - edge) return false
    return !boxes.some((box) => place.left < box.right && box.left < place.left + place.width && place.top < box.bottom && box.top < bottom)
  }

  const atTop = beside(edge, WELCOME_LEAST)
  if (atTop) return atTop
  // No room beside: under whatever is in its way. Not told how tall the card is, that is where it stands.
  const below = under()
  if (!heightAt || free(below)) return below
  // Under is taken, or runs off the stage: beside after all, as narrow as the room is, as high as a place is free.
  const tops = [edge, ...boxes.map((box) => box.bottom + WELCOME_GAP)].filter((top) => top >= edge).sort((a, b) => a - b)
  for (const top of tops) {
    const narrow = beside(top, WELCOME_NARROWEST)
    if (narrow && free(narrow)) return narrow
  }
  // A stage with no free place at all: under, as far down as the stage lets the whole card be seen.
  if (stage.height === undefined) return below
  return { ...below, top: Math.max(edge, Math.min(below.top, stage.height - edge - tall(below.width))) }
}

/* ------------------------------------------------------------------ once a page load */

/** Null until it is decided for this page load; `due` turns false for good when the card is dismissed. */
let decided: { due: boolean } | null = null
/** The card has been on the screen in this page load. */
let appeared = false
/** The card has taken the keyboard in this page load. */
let tookKeyboard = false
let stopWatchingEdits: (() => void) | null = null
const listeners = new Set<() => void>()

/**
 * A browser that keeps nothing cannot say; the card is then shown in each page load that restores a diagram,
 * which such a browser never does.
 */
function wasSeen(): boolean {
  return readItem(WELCOME_KEY) !== null
}

function remember(): void {
  writeItem(WELCOME_KEY, 'shown')
}

/** How this page load started, as persistence tells it. */
function startOfThisLoad(): WelcomeStart {
  const { restored, firstRunSample, browserCopy } = useKeeping.getState()
  if (restored) return 'restored'
  // Persistence names the first-run sample it started on. Where that sample could not be had the app starts on
  // a blank diagram, which is a first run too: nothing was restored and no link asked for an example.
  if (firstRunSample !== null) return 'firstRun'
  // A practice session (a tutorial's) is an example to the card: not shown, and not remembered as shown.
  if (browserCopy === 'practice') return 'example'
  return browserCopy === 'example' ? 'example' : 'firstRun'
}

/**
 * Whether the card is due: decided the first time it is asked in a page load, from how the app started then, and
 * never again. So the card is there again after Basic, a hidden interface or presenting, until it is dismissed;
 * and a diagram opened before it has first appeared changes nothing. A first run is remembered here, where it
 * counts as shown.
 */
export function welcomeDue(): boolean {
  if (decided === null) {
    const { show, remember: note } = welcomeFor(wasSeen(), startOfThisLoad())
    decided = { due: show }
    if (note && !show) remember()
  }
  return decided.due
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The same for a component: it draws again when the card is dismissed. */
export function useWelcomeDue(): boolean {
  return useSyncExternalStore(subscribe, welcomeDue, () => false)
}

/**
 * The card is on the screen: called by the card each time it is. The first time in a page load the browser
 * remembers that it was shown, and from then on any edit of the diagram dismisses it, whether or not the card
 * is on the screen at that moment. An edit is a change that undo takes back: a picture that arrives or a kept
 * run are not.
 *
 * So does another diagram on the stage (File, New; an example; a file): the card is for a browser that has a
 * diagram of its own and says "this diagram" of the one it appeared over, and it never stands over the
 * reference itself offering to open it. The diagram that left is kept (File, "Reopen previous").
 */
export function welcomeAppeared(): void {
  if (appeared || !welcomeDue()) return
  appeared = true
  remember()
  stopWatchingEdits = useDoc.subscribe((state, prev) => {
    if (state.doc.id !== prev.doc.id || (state.past !== prev.past && state.past.length > 0)) dismissWelcome()
  })
}

/**
 * True once in a page load, the first time the card asks: it takes the keyboard as it appears, and not again
 * when it comes back after Basic, a hidden interface or presenting, where the person is in the middle of
 * something else.
 */
export function welcomeTakesKeyboard(): boolean {
  if (tookKeyboard) return false
  tookKeyboard = true
  return true
}

/** Dismisses the card for good: either of its buttons, Esc on it, an edit of the diagram, or another diagram on the stage. */
export function dismissWelcome(): void {
  stopWatchingEdits?.()
  stopWatchingEdits = null
  if (decided?.due !== true) return
  decided = { due: false }
  for (const listener of [...listeners]) listener()
}

/** Forgets what was decided, as a new page load does. For tests. */
export function forgetWelcomeDecision(): void {
  stopWatchingEdits?.()
  stopWatchingEdits = null
  decided = null
  appeared = false
  tookKeyboard = false
  for (const listener of [...listeners]) listener()
}

/*
 * Decided as soon as the app has started, not when the card is first drawn: in a browser that opens in Basic, or
 * with the interface hidden, the card is drawn later or never, and by then another diagram may be on the stage.
 * After the modules of the app have been evaluated and its start-up has run (src/app/boot.ts), which is when
 * persistence knows how this page load started. Not in the gallery of the UI kit, which starts no app.
 */
if (typeof window !== 'undefined' && !new URLSearchParams(window.location.search).has('kit')) {
  queueMicrotask(() => void welcomeDue())
}
