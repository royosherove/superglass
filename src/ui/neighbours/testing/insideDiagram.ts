import type { ArchDocument, EdgeItem, ID } from '../../../model/types'
import { drawing, wire } from '../../../model/testing/drawing'

/*
 * What the tests of the shapes OUTSIDE an open diagram share (../outside.ts, ../OutsideTile.tsx, the map): a
 * drawing called "Top" whose shape "door" holds the diagram "Inside", open.
 */

/** A connector of the diagram above whose `end` is at the door and names the shape `inside` as its way in or out. */
export function through(id: ID, source: ID, target: ID, end: 'source' | 'target', inside: ID): EdgeItem {
  const edge = wire(id, source, target)
  return { ...edge, [end]: { ...edge[end], inside } }
}

/**
 * The diagram inside "door" of the drawing "Top", open: `inside` are its shapes, joined by `edges`; `above`
 * the other shapes of the diagram above, joined to the door (or to each other) by `ways`.
 */
export function openInside(inside: readonly ID[], edges: readonly EdgeItem[], above: readonly ID[], ways: readonly EdgeItem[]): ArchDocument {
  const top = drawing(['door', ...above], ways)
  const open = drawing(inside, edges)
  const content = { layers: open.layers, groundLayerId: open.groundLayerId, nodes: open.nodes, edges: open.edges, views: [] }
  return {
    ...open,
    name: 'Top',
    diagrams: { g_inside: { id: 'g_inside', name: 'Inside', ...content } },
    openDiagramId: 'g_inside',
    trail: [{ diagramId: null, viaNodeId: 'door', layers: top.layers, groundLayerId: top.groundLayerId, nodes: top.nodes, edges: top.edges, views: [] }],
  }
}
