import { flattenToRoot, subDiagramsOf, trailOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../model/types'

/**
 * The drawings of a document other than the open one, for the finder: the diagrams inside shapes and, from inside
 * one, the drawings above and beside it; each with the way of shapes to it. READ LIVE: while a diagram inside is
 * open, its own entry among the document's diagrams is out of date, and so are those of the drawings above it
 * (src/model/types.ts, on `ArchDocument`); so every drawing is read off the document with its top drawing open
 * (`flattenToRoot`), which holds each as it is now. A diagram that no shape opens is not among them: there is no
 * way to go to it.
 */

/** Where an item of another drawing is. */
export interface Where {
  /** That drawing: null for the document's top drawing. */
  diagram: ID | null
  /** Its name, as a row says it. */
  name: string
  /** The shapes to go in through, one inside the other from the top drawing down; none for the top drawing. */
  way: readonly ID[]
}

/** Another drawing of the document, and what it holds. */
export interface OtherDrawing {
  where: Where
  content: DiagramContent
}

/** Shapes in the order a person reads their diagram. */
type Order = (content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[]) => NodeItem[]

/**
 * The document's other drawings. THE WAY to each: the drawings the person came through keep the road the person
 * took (going there goes back up it); every other is reached by the fewest shapes from a drawing reached before
 * it, the top drawing first and then the person's road, the shapes of each read in the order a person reads
 * them. So a diagram that several shapes open is entered through the first of them as its drawing is read.
 */
export function otherDrawings(doc: ArchDocument, order: Order): OtherDrawing[] {
  const top = flattenToRoot(doc)
  const inside = subDiagramsOf(top)
  const open = doc.openDiagramId ?? null
  const reached: OtherDrawing[] = [{ where: { diagram: null, name: top.name, way: [] }, content: top }]
  const seen = new Set<ID>()
  const reach = (diagram: ID, way: readonly ID[]): void => {
    if (seen.has(diagram) || !Object.hasOwn(inside, diagram)) return
    seen.add(diagram)
    reached.push({ where: { diagram, name: inside[diagram].name, way }, content: inside[diagram] })
  }
  const trail = trailOf(doc)
  trail.forEach((_, depth) => {
    const entered = depth + 1 < trail.length ? trail[depth + 1].diagramId : open
    if (entered !== null) reach(entered, trail.slice(0, depth + 1).map((above) => above.viaNodeId))
  })
  for (let at = 0; at < reached.length; at++) {
    const { where, content } = reached[at]
    for (const node of order(content, Object.keys(content.nodes))) if (node.explodesTo !== undefined) reach(node.explodesTo, [...where.way, node.id])
  }
  return reached.filter((drawing) => drawing.where.diagram !== open)
}
