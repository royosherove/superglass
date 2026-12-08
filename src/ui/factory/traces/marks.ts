import type { SayOptions } from '../../../factory/traces'

/**
 * How a sentence of the reader's is asked so that the names of the trace in it can be found again (./Said): the
 * reader marks a name through `opts.quote`, and the mark is a character no kept name can hold (the reader cleans
 * every name to one line of text).
 */
export const MARK = '\u0001'

/** What a sentence is asked with so that `Said` finds the names in it. */
export const SAID: SayOptions = { quote: (name) => `${MARK}${name}${MARK}` }
