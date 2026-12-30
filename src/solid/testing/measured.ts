import type { SolidArrays } from '../build'

/** The area of the faces of a solid that look up, and the volume that its triangles enclose. */
export function measured({ positions: p, normals }: SolidArrays): { faces: number; volume: number } {
  let faces = 0
  let volume = 0
  for (let i = 0; i < p.length; i += 9) {
    volume += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6
    if (normals[i + 1] > 0.99) faces += Math.abs((p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]) - (p[i + 5] - p[i + 2]) * (p[i + 6] - p[i])) / 2
  }
  return { faces, volume }
}
