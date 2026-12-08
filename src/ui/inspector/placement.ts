import type { ScreenRect } from './anchor'

/**
 * Where the floating selection toolbar goes: just above the selection, horizontally centred on the part
 * of it that is on screen, kept inside the stage, and below the selection when there is no room above.
 * For connectors it also keeps off the shapes they run between, and it never lands on another bar that floats
 * on the stage. Pure maths so it can be tested without a browser.
 */

export type Side = 'above' | 'below'

export interface PlacementInput {
  /** Bounds of the selection in stage pixels (origin: the stage's top-left corner). */
  bounds: ScreenRect
  bar: { width: number; height: number }
  stage: { width: number; height: number }
  /** The side the bar is on now. It keeps that side until it clearly no longer fits, so it never flickers between the two. */
  previous?: Side | null
  /** Distance between the bar and the selection. */
  gap?: number
  /** Closest the bar may get to the edge of the stage. */
  margin?: number
  /**
   * Things beside the selection that the bar must not cover, in stage pixels: the shapes a selected connector
   * runs between and the names under them. The bar takes the first place that is clear of them: above the
   * selection, below it, beside it, and failing those above or below the selection and these things together.
   * When no place is clear of them the bar goes where it would without them.
   */
  avoid?: readonly ScreenRect[]
  /**
   * The other bars that float on the stage, in stage pixels: the breadcrumb of the diagram inside a shape, the
   * view controls, the flow controls or, in the AI factory interface, the playback bar and the open view's
   * card. They are drawn over this bar and take its presses, so unlike `avoid` they are never given up on: a
   * place that touches one is passed over, and a bar that has to be pinned for want of room is pinned beside
   * them, over the selection if need be.
   */
  bars?: readonly ScreenRect[]
  /**
   * Lets the bar step sideways off another bar of the stage as well: when neither side of the selection is
   * free it then takes the nearest place that is clear of every bar, beside them, below or above them. For a
   * stage that has a card on it: a card can be most of the stage high, and a bar that only went down past it
   * would end up far from where it belongs, or under it. That is the AI factory interface; without this the
   * bar only ever moves up and down, as it always has in Basic.
   */
  aside?: boolean
}

export interface Placement {
  /** Top-left corner of the bar in stage pixels (whole pixels, so text stays crisp). */
  x: number
  y: number
  side: Side
}

/**
 * Room for what other modules draw just outside a selected shape: the connection dot in the middle of each
 * side (it can be grabbed up to 25px out) and the rotate knob by the corner. The bar must never sit on them.
 */
export const TOOLBAR_GAP = 28
export const TOOLBAR_MARGIN = 8

/** Extra room the space above must offer before a bar that went below comes back up. */
const STICKINESS = 16

/** How close the bar may come to something it keeps clear of. */
const CLEARANCE = 6

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function overlaps(a: ScreenRect, b: ScreenRect, clearance: number): boolean {
  return a.left < b.right + clearance && a.right > b.left - clearance && a.top < b.bottom + clearance && a.bottom > b.top - clearance
}

function union(rects: readonly ScreenRect[]): ScreenRect {
  const out = { ...rects[0] }
  for (const r of rects) {
    out.left = Math.min(out.left, r.left)
    out.top = Math.min(out.top, r.top)
    out.right = Math.max(out.right, r.right)
    out.bottom = Math.max(out.bottom, r.bottom)
  }
  return out
}

/** Whether a bar that stands at `at` keeps its distance from every other bar of the stage. */
export function isClearOfBars(
  at: Pick<Placement, 'x' | 'y'>,
  bar: { width: number; height: number },
  bars: readonly ScreenRect[],
): boolean {
  const rect = { left: at.x, top: at.y, right: at.x + bar.width, bottom: at.y + bar.height }
  return !bars.some((r) => overlaps(rect, r, CLEARANCE))
}

