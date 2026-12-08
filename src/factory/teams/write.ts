import { everyContent } from '../../model/factory'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { TEAM_FACT, teamKey, teamName } from './team'

/**
 * THE ONE WRITER of a team: a person's menu and an agent's operation both write through these two. Each
 * changes the document it is handed in place (a draft of one `useDoc.apply`: one Undo), and touches the fact
 * `team` alone: every other fact of a shape stays.
 */

/** Sets a shape's fact `team`, or takes it away (null); a bag of facts, or of run properties, left empty goes. */
function setTeam(node: NodeItem, name: string | null): void {
  const { [TEAM_FACT]: _was, ...rest } = node.factory?.facts ?? {}
  const { facts: _facts, ...others } = node.factory ?? {}
  if (name !== null) node.factory = { ...others, facts: { ...rest, [TEAM_FACT]: name } }
  else if (Object.keys(rest).length > 0) node.factory = { ...others, facts: rest }
  else if (Object.keys(others).length > 0) node.factory = others
  else delete node.factory
}

/** Gives the shapes and zones `ids` of one diagram the team `name`, or none (null). */
export function giveTeam(content: Pick<ArchDocument, 'nodes'>, ids: readonly ID[], name: string | null): void {
  for (const id of ids) if (Object.hasOwn(content.nodes, id)) setTeam(content.nodes[id], name)
}

/**
 * Writes the name `to` on every shape and zone, in every diagram, that carries the team `from` in any spelling.
 * `to` may be the name of another team: the two are then one.
 */
export function renameTeam(doc: ArchDocument, from: string, to: string): void {
  for (const content of everyContent(doc)) {
    for (const node of Object.values(content.nodes)) {
      const own = teamName(node.factory?.facts?.[TEAM_FACT])
      if (own !== null && teamKey(own) === teamKey(from)) setTeam(node, to)
    }
  }
}
