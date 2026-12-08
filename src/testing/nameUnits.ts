import { NAME } from '../name.mjs'

/**
 * How long a sentence that says the product's name is: its units besides the name, and the display name as it
 * is declared each time that the name stands in the sentence. A row that holds a sentence's length reckons its
 * figure by this, so that it holds for today's name and for the next one.
 */
export const unitsWithName = (besides: number, times: number): number => besides + times * NAME.display.length
