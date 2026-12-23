import type { StagePart, Viewport } from './math'

/**
 * The free part of the stage: what is left of it once the bars and cards of the interface that float over it
 * have taken their room. "Fit" frames into this part, so that nothing it frames lies
 * under the open view's card. Pure: the boxes are measured elsewhere (`stageBars` of scene/factory/stageText.ts).
 *
 * Each box that lies along an edge of the stage takes its room off that side:
 *   - a card (anything taller than a bar) that stands along the left or the right edge takes its width: all of
 *     the stage from that edge to the card's far side. That is the open view's card, which hangs from the top
 *     of the stage, or under the breadcrumb of a diagram inside a shape;
 *   - a bar that lies along the top or the foot takes its height, and so does a card that stands along neither
 *     side (one that hangs from the top in the middle of the stage, or is as wide as the stage);
 *   - a bar never takes width, wherever it is (the Camera bar over the zoom bar at the right, the toolbar of a
 *     selection near the left edge), and a box that touches no edge takes nothing;
 *   - a card along a side that stands at the foot of the stage, on the row of the bars, takes nothing either.
 *     That is the legend, in the corner over the playback bar: it is another size at every lens and when a run
 *     comes, and a framing that followed it would move the drawing at a press of 9 or of Play. It is a corner,
 *     like the view bars at the bottom right, not a column: a fit that is made keeps the names of the layers
 *     clear of the legend (`legendWithAir`, rig/framing.ts), and no fit is made because the legend changed.
 * No side gives up more than 45% of the stage, and two opposite sides no more than 60% between them: on a stage
 * too small for its cards the content matters more, and nothing is ever framed into a slit.
 */

/** A box of the interface that floats over the stage, in pixels from the stage's top left-hand corner (y down). */
export type FloatingBox = StagePart

/** A box lies along an edge when it is no further from it than this, in pixels: the cards and bars keep 12 px off the edges. */
export const EDGE_REACH = 16
/** Anything taller than this is a card; a bar is 38 px tall, and the smallest card of a view two lines of text (76 px). */
export const BAR_TALL = 64
/**
 * A card whose lower edge is no further than this from the foot of the stage stands on the row of the bars
 * there (38 px tall, 12 px above the foot, 8 px under the card: the legend's lower edge is 58 px up). The open
 * view's card never comes that low: it ends 108 px above the foot at the least.
 */
export const FOOT_ROW = 64
/** The most a side gives up, as a share of the stage's width or height. */
export const MOST_GIVEN = 0.45
/**
 * The most two opposite sides give up between them, as a share of the stage's width or height: what is left is
 * never under two fifths of the stage. Two cards along opposite sides, each within its 45%, would else leave a
 * tenth of it, and a drawing framed into that is drawn at a few per cent. Each gives way in proportion.
 */
export const MOST_GIVEN_BOTH = 0.6

/** How much of the stage each side gives up to what floats along it, in pixels. */
export interface Insets {
  left: number
  top: number
  right: number
  bottom: number
}

/** Where a box lies on a stage: the part of it that is on the stage, and the edges of the stage it lies along (`EDGE_REACH`). */
interface Lying {
  x0: number
  y0: number
  x1: number
  y1: number
  left: boolean
  right: boolean
  top: boolean
  foot: boolean
}

/** Where a box lies on a stage; null for one that cannot be measured or has nothing of it on the stage. */
function lying(stage: Viewport, box: FloatingBox): Lying | null {
  if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) return null
  // The part of the box that is on the stage.
  const x0 = Math.max(box.x, 0)
  const y0 = Math.max(box.y, 0)
  const x1 = Math.min(box.x + box.width, stage.width)
  const y1 = Math.min(box.y + box.height, stage.height)
  if (x1 <= x0 || y1 <= y0) return null
  return { x0, y0, x1, y1, left: x0 <= EDGE_REACH, right: stage.width - x1 <= EDGE_REACH, top: y0 <= EDGE_REACH, foot: stage.height - y1 <= EDGE_REACH }
}

/** Whether a box that lies along a side stands in the corner at the foot of the stage, on the row of the bars or over it (`FOOT_ROW`), and not at the top. */
function inFootCorner(at: Lying, stage: Viewport): boolean {
  return !at.top && stage.height - at.y1 <= FOOT_ROW
}

