/**
 * The words of the row "Corner radius" of the Design tab (./CornerRadiusRow.tsx): its label, what a listener
 * hears of its number and of its button, and the one sentence under it. This file imports nothing.
 */
export const CORNER_RADIUS = 'Corner radius'
export const CORNER_RADIUS_OF_SHAPES = 'Corner radius of the selected shapes'
export const REMOVE_CORNER_RADIUS = 'Remove the corner radius from the selected shapes'

/**
 * What the row says while the stage draws less than a shape says: a corner is never wider than half of the
 * short side. With the radius that is drawn where the row is about one shape.
 */
export const drawnLessSays = (drawn?: number): string => (drawn === undefined ? 'Some are drawn as half of their short side' : `Drawn as ${drawn}, half of the short side`)
