import type { ArchDocument, NodeItem } from '../../../model/types'
import { called } from './messagesAndTables.testkit'

/** For the tests of the diagrams that the systems of others open: a shape of the system context, by its name. */
export function onContext(drawing: ArchDocument, name: string): NodeItem {
  const found = Object.values(drawing.nodes).find((node) => called(node) === name)
  if (!found) throw new Error(`the context of the bike share has no shape "${name}"`)
  return found
}