/** What the boxes take off each side of a stage. Pure. */
export function stageInsets(stage: Viewport, boxes: readonly FloatingBox[]): Insets {
  const insets: Insets = { left: 0, top: 0, right: 0, bottom: 0 }
  const { width, height } = stage
  if (!(width > 0) || !(height > 0)) return insets
  for (const box of boxes) {
    const at = lying(stage, box)
    if (!at) continue
    const { x0, y0, x1, y1, left, right, top, foot } = at
    const card = y1 - y0 > BAR_TALL
    if (card && left !== right) {
      // A card along one side: a column, unless it stands in the corner at the foot (and takes nothing).
      if (inFootCorner(at, stage)) continue
      if (left) insets.left = Math.max(insets.left, x1)
      else insets.right = Math.max(insets.right, width - x0)
    } else if (top !== foot) {
      if (top) insets.top = Math.max(insets.top, y1)
      else insets.bottom = Math.max(insets.bottom, height - y0)
    }
  }
  insets.left = Math.min(insets.left, width * MOST_GIVEN)
  insets.right = Math.min(insets.right, width * MOST_GIVEN)
  insets.top = Math.min(insets.top, height * MOST_GIVEN)
  insets.bottom = Math.min(insets.bottom, height * MOST_GIVEN)
  // Never a slit: where two opposite sides would take more than their share between them, each gives way in proportion.
  const across = insets.left + insets.right
  if (across > width * MOST_GIVEN_BOTH) {
    insets.left *= (width * MOST_GIVEN_BOTH) / across
    insets.right *= (width * MOST_GIVEN_BOTH) / across
  }
  const down = insets.top + insets.bottom
  if (down > height * MOST_GIVEN_BOTH) {
    insets.top *= (height * MOST_GIVEN_BOTH) / down
    insets.bottom *= (height * MOST_GIVEN_BOTH) / down
  }
  return insets
}

/**
 * The rectangle of the stage that is left when each box that lies along an edge has taken its width or its
 * height off that side. With no boxes, or none along an edge, it is the whole stage. Pure.
 */
export function freePart(stage: Viewport, boxes: readonly FloatingBox[]): StagePart {
  const insets = stageInsets(stage, boxes)
  return {
    x: insets.left,
    y: insets.top,
    width: Math.max(stage.width - insets.left - insets.right, 0),
    height: Math.max(stage.height - insets.top - insets.bottom, 0),
  }
}

/**
 * The legend where it stands at the foot of the stage, on its left, over the row of the bars, with the air on
 * every side that it keeps from the stage's edge: from the stage's edge to that far past its far side, and
 * from that far above its top to that far below its foot. Null where nothing stands there. Pure.
 *
 * A fit gives the legend no room (`stageInsets`), but for the names of the layers: a fit of the whole stack
 * that would leave one on this box is framed beside it (rig/framing.ts). A name below it, in the row of the
 * bars, reads there and is left. What lies along the foot itself is a bar of the row under the legend.
 */
export function legendWithAir(stage: Viewport, boxes: readonly FloatingBox[]): StagePart | null {
  let top = Infinity
  let width = 0
  let foot = 0
  for (const box of boxes) {
    const at = lying(stage, box)
    if (!at || !at.left || at.right || at.foot || !inFootCorner(at, stage)) continue
    top = Math.min(top, at.y0 - at.x0)
    width = Math.max(width, at.x1 + at.x0)
    foot = Math.max(foot, at.y1 + at.x0)
  }
  return width > 0 ? { x: 0, y: top, width, height: Math.min(foot, stage.height) - top } : null
}

/**
 * The corner at the foot of the stage, on its left, where the legend stands over the row of the bars: from the
 * stage's edge to the legend's far side and from its top to the stage's foot, with the air on its two inner
 * sides that it keeps from the stage's edge (`legendWithAir`, and all that is under it). Null where nothing
 * stands there. Pure.
 *
 * A shape that is asked for by itself is kept out of this
 * corner (rig/keep.ts), as out of the view buttons' corner on the right, whatever the legend's height: with the
 * lens Nothing and no run on the stage it is its title's line, as low as a bar. What lies along the foot
 * itself is a bar of the row under the legend, and the bars' strip keeps that clear.
 */
export function legendCorner(stage: Viewport, boxes: readonly FloatingBox[]): StagePart | null {
  const legend = legendWithAir(stage, boxes)
  return legend && { ...legend, height: stage.height - legend.y }
}

/** Half a pixel is no change: a card that stays where it was asks for no new framing. */
const SAME = 0.5

/**
 * Whether two free parts are the same rectangle (null: the whole stage, with nothing asked of the page), to
 * within `within` pixels on every side: half a pixel unless said otherwise.
 */
export function samePart(a: StagePart | null, b: StagePart | null, within: number = SAME): boolean {
  if (a === null || b === null) return a === b
  return (
    Math.abs(a.x - b.x) <= within &&
    Math.abs(a.y - b.y) <= within &&
    Math.abs(a.x + a.width - (b.x + b.width)) <= within &&
    Math.abs(a.y + a.height - (b.y + b.height)) <= within
  )
}
