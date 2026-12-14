import type { ArchDocument, NodeItem } from '../../model/types'
import { sizedByHandles } from '../../solid/solid'
import type { ResizedTogether } from './resizeMath'

/**
 * Writes shapes that were resized together (resizeMath.ts `resizeTogether`) into a diagram: the place of each,
 * the size that its handles give the shape as it was at `starts` (a figure of parts keeps its body whole, its
 * height following) and the bends between them.
 */
export function layResizedTogether(draft: ArchDocument, starts: readonly NodeItem[], next: ResizedTogether, files: ArchDocument['files']): void {
  next.shapes.forEach(({ id, position, width, depth }, i) => {
    const node = draft.nodes[id]
    if (!node) return
    node.position = position
    Object.assign(node.size, sizedByHandles(starts[i], { width, depth }, false, files))
  })
  for (const { id, waypoints } of next.bends) {
    const edge = draft.edges[id]
    if (edge) edge.waypoints = waypoints
  }
}
