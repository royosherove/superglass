import type { AnyView } from '../../store/uiStore'

/**
 * The form the card that steps a piece of work has: the ONE rule, read by the card, by where it stands
 * (./place.ts) and by what says a sentence about a step (./said.ts).
 *
 * `folded`, as the card comes: its first line and its buttons, on one row where the stage is wide enough, along
 * the foot of the stage. The whole card took a fifth of a stage of 1280 x 720 before anything was asked of it;
 * the row names the piece of work, says where it stands and steps it, and leaves the drawing its room.
 *
 * `whole`, once its arrow was pressed (./open.ts): its three lines over its buttons. Folded or whole, the
 * drawing is framed clear of it.
 *
 * `row`, in Observe: the same row, and no arrow. Observe's own card says what is being done to the piece of
 * work and what it has waited, and the stage there is the low one over the list of all work. A row that is
 * picked frames ONE shape as large as the stage allows, so here a fit gives the card nothing, as it gives the
 * bars of the camera nothing: the card's box is its own and does not reach down to the stage's foot
 * (./runDebugCard.css), and what Observe frames is framed as it is with the card away.
 *
 * `corner`, in Story: its first line and its buttons beside the caption (./place.ts), and no arrow: Story's own
 * card and the caption say the rest.
 */
export type CardForm = 'folded' | 'whole' | 'row' | 'corner'

/** `open`: the person opened the card's two lines more (./open.ts). */
export function cardForm(view: AnyView, open: boolean): CardForm {
  if (view === 'story') return 'corner'
  if (view === 'observe') return 'row'
  return open ? 'whole' : 'folded'
}

/** True for the forms in which a press of the card's arrow opens its two lines more, or folds them. */
export function opens(form: CardForm): boolean {
  return form === 'folded' || form === 'whole'
}
