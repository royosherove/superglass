/**
 * The canvas under a look of the whole drawing, in the words that a person reads: the names of the three looks,
 * and why a gradient of the canvas waits where a look colours the canvas. The command of a person
 * (../commands/defs/canvasGradientCommand.ts) and the operation of an agent (`setSettings`) both say it from
 * here; whether a look colours the canvas is asked of `lookOfTheCanvas` (./palette.ts).
 *
 * This file imports nothing: a browser test reads the words of the command, and with them this file.
 */

/** The three choices of the look of a drawing as a person reads them. */
export const LOOK_NAMES = { none: 'As drawn', dark: 'Dark', neon: 'Neon' } as const

/**
 * Why a gradient of the canvas waits where the look of the drawing colours the canvas: the look by its name, and
 * the way out by the name of the look that takes it off.
 */
export const canvasIsOfTheLook = (look: string, asDrawn: string): string => `The look ${look} colours the canvas: choose ${asDrawn} first`

/** That sentence for a look that colours a canvas, in the names that a person reads. */
export const canvasWaitsUnder = (look: Exclude<keyof typeof LOOK_NAMES, 'none'>): string => canvasIsOfTheLook(LOOK_NAMES[look], LOOK_NAMES.none)

/** Why a diagram inside a shape shows no colour of its own under a look of the drawing, with the same way out. */
export const drawingIsOfTheLook = (look: Exclude<keyof typeof LOOK_NAMES, 'none'>): string => `The look ${LOOK_NAMES[look]} colours every diagram: choose ${LOOK_NAMES.none} first`
