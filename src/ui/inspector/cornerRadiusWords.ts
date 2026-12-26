/**
 * The words of the row "Corner radius" of the Design tab (./CornerRadiusRow.tsx): its label, what a listener
 * hears of its number, of its pair of pictures and of its button, and the sentences under it, one at a time.
 * This file imports nothing.
 */
export const CORNER_RADIUS = 'Corner radius'
export const CORNER_RADIUS_OF_SHAPES = 'Corner radius of the selected shapes'
export const REMOVE_CORNER_RADIUS = 'Remove the corner radius from the selected shapes'

/**
 * What the row says while the stage draws less than a shape says: a corner is never wider than half of the
 * short side. With the radius that is drawn where the row is about one shape.
 */
export const drawnLessSays = (drawn?: number): string => (drawn === undefined ? 'Some are drawn as half of their short side' : `Drawn as ${drawn}, half of the short side`)

/**
 * What the row says after a 0 that came through its field left a corner round: 0 asks for the usual corners,
 * and the usual corners of a round kind are round. `kind` is the name of the kind whose usual corners are square.
 */
export const squareCornersSay = (kind: string): string => `For square corners, change the shape to ${kind}`

/**
 * What the row says after such a 0 where what stays round is a zone: a zone made another kind is no zone, and
 * the least corner that a shape is built with is square to the eye.
 */
export const SQUARE_ZONE_SAYS = 'For square corners on a zone, type 0.1'

/** The two pictures of the pair that says whether the corners are round or cut straight, each by its word. */
export const ROUND_CORNERS = 'Round'
export const CUT_CORNERS = 'Cut'

/** What the row says under it where the shapes differ in that and no other line stands. */
export const MIXED_CORNERS = 'Mixed'

/** What a listener hears of the pair: whose corners it sets, and that they differ where they do, whatever stands under the row. */
export const cornersHeard = (mixed: boolean): string => `Corners of the selected shapes${mixed ? `: ${MIXED_CORNERS}` : ''}`

/**
 * What the row says while a shape with cut corners says no radius and its kind draws a square corner: the cut is
 * as wide as the radius, so nothing shows until one is typed.
 */
export const CUT_NEEDS_RADIUS = 'Type a radius to see the cut corners'
