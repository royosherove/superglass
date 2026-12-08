import { allNodes, flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, Color, DiagramContent, ID, MarkForm, NodeItem, StationId, WorkMark } from '../model/types'
import { nextLook, sameLook } from './colours'
import type { Travels } from './words'

/**
 * Which shapes of a document are marked (`NodeItem.mark`), and the three edits of a mark. A mark is the
 * document's and is never stored empty: a shape has one with a colour, or none.
 */

/** What is read of a shape as a run knows it: which shape of which diagram it is. The engine's `Station` is one. */
export interface MarkedPlace {
  nodeId: ID
  /** The diagram the shape is in: null for the main one. */
  diagram: ID | null
}

/** How many shapes of the document are marked, in all of its diagrams. */
export function countMarks(doc: ArchDocument): number {
  return allNodes(doc).filter(({ node }) => node.mark !== undefined).length
}

/** The marked shapes of a document by the ids a run knows shapes by. */
export function markedStations(doc: ArchDocument, stations: ReadonlyMap<StationId, MarkedPlace>): ReadonlyMap<StationId, WorkMark> {
  const main = flattenToRoot(doc)
  const inside = subDiagramsOf(main)
  const marked = new Map<StationId, WorkMark>()
  for (const [id, { nodeId, diagram }] of stations) {
    const content: DiagramContent | undefined = diagram === null ? main : inside[diagram]
    const mark = content?.nodes[nodeId]?.mark
    if (mark) marked.set(id, mark)
  }
  return marked
}

/** What is changed of a mark: the parts named. Null takes a glyph or a form off again; the colour can only change. */
export interface MarkChange {
  color?: Color
  glyph?: string | null
  form?: MarkForm | null
}

/**
 * Changes the mark of one shape: the parts named are set and the rest of the mark stays; with null, the mark
 * goes. A shape with no mark gets one where the change says a colour. False: it has none and the change says
 * no colour, so the shape stays as it is, since a mark is never without its colour.
 */
export function changeMark(node: NodeItem, change: MarkChange | null): boolean {
  if (change === null) {
    delete node.mark
    return true
  }
  const color = change.color ?? node.mark?.color
  if (color === undefined) return false
  const mark: WorkMark = { ...node.mark, color }
  if (change.glyph === null) delete mark.glyph
  else if (change.glyph !== undefined) mark.glyph = change.glyph
  if (change.form === null) delete mark.form
  else if (change.form !== undefined) mark.form = change.form
  node.mark = mark
  return true
}

/** Changes the marks of these shapes of a diagram (`changeMark`), each as far as it can be. */
export function markShapes(content: DiagramContent, ids: readonly ID[], change: MarkChange | null): void {
  for (const id of ids) {
    const node = content.nodes[id]
    if (node) changeMark(node, change)
  }
}

/**
 * Gives each of these shapes that has no mark one of its own, in a look that the marks of the diagram do not
 * have yet while one is left (`nextLook`: a colour, and for tiles, once the colours are all taken, a colour
 * again in a form of its own). A shape that has a mark keeps it. Returns how many it marked.
 */
export function markEach(content: DiagramContent, ids: readonly ID[], travels: Travels): number {
  const used = Object.values(content.nodes).flatMap((node) => node.mark ?? [])
  let marked = 0
  for (const id of ids) {
    const node = content.nodes[id]
    if (!node || node.mark) continue
    node.mark = nextLook(used, travels)
    used.push(node.mark)
    marked++
  }
  return marked
}

/** How the marked ones of some shapes are told from each other. */
export interface ToldApart {
  /** Two of them have one colour and are told by their forms. */
  byForm: boolean
  /** Those that look the same as another of them, in their order: nothing tells what leaves one from what leaves the other. */
  alike: NodeItem[]
}

/** How the marked ones of these shapes of a diagram are told from each other, by what travels there (`sameLook`). */
export function toldApart(content: DiagramContent, ids: readonly ID[], travels: Travels): ToldApart {
  const marked = ids.flatMap((id) => {
    const node = content.nodes[id]
    return node?.mark ? [{ node, mark: node.mark }] : []
  })
  const others = (one: (typeof marked)[number]) => marked.filter((other) => other !== one)
  return {
    byForm: marked.some((one) => others(one).some((other) => sameLook(one.mark, other.mark, 'data') && !sameLook(one.mark, other.mark, travels))),
    alike: marked.filter((one) => others(one).some((other) => sameLook(one.mark, other.mark, travels))).map(({ node }) => node),
  }
}

/** Takes away every mark of the document: of the diagram that is open, of those under it and of every other. */
export function clearMarks(doc: ArchDocument): void {
  const contents: DiagramContent[] = [doc, ...(doc.trail ?? []), ...Object.values(doc.diagrams ?? {})]
  for (const content of contents) {
    for (const node of Object.values(content.nodes)) if (node.mark) delete node.mark
  }
}
