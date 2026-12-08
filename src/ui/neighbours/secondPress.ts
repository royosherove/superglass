import { useLayoutEffect } from 'react'
import { CLICK_SLOP } from '../../scene/overlay/rightClick'

/**
 * A SECOND PRESS AT THE SAME PLACE DOES NOTHING. A press on a part of the map changes
 * at once what stands under the pointer: the card of arrival puts another tile, "Back to …" or the way into a
 * diagram there, or it gives way to its shape and leaves the stage and the bar over the selection. A person
 * who double-clicks a neighbour is on that neighbour, with its card, and nothing else has happened: for as
 * long as a double click takes, a press at that place reaches neither the card of arrival nor what stands
 * where the card gave way. A press that comes later or elsewhere is a press, and so is a key's: Enter, Enter
 * walks on.
 *
 * ONE CONTROL IS PRESSED AGAIN AND AGAIN AT ONE PLACE: "Back to …" stays under the
 * pointer and says where it goes, so every press on it counts, however fast, as on a browser's own back
 * button. A press on it that follows a press on it is no second press. Where the way back has ended and
 * another thing stands there (a tile, the stage), the press that follows is one, and does nothing.
 */

/** How long after a press a press at the same place is the second of a double click, in milliseconds: half a second, the usual figure. A browser does not tell a page the system's own. */
const DOUBLE_CLICK_MS = 500

/** What a control wears whose every press counts (`pressEveryTime`). */
const EVERY_PRESS_COUNTS = 'data-every-press-counts'

/** A press of the pointer: where on the page, when by the page's own clock (an event's `timeStamp`), and whether it was made on a control whose every press counts. */
interface PressAt {
  x: number
  y: number
  at: number
  counts: boolean
}

/** What an event of the pointer says of its press. */
type PointerSays = Pick<MouseEvent, 'clientX' | 'clientY' | 'timeStamp' | 'target'>

/** True for a control whose every press counts, and for what it holds. */
const alwaysCounts = (pressed: EventTarget | null): boolean => pressed instanceof Element && pressed.closest(`[${EVERY_PRESS_COUNTS}]`) !== null

const pressOf = (says: PointerSays): PressAt => ({ x: says.clientX, y: says.clientY, at: says.timeStamp, counts: alwaysCounts(says.target) })

/**
 * True where `press` is the second press of a double click that `first` began: within the time of one, at the
 * same place by the pointer's own slop. Never where both were made on a control whose every press counts.
 */
const isSecondPress = (first: PressAt, press: PressAt): boolean =>
  !(first.counts && press.counts) && press.at - first.at < DOUBLE_CLICK_MS && Math.hypot(press.x - first.x, press.y - first.y) <= CLICK_SLOP

/** The press of the pointer on a button of a map that was heard last; null before the first. */
let first: PressAt | null = null

/** True from the pointer's going down in a second press until it goes down again. */
let second = false

/**
 * What a button of the map does at a click: `press`; and where the pointer made the click, that is the first
 * press. A click that a key made counts no press of the pointer (its `detail` is 0).
 */
export const pressOnce =
  (press: () => void) =>
  (click: PointerSays & Pick<MouseEvent, 'detail'>): void => {
    if (click.detail > 0) first = pressOf(click)
    press()
  }

/**
 * What a button of the map wears that stays under the pointer and says where it goes ("Back to …"): `press` at
 * every click, however soon after the last. A press on anything else that follows a press on it is a second
 * press like any other.
 */
export const pressEveryTime = (press: () => void) => ({ onClick: pressOnce(press), [EVERY_PRESS_COUNTS]: '' })

/** What the page hears of one press of the pointer, from its going down to its click, with a double click's own event. */
const OF_A_PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const

/**
 * Every event of a second press ends here. The pointer's going down says whether its press is one. Its
 * `mousedown` is the event whose refusal every browser takes for "move no keyboard, select no words", so the
 * going down itself is not refused: a browser sends no `mousedown` after that. A click that a key made is
 * never the pointer's.
 */
function hear(event: MouseEvent): void {
  if (event.type === 'pointerdown') second = first !== null && isSecondPress(first, pressOf(event))
  if (!second || (event.type === 'click' && event.detail === 0)) return
  event.stopImmediatePropagation()
  if (event.type !== 'pointerdown') event.preventDefault()
}

/** How many hold the window's listeners: each map on the page, and each going that a press made where no map is, for as long as a double click takes. */
let hearers = 0

/** One more holds the listeners: the window hears every press before anything else does (`hear`). Answers how that one lets go. */
function holdListeners(): () => void {
  if (hearers++ === 0) for (const event of OF_A_PRESS) window.addEventListener(event, hear, true)
  return () => {
    if (--hearers === 0) for (const event of OF_A_PRESS) window.removeEventListener(event, hear, true)
  }
}

/**
 * While a map is on the page the window hears every press before anything else does (`hear`). From before the
 * page is painted with that map, and so before the panel of its card listens for a press outside it, which
 * would close the card where it gave way: among the window's listeners the first to come is the first to hear.
 */
export function useNoSecondPress(): void {
  useLayoutEffect(holdListeners, [])
}

/**
 * A press of the pointer that went somewhere with no map on the page (out of a diagram inside, by its rim arrow):
 * it is the first press, and the window hears for as long as a double click takes, so that the second press
 * reaches nothing of the place arrived at.
 */
export function firstPressBy(press: PointerSays): void {
  first = pressOf(press)
  setTimeout(holdListeners(), DOUBLE_CLICK_MS)
}
