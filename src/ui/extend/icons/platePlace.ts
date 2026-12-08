/**
 * Where the plate that offers "Repaint this drawing" stands (./PaperPlate.tsx), as arithmetic on boxes of the
 * screen. The stage's top left corner is the open view's card's and the breadcrumb's, its top right is core's
 * (the card that asks, the word on what an agent did), its bottom left the legend's
 * (docs/design/ai-factory-spec.md, 2.2), and in a narrow window the side panel floats over its right
 * (src/styles/shell.css). The plate takes the room between them at the top: right of the view's card, under the
 * breadcrumb, before a side panel that floats, and clear of core's corner, beside it where there is room and
 * under it where not. It lies on nothing: where the top of the stage has no room for it, it is not drawn until
 * there is. Pure: the plate measures the page and asks here.
 */

/** A box of the screen, as `getBoundingClientRect` answers it. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Each is null while it is not on the page. */
export interface StageTop {
  /** The breadcrumb of a diagram inside a shape: the stage's first row is its own. */
  crumbs: Box | null
  /** The open view's card. */
  card: Box | null
  /** Core's corner. */
  corner: Box | null
  /** The side panel: beside the stage in a wide window, over the stage's right in a narrow one. */
  side: Box | null
}

export interface PlatePlace {
  top: number
  left: number
  maxWidth: number
}

/** The room between the plate and whatever it stands beside or under. */
const GAP = 12
/** The plate is never wider than its sentence and two buttons need on one row. */
const WIDEST = 560
/** Beside core's corner the plate takes no less than this: with less, it has more room under the corner. */
const ROOMY = 300
/** The least the plate can be read and answered in: as wide as its wider button with the plate's own edges, the sentence over it (./plate.css). */
const NARROWEST = 152
/** The top bar's height: where a page begins that has no stage. */
const TOP_BAR = 44

/** Where the plate stands on a page that has no stage to measure: under the top bar, at the left. */
export const PLACE_WITH_NO_STAGE: PlatePlace = { top: TOP_BAR + GAP, left: GAP, maxWidth: WIDEST }

/** The plate's place at the top of the stage, or null where the stage has no room for it there. */
export function platePlace(stage: Box, { crumbs, card, corner, side }: StageTop): PlatePlace | null {
  let top = (crumbs ? crumbs.bottom : stage.top) + GAP
  const left = (card ? card.right : stage.left) + GAP
  let right = Math.min(stage.right, side ? side.left : stage.right) - GAP
  if (corner && corner.bottom > top) {
    if (corner.left - GAP - left >= ROOMY) right = Math.min(right, corner.left - GAP)
    else top = corner.bottom + GAP
  }
  if (right - left < NARROWEST) return null
  return { top: Math.round(top), left: Math.round(left), maxWidth: Math.round(Math.min(WIDEST, right - left)) }
}
