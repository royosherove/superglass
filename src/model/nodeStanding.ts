import { artworkFor } from '../art/registry'
import { artStandingHeight } from '../art/relief'
import type { NodeItem } from './types'

/**
 * How tall a shape stands above its base. For artwork this is the top of its tallest slab, which is more than
 * `size.height` (the height of its first slab): use it for anything that must clear the whole shape (framing,
 * picking, things placed on top of it, the layer above).
 *
 * A file of its own because both `./geometry` and the layers' heights (`./layerRoom`, read by `./layers`, which
 * `./geometry` imports) ask it: in either of those it would close a ring of imports.
 */
export function nodeStandingHeight(node: Pick<NodeItem, 'kind' | 'size' | 'art' | 'artSvg'>): number {
  if (node.kind === 'art') {
    const art = artworkFor(node)
    if (art) return artStandingHeight(art, node.size.height)
  }
  return node.size.height
}
