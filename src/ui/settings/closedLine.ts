/**
 * What a line of Settings says of the values behind it while it is closed, so that a setting is read without
 * opening its line. A part hands its settings (`closedSays` of ./part.ts), each in the words that stand beside
 * the label of its value, and the ONE function here makes a line of them. Pure: the dialog draws the line.
 */

/** One setting as a closed line says it. */
export interface SaidValue {
  /** The value in a few words. */
  words: string
  /** Whether it is the value that the app opens with. */
  usual: boolean
}

/** The most values that a line says: more would not stand on the heading's line at the largest interface text. */
const MOST_SAID = 2

/** Words with their first letter turned. */
const firstLetter = (words: string, turned: (letter: string) => string): string => turned(words.charAt(0)) + words.slice(1)

/**
 * The line of these settings, which come in the order of their rows: first those that differ from what the app
 * opens with, then the usual ones, two at the most, parted by a comma. The first begins with a capital and the
 * second with a small letter. Empty where there is no setting to say.
 */
export function closedLine(values: readonly SaidValue[]): string {
  const said = [...values.filter(({ usual }) => !usual), ...values.filter(({ usual }) => usual)].slice(0, MOST_SAID)
  return said.map(({ words }, at) => firstLetter(words, (letter) => (at === 0 ? letter.toUpperCase() : letter.toLowerCase()))).join(', ')
}

/** A value of a list as a closed line says it: the words that the list gives it for the line, else its label. */
export function onLineOf<Value>(list: readonly { value: Value; label: string; onLine?: string }[], value: Value): string {
  const { label, onLine = label } = list.find((one) => one.value === value)!
  return onLine
}
