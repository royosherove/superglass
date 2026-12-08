import { BufferGeometry, Float32BufferAttribute } from 'three'
import { offsetOutline } from '../../geometry/shapes3d'
import type { Vec2 } from '../../model/types'

/**
 * A flat band lying at height `y` that follows one or more outlines: from `from` to `to` world units inside
 * each outline (negative = outside it). Used for what is drawn around a shape rather than on it: the glow of a
 * selected shape (NodeHighlight.tsx).
 *
 * With `alpha` the band fades across its width (opacity at `from`, opacity at `to`) through per-vertex
 * colours; pair it with a material that has `vertexColors` and `transparent` set.
 * The caller owns the geometry and must dispose it.
 */
export function ribbonGeometry(outlines: readonly Vec2[][], y: number, from: number, to: number, alpha?: [number, number]): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (const outline of outlines) {
    const a = offsetOutline(outline, from)
    const b = offsetOutline(outline, to)
    const n = Math.min(a.length, b.length)
    if (n < 3) continue
    const first = positions.length / 3
    for (let k = 0; k < n; k++) {
      positions.push(a[k].x, y, a[k].z, b[k].x, y, b[k].z)
      normals.push(0, 1, 0, 0, 1, 0)
      if (alpha) colors.push(1, 1, 1, alpha[0], 1, 1, 1, alpha[1])
    }
    for (let k = 0; k < n; k++) {
      const next = (k + 1) % n
      const a0 = first + k * 2
      const b0 = a0 + 1
      const a1 = first + next * 2
      const b1 = a1 + 1
      indices.push(a0, b0, b1, a0, b1, a1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  if (alpha) geometry.setAttribute('color', new Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices)
  return geometry
}
