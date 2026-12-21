import { createDocument, createNode } from '../../model/defaults'
import { withFillRun } from '../../model/fillRun'
import type { ArchDocument, Color, NodeItem, ShapeKind } from '../../model/types'

/** The two ends of the fill of a vat: from plum into sand. */
export const PLUM: Color = '#7a2e63'
export const SAND: Color = '#e8d3a2'

/** The one colour that stands for plum into sand: what a vat that runs has as its fill. */
export const PLUM_SAND: Color = withFillRun(createNode({ kind: 'box', layerId: 'any' }).style, { from: PLUM, to: SAND }).fill

/** A vat v<n>, a shape of `kind` in the middle colour of plum into sand, at its own place in a row. */
export function vat(doc: ArchDocument, n: number, kind: ShapeKind = 'box'): NodeItem {
  return createNode({ id: `v${n}`, layerId: doc.layers[0].id, kind, x: n * 240, z: 0, label: `Vat ${n}`, style: { fill: PLUM_SAND } })
}

/** The same vat with the words of a fill that runs from plum into sand, to the right: its fill stays the middle. */
export function runs(node: NodeItem): NodeItem {
  return { ...node, style: withFillRun(node.style, { from: PLUM, to: SAND, direction: 'right' }) }
}

/** The same drawing with every shape as `made` leaves it. */
export function withEach(doc: ArchDocument, made: (node: NodeItem) => NodeItem): ArchDocument {
  return { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, made(node)])) }
}

/** A drawing of `count` vats in a row (v1, v2, ...), each as `made` leaves it. */
export function vats(count: number, made: (node: NodeItem) => NodeItem = (node) => node, kind: ShapeKind = 'box'): ArchDocument {
  const doc = createDocument('Vats')
  for (let n = 1; n <= count; n++) doc.nodes[`v${n}`] = made(vat(doc, n, kind))
  return doc
}
