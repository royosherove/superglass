/**
 * What a shape is named by where its label is drawn too small to read. A label of several typed lines is a name
 * and more: the name of a class over its rows, of a system over its kind and what it does. Made readable whole,
 * it would be larger than its shape and lie over the shape's neighbours.
 */

/**
 * The most typed lines of a label that its readable name says whole. Two: a break in a label of two lines is a
 * person's break inside the name ("Deploy to" over "staging"), and two lines are what a readable name may take
 * (`wordsOnTwoLines`).
 */
export const NAME_LINES_WHOLE = 2

/**
 * The words of a label's readable name. `label` is the label as it is drawn (`displayText`), so its first line
 * has words. While it has no more typed lines than `NAME_LINES_WHOLE` the name is the label, `whole`. A longer
 * label is named by its first line alone; a line the drawing wraps is not a typed one. The name then says less
 * than the label, so the shape keeps its label drawn and the name stands beside it (`NameAsk.labelStays`).
 */
export function readableName(label: string): { text: string; whole: boolean } {
  const lines = label.split('\n')
  return lines.length <= NAME_LINES_WHOLE ? { text: label, whole: true } : { text: lines[0].trimEnd(), whole: false }
}
