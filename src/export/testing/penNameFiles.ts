import { freehandSet } from '../../freehand/on'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'

/** A shape of a made-up drawing: its id, its kind and its name, with what its style and its size say otherwise. */
export type MadeShape = Pick<NodeItem, 'id' | 'kind' | 'label'> & { style?: Partial<NodeItem['style']>; size?: Partial<NodeItem['size']> }

/** A made-up drawing under the set by hand: its shapes in a row, each clear of the next, and its connectors. Every id of it is said, so the pen lays the same strokes at every run. */
export function penDrawing(shapes: readonly MadeShape[], connectors: readonly EdgeItem[] = []): ArchDocument {
  const doc = createDocument('Yard')
  doc.id = 'yard'
  doc.layers[0].id = 'ground'
  doc.groundLayerId = 'ground'
  doc.settings.shapeTheme = freehandSet() as string
  shapes.forEach((shape, at) => (doc.nodes[shape.id] = createNode({ ...shape, layerId: 'ground', x: at * 400, z: 0 })))
  for (const connector of connectors) doc.edges[connector.id] = connector
  return doc
}

/** Two boxes for a connector to run between. */
export const TWO_ENDS: readonly MadeShape[] = [
  { id: 'porter', kind: 'box', label: 'Porter' },
  { id: 'clerk', kind: 'box', label: 'Clerk' },
]

/** The numbers of the commands of a path as a file says them, in their order: x and y by turns. */
export function numbersOf(d: string): number[] {
  return (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
}

/** How many curves a path of a file draws. */
export function curvesOf(d: string): number {
  return d.match(/C/g)?.length ?? 0
}
