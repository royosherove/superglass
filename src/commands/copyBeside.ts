import { copyOffsetAmong, offsetStepOf } from '../geometry/copyBeside'
import type { ID, NodeItem, Vec2 } from '../model/types'
import { currentDoc, shapesThere } from './context'

export { COPY_GAP, placeBeside, placeBeyond } from '../geometry/copyBeside'
export type { Line, Standing, ZoneThere } from '../geometry/copyBeside'

/** How far a thing is laid from the one it lies on in the open drawing: a step of its grid. */
export function offsetStep(): number {
  return offsetStepOf(currentDoc().settings.gridSize)
}

/**
 * How far Duplicate moves the copies of `nodes` from their originals, as the drawing stands: where a copy goes
 * is the rule of ../geometry/copyBeside.ts, and what a copy sees is what a dropped shape sees (`shapesThere` of
 * ./context.ts).
 */
export function copyOffset(nodes: readonly NodeItem[]): Vec2 {
  const doc = currentDoc()
  const copied = new Set(nodes.map((node) => node.id))
  const seen = new Map<ID, NodeItem>()
  for (const layerId of new Set(nodes.map((node) => node.layerId))) {
    for (const node of shapesThere(layerId, (other) => !copied.has(other.id))) seen.set(node.id, node)
  }
  return copyOffsetAmong(doc, nodes, [...seen.values()], doc.settings.gridSize)
}
