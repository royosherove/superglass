import { explainItems } from '../model/explanation'
import type { ArchDocument, ExplanationBlock, ExplanationRun } from '../model/types'

/**
 * Explanations for a built example: what a person reads when they ask about a shape or a connector.
 *
 * The builder has no call for them, so they are laid on the document it built. A table says which shapes and
 * connectors show which words, by the keys they were drawn with. An explanation's id is written from those keys
 * and never made up, so that an example is the same document at every load.
 */

/** A list under its title. */
export interface Points {
  title: string
  points: readonly string[]
}

/** One explanation: the shapes and connectors that show it, by their keys, and what it says. */
export interface Explained {
  /** The key of the diagram inside that the items are in. Left out: the main diagram. */
  in?: string
  shapes?: readonly string[]
  /** Connectors by their keys: `<source>_to_<target>`, or the key the link was given. */
  links?: readonly string[]
  /** What the id is written from, `x_<diagram key>_<as>`, where several items show one. Left out: the key of the first item. */
  as?: string
  /** In order: a string is a paragraph, and a list comes under its title. */
  says: ReadonlyArray<string | Points>
}

const plain = (words: string): ExplanationRun[] => [{ text: words }]

function blocksOf(says: Explained['says']): ExplanationBlock[] {
  return says.flatMap((part): ExplanationBlock[] =>
    typeof part === 'string'
      ? [{ block: 'text', runs: plain(part) }]
      : [
          { block: 'heading', runs: plain(part.title) },
          { block: 'list', ordered: false, items: part.points.map(plain) },
        ],
  )
}

function fail(doc: ArchDocument, message: string): never {
  throw new Error(`Sample "${doc.name}": ${message}`)
}

/**
 * Lays the explanations of a table on a document the builder built, in place, and returns that document. A
 * mistake is refused loudly, as the builder refuses its own: a diagram that is not there, a key that names no
 * shape or connector, an explanation that nothing shows or that says nothing, and an id written twice.
 */
export function explain(doc: ArchDocument, table: readonly Explained[]): ArchDocument {
  for (const { in: diagram, shapes = [], links = [], as, says } of table) {
    // The builder's own ids: `g_<diagram>`, and inside a diagram every id carries the diagram's key.
    const scope = diagram === undefined ? '' : `${diagram}_`
    const content = diagram === undefined ? doc : doc.diagrams?.[`g_${diagram}`]
    if (!content) fail(doc, `an explanation is in the unknown diagram "${diagram}"`)
    const key = as ?? shapes[0] ?? links[0]
    if (key === undefined) fail(doc, 'an explanation names no shape and no connector')
    if (says.length === 0) fail(doc, `the explanation of "${key}" says nothing`)
    const nodeIds = shapes.map((shape) => `n_${scope}${shape}`)
    const edgeIds = links.map((link) => `e_${scope}${link}`)
    for (const id of nodeIds) if (!Object.hasOwn(content.nodes, id)) fail(doc, `an explanation names the unknown shape "${id}"`)
    for (const id of edgeIds) if (!Object.hasOwn(content.edges, id)) fail(doc, `an explanation names the unknown connector "${id}"`)
    const id = `x_${scope}${key}`
    if (doc.explanations && Object.hasOwn(doc.explanations, id)) fail(doc, `the explanation "${id}" is written twice (give the second an "as")`)
    explainItems(doc, content, nodeIds, edgeIds, { id, blocks: blocksOf(says) })
  }
  return doc
}
