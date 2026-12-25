/**
 * The words of the command that adds a gradient to the canvas and takes it off again
 * (./canvasGradientCommand.ts): its one id, the two titles it bears by what a press does, the words it is found
 * by, and why it waits under a look of the drawing. The second line under each title is the one of the command
 * of the fill (./gradientWords.ts).
 */

export const CANVAS_GRADIENT_COMMAND = 'view.background.gradient'
export const ADD_CANVAS_GRADIENT = 'Add a gradient to the canvas'
export const REMOVE_CANVAS_GRADIENT = 'Remove the gradient from the canvas'
export const CANVAS_GRADIENT_KEYWORDS = 'background backdrop colour color fade blend sky shade two colours'
/**
 * Why the command waits where the look of the drawing colours the canvas: the look by its name, and the way out
 * by the name of the look that takes it off. Both are handed in: this file imports nothing.
 */
export const canvasIsOfTheLook = (look: string, asDrawn: string): string => `The look ${look} colours the canvas: choose ${asDrawn} first`
