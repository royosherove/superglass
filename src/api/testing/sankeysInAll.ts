import { createDocument, createNode } from '../../model/defaults'
import { SANKEY_LIMITS, sankeysOf } from '../../model/sankey'
import { band, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, DiagramContent, ID } from '../../model/types'
import { applyOps } from '../ops'

/*
 * Drawings that hold as many Sankeys as a document may, or nearly: ten diagrams inside shapes beside the main
 * one. Made by hand, so that a row pays for the batch that it tries and not for two thousand that came before.
 */

const IN_A_DIAGRAM = SANKEY_LIMITS.sankeys
const INSIDE = Array.from({ length: SANKEY_LIMITS.sankeysOfDocument / IN_A_DIAGRAM }, (_, at) => `nBox${at}`)

/** What a batch is refused with that would leave more Sankeys in the document than its file keeps. */
export const NO_MORE_SANKEYS_IN_ALL = 'This drawing holds 2,000 Sankeys in all at the most, so nothing was changed. Remove some first.'

/** One more Sankey of one band, in the main diagram or in the one that a shape opens. */
export const oneMore = (diagram?: ID): object => ({ op: 'setSankey', ...(diagram !== undefined && { diagram }), links: [{ from: 'A', to: 'B', value: 1 }] })

/** Lays Sankeys of one band each into a diagram by hand, numbered from `from`: the ids are of the whole document. */
function fill(content: DiagramContent, from: number, count: number): void {
  const sankeys = { ...content.sankeys }
  for (let n = from; n < from + count; n++) {
    for (const end of ['a', 'b']) content.nodes[`${end}${n}`] = createNode({ id: `${end}${n}`, layerId: content.layers[0].id, x: 0, z: 0, label: end })
    content.edges[`e${n}`] = band(`sk${n}`, [`a${n}`, `b${n}`, 1], `e${n}`)
    sankeys[`sk${n}`] = sankeyRecord(`sk${n}`)
  }
  if (count > 0) content.sankeys = sankeys
}

/** A drawing of ten diagrams inside shapes beside its main one, with so many Sankeys in each, the main one first. */
function drawingOf(held: readonly number[]): { doc: ArchDocument; inside: ID[] } {
  const boxes = INSIDE.flatMap((id) => [{ op: 'addShape', label: id, id }, { op: 'createSubDiagram', shape: id }])
  const doc = structuredClone(applyOps(createDocument('Whole'), boxes).doc)
  const inside = Object.keys(doc.diagrams ?? {})
  let from = 1
  ;[doc, ...inside.map((id) => (doc.diagrams ?? {})[id])].forEach((content, at) => {
    fill(content, from, held[at] ?? 0)
    from += held[at] ?? 0
  })
  return { doc, inside }
}

/** The main diagram and eight of those inside shapes full, with what the ninth and the tenth of them hold: 2,000 Sankeys where nothing is said. */
export const full = (tenth = 0, ninth: number = IN_A_DIAGRAM): ReturnType<typeof drawingOf> => drawingOf([...Array.from({ length: 9 }, () => IN_A_DIAGRAM), ninth, tenth])

/** How many Sankeys a document holds in all its diagrams. */
export const inAll = (doc: ArchDocument): number => [doc, ...Object.values(doc.diagrams ?? {})].reduce((all, content) => all + sankeysOf(content).length, 0)
