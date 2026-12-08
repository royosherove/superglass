import { flattenToRoot, subDiagramsOf, trailOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID, Layer } from '../model/types'
import { sameWay } from './history'
import type { Place, Standing } from './history'

/**
 * What stands at a visited place now: is it there to go to, gone, out of a hand's reach (and why), or in another
 * drawing (src/visited/history.ts passes over what is not there). Pure: what a hand reaches, which layers are
 * dimmed, which drawings can be opened again and how each was when it left the stage are handed in by the
 * window's side.
 */

/** Whether a layer of one diagram is dimmed while others are worked on. */
export type Dimmed = (layerId: ID) => boolean

export interface Reach {
  /** Whether a hand reaches a shape or a connector of the OPEN diagram: the app's one rule, asked by the window's side. */
  item: (id: ID) => boolean
  /**
   * Whether a hand will reach an item of a diagram that is NOT open once it is: by what the drawing keeps of that
   * diagram (its layers shown and not locked) and by what was `dimmed` there when it left the stage. An arrow is
   * lit only for a place it can then highlight.
   */
  itemOf: (content: DiagramContent, id: ID, dimmed: Dimmed) => boolean
  /** What is dimmed in the open diagram. */
  dimmed: Dimmed
  /** What was dimmed in a diagram that is not open when it left the stage: `diagram` is null for a drawing's top diagram. */
  dimmedWhenLeft: (drawing: ID, diagram: ID | null) => Dimmed
  /** Whether File, Recent diagrams opens a drawing that is not the open one. */
  drawing: (id: ID) => boolean
  /** A drawing that is not the open one, as it was when it left the stage; undefined where it was never seen to leave. */
  asItLeft: (drawing: ID) => ArchDocument | undefined
}

/** The shapes gone through from the top diagram down to the open one. */
export function openWay(doc: ArchDocument): ID[] {
  return trailOf(doc).map((frame) => frame.viaNodeId)
}

/** A diagram of a drawing: what it holds, its name, and its id (null for the top diagram). */
interface DiagramFound {
  content: DiagramContent
  name: string
  id: ID | null
}

/** A diagram of the drawing by the shapes that lead to it; null where one of them no longer opens a diagram. */
export function diagramAt(doc: ArchDocument, way: readonly ID[]): DiagramFound | null {
  const top = flattenToRoot(doc)
  const inside = subDiagramsOf(top)
  let at: DiagramFound = { content: top, name: top.name, id: null }
  for (const via of way) {
    const opens = at.content.nodes[via]?.explodesTo
    const next = opens === undefined ? undefined : inside[opens]
    if (!next) return null
    at = { content: next, name: next.name, id: next.id }
  }
  return at
}

/** The items of a place that its diagram still holds. */
export function itemsLeft(place: Pick<Place, 'nodeIds' | 'edgeIds'>, content: Pick<DiagramContent, 'nodes' | 'edges'>): { nodeIds: ID[]; edgeIds: ID[] } {
  return { nodeIds: place.nodeIds.filter((id) => content.nodes[id]), edgeIds: place.edgeIds.filter((id) => content.edges[id]) }
}

/** Whether any diagram of the drawing still holds an item of a place, by whatever way: a shape of the place's own way may open it no longer. */
export function inTheDrawing(place: Pick<Place, 'nodeIds' | 'edgeIds'>, doc: ArchDocument): boolean {
  const top = flattenToRoot(doc)
  return [top, ...Object.values(subDiagramsOf(top))].some((diagram) => {
    const left = itemsLeft(place, diagram)
    return left.nodeIds.length + left.edgeIds.length > 0
  })
}

/** How a place stands that is in its diagram and out of a hand's reach. */
type Kept = Extract<Standing, 'hidden' | 'dimmed' | 'out of reach'>

/** The layers an item lies on: a shape's own, a connector's two ends'. */
function layersOf(content: DiagramContent, id: ID): Layer[] {
  const edge = content.edges[id]
  const nodeIds = edge ? [edge.source.nodeId, edge.target.nodeId] : [id]
  return nodeIds.flatMap((nodeId) => content.layers.filter((layer) => layer.id === content.nodes[nodeId]?.layerId))
}

/**
 * Why a hand does not reach one item: `'hidden'` where every layer it lies on is hidden, `'dimmed'` where they
 * are shown and one is dimmed; `'out of reach'` for anything else (a locked layer, "show only", a solid sheet
 * over it, a connector with one end hidden).
 */
function whyKept(content: DiagramContent, id: ID, dimmed: Dimmed): Kept {
  const layers = layersOf(content, id)
  if (layers.length > 0 && layers.every((layer) => !layer.visible)) return 'hidden'
  if (layers.every((layer) => layer.visible) && layers.some((layer) => dimmed(layer.id))) return 'dimmed'
  return 'out of reach'
}

/** Why a hand reaches none of a place's items: the one cause they share, else `'out of reach'`, which holds of each. */
function whyAllKept(content: DiagramContent, ids: readonly ID[], dimmed: Dimmed): Kept {
  const causes = new Set(ids.map((id) => whyKept(content, id, dimmed)))
  return causes.size === 1 ? [...causes][0] : 'out of reach'
}

/** How a place stands in its own drawing. */
type InItsDrawing = Exclude<Standing, 'elsewhere' | 'lost'>

/**
 * What stands at a place of `drawing`, asked of the diagram it lies in. `onStage` is the way of the diagram on
 * the stage, null where the drawing is not the open one: a diagram that is not on the stage is asked as it was
 * when it left.
 */
function standingIn(place: Place, drawing: ArchDocument, reach: Reach, onStage: readonly ID[] | null): InItsDrawing {
  const diagram = diagramAt(drawing, place.way)
  if (!diagram) return 'gone'
  const left = itemsLeft(place, diagram.content)
  const ids = [...left.nodeIds, ...left.edgeIds]
  if (ids.length === 0) return 'gone'
  const open = onStage !== null && sameWay(onStage, place.way)
  const dimmed = open ? reach.dimmed : reach.dimmedWhenLeft(drawing.id, diagram.id)
  if (ids.some(open ? reach.item : (id) => reach.itemOf(diagram.content, id, dimmed))) return 'there'
  return whyAllKept(diagram.content, ids, dimmed)
}

/**
 * What stands at a place: `'gone'` where a shape of its way no longer opens a diagram or none of its items is in
 * that diagram; `'hidden'`, `'dimmed'` or `'out of reach'` where a hand reaches none of its items; else
 * `'there'`. A place of a drawing that is not the open one is `'lost'` where that drawing cannot be opened
 * again; else it is held as that drawing was when it left the stage, and `'elsewhere'` where it stood there to
 * go to. What changed in a drawing while it was closed (an agent, another tab) is known on arrival alone.
 */
export function standingOf(place: Place, doc: ArchDocument, reach: Reach): Standing {
  if (place.drawing === doc.id) return standingIn(place, doc, reach, openWay(doc))
  if (!reach.drawing(place.drawing)) return 'lost'
  const left = reach.asItLeft(place.drawing)
  const stood = left ? standingIn(place, left, reach, null) : 'there'
  return stood === 'there' ? 'elsewhere' : stood
}
