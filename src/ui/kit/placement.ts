/** Pure positioning maths for floating things (tooltip, menu, popover, listbox). No DOM access. */

export type Side = 'top' | 'bottom' | 'left' | 'right'
export type Align = 'start' | 'center' | 'end'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** True when two boxes lie on one another; boxes that only touch do not. */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height
}

export interface PlaceOptions {
  /** Preferred side of the anchor. Flips to the opposite side when it does not fit there. */
  side?: Side
  /** Alignment along the anchor's edge. */
  align?: Align
  /** Distance between anchor and floating element. */
  gap?: number
  /** Nudge along the anchor's edge, in the direction of `align: 'start'`. */
  alignOffset?: number
  /** Minimum distance kept from the viewport edges. */
  margin?: number
  /** A box the floating element keeps off where it can (see `place`). */
  clearOf?: Box | null
}

export interface Placement {
  left: number
  top: number
  /** The side actually used (after flipping). */
  side: Side
}

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

interface Size {
  width: number
  height: number
}

/** How far an element stands from a box it was put past to keep off it. */
const CLEAR_GAP = 6

/**
 * Where to put a floating element of `size` next to `anchor` inside `viewport`:
 * on the preferred side when it fits, on the opposite side when only that one fits (or has more room),
 * then shifted along the edge so it stays `margin` away from the viewport edges.
 *
 * With a box to keep off (`clearOf`) that place stands unless the element would lie on the box there. Then it
 * goes to the side of the anchor that faces away from the box, or else just beyond the box, or else wholly
 * before the box (it ends where the box begins, over the anchor), whichever is first off the box; where none
 * is, the element stays where it would have been without the box.
 */
export function place(anchor: Box, size: Size, viewport: Size, options: PlaceOptions = {}): Placement {
  const usual = placeBeside(anchor, size, viewport, options)
  const { side = 'bottom', clearOf } = options
  if (!clearOf) return usual
  const off = (at: Placement) => !boxesOverlap({ left: at.left, top: at.top, ...size }, clearOf)
  if (off(usual)) return usual
  const towards = sideFacing(anchor, clearOf, side)
  const beside = (from: Box, opening: Side) => placeBeside(from, size, viewport, { ...options, side: opening })
  const away = beside(anchor, OPPOSITE[towards])
  const beyond = beside(reachingPast(anchor, clearOf, towards), towards)
  const before = beside(besideBox(anchor, clearOf, towards), OPPOSITE[towards])
  return [away, beyond, before].find(off) ?? usual
}

const opensUpOrDown = (side: Side) => side === 'top' || side === 'bottom'

/** The side of `anchor` that `box` lies on, along the line an element of that preferred side opens on. */
function sideFacing(anchor: Box, box: Box, side: Side): Side {
  if (opensUpOrDown(side)) return box.top + box.height / 2 < anchor.top + anchor.height / 2 ? 'top' : 'bottom'
  return box.left + box.width / 2 < anchor.left + anchor.width / 2 ? 'left' : 'right'
}

/** `anchor` stretched along the line of `side` to end `CLEAR_GAP` past `box`: what opens on that side of it opens past the box. */
function reachingPast(anchor: Box, box: Box, side: Side): Box {
  const top = Math.min(anchor.top, box.top - CLEAR_GAP)
  const left = Math.min(anchor.left, box.left - CLEAR_GAP)
  const height = Math.max(anchor.top + anchor.height, box.top + box.height + CLEAR_GAP) - top
  const width = Math.max(anchor.left + anchor.width, box.left + box.width + CLEAR_GAP) - left
  return opensUpOrDown(side) ? { ...anchor, top, height } : { ...anchor, left, width }
}

/** `anchor` moved along the line of `side` onto `box`, `CLEAR_GAP` longer than it at both ends: what opens on either side of it opens off the box. */
function besideBox(anchor: Box, box: Box, side: Side): Box {
  return opensUpOrDown(side)
    ? { ...anchor, top: box.top - CLEAR_GAP, height: box.height + 2 * CLEAR_GAP }
    : { ...anchor, left: box.left - CLEAR_GAP, width: box.width + 2 * CLEAR_GAP }
}

/** The place beside `anchor` alone: the preferred side, flipped and shifted as `place` says. */
function placeBeside(anchor: Box, size: Size, viewport: Size, options: PlaceOptions): Placement {
  const { side = 'bottom', align = 'center', gap = 6, alignOffset = 0, margin = 8 } = options

  const room: Record<Side, number> = {
    top: anchor.top - gap - margin,
    bottom: viewport.height - margin - (anchor.top + anchor.height + gap),
    left: anchor.left - gap - margin,
    right: viewport.width - margin - (anchor.left + anchor.width + gap),
  }
  const vertical = opensUpOrDown(side)
  const need = vertical ? size.height : size.width
  let used = side
  if (room[side] < need && room[OPPOSITE[side]] > room[side]) used = OPPOSITE[side]

  const alongStart = vertical ? anchor.left : anchor.top
  const alongLength = vertical ? anchor.width : anchor.height
  const alongSize = vertical ? size.width : size.height
  let along =
    align === 'start'
      ? alongStart + alignOffset
      : align === 'end'
        ? alongStart + alongLength - alongSize - alignOffset
        : alongStart + (alongLength - alongSize) / 2 + alignOffset

  let across =
    used === 'top'
      ? anchor.top - gap - size.height
      : used === 'bottom'
        ? anchor.top + anchor.height + gap
        : used === 'left'
          ? anchor.left - gap - size.width
          : anchor.left + anchor.width + gap

  const clamp = (value: number, extent: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - margin - extent))
  along = clamp(along, alongSize, vertical ? viewport.width : viewport.height)
  across = clamp(across, vertical ? size.height : size.width, vertical ? viewport.height : viewport.width)

  return vertical
    ? { left: Math.round(along), top: Math.round(across), side: used }
    : { left: Math.round(across), top: Math.round(along), side: used }
}
