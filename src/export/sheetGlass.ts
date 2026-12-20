import * as THREE from 'three'
import type { Vec2 } from '../model/types'

/**
 * A pane of that thickness cut by an outline: a closed skin of whole triangles with their fronts outward, flat on
 * every face, about the origin. `rim`: the corners of the outline on the plane, around the origin, clockwise seen
 * from above and bulging inward nowhere, as the outline of a sheet is said (model/sheetPlace.ts, `sheetOutline`).
 */
export function paneCutBy(rim: readonly Vec2[], thickness: number): THREE.BufferGeometry {
  const top = thickness / 2
  const positions: number[] = []
  const normals: number[] = []
  const triangles: number[] = []
  const corner = (x: number, y: number, z: number, nx: number, ny: number, nz: number): number => {
    positions.push(x, y, z)
    normals.push(nx, ny, nz)
    return positions.length / 3 - 1
  }

  // The two faces, each a fan about its middle: no triangle is empty however the corners lie along a side.
  for (const up of [1, -1]) {
    const middle = corner(0, up * top, 0, 0, up, 0)
    const around = rim.map((point) => corner(point.x, up * top, point.z, 0, up, 0))
    around.forEach((from, i) => {
      const to = around[(i + 1) % around.length]
      if (up === 1) triangles.push(middle, to, from)
      else triangles.push(middle, from, to)
    })
  }

  // The edge: one flat strip for each side of the outline, facing away from the pane.
  rim.forEach((from, i) => {
    const to = rim[(i + 1) % rim.length]
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    const out = { x: (to.z - from.z) / length, z: (from.x - to.x) / length }
    const at = (point: Vec2, y: number) => corner(point.x, y, point.z, out.x, 0, out.z)
    const fromTop = at(from, top)
    const fromBottom = at(from, -top)
    const toTop = at(to, top)
    const toBottom = at(to, -top)
    triangles.push(toTop, toBottom, fromBottom, toTop, fromBottom, fromTop)
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(triangles)
  return geometry
}
