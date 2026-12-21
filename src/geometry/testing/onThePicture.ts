import type { ArchDocument, NodeItem, Vec2, Vec3 } from '../../model/types'
import { nodeFootprint, pointInOutline } from '../outline'
import type { RoutedEdge } from '../routeTypes'
import { makeDoc } from './drawing'

/** For the rows that hold a connector to the picture that its shape is drawn with now: a drawing, two pictures and the measures. */

const picture = (width: number, depth: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${depth}"><rect width="${width}" height="${depth}" fill="#35607a"/></svg>`

/** In a square it is as wide as the square and 18.75 short of it above and below. */
export const WIDE_AND_LOW = picture(128, 78)
export const FILLS_ITS_SQUARE = picture(96, 96)

export const SQUARE = { width: 96, depth: 96, height: 18 }

/**
 * Three squares on one row and a box far off: `long` runs from the first to the third over the second, `leaves`
 * from the second to the box, each with an arrow at its end and a line `width` wide. With `set`, the three are
 * pictures of that set (`gate`, `gate` and `kiln`); without, plain boxes.
 */
export function rowOfThree(set: string | null, width = 2.5): ArchDocument {
  const drawn = (concept: string) => (set ? { art: `${set}/${concept}` } : { kind: 'roundedBox' as const })
  const style = { width, arrowEnd: 'arrow' as const }
  return makeDoc(
    [
      { id: 'first', ...drawn('gate'), x: 440, z: 240, size: SQUARE },
      { id: 'second', ...drawn('gate'), x: 660, z: 240, size: SQUARE },
      { id: 'third', ...drawn('kiln'), x: 880, z: 240, size: SQUARE },
      { id: 'far', kind: 'roundedBox', x: 0, z: 0, size: SQUARE },
    ],
    [
      { id: 'long', source: 'first', target: 'third', style },
      { id: 'leaves', source: 'second', target: 'far', style },
    ],
  )
}

/** A point for every two units of the way of a route, or closer, from `from` units of its way to its end. */
export function along(route: RoutedEdge, from = 0): Vec3[] {
  const steps = Math.max(1, Math.ceil((route.length - from) / 2))
  return Array.from({ length: steps + 1 }, (_, step) => route.pointAt((from + ((route.length - from) * step) / steps) / route.length))
}

/** A point of the plan seen from the middle of an upright shape, as its outline is told. */
function seenFrom(node: NodeItem, point: Vec2 | Vec3): Vec2 {
  return { x: point.x - node.position.x, z: point.z - node.position.z }
}

function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const along = { x: b.x - a.x, z: b.z - a.z }
  const length = along.x * along.x + along.z * along.z
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * along.x + (p.z - a.z) * along.z) / length))
  return Math.hypot(p.x - a.x - along.x * t, p.z - a.z - along.z * t)
}

/** How far a point of the plan lies from the outline of an upright shape as its picture is now, in units. */
export function fromTheOutline(node: NodeItem, point: Vec2 | Vec3): number {
  const outline = nodeFootprint(node)
  const p = seenFrom(node, point)
  return Math.min(...outline.map((corner, at) => toSegment(p, corner, outline[(at + 1) % outline.length])))
}

/** How far inside the outline of an upright shape, as its picture is now, a point of the plan lies: nought on it and outside it. */
export function insideThePicture(node: NodeItem, point: Vec2 | Vec3): number {
  return pointInOutline(nodeFootprint(node), seenFrom(node, point)) ? fromTheOutline(node, point) : 0
}
