import { statesShown } from '../../cornerMark/key'
import { stateSaid } from '../../cornerMark/said'
import { accountIdShown } from '../../model/accountId'
import type { NodeItem } from '../../model/types'
import { nameByWords } from '../../model/nameByWords'

/**
 * What the document says of a shape after its name: its state, and the id of the account that an account zone
 * stands for. And the states of the shapes counted in one line. Pure.
 */

/**
 * A shape as its layer lists it: its name and, in one pair of brackets after it, its state where it has one
 * and the id of an account zone as it is shown (`accountIdShown`): "Coding agent (planned)", "Payments
 * (planned, account id 123456789012)". The name alone where it has neither.
 */
export function shapeListed(node: NodeItem): string {
  const state = node.state === undefined ? '' : stateSaid(node.state)
  const id = accountIdShown(node)
  const said = [...(state === '' ? [] : [state]), ...(id === undefined ? [] : [`account id ${id}`])]
  return said.length === 0 ? nameByWords(node) : `${nameByWords(node)} (${said.join(', ')})`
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
