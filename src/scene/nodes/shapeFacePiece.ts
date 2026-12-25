import { BufferAttribute, BufferGeometry } from 'three'
import { cornerKeyWord } from '../../geometry/outline'
import { flatTop } from '../../geometry/shapes3d'
import type { CornerHanded } from '../../model/radiusWord'
import type { ShapeKind, Size3 } from '../../model/types'

/*
 * The flat piece on the top of a shape that wears a picture, as a geometry: the ring and the triangles of
 * `flatTop`, with the repeat of the picture IN ITS COORDINATES. A point that lies `x` units east and `z` units
 * south of the corner of the shape stands `x / tile` tiles across and `z / (tile / proportion)` tiles down the
 * picture. So the texture is never told a repeat: shapes of every size and every tile share one texture, a
 * shape of any width has the triangles of a small one, and no mesh is made for a tile.
 */

/** A piece as its shapes draw it: flat at height 0 around the middle of the shape; `y`: the height of the top it lies on. */
export interface FacePiece {
  geometry: BufferGeometry
  y: number
}

interface Kept {
  piece: FacePiece
  holders: number
}

/** Shapes of one kind, size, tile and proportion share one piece: kept while one of them draws it, so never more than the shapes that wear a picture. */
const pieces = new Map<string, Kept>()

function made(kind: ShapeKind, size: Size3, tile: number, proportion: number, radius: CornerHanded | undefined): FacePiece | null {
  const top = flatTop(kind, size, radius)
  if (top === null) return null
  const tileDepth = tile / proportion
  const positions = new Float32Array(top.ring.length * 3)
  const tiles = new Float32Array(top.ring.length * 2)
  top.ring.forEach((point, at) => {
    positions.set([point.x, 0, point.z], at * 3)
    // A picture is read downward from its top edge: the corner of the shape is the top left corner of the first tile.
    tiles.set([top.fromCorner[at].x / tile, -top.fromCorner[at].z / tileDepth], at * 2)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(tiles, 2))
  geometry.setIndex(top.triangles)
  return { geometry, y: top.y }
}

/**
 * A shape of this kind and size begins to draw tiles `tile` wide of a picture of this proportion (its width
 * divided by its height): the piece, made once for all shapes that are alike, and what the shape says once when
 * it draws it no longer (the piece leaves the card with the last). Null for a shape with no flat top. `radius`
 * is what the shape's style answers for its corners: the piece is cut to them, and shapes of one radius, or of
 * one cut, share one. Asked in an effect, never while a shape is rendered.
 */
export function holdFacePiece(kind: ShapeKind, size: Size3, tile: number, proportion: number, radius?: CornerHanded): { piece: FacePiece; giveBack: () => void } | null {
  const corner = cornerKeyWord(kind, size.width, size.depth, radius)
  const key = `${kind} ${size.width} ${size.depth} ${size.height} ${tile} ${proportion}${corner && ` ${corner}`}`
  let known = pieces.get(key)
  if (known === undefined) {
    const piece = made(kind, size, tile, proportion, radius)
    if (piece === null) return null
    known = { piece, holders: 0 }
    pieces.set(key, known)
  }
  const held = known
  held.holders += 1
  return {
    piece: held.piece,
    giveBack: () => {
      held.holders -= 1
      if (held.holders > 0) return
      held.piece.geometry.dispose()
      pieces.delete(key)
    },
  }
}
