import { factoryGraph, stageScope } from '../../factory'
import type { FactoryGraph } from '../../factory/engine/types'
import { idleEnd, linkAsSaid, tagsAloneWords, thisIsWords } from '../../factory/words/lineIs'
import { resolveEdgeFactory } from '../../model/factory'
import { meaningOf, meaningReads } from '../../model/lineMeaning'
import { joinedBy } from '../../model/neighbours'
import type { Joins } from '../../model/neighbours'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { shapeName } from '../wrap/words'
import { graphAsDrawn } from './graphAsDrawn'

/**
 * What the card of a connector reads (a pointer that rests on a line is shown the line and the shapes it
 * joins, as a shape's card shows a shape): the connector, the two shapes it
 * joins as the stage draws them, and what it is in a run, read ONCE from the stores for every part of the card
 * that says it. The graph and the scope come by the runtime's own door; the sentences are the Design tab's
 * (src/factory/words/lineIs.ts).
 */

/** A connector of the drawing on the stage as its card says it. */
export interface Line extends Joins {
  /** The graph of the drawing on the stage: the kinds of work are named from it. */
  graph: FactoryGraph
  /** The Design tab's sentence under "This is". */
  is: string
  /** What only its tags say: "×2 · parks"; '' where they say none. */
  tags: string
  /** Work can travel it in a run: it is more than a relation, and both shapes it joins take part. */
  travels: boolean
}

function read(doc: ArchDocument, id: ID): Line | undefined {
  const joins = joinedBy(doc, id)
  if (!joins) return undefined
  const scope = stageScope()
  const graph = graphAsDrawn(factoryGraph())
  const said = resolveEdgeFactory(doc, joins.edge)
  const link = linkAsSaid(graph, scope, joins.edge, said)
  return {
    ...joins,
    graph,
    is: thisIsWords(doc, graph, scope, joins.edge, said),
    tags: tagsAloneWords(link, graph),
    travels: said.role !== 'link' && idleEnd(doc, graph, link, joins.edge, said.role) === null,
  }
}

/**
 * What the connector `id` says of its two shapes, each by its name whole on one line, as a sentence; '' where it
 * says no word of the table or joins no two shapes. It asks no graph of a run, so both interfaces say it alike.
 */
export function meansWords(doc: ArchDocument, id: ID): string {
  const joins = joinedBy(doc, id)
  const word = joins && meaningOf(joins.edge)
  return joins && word ? `${meaningReads(word, shapeName(joins.from), shapeName(joins.to))}.` : ''
}

/** The last answer: a card asks for one connector of one document many times while it stands. */
let last: { doc: ArchDocument; id: ID; line: Line | undefined } | null = null

/** The connector `id` of the drawing on the stage as its card says it; undefined where it joins no two shapes of it. */
export function lineNow(id: ID): Line | undefined {
  const doc = withShapesOnStage(useDoc.getState().doc)
  if (last === null || last.doc !== doc || last.id !== id) last = { doc, id, line: read(doc, id) }
  return last.line
}
