/**
 * Where the messages of the app stand when the place the sheet gives them is taken (chrome.css puts them at the
 * bottom centre of the stage, above the floating bars; at the top centre of a bare stage in AI factory).
 *
 * Three things are never under a message: an open dialog, whose words and buttons a person is about to read
 * and press; the bar over a selection, whose controls they came for; and in Story the caption's room at the
 * foot of the stage, where the step's words are. Toasts.tsx reads where those lie, this is the rule: the
 * messages are lifted clear of them by one number, and the sheet moves them by it.
 *
 * Where the sheet stands them at the top of the stage nothing above them is free, and what is never under them
 * there is at the top too (the presenting bar): so there the number is below zero and they go down. And one
 * thing gives way where no place is clear of everything: the body of the shape the marker stands on.
 *
 * Where a view keeps a band free under its drawing, over the bars at the stage's foot, the messages start from
 * that band and not from the sheet's place, which lies on the drawing there (`downIntoBand`).
 */

/** A box of the window, in px, y down. */
export interface WindowBox {
  left: number
  top: number
  right: number
  bottom: number
}

/** Between the messages and what they keep clear of. */
export const CLEAR = 8
/**
 * Where nothing above is free the messages stand at the window's top edge, this far inside. A dialog as tall
 * as the window allows begins 24 px down and its title 12 px further: one message of one line (32 px) ends
 * where the title begins.
 */
export const WINDOW_EDGE = 4

/** Half a pixel is no reach: a bar that begins where a band ends lies under the band, not in it. */
const REACH = 0.5

/** Whether `box` reaches across the messages at `usual`, side to side. */
const across = (box: WindowBox, usual: WindowBox): boolean => box.left < usual.right && box.right > usual.left

/** Whether messages of `height` whose top edge is at `top` lie on `box`, or nearer to it than the gap. */
const liesOn = (top: number, height: number, box: WindowBox): boolean => box.top - CLEAR < top + height && box.bottom + CLEAR > top

/**
 * The top edge at which messages of `height` lie on none of `beside`, going from `from` past what they lie on
 * (`past` says where that leaves them). Each pass goes past everything they lie on, so a box is passed once.
 */
function clearTop(from: number, height: number, beside: readonly WindowBox[], past: (under: readonly WindowBox[]) => number): number {
  let top = from
  for (let pass = 0; pass < beside.length; pass++) {
    const under = beside.filter((box) => liesOn(top, height, box))
    if (under.length === 0) break
    top = past(under)
  }
  return top
}

/**
 * How far up the messages go from `usual`, the box the sheet gives them, so that they lie on none of `taken`:
 * nothing where they are clear as they stand; else just above what they would lie on, and above whatever they
 * would lie on from there; and where that leaves the window, to the window's top edge.
 *
 * `foot` is given where the sheet stands the messages at the TOP of the stage: the window's height. There they
 * go DOWN, by a lift below zero: just below what they would lie on, and below whatever they would lie on from
 * there; where that leaves the window, up as ever.
 */
export function liftClearOf(usual: WindowBox, taken: readonly WindowBox[], foot?: number): number {
  const height = usual.bottom - usual.top
  const beside = taken.filter((box) => across(box, usual))
  if (foot !== undefined) {
    const below = clearTop(usual.top, height, beside, (under) => Math.max(...under.map((box) => box.bottom)) + CLEAR)
    if (below + height <= foot - WINDOW_EDGE) return usual.top - below
  }
  const above = clearTop(usual.top, height, beside, (under) => Math.min(...under.map((box) => box.top)) - CLEAR - height)
  return usual.top - Math.max(above, Math.min(usual.top, WINDOW_EDGE))
}

/**
 * The lift where something gives way: `whereFree` is kept clear of like `taken` wherever a place is clear of
 * both; where none is (the lift that clears both leaves the messages on `whereFree` all the same, at the
 * window's edge), the messages keep clear of `taken` alone.
 */
export function liftClearWhereFree(usual: WindowBox, taken: readonly WindowBox[], whereFree: readonly WindowBox[], foot?: number): number {
  const ofAll = liftClearOf(usual, [...taken, ...whereFree], foot)
  const stillOn = whereFree.some((box) => across(box, usual) && liesOn(usual.top - ofAll, usual.bottom - usual.top, box))
  return stillOn ? liftClearOf(usual, taken, foot) : ofAll
}

/**
 * How far DOWN from `usual` the messages start where a view keeps `band` free under its drawing (null where it
 * keeps none): so far that their foot is the gap over the band's foot, where the band holds them whole and
 * nothing of `floats` reaches into it across them; else not at all. One of the two places, never between.
 * `usual` is as wide as the messages are drawn.
 */
export function downIntoBand(usual: WindowBox, band: WindowBox | null, floats: readonly WindowBox[]): number {
  if (!band) return 0
  const down = band.bottom - CLEAR - usual.bottom
  const whole = usual.top + down >= band.top
  const free = !floats.some((box) => across(box, usual) && box.top < band.bottom - REACH && box.bottom > band.top + REACH)
  return whole && free ? down : 0
}
