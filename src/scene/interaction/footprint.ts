import { cornerKeyWord, nodeFootprint } from '../../geometry/outline'
import type { Footed } from '../../geometry/outline'
import { nodeStandingHeight, rotateLocal } from '../../model/geometry'
import { cornerHanded } from '../../model/radiusWord'
import type { NodeItem, Vec2 } from '../../model/types'

/**
 * A shape as the pointer sees it: its outline from above and how tall it stands.
 *
 * Both are the foundation's own answers (`nodeFootprint`, `nodeStandingHeight`), which everything else draws
 * from. The pointer asks constantly (each connection dot is placed and hit-tested from the outline on every
 * frame, and every ray test needs both), so the outline of a basic shape, which is built afresh on every call,
 * is remembered here by kind and size, and by its corner radius where its style answers one. A shape made of artwork has the outline of its picture, which follows the
 * picture into its dents and is not convex; the foundation remembers that one itself.
 */

type Shaped = Footed

/** Sizes change continuously while a shape is resized: the memo may not grow without bound. */
const LIMIT = 400

const basicOutlines = new Map<string, readonly Vec2[]>()

/**
 * The shape's footprint outline in its own frame (centred, unrotated): the silhouette every other module
 * draws, so dots, drop targets, ghosts and picking all agree with the picture. The result is shared between
 * callers.
 */
export function outlineOf(node: Shaped): readonly Vec2[] {
  if (node.kind === 'art') return nodeFootprint(node)
  const corner = cornerKeyWord(node.kind, node.size.width, node.size.depth, cornerHanded(node.kind, node.size, node.style))
  const key = `${node.kind}:${node.size.width}:${node.size.depth}${corner && `:${corner}`}`
  let outline = basicOutlines.get(key)
  if (!outline) {
    if (basicOutlines.size >= LIMIT) basicOutlines.clear()
    outline = nodeFootprint(node)
    basicOutlines.set(key, outline)
  }
  return outline
}

/**
 * The shape's outline where it stands on the stage, as flat x, y, z triples at the height `y`: at its place and
 * turned as it is turned, `grow` units outside it on every side. What a line round a shape is drawn from.
 */
export function outlineOnStage(node: NodeItem, y: number, grow = 0): number[] {
  const grown = grow === 0 ? node : { ...node, size: { ...node.size, width: node.size.width + grow * 2, depth: node.size.depth + grow * 2 } }
  return outlineOf(grown).flatMap((p) => {
    const o = rotateLocal(node, p.x, p.z)
    return [node.position.x + o.x, y, node.position.z + o.z]
  })
}

/**
 * How far the shape reaches above its base. For most shapes that is their height. Artwork stands taller than
 * the height it is given: that is the height of its first slab, and the later ones rise out of it step by step.
 */
export function standingHeight(node: Shaped): number {
  return nodeStandingHeight(node)
}
