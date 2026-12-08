import { resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, EdgeFactory, EdgeItem, LinkRole } from '../../model/types'
import type { FactoryGraph, Link } from '../engine/types'
import { linkSays, roleSentence } from './setup'
import type { LinkSaid } from './setup'

/**
 * What a connector IS, said once for every place that says it (a pointer at rest on a line shows what the
 * line is and what it joins): the Design tab's sentence under "This is" and the
 * card that comes to a pointer at rest on a connector both ask here, so the two cannot say two things. Pure: a
 * document and the engine's graph in, words out.
 */

/**
 * The connector as the engine has it; when the engine has not read it, the same thing put together here. The
 * engine makes a relation of a connector at a shape that takes no part: here it stays what it is said to be,
 * as "This is" shows it, and `idleEnd` says that nothing travels. `scope`: the diagram on the stage as a run
 * names it; `said`: what is stored on the connector laid over what the drawing says.
 */
export function linkAsSaid(graph: FactoryGraph, scope: string, edge: EdgeItem, said: EdgeFactory): Link {
  const prefix = scope === '' ? '' : `${scope}/`
  const read = graph.links.get(prefix + edge.id)
  if (read) return read.role === said.role ? read : { ...read, role: said.role }
  return {
    ...said,
    id: prefix + edge.id,
    edgeId: edge.id,
    diagram: null,
    from: prefix + edge.source.nodeId,
    to: prefix + edge.target.nodeId,
    label: edge.label,
  }
}

/** The name of the end of a connector that takes no part in a run, when the connector is more than a relation. */
export function idleEnd(doc: ArchDocument, graph: FactoryGraph, link: Link, edge: EdgeItem, role: LinkRole): string | null {
  if (role === 'link') return null
  for (const [node, station] of [
    [doc.nodes[edge.source.nodeId], link.from],
    [doc.nodes[edge.target.nodeId], link.to],
  ] as const) {
    if (node && resolveNodeFactory(doc, node).role === 'none') return graph.stations.get(station)?.label || node.label.replace(/\s+/g, ' ').trim() || 'A shape'
  }
  return null
}

/** Said of a connector at a shape that takes no part in a run, whatever the connector is said to be. */
export function idleWords(name: string): string {
  return `${name} takes no part in a run, so nothing travels here: in a run this is a relation.`
}

/**
 * The sentence under "This is" for ONE connector: what it means for the two shapes it joins, by name; or, where
 * a shape at one of its ends takes no part in a run, that nothing travels there.
 */
export function thisIsWords(doc: ArchDocument, graph: FactoryGraph, scope: string, edge: EdgeItem, said: EdgeFactory): string {
  const link = linkAsSaid(graph, scope, edge, said)
  const idle = idleEnd(doc, graph, link, edge, said.role)
  return idle === null ? roleSentence(link, graph) : idleWords(idle)
}

/** What a connector says of itself that no sentence of its card says: a share of its own, how often a call is made, that it lets go while it waits. */
const TAGS_ALONE: ReadonlySet<LinkSaid['about']> = new Set(['share', 'times', 'parks'])

/** What only the tags of a connector say, in the tags' own words (`linkSays`): "×2", "×8 · parks", "30%"; '' where they say none. */
export function tagsAloneWords(link: Link, graph: FactoryGraph): string {
  return linkSays(link, graph)
    .filter((say) => TAGS_ALONE.has(say.about))
    .map((say) => say.text)
    .join(' · ')
}
