/**
 * The words of the plate of a reader who is inside a shape (./insidePlate.tsx): where they are, the way out,
 * and what a press is told on a shape that holds the diagram they are in. The app says the first two on the
 * place line of its simple interface and the third on the card of a shape; they stand here a second time
 * because the viewer loads neither file, and rows hold each to the words of the app. The last two, how to go in, are the
 * viewer's own: they stand on the line of how to turn the view (./turnHint.tsx).
 */
export const INSIDE_WORDS = { inside: 'Inside', out: 'Out', here: 'This is the diagram you are in', click: 'Click a shape with a small mark in its corner to see inside it.', tap: 'Tap a shape with a small mark in its corner to see inside it.' } as const
