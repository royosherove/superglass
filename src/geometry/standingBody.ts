import type { FileTable } from '../files/table'
import { rotateLocal } from '../model/geometry'
import type { NodeItem, Vec2 } from '../model/types'
import { bodyBox, fit } from '../solid/solid'
import { standing } from './lineOfSight'
import type { Standing } from './lineOfSight'
import { standingOutline } from './outline'

/** A shape is a body for the eye from this much of its opacity on. */
export const SOLID_FROM = 0.9

/** A round outline is asked by so many of its points: enough for the eye, and every head asks it anew while the view turns. */
const CORNERS = 16

const plain = (outline: readonly Vec2[]): readonly Vec2[] => {
  const each = Math.ceil(outline.length / CORNERS)
  return each > 1 ? outline.filter((_, i) => i % each === 0) : outline
}

/**
 * What of a shape stands between the eye and what is behind it: its outline as high as its body. A figure of
 * parts and a 3D model stand in the middle of a base that is mostly bare, so theirs is the box of the figure.
 * Null for what is flat (a zone, a text) or seen through. `base`: the height that the shape stands at.
 */
export function standingBody(node: NodeItem, base: number, files: FileTable | undefined): Standing | null {
  if (node.kind === 'zone' || node.kind === 'text' || node.style.opacity < SOLID_FROM) return null
  const body = bodyBox(node, files)
  const scale = body ? fit(body, node.size) : 1
  const height = body ? body.height * scale : node.size.height
  if (!(height > 0) || !Number.isFinite(height)) return null
  const east = body ? (body.width * scale) / 2 : 0
  const south = body ? (body.depth * scale) / 2 : 0
  const outline = body ? [rotateLocal(node, -east, -south), rotateLocal(node, east, -south), rotateLocal(node, east, south), rotateLocal(node, -east, south)] : plain(standingOutline(node))
  return standing(outline.map(({ x, z }) => ({ x: x + node.position.x, z: z + node.position.z })), base, base + height)
}
