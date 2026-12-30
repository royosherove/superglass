import { subDiagramsOf } from '../../model/diagrams'
import { homeLoopsOf } from '../../model/homeLoop'
import type { WornMark } from '../../cornerMark/worn'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../../model/types'
import { piecesOf } from './halfShown'
import { keyLines, keyOfMarks } from './key'
import { marksWritten } from './symbols'
import type { FlatConnector, FlatDiagram } from './types'

/**
 * The most points that one corner of a line brings: a corner is drawn as an arc of 24 chords at the most
 * (`roundCorners`, geometry/path.ts), so a bend counts as one however finely it is rounded.
 */
const POINTS_A_BEND = 25

/** A connector as a writer lays it: one for its line and one more for each bend, reckoned from the points between its two ends. */
function lineDrawn(connector: FlatConnector): number {
  // With one end on the page it is drawn as its pieces (./halfShown.ts): each is a line of its own.
  if (connector.pieces) return piecesOf(connector).reduce((sum, piece) => sum + lineDrawn(piece), 0)
  return 1 + Math.ceil(Math.max(0, connector.points.length - 2) / POINTS_A_BEND)
}

/**
 * How much the pages of an export draw, as one whole number: on every layer of every page one for each shape
 * and one more for each mark at its corners and for its sign, one for each connector and one more for each of its bends, and one
 * for each stretch of a loop; and one for each line of the key of a page that carries one. Something
 * that stands on several pages (the page of all layers, the page of its layer, the parts of a large diagram)
 * counts once on each.
 */
export function drawnOnPages(pages: readonly FlatDiagram[]): number {
  let drawn = 0
  for (const page of pages) {
    if (page.states) drawn += keyLines(page.states)
    for (const layer of page.layers) {
      for (const shape of layer.shapes) drawn += 1 + (shape.marks?.length ?? 0) + (shape.sign ? 1 : 0)
      for (const connector of layer.connectors) drawn += lineDrawn(connector)
      for (const loop of layer.homeLoops) drawn += loop.stretches.length
      // A band of a Sankey is its outline, counted as a line of as many points; the words beside a bar are one.
      for (const band of layer.bands ?? []) drawn += 1 + Math.ceil(band.path.length / POINTS_A_BEND)
      drawn += (layer.barWords?.length ?? 0) + (layer.rowName ? 1 : 0)
    }
  }
  return drawn
}

/**
 * What one diagram holds on the layers that are drawn, and the diagrams that its shapes there lead into. Layers
 * that are asked for are drawn alone: a connector counts when both its ends are there. With none asked the
 * visible layers are drawn, and a connector toward a hidden one is drawn too, fading. Each shape that counts is
 * added to `shapes`, where a list is handed.
 */
function heldByOne(diagram: Pick<DiagramContent, 'layers' | 'nodes' | 'edges' | 'loops'>, states: boolean, layerIds?: readonly ID[], shapes?: NodeItem[]): { held: number; inside: ID[] } {
  const layers = new Set(layerIds ?? diagram.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const isDrawn = (id: ID): boolean => Object.hasOwn(diagram.nodes, id) && layers.has(diagram.nodes[id].layerId)
  let held = 0
  const inside: ID[] = []
  const marks: WornMark[] = []
  for (const node of Object.values(diagram.nodes)) {
    if (!layers.has(node.layerId)) continue
    const worn = marksWritten(node, states)
    marks.push(...worn)
    held += 1 + worn.length
    shapes?.push(node)
    if (typeof node.explodesTo === 'string') inside.push(node.explodesTo)
  }
  for (const edge of Object.values(diagram.edges)) {
    const ends = [edge.source.nodeId, edge.target.nodeId].filter(isDrawn).length
    if (ends === 2 || (ends === 1 && !layerIds)) held += 1 + (edge.waypoints?.length ?? 0)
  }
  return { held: held + keyLines(keyOfMarks(marks)) + homeLoopsOf(diagram).filter((loop) => isDrawn(loop.home)).length, inside }
}

/**
 * How much the diagrams of an export hold, read from the document alone: one for each shape of the layers that
 * are drawn, one for each connector that is drawn among them and one more for each of its bend points, and one
 * for each loop whose home is among them; for a writer that draws the states of the shapes (`states`), one more
 * for each mark at a corner of a shape and one for each line of the key of the states. With `inside`, the diagrams that those shapes lead into are counted
 * too, each once. Nothing is measured, routed or laid out, so it is asked before anything is built; a page may
 * draw a little less than its diagram holds, and several pages draw more. Each shape that counts is added to
 * `shapes`, where a list is handed.
 */
export function heldByDiagrams(doc: ArchDocument, layerIds: readonly ID[] | undefined, inside: boolean, states = false, shapes?: NodeItem[]): number {
  const diagrams = subDiagramsOf(doc)
  const first = heldByOne(doc, states, layerIds, shapes)
  if (!inside) return first.held
  let held = first.held
  const seen = new Set<ID>()
  // The list grows while it is walked: every diagram that can be reached, once.
  const reached = first.inside
  for (let at = 0; at < reached.length; at++) {
    const id = reached[at]
    if (seen.has(id) || !Object.hasOwn(diagrams, id)) continue
    seen.add(id)
    const one = heldByOne(diagrams[id], states, undefined, shapes)
    held += one.held
    for (const next of one.inside) reached.push(next)
  }
  return held
}

/**
 * The shapes that an export draws: the very shapes that `heldByDiagrams` counts, in the order of its walk. What
 * counts or paints something for each drawn shape reads them here, so that it walks no other shapes than the
 * first count does.
 */
export function shapesDrawn(doc: ArchDocument, layerIds: readonly ID[] | undefined, inside: boolean): NodeItem[] {
  const shapes: NodeItem[] = []
  heldByDiagrams(doc, layerIds, inside, false, shapes)
  return shapes
}
