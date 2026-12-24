/**
 * When the bar of a reader stands: while the pointer is over the frame, while a control of the bar has the
 * keyboard, while a list of the bar is open, and for a while after a touch; and at any time in a diagram that
 * plays by itself, whose Stop is in sight. At any other time nothing of the
 * bar is drawn. A touch that comes while the bar is away brings it and presses none of its controls.
 *
 * And how wide the bar is by the words that it has, for what stands beside it (./insidePlate.tsx).
 */

/**
 * How wide the bar is, in px, with its control of the whole screen, by the words that it has there
 * (`wordsOfTheBar`): none in the small frame; on the whole screen "Find" (./nameFinder.tsx), and with it
 * "Layers" where the open diagram shows two layers or more (./layerTicks.tsx), "Views" where it has two saved
 * views or more (./viewsOfTheBar.tsx), or both. Browser cases hold each figure to the bar as it is drawn
 * (e2e/embed-layers.spec.ts, e2e/embed-views.spec.ts, e2e/embed-find.spec.ts).
 */
export const BAR_WIDE = { plain: 277, withFind: 331, withLayers: 402, withViews: 397, withBoth: 468 } as const

/** What Play adds to the bar, in px, where the open diagram has something to play (./playOfTheBar.ts): it stands beside the control of the whole screen, with no rule between, so that the bar still fits a frame of 320 px on one row. */
export const PLAY_WIDE = 42

/** The words that a bar has, as the table of its widths names them. */
export type WordsOfTheBar = keyof typeof BAR_WIDE

/** The words of a bar: "Layers" and "Views" are offered on the whole screen alone, so a bar that has one of them is on it. */
export const wordsOfTheBar = (layers: boolean, views: boolean, onTheScreen = layers || views): WordsOfTheBar => (layers ? (views ? 'withBoth' : 'withLayers') : views ? 'withViews' : onTheScreen ? 'withFind' : 'plain')

/**
 * How much taller the bar is where it folds onto a second row, in px: the bar of the whole screen, and a bar
 * with Play, fold in a frame narrower than themselves, so that the last control, the whole screen and the way
 * back from it, stays in sight.
 */
export const SECOND_ROW = 36

/** The room between the bar and a thing that stands beside it, in px. */
const BESIDE = 16.5
/** The least that a thing beside the bar is given, in px: with less it stands under the bar. */
const LEAST_BESIDE = 150

/** The room that the bar takes of a thing at the left of the frame, in px. */
export interface RoomOfTheBar {
  /** From the middle of the frame to where a thing beside the bar ends: half the bar and the room between the two. */
  half: number
  /** The width of a frame under which a thing has no room beside the bar. */
  under: number
}

/** The room that the bar takes, for a bar that has the word "Layers", the word "Views", both or neither, in the small frame or on the whole screen (`wordsOfTheBar`), with Play or without. */
export function roomOfTheBar(withLayers: boolean, withViews = false, onTheScreen = withLayers || withViews, withPlay = false): RoomOfTheBar {
  const half = (BAR_WIDE[wordsOfTheBar(withLayers, withViews, onTheScreen)] + (withPlay ? PLAY_WIDE : 0)) / 2 + BESIDE
  return { half, under: 2 * (half + LEAST_BESIDE) }
}

/** How long the bar stands after a touch, in milliseconds. */
export const TOUCH_STANDS = 4000

/** What the bar has heard of its frame. */
export interface BarHeard {
  /** The bar stands whatever is heard: the diagram plays by itself, and its reader must see how it is stopped. */
  stays: boolean
  /** The pointer of a mouse or a pen is over the frame. */
  over: boolean
  /** A control of the bar has the focus, and got it from the keyboard. */
  held: boolean
  /** The count of touches since the bar last rested; nought once it has rested. */
  touches: number
  /** A list of the bar is open under its word. */
  listed: boolean
  /** The last touch came while the bar was away and brought it: the press that a browser makes of that touch is no press on a control. */
  brought: boolean
}

export const NOTHING_HEARD: BarHeard = { stays: false, over: false, held: false, touches: 0, listed: false, brought: false }

export const barStands = ({ stays, over, held, touches, listed }: BarHeard): boolean => stays || over || held || listed || touches > 0

/**
 * A thing heard. The focus by the keyboard is the focus that a browser shows with a ring: a control that a
 * press or a touch gave the focus does not hold the bar. The pointer does, while it is over the frame, and
 * the touch for its while. The press of the touch that brought the bar is let go where it meets a control; a
 * mouse over the frame, a control that the keyboard holds, a list that opens and the rest of the bar put that
 * touch in the past too.
 */
export type Heard = 'pointer over' | 'pointer away' | 'touch' | 'touch rested' | 'press let go' | 'focus by the keyboard' | 'focus gone' | 'list opened' | 'list closed'

const FOLLOWS: Record<Heard, (heard: BarHeard) => Partial<BarHeard>> = {
  'pointer over': () => ({ over: true, brought: false }),
  'pointer away': () => ({ over: false }),
  touch: (heard) => ({ touches: heard.touches + 1, brought: !barStands(heard) }),
  'touch rested': () => ({ touches: 0, brought: false }),
  'press let go': () => ({ brought: false }),
  'focus by the keyboard': () => ({ held: true, brought: false }),
  'focus gone': () => ({ held: false }),
  'list opened': () => ({ listed: true, brought: false }),
  'list closed': () => ({ listed: false }),
}

/** What the bar has heard once it hears one thing more; the same answer where that changes nothing. */
export function hearing(heard: BarHeard, next: Heard): BarHeard {
  const follows = FOLLOWS[next](heard)
  const changes = (Object.keys(follows) as (keyof BarHeard)[]).some((part) => follows[part] !== heard[part])
  return changes ? { ...heard, ...follows } : heard
}
