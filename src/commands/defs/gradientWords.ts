/**
 * The words of the command that adds a gradient to the fill of the selected shapes and takes it off again
 * (./gradientCommand.ts): its one id, the two titles it bears by what a press does, under each the second line
 * that says what another press does, the words it is found by, and why it is greyed: over shapes that draw none,
 * and over a fill that the look of the drawing coloured.
 */

export const GRADIENT_COMMAND = 'style.gradient'
export const ADD_GRADIENT = 'Add a gradient to the fill'
export const REMOVE_GRADIENT = 'Remove the gradient from the fill'
export const GRADIENT_KEYWORDS = 'colour color shade fade blend two colours ombre background'
export const NO_GRADIENT_HERE = 'No selected shape takes a gradient: a plain shape, such as a box or an ellipse, does'
/** Under the title that adds: the same command takes the gradient off. The list reads a command with such a line as one that a second press writes back. */
export const ADD_GRADIENT_AGAIN = 'Again: takes it off'
export const REMOVE_GRADIENT_AGAIN = 'Again: adds one'
/**
 * Why the command waits where the look of the drawing coloured the fill of a selected shape: the look by its name,
 * and the way out by the title of the command that takes the look off. Both are handed in: this file imports nothing.
 */
export const fillIsOfTheLook = (look: string, wayOut: string): string => `The look ${look} coloured this fill: choose "${wayOut}" first, then add the gradient`
