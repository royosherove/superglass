import { cleanText, withoutLoneHalves } from './line'

/**
 * The state of a shape (`NodeItem.state`): a short word of a person or an agent on where the shape stands. Any
 * short word is a state; the ready ones are offered and nothing is held to them. Two states are the same word
 * where `sameName` (./shapeFilter.ts) says so: their case and their white space are ignored.
 */

/**
 * How long a state may be, in characters as the `length` of a text counts them, which is how a label is
 * measured: a letter that is a pair of surrogates is two. Whoever takes a state measures it so.
 */
export const STATE_MAX_LENGTH = 24

/** The states that are offered ready, in their order. */
export const READY_STATES = ['planned', 'built', 'tested', 'open', 'closed'] as const

/**
 * A text that says nothing: it holds only white space and marks of no width (a no-width space, a joiner, a
 * byte-order mark, a soft hyphen, a filler, a mark of direction, a selector of a variant, a tag), by the
 * property with which Unicode names what is drawn as nothing.
 */
export const SAYS_NOTHING = /^[\s\p{Default_Ignorable_Code_Point}]*$/u

/**
 * A text as a drawing keeps it as a state: on one line, as a name is cleaned, with no half of a pair of
 * surrogates whose other half is not beside it, and with no space around it. A text that says nothing is no
 * state. It is not cut: how long a state may be is held by whoever takes it.
 */
export function stateOf(written: string): string | undefined {
  const state = withoutLoneHalves(cleanText(written, 'name')).trim()
  return SAYS_NOTHING.test(state) ? undefined : state
}

/** Text a drawing keeps as a state: 1 to 24 characters as `stateOf` keeps them. */
export function isState(value: unknown): value is string {
  return typeof value === 'string' && value.length <= STATE_MAX_LENGTH && stateOf(value) === value
}
