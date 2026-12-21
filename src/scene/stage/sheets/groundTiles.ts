import type { Rect2 } from '../../../model/geometry'

/**
 * How a picture repeats over the ground of a drawing. The tiles are counted from the origin of the drawing: one
 * tile has its upper left corner there, its top toward north, and every other tile follows from it, so no tile
 * moves when the ground grows. Pure: a box, a width and a proportion in, the repeat of a texture out.
 */

/** How a texture repeats over a flat piece that covers the box: how often along each side, and where its first tile begins, as a share of one tile. */
export interface GroundTiles {
  repeat: { x: number; y: number }
  offset: { x: number; y: number }
}

/** The share of a number past the whole number under it: where in a tile a place lies. */
const partOf = (count: number): number => count - Math.floor(count)

/**
 * The tiles of a picture over `box`: each `width` units wide and as deep as the picture's own proportion
 * (`aspect`: its width divided by its height) makes it. Nothing for a box of no area and for a tile of no size.
 * The flat piece is read as a texture reads it: from west to east, and from its south edge to its north edge.
 */
export function tilesOver(box: Rect2, width: number, aspect: number): GroundTiles | null {
  const wide = box.maxX - box.minX
  const deep = box.maxZ - box.minZ
  const depth = width / aspect
  if (!(wide > 0 && deep > 0 && width > 0 && depth > 0) || ![wide, deep, depth].every(Number.isFinite)) return null
  return {
    repeat: { x: wide / width, y: deep / depth },
    offset: { x: partOf(box.minX / width), y: partOf(-box.maxZ / depth) },
  }
}
