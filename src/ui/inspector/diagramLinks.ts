import { similarNodes, subDiagramsOf, trailOf } from '../../model/diagrams'
import type { SimilarBy } from '../../model/diagrams'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../../model/types'

/**
 * What the panel and the toolbar need to know about the diagram inside a shape ("exploding" a shape into a
 * diagram of its own, docs/ARCHITECTURE.md §4.10): whether it has one, which diagrams it could use instead,
 * and which shapes like it could share it. Pure: the edits themselves are in edits.ts and quickActions.ts.
 */

/** The diagram a shape explodes into, or undefined when it has none (a link to a diagram that is gone counts as none). */
export function diagramInside(doc: ArchDocument, node: NodeItem | undefined): SubDiagram | undefined {
  return node?.explodesTo ? subDiagramsOf(doc)[node.explodesTo] : undefined
}

/**
 * The diagrams a shape of the open diagram could be given, by name. The open diagram and the ones it is inside
 * of are left out: a diagram cannot be opened inside itself, so such a link could never be followed from here.
 */
export function linkableDiagrams(doc: ArchDocument): SubDiagram[] {
  const around = new Set<ID>()
  if (doc.openDiagramId) around.add(doc.openDiagramId)
  for (const frame of trailOf(doc)) if (frame.diagramId) around.add(frame.diagramId)
  return Object.values(subDiagramsOf(doc))
    .filter((diagram) => !around.has(diagram.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

interface SimilarChoice {
  by: SimilarBy
  /** The row's name in the panel. */
  label: string
  /** Completes "shapes …" in a sentence. */
  which: string
}

/** The four meanings of "the same", in the order they are offered. */
export const SIMILAR_CHOICES: readonly SimilarChoice[] = [
  { by: 'type', label: 'Same type', which: 'of the same type' },
  { by: 'shape', label: 'Same shape', which: 'of the same shape' },
  { by: 'text', label: 'Same text', which: 'with the same text' },
  { by: 'colour', label: 'Same colour', which: 'of the same colour' },
]

export interface SimilarRow extends SimilarChoice {
  /** How many other shapes of the open diagram are the same in this way. */
  matches: number
  /** The ones among them that do not use this shape's diagram yet: what applying it would change. */
  pending: ID[]
  /** How many of those have a diagram of their own now, which applying would take the place of. */
  replaces: number
}

/** For each meaning of "the same": the other shapes of the open diagram that this shape's diagram could be applied to. */
export function similarRows(doc: ArchDocument, node: NodeItem): SimilarRow[] {
  return SIMILAR_CHOICES.map((choice) => {
    const matches = similarNodes(doc, node, choice.by)
    const pending = matches.filter((other) => other.explodesTo !== node.explodesTo)
    return {
      ...choice,
      matches: matches.length,
      pending: pending.map((other) => other.id),
      replaces: pending.filter((other) => diagramInside(doc, other)).length,
    }
  })
}

function shapes(count: number): string {
  return count === 1 ? '1 shape' : `${count} shapes`
}

/** The count shown in a row: how many other shapes match. */
export function matchText(row: SimilarRow): string {
  return row.matches === 0 ? 'None' : shapes(row.matches)
}

/** One or two sentences for a row's tooltip: what its button would do, or why there is nothing for it to do. */
export function applyHint(row: SimilarRow): string {
  if (row.matches === 0) return `No other shapes ${row.which} in this diagram.`
  const count = row.pending.length
  if (count === 0) {
    return row.matches === 1 ? `The other shape ${row.which} already uses it.` : `The ${row.matches} other shapes ${row.which} already use it.`
  }
  // Some already share it: say how many more. Otherwise name the whole group.
  const whom =
    count < row.matches
      ? `${count} more ${count === 1 ? 'shape' : 'shapes'}`
      : count === 1
        ? 'the other shape'
        : `the ${count} other shapes`
  const sentence = `Use this diagram for ${whom} ${row.which}.`
  if (row.replaces === 0) return sentence
  const replaced =
    count === 1
      ? 'the diagram that shape has'
      : row.replaces === count
        ? 'the diagrams they have'
        : row.replaces === 1
          ? 'the diagram one of them has'
          : `the diagrams ${row.replaces} of them have`
  return `${sentence} It takes the place of ${replaced} now.`
}

/** How many shapes share a diagram, in a sentence. `links` counts every shape in the document that opens it. */
export function usageText(links: number): string {
  return links <= 1 ? 'Only this shape uses it.' : `${shapes(links)} use it.`
}

/** What removing the diagram from one shape does to the diagram itself, which depends on who else uses it. */
export function removeHint(links: number): string {
  if (links <= 1) return 'Nothing else uses this diagram, so it is deleted with everything in it. Undo brings it back.'
  return `This shape stops opening it. The other ${links === 2 ? 'shape keeps' : `${links - 1} shapes keep`} it.`
}
