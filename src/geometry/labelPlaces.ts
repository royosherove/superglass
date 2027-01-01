import { rectsOverlap } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { Vec3 } from '../model/types'
import { measurePath, pointAtDistance } from './path'
import type { RoutedEdge } from './routeTypes'

/** The places along a line that a label may stand at, as shares of its way: the nearest to the middle first. The check says one of the same ones (src/api/labelNear.ts). */
export const LABEL_PLACES: readonly number[] = Array.from({ length: 17 }, (_, i) => (10 + 5 * i) / 100).sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5) || a - b)

/** So far from another label a place is looked for first, in units: closer, two read as one. */
const APART = 14

/** What a place costs that is close to another label, and one that lies on another: no line and no arrowhead under a label is as bad as that. */
const CLOSE = 6
const ON_ONE = 1000

/**
 * The places along a line where its label lies on none of `bodies`, as shares of its way: first those that are clear
 * of every other label too, then the least bad, those on another label last. Of places that are alike the nearest to the
 * middle of the line comes first. `boxAt`: where the label is drawn when it stands at a point. `burden`: what a place
 * costs by what else lies there. `clear`: those that cost nothing alone.
 */
export function freePlaces(route: RoutedEdge, boxAt: (at: Vec3) => Rect2 | null, bodies: readonly Rect2[], labels: readonly Rect2[], { burden = () => 0, clear = false }: { burden?: (box: Rect2) => number; clear?: boolean } = {}): number[] {
  const path = measurePath(route.samples)
  const free = LABEL_PLACES.flatMap((share) => {
    const box = boxAt(pointAtDistance(path, share * path.length))
    if (!box || bodies.some((body) => rectsOverlap(box, body))) return []
    const near = labels.filter((label) => rectsOverlap(box, label, APART))
    return [{ share, cost: burden(box) + (near.length === 0 ? 0 : near.some((label) => rectsOverlap(box, label)) ? ON_ONE : CLOSE) }]
  })
  return free.filter(({ cost }) => !clear || cost === 0).sort((a, b) => a.cost - b.cost).map(({ share }) => share)
}
