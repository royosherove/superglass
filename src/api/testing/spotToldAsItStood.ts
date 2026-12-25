import type { Rect2 } from '../../model/geometry'
import type { Vec2 } from '../../model/types'
import { ceilTo } from '../nextFreeSpot'

/**
 * What the search as it stood (./spotAsItStood.ts) tells of its work for a shape so wide and so deep among these
 * footprints, one unit a thing done: each footprint read and held twice more for the least corner, each spot
 * tried, each rectangle held against a spot up to the first too near. It walks as that search walks and says the
 * place too; the rows hold the work of the search of today against this count.
 */
export function toldAsItStood(taken: readonly Rect2[], width: number, depth: number, grid: number): { place: Vec2; told: number } {
  const origin =
    taken.length === 0
      ? { x: 0, z: 0 }
      : {
          x: ceilTo(Math.min(...taken.map((r) => r.minX)) + width / 2, grid),
          z: ceilTo(Math.min(...taken.map((r) => r.minZ)) + depth / 2, grid),
        }
  const stepX = ceilTo(Math.max(width, 160) + 60, grid)
  const stepZ = ceilTo(Math.max(depth, 80) + 60, grid)
  const margin = 20
  let told = 3 * taken.length
  for (let row = 0; ; row++) {
    for (let column = 0; column < 5; column++) {
      const place = { x: origin.x + column * stepX, z: origin.z + row * stepZ }
      const r: Rect2 = { minX: place.x - width / 2, maxX: place.x + width / 2, minZ: place.z - depth / 2, maxZ: place.z + depth / 2 }
      const first = taken.findIndex((t) => r.minX < t.maxX + margin && r.maxX + margin > t.minX && r.minZ < t.maxZ + margin && r.maxZ + margin > t.minZ)
      told += 1 + (first < 0 ? taken.length : first + 1)
      if (first < 0) return { place, told }
    }
  }
}
