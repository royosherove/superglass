import { BAR_TALL, EDGE_REACH } from '../../scene/stage/freePart'
import type { FloatingBox } from '../../scene/stage/freePart'
import { LEGEND_WIDTH } from '../factory/legendContent'
import type { Box } from '../kit/placement'
import type { CardForm } from './form'

/**
 * Where the card that steps a piece of work stands and how wide it is: pure arithmetic on boxes, in pixels from
 * the stage's top left-hand corner. Its foot is a gap above the playback bar's row, or above a bar of the
 * stage's right-hand corner that it would lie on there (the last paragraph but one). It has two places.
 *
 * ALONG THE FOOT, in a view that tells no caption: its left edge on the bar's. It gives way to two things that
 * give way to nothing themselves, and to no other, so that nothing goes round: the legend's column at the left
 * of the stage, and the column of the open view's card. It stands right of each WHOLE column wherever the thing
 * is on the stage, however wide the legend is drawn just now and however far down the view's card reaches: so
 * the card does not move when the legend folds or names another lens, nor when a step takes the stage into a
 * diagram, where the view's card hangs lower. Everything else that floats on the stage keeps off the card. The
 * drawing is framed clear of it, as of the playback bar: a fit gives its height to what lies along the foot,
 * and nothing to a card that stands beside ONE side of the stage there (`stageInsets` of
 * scene/stage/freePart.ts), so along the foot the card keeps out of both sides' reach (`OFF_THE_SIDE`).
 *
 * IN THE CORNER, in a view that tells a caption at the middle of the foot (Story): beside the stage's right
 * side, clear of the WIDEST caption a step can have and never of the one that is told, so that it stands still
 * from step to step. There it is a corner for the fit, as the legend is at the left: neither the caption's
 * place nor the framing changes when it comes or goes. Where the corner is too narrow for its six buttons on
 * one row they stand in two rows of three (`CARD_TWO_ROWS`): ./runDebugCard.css draws the form the width asks for.
 *
 * ON ONE ROW, as the card comes (folded) and in a view whose own card says the card's second and third lines
 * (Observe: ./form.ts): along the foot as above, and wider, so that its one line has its room beside its six
 * buttons: up to `CARD_WIDEST_FOLDED` as it comes, where the line names the piece of work and says where it
 * stands, and up to `CARD_WIDEST_ROW` in Observe. From `CARD_ONE_ROW` on ./runDebugCard.css draws the line and
 * the buttons on one row. In Observe a fit gives it nothing: its box does not reach down to the stage's foot.
 *
 * ABOVE A BAR OF THE RIGHT-HAND CORNER, in every place and form: no bar of the stage is under the card. In 3D
 * the camera's bar ("Top, Front, Side, Iso") stands over the zoom bar, beside the stage's right side on the
 * very row the card stands on, and gives way to nothing. Where the card would lie on it the card stands a gap
 * above it, as wide and as far left as it was (`aboveCornerBars`). Along the foot its box still reaches down to
 * the stage's foot, so a fit gives it that much more of the stage; in Observe and in the corner a fit gives it
 * nothing, as before.
 *
 * ONE WIDTH FOR A STAGE'S SIZE IN EACH PLACE, never by its words: along the foot what the legend's column
 * leaves of the stage, between 320 and 560 px (900 px folded, 760 px on Observe's row); in the corner what the widest caption
 * leaves. Its height is its sheet's: every line has its room whether it says something or not.
 */

export const CARD_WIDEST = 560
export const CARD_NARROWEST = 320
/** The widest the card is in Observe, where it is its first line and its buttons on one row. */
export const CARD_WIDEST_ROW = 760
/** The widest the card is as it comes, folded: the same row, with room for the name of the piece of work and where it stands. */
export const CARD_WIDEST_FOLDED = 900
/** From this width on the card's line and its six buttons, each with its key, stand on one row (./runDebugCard.css). */
export const CARD_ONE_ROW = 600
/** How wide the card is with its six buttons in two rows of three: its form for a corner narrower than `CARD_NARROWEST`. */
export const CARD_TWO_ROWS = 156
/** The air the card keeps over the playback bar, and beside what it stands right of. */
export const CARD_GAP = 8
/** The air the cards and bars of the stage keep from its edges. */
const EDGE = 12
/** The nearest to a side of the stage that a fit still reads as lying along the foot and not in that side's corner. */
const OFF_THE_SIDE = EDGE_REACH + 1
/** Where the stage is free again right of the legend's column: the legend stands `EDGE` in and is never wider than `LEGEND_WIDTH`. */
const RIGHT_OF_LEGEND = EDGE + LEGEND_WIDTH + CARD_GAP

