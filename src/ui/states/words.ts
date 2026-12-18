/**
 * The words of the card "States" of the stage. This file imports nothing: a browser case reads it as it is.
 */

/** The name of the card and of its list. */
export const STATES_TITLE = 'States'

/** A row as a screen reader says it: "planned, 12 shapes". */
export function rowSaid({ word, count }: { word: string; count: number }): string {
  return `${word}, ${count} ${count === 1 ? 'shape' : 'shapes'}`
}

/** The last row of a key that has more states than rows: "and 4 more". */
export function moreSaid(more: number): string {
  return `and ${more} more`
}
