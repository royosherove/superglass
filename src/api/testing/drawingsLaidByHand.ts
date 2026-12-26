import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'

/**
 * A drawing laid in memory without an operation for each thing: `shapes` boxes in rows of 64 ("bay0" and up) and
 * `connectors` between them ("run0" and up), each bay handing on to the bays after it. With `bends`, every
 * connector carries so many bend points.
 */
export function laidByHand(shapes: number, connectors = 0, bends = 0): ArchDocument {
  const doc = applyOps(createDocument('Laid by hand'), [{ op: 'addShape', id: 'bay0', label: 'Bay 0', position: { x: 0, z: 0 } }]).doc
  for (let nth = 1; nth < shapes; nth++) doc.nodes[`bay${nth}`] = { ...structuredClone(doc.nodes.bay0), id: `bay${nth}`, label: `Bay ${nth}`, position: { x: (nth % 64) * 220, z: Math.floor(nth / 64) * 140 } }
  if (connectors === 0) return doc
  const first = applyOps(doc, [{ op: 'connect', id: 'run0', from: 'bay0', to: 'bay1' }]).doc.edges.run0
  const waypoints = Array.from({ length: bends }, (_, bend) => ({ x: 40 + bend * 10, z: 70 }))
  for (let nth = 0; nth < connectors; nth++) {
    const from = nth % shapes
    const to = (from + 1 + Math.floor(nth / shapes)) % shapes
    doc.edges[`run${nth}`] = { ...structuredClone(first), id: `run${nth}`, source: { ...first.source, nodeId: `bay${from}` }, target: { ...first.target, nodeId: `bay${to}` }, ...(bends > 0 && { waypoints }) }
  }
  return doc
}

/** Such a drawing with `spares` boxes more ("spare0" and up) that no connector touches. */
export function laidByHandWithSpares(shapes: number, connectors: number, spares: number): ArchDocument {
  const doc = laidByHand(shapes, connectors)
  for (let nth = 0; nth < spares; nth++) doc.nodes[`spare${nth}`] = { ...structuredClone(doc.nodes.bay0), id: `spare${nth}`, label: `Spare ${nth}`, position: { x: nth * 220, z: -1_400 } }
  return doc
}

/** The most shapes and connectors that such a drawing holds beside the room that a batch which adds things needs. */
export const NEAR_THE_BOUNDS = { shapes: 19_900, connectors: 39_000 } as const
