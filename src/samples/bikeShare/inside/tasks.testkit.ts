import type { ArchDocument, NodeItem } from '../../../model/types'
import { called } from './messagesAndTables.testkit'

/** For the tests of the tasks that the two people of the bike share open. */

/** The person of the system context that a row names, by its name. */
export function person(drawing: ArchDocument, name: string): NodeItem {
  const found = Object.values(drawing.nodes).find((node) => called(node) === name)
  if (!found) throw new Error(`the system context of the bike share has no "${name}"`)
  return found
}
