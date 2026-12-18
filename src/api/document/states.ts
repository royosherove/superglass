import { statesShown } from '../../cornerMark/key'
import { stateSaid } from '../../cornerMark/said'
import type { NodeItem } from '../../model/types'
import { nameOf } from '../../model/unwrap'

/** What the document says of the states of the shapes: after the name of a shape, and counted in one line. Pure. */

/** A shape as its layer lists it: its name and, where it has a state, the state after it: "Coding agent (planned)". */
export function shapeListed(node: NodeItem): string {
  const state = node.state === undefined ? '' : stateSaid(node.state)
  return state === '' ? nameOf(node) : `${nameOf(node)} (${state})`
}

/**
 * The states in use among these shapes in one line, each with how many shapes have it, as the key under an
 * exported drawing says them: "States: planned (12), built (5), and 4 more." '' where no shape has a state.
 */
export function statesCounted(shapes: Iterable<{ state?: string }>): string {
  const { rows, more } = statesShown(shapes)
  if (rows.length === 0) return ''
  const said = rows.map(({ word, count }) => `${word} (${count})`)
  return `States: ${[...said, ...(more > 0 ? [`and ${more} more`] : [])].join(', ')}.`
}