/** How wide the card is along the foot of a stage of this width; `widest`: the most it is wide in its form. */
export function cardWidth(stageWidth: number, widest: number = CARD_WIDEST): number {
  return Math.round(Math.max(CARD_NARROWEST, Math.min(widest, stageWidth - RIGHT_OF_LEGEND - OFF_THE_SIDE)))
}

/**
 * How wide the card is in the corner right of a caption this wide, which stands at the middle of the stage:
 * what the caption leaves there, up to `CARD_WIDEST`; in two rows where that is under `CARD_NARROWEST`, also
 * on a stage so narrow that the two rows reach under the caption, which then stands above them.
 */
export function cornerWidth(stageWidth: number, caption: number): number {
  const beside = Math.floor((stageWidth - caption) / 2 - CARD_GAP - EDGE)
  return beside < CARD_NARROWEST ? CARD_TWO_ROWS : Math.min(CARD_WIDEST, beside)
}

/**
 * How wide the card is along the foot, standing `left` of the stage's left side: its form's width for the stage
 * (`cardWidth`); folded, as much more as the stage has right of where it stands, up to `CARD_WIDEST_FOLDED`, so
 * that it never reaches back into a column it stands right of.
 */
function widthAlongFoot(form: CardForm, stageWidth: number, left: number): number {
  if (form !== 'folded') return cardWidth(stageWidth, form === 'row' ? CARD_WIDEST_ROW : CARD_WIDEST)
  return Math.min(CARD_WIDEST_FOLDED, Math.max(cardWidth(stageWidth, CARD_WIDEST_ROW), stageWidth - OFF_THE_SIDE - left))
}

/** What the card's place is worked out from. */
export interface CardRoom {
  stageWidth: number
  /** The playback bar. */
  bar: Box
  /** How tall the card is. */
  height: number
  /** True where a legend is on the stage. */
  legend: boolean
  /** The open view's card, where the view has one. */
  viewCard: Box | null
  /** How wide the widest caption of a step is on this stage, where the open view tells captions; else null. */
  caption: number | null
  /** The form the card has (./form.ts): how wide it may be along the foot. */
  form: CardForm
  /** Everything that floats on the stage, as a fit reads it (`stageBars` of scene/factory/stageText.ts): this card is among them. */
  bars: readonly FloatingBox[]
}

/**
 * The card's box where it lies on no bar of the stage's right-hand corner: a bar (nothing taller than
 * `BAR_TALL`) beside the stage's right side (`EDGE_REACH`) that stands over the playback bar's row. From the
 * lowest of them up, each one the card would lie on lifts it a gap above itself. The card's own box is in the
 * list and is never such a bar: with its foot it is taller than a bar, and on one row it keeps out of the
 * side's reach (`OFF_THE_SIDE`).
 */
function aboveCornerBars(at: Box, { stageWidth, bar, bars }: Pick<CardRoom, 'stageWidth' | 'bar' | 'bars'>): Box {
  const inCorner = bars.filter((one) => one.height <= BAR_TALL && stageWidth - (one.x + one.width) <= EDGE_REACH && one.y + one.height <= bar.top)
  let top = at.top
  for (const one of inCorner.sort((a, b) => b.y - a.y)) {
    const across = one.x < at.left + at.width && one.x + one.width > at.left
    if (across && one.y < top + at.height && one.y + one.height > top) top = one.y - CARD_GAP - at.height
  }
  return top === at.top ? at : { ...at, top }
}

/**
 * The card's box: a gap above the playback bar's row, or above a bar of the stage's right-hand corner that it
 * would lie on there.
 */
export function cardPlace(room: CardRoom): Box {
  return aboveCornerBars(usualPlace(room), room)
}

/**
 * The card's box a gap above the playback bar's row. In the corner: its right edge as far from the stage's as
 * the bars'. Along the foot: as far left as the bar, the legend's column and the view's card's column let it
 * stand, and never within a side's reach: on a stage too narrow for it beside them it lies as far right as
 * that allows.
 */
function usualPlace({ stageWidth, bar, height, legend, viewCard, caption, form }: CardRoom): Box {
  const top = bar.top - CARD_GAP - height
  if (caption !== null) {
    const width = cornerWidth(stageWidth, caption)
    return { left: Math.max(EDGE, stageWidth - EDGE - width), top, width, height }
  }
  const rightOfViewCard = viewCard ? viewCard.left + viewCard.width + CARD_GAP : 0
  const left = Math.max(bar.left, legend ? RIGHT_OF_LEGEND : 0, rightOfViewCard)
  const width = widthAlongFoot(form, stageWidth, left)
  return { left: Math.max(OFF_THE_SIDE, Math.min(left, stageWidth - OFF_THE_SIDE - width)), top, width, height }
}