/** Returns null when the selection is entirely off the stage: there is nothing on screen to attach the bar to. */
export function placeToolbar(input: PlacementInput): Placement | null {
  const { bounds, bar, stage } = input
  const previous = input.previous ?? null
  const gap = input.gap ?? TOOLBAR_GAP
  const margin = input.margin ?? TOOLBAR_MARGIN

  const offStage =
    bounds.right < 0 || bounds.left > stage.width || bounds.bottom < 0 || bounds.top > stage.height
  if (offStage) return null

  const onStage = (r: ScreenRect) => r.right >= 0 && r.left <= stage.width && r.bottom >= 0 && r.top <= stage.height
  const avoid = (input.avoid ?? []).filter(onStage)
  const bars = (input.bars ?? []).filter(onStage)
  if (avoid.length > 0) {
    const free = placeClear(bounds, avoid, bars, bar, stage, previous, gap, margin)
    if (free) return free
  }
  const plain = placeBy(bounds, bar, stage, previous, gap, margin)
  return bars.length > 0 ? placeOffBars(plain, bounds, bars, bar, stage, previous, gap, margin, input.aside === true) : plain
}

/** Just above the bounds, or just below when there is no room above; pinned inside the stage whatever happens. */
function placeBy(
  bounds: ScreenRect,
  bar: { width: number; height: number },
  stage: { width: number; height: number },
  previous: Side | null,
  gap: number,
  margin: number,
): Placement {
  const aboveY = bounds.top - gap - bar.height
  const belowY = bounds.bottom + gap
  const roomAbove = aboveY - margin
  const roomBelow = stage.height - margin - (belowY + bar.height)

  let side: Side = 'above'
  if (previous === 'below' && roomBelow >= 0 && roomAbove < STICKINESS) side = 'below'
  else if (roomAbove < 0 && roomBelow >= 0) side = 'below'

  // When neither side has room (the selection fills the stage) the bar is pinned to the top edge, over the selection.
  const lowest = Math.max(margin, stage.height - bar.height - margin)
  const y = clamp(side === 'above' ? aboveY : belowY, margin, lowest)

  // Centre on the part of the selection that is on screen, so the bar stays with what the user can see.
  const centre = (Math.max(bounds.left, 0) + Math.min(bounds.right, stage.width)) / 2
  const rightmost = stage.width - bar.width - margin
  const x = rightmost < margin ? (stage.width - bar.width) / 2 : clamp(centre - bar.width / 2, margin, rightmost)

  return { x: Math.round(x), y: Math.round(y), side }
}

/**
 * The place the plain rule gives, unless another bar of the stage is there. Then the other side of the
 * selection, when the bar fits there; failing that the plain place moved straight down or up until it is off
 * the bar it was under (down from one in the upper half of the stage, up from one in the lower half), which
 * may put it over the selection: a bar that can be used over the selection beats one that cannot be reached.
 *
 * With `aside` the last step looks further: it takes the place nearest to the plain one that is clear of every
 * bar, to the side of them as well as below or above (see `PlacementInput.aside`).
 */
function placeOffBars(
  plain: Placement,
  bounds: ScreenRect,
  bars: readonly ScreenRect[],
  bar: { width: number; height: number },
  stage: { width: number; height: number },
  previous: Side | null,
  gap: number,
  margin: number,
  aside: boolean,
): Placement {
  const rectAt = (y: number): ScreenRect => ({ left: plain.x, top: y, right: plain.x + bar.width, bottom: y + bar.height })
  // A bar that changed sides goes back only to a place that is clearly free, so it does not hop to and fro
  // while the view moves it along the edge of another bar.
  const free = (y: number, side: Side) => {
    const clearance = previous !== null && side !== previous ? CLEARANCE + STICKINESS : CLEARANCE
    return !bars.some((r) => overlaps(rectAt(y), r, clearance))
  }
  if (free(plain.y, plain.side)) return plain

  const lowest = stage.height - bar.height - margin
  const side: Side = plain.side === 'above' ? 'below' : 'above'
  const y = Math.round(side === 'below' ? bounds.bottom + gap : bounds.top - gap - bar.height)
  if (y >= margin && y <= lowest && free(y, side)) return { x: plain.x, y, side }

  if (aside) {
    const clear = placeNearest(plain, bars, bar, stage, margin)
    if (clear) return clear
  }

  let pinned = plain.y
  for (let i = 0; i < bars.length; i++) {
    const under = bars.find((r) => overlaps(rectAt(pinned), r, CLEARANCE))
    if (!under) break
    const upperHalf = (under.top + under.bottom) / 2 < stage.height / 2
    pinned = upperHalf ? Math.ceil(under.bottom + CLEARANCE) : Math.floor(under.top - CLEARANCE - bar.height)
  }
  return { x: plain.x, y: clamp(pinned, margin, Math.max(margin, lowest)), side: plain.side }
}

