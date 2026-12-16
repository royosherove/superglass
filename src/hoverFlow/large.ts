/** The most connectors a drawing may have for the dots to move on it. */
export const DOTS_UP_TO = 500

/**
 * True for a large drawing: one with more connectors than the dots move on. There the way of a shape's
 * connectors is shown by arrowheads that stand still, as where less motion is asked, so that the drawing stays
 * smooth while a card is up. Every connector of the open diagram counts, whatever its layer and whether it is
 * shown. It asks for the connectors alone and imports nothing: a browser test reads the number from this file.
 */
export const isLargeDrawing = (doc: { edges: Readonly<Record<string, unknown>> }): boolean => Object.keys(doc.edges).length > DOTS_UP_TO
