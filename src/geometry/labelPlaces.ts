import type { Rect2 } from '../model/geometry'
import type { Vec3 } from '../model/types'
import { measurePath, pointAtDistance } from './path'
import type { RoutedEdge } from './routeTypes'

/** The places along a line that a label may stand at, as shares of its way: the nearest to the middle first. */
const PLACES: readonly number[] = Array.from({ length: 17 }, (_, i) => (10 + 5 * i) / 100).sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5) || a - b)

/** So far from another label a place is looked for first, in units: closer, two read as one. */
const APART = 14

const meet = (a: Rect2, b: Rect2, by = 0): boolean => a.minX < b.maxX + by && a.maxX > b.minX - by && a.minZ < b.maxZ + by && a.maxZ > b.minZ - by

/**
 * The places along a line where its label lies on none of `bodies`, as shares of its way: first those that are clear
 * of every other label too, and in each part the nearest to the middle of the line first. `boxAt`: where the label is
 * drawn when it stands at a point.
 */
export function freePlaces(route: RoutedEdge, boxAt: (at: Vec3) => Rect2 | null, bodies: readonly Rect2[], labels: readonly Rect2[]): number[] {
  const path = measurePath(route.samples)
  const free = PLACES.flatMap((share) => {
    const box = boxAt(pointAtDistance(path, share * path.length))
    return box && !bodies.some((body) => meet(box, body)) ? [{ share, alone: !labels.some((label) => meet(box, label, APART)) }] : []
  })
  return [...free.filter(({ alone }) => alone), ...free.filter(({ alone }) => !alone)].map(({ share }) => share)
}