/**
 * The place nearest to the plain one that lies on the stage and is clear of every other bar: the plain place
 * moved down or up, left or right, or both, no further than it takes to stand just off a bar. Of two places as
 * near, the one straight below or above, where the bar stays centred on the selection. Null when the stage has
 * no clear place among these.
 */
function placeNearest(
  plain: Placement,
  bars: readonly ScreenRect[],
  bar: { width: number; height: number },
  stage: { width: number; height: number },
  margin: number,
): Placement | null {
  const rightmost = stage.width - bar.width - margin
  const lowest = stage.height - bar.height - margin
  // Where it is, and just off each side of each bar.
  const xs = [plain.x]
  const ys = [plain.y]
  for (const r of bars) {
    xs.push(Math.ceil(r.right + CLEARANCE), Math.floor(r.left - CLEARANCE - bar.width))
    ys.push(Math.ceil(r.bottom + CLEARANCE), Math.floor(r.top - CLEARANCE - bar.height))
  }
  let nearest: Placement | null = null
  let least = Infinity
  for (const y of ys) {
    if (y < margin || y > lowest) continue
    for (const x of xs) {
      if (x < margin || x > rightmost) continue
      // Half a pixel against a step to the side: it loses to a step down or up of the same length.
      const distance = Math.abs(x - plain.x) + Math.abs(y - plain.y) + (x === plain.x ? 0 : 0.5)
      if (distance >= least) continue
      const rect = { left: x, top: y, right: x + bar.width, bottom: y + bar.height }
      if (bars.some((r) => overlaps(rect, r, CLEARANCE))) continue
      nearest = { x, y, side: plain.side }
      least = distance
    }
  }
  return nearest
}

/**
 * The first place for the bar that lies wholly on the stage and touches nothing in `avoid` and no other bar:
 * above the selection, below it, to its right, to its left, then above or below the selection and what it
 * avoids taken together. Null when there is no such place (the caller then falls back to the plain rule).
 */
function placeClear(
  bounds: ScreenRect,
  avoid: readonly ScreenRect[],
  bars: readonly ScreenRect[],
  bar: { width: number; height: number },
  stage: { width: number; height: number },
  previous: Side | null,
  gap: number,
  margin: number,
): Placement | null {
  const rightmost = stage.width - bar.width - margin
  const lowest = stage.height - bar.height - margin
  if (rightmost < margin || lowest < margin) return null

  const centreX = (Math.max(bounds.left, 0) + Math.min(bounds.right, stage.width)) / 2
  const centreY = (Math.max(bounds.top, 0) + Math.min(bounds.bottom, stage.height)) / 2
  const x = clamp(centreX - bar.width / 2, margin, rightmost)
  const besideY = clamp(centreY - bar.height / 2, margin, lowest)
  const all = union([bounds, ...avoid])
  const allX = clamp((Math.max(all.left, 0) + Math.min(all.right, stage.width)) / 2 - bar.width / 2, margin, rightmost)

  const above: Placement = { x, y: bounds.top - gap - bar.height, side: 'above' }
  const below: Placement = { x, y: bounds.bottom + gap, side: 'below' }
  const candidates: Placement[] = [
    // The side the bar is on keeps the first try, so it does not hop about while the view moves.
    ...(previous === 'below' ? [below, above] : [above, below]),
    { x: bounds.right + gap, y: besideY, side: previous ?? 'above' },
    { x: bounds.left - gap - bar.width, y: besideY, side: previous ?? 'above' },
    { x: allX, y: all.top - gap - bar.height, side: 'above' },
    { x: allX, y: all.bottom + gap, side: 'below' },
  ]
  for (const candidate of candidates) {
    const rect = { left: candidate.x, top: candidate.y, right: candidate.x + bar.width, bottom: candidate.y + bar.height }
    const onStage = rect.left >= margin && rect.top >= margin && rect.left <= rightmost && rect.top <= lowest
    if (!onStage || avoid.some((r) => overlaps(rect, r, CLEARANCE)) || bars.some((r) => overlaps(rect, r, CLEARANCE))) continue
    return { x: Math.round(candidate.x), y: Math.round(candidate.y), side: candidate.side }
  }
  return null
}
