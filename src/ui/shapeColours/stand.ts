import { boxesOverlap, place } from '../kit/placement'
import type { Box, Side } from '../kit/placement'

/**
 * Where the chooser stands: clear of the bar and of the shapes it colours, so that a person sees every colour
 * land, and the pair on the chip, while it stays open. The kit puts a panel on one side of an anchor and, where
 * that side has no room, on the other; this file chooses the anchor and the side to ask of it, and whether the
 * chooser must be drawn smaller to find room; it places nothing itself.
 */

/** An anchor and the side of it the chooser is asked to stand on. */
export interface Stand {
  anchor: Box
  side: Side
}

interface Size {
  width: number
  height: number
}

/** The room the kit's popover leaves between its anchor and itself (`PopoverPanel` of ui/kit/Popover.tsx). */
const GAP = 6

/** The box round several boxes. */
function around(boxes: readonly Box[]): Box {
  const left = Math.min(...boxes.map((box) => box.left))
  const top = Math.min(...boxes.map((box) => box.top))
  return {
    left,
    top,
    width: Math.max(...boxes.map((box) => box.left + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.top + box.height)) - top,
  }
}

/** The three places a chooser is asked to stand: beyond `clear` in the chip's own column, then beside it on the right and on the left. */
function asked(chip: Box, clear: readonly Box[], away: Side): Stand[] {
  const all = around([chip, ...clear])
  return [
    { anchor: { left: chip.left, width: chip.width, top: all.top, height: all.height }, side: away },
    { anchor: all, side: 'right' },
    { anchor: all, side: 'left' },
  ]
}

/**
 * The first of three places where a chooser of `size` lies on none of `clear`: beyond them in the chip's own
 * column (the bar's `away` side first); else beside them all, on the right, then on the left. Undefined where
 * the window has no such place.
 */
function standClear(chip: Box, clear: readonly Box[], away: Side, size: Size, viewport: Size): Stand | undefined {
  const liesOnNone = ({ anchor, side }: Stand) => {
    const at = place(anchor, size, viewport, { side, align: 'start', gap: GAP })
    return !clear.some((box) => boxesOverlap({ left: at.left, top: at.top, ...size }, box))
  }
  return asked(chip, clear, away).find(liesOnNone)
}

/**
 * How far from a shape or its readable name a line of the scene's still hangs at it, in pixels (on the card the
 * scene hung one 9 px under a shape and one 21 px under a name).
 */
const HANGS = 24

/** A box with `by` pixels more on every side. */
const grown = (box: Box, by: number): Box => ({ left: box.left - by, top: box.top - by, width: box.width + 2 * by, height: box.height + 2 * by })

/**
 * What of the selected shapes the chooser keeps clear of: each as the window shows it, the readable `names` the
 * scene draws of the shapes in hand a second time, and of the `lines` it writes under shapes those that hang at
 * one of these. A line under another shape is not among them: nobody watches it while they choose.
 */
export function shapesWithTexts(shapes: readonly Box[], names: readonly Box[], lines: readonly Box[]): Box[] {
  const own = [...shapes, ...names]
  return [...own, ...lines.filter((line) => own.some((box) => boxesOverlap(grown(box, HANGS), line)))]
}

/** Where the chooser stands, and whether it shows one row at a time to find room. */
export interface Standing {
  stand: Stand
  oneRow: boolean
}

/**
 * Where a chooser of `size` stands for a chip on `bar` over `shapes`, the selected ones: clear of the bar and
 * of every one of them. Where the window has no such place for it whole, it is asked to show one row at a time
 * (`oneRow`: it is then drawn smaller and asks again), and it stays so while it is open. Where even that finds
 * no place it keeps clear of the bar, so that the chip and the pair on it are seen and a second press closes
 * it; last, it stands as the bar asks, where the kit keeps it whole on the screen. Before the chooser is drawn
 * it has no size and stands as the bar asks.
 */
export function standing(chip: Box, bar: readonly Box[], shapes: readonly Box[], away: Side, size: Size, viewport: Size, oneRow: boolean): Standing {
  const both = [...bar, ...shapes]
  const asBarAsks = asked(chip, both, away)[0]
  if (size.height === 0) return { stand: asBarAsks, oneRow }
  const clear = standClear(chip, both, away, size, viewport)
  if (clear) return { stand: clear, oneRow }
  if (!oneRow) return { stand: asBarAsks, oneRow: true }
  return { stand: standClear(chip, bar, away, size, viewport) ?? asBarAsks, oneRow }
}

function sameStand(a: Stand, b: Stand): boolean {
  return a.side === b.side && a.anchor.left === b.anchor.left && a.anchor.top === b.anchor.top && a.anchor.width === b.anchor.width && a.anchor.height === b.anchor.height
}

export function sameStanding(a: Standing, b: Standing): boolean {
  return a.oneRow === b.oneRow && sameStand(a.stand, b.stand)
}
