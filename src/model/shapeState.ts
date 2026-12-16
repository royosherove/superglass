import { cleanText } from './line'

/**
 * The state of a shape (`NodeItem.state`): a short word of a person or an agent on where the shape stands. Any
 * short word is a state; the ready ones are offered and nothing is held to them. Two states are the same word
 * where `sameName` (./shapeFilter.ts) says so: their case and their white space are ignored.
 */

/** How long a state may be, in characters. */
export const STATE_MAX_LENGTH = 24

/** The states that are offered ready, in their order. */
export const READY_STATES = ['planned', 'built', 'tested', 'open', 'closed'] as const

/** Text a drawing keeps as a state: 1 to 24 characters on one line, as a name is cleaned, with no space around it. */
export function isState(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.length <= STATE_MAX_LENGTH && cleanText(value, 'name').trim() === value
}
