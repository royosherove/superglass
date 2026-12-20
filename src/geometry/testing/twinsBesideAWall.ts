import type { ArchDocument, ID } from '../../model/types'
import type { RoutedEdge } from '../routeTypes'
import { makeDoc } from './drawing'
import type { EdgeSpec, NodeSpec } from './drawing'
import { seeded } from './sankeysByHand'

/** How the connectors of a group lie between their two shapes. */
export const WAYS_OF_TWINS = ['straight', 'round a box'] as const
export type WayOfTwins = (typeof WAYS_OF_TWINS)[number]

/** What the connectors of the group are called: `g0`, `g1`, … */
export const isTwin = (id: ID): boolean => id.startsWith('g')

/**
 * A seeded drawing with `count` connectors between the same two shapes A and B, about one in three of them from B
 * to A: straight across, or round a box that stands between the two. Small boxes are strewn beside their way.
 * Far to the west a wall of forty boxes has one connector that must go a long way round it, so the level is one
 * where a connector took the way of the walk.
 */
export function twinsBesideAWall(seed: number, count: number, way: WayOfTwins): ArchDocument {
  const random = seeded(seed * 53 + count * 7 + WAYS_OF_TWINS.indexOf(way))
  const whole = (most: number): number => Math.floor(random() * most)
  const shapes: NodeSpec[] = []
  const box = (id: string, label: string, x: number, z: number, width: number, depth: number): void => {
    shapes.push({ id, kind: 'roundedBox', label, x, z, size: { width, depth } })
  }
  for (let nth = 0; nth < 40; nth++) box(`w${nth}`, '', 300, (nth - 20) * 60 + 30, 60, 60)
  box('p0', 'p0', 0, -100, 100, 50)
  box('q0', 'q0', 600, -100, 100, 50)
  const connectors: EdgeSpec[] = [{ id: 'walk', source: 'p0', target: 'q0' }]
  const south = (whole(7) - 3) * 20
  box('A', 'A', 1000, 0, 100, 60)
  if (way === 'straight') box('B', 'B', 1300 + whole(4) * 50, south, 100, 60)
  else {
    box('B', 'B', 1500, south, 100, 60)
    box('M', '', 1250, (whole(5) - 2) * 10, 60 + whole(3) * 20, 120 + whole(4) * 40)
  }
  const reach = way === 'straight' ? 120 : 220
  const strewn = whole(7)
  for (let nth = 0; nth < strewn; nth++) {
    const side = 12 + whole(3) * 10
    box(`n${nth}`, '', 1050 + whole(400), -reach + whole(2 * reach), side, side)
  }
  for (let nth = 0; nth < count; nth++) {
    const back = whole(3) === 0
    connectors.push({ id: `g${nth}`, source: back ? 'B' : 'A', target: back ? 'A' : 'B', label: nth === 0 && whole(2) ? 'Twin' : '' })
  }
  return makeDoc(shapes, connectors)
}

/** A wall of forty boxes with one connector that must go a long way round it, so that the level is one where a connector took the way of the walk. */
function wallToWalkRound(x: number): { shapes: NodeSpec[]; connectors: EdgeSpec[] } {
  const shapes: NodeSpec[] = Array.from({ length: 40 }, (_, nth) => ({ id: `w${nth}`, kind: 'roundedBox', label: '', x, z: (nth - 20) * 60 + 30, size: { width: 60, depth: 60 } }))
  shapes.push({ id: 'p0', kind: 'roundedBox', label: 'p0', x: x - 300, z: -100, size: { width: 100, depth: 50 } })
  shapes.push({ id: 'q0', kind: 'roundedBox', label: 'q0', x: x + 300, z: -100, size: { width: 100, depth: 50 } })
  return { shapes, connectors: [{ id: 'walk', source: 'p0', target: 'q0' }] }
}

/** The connectors `g0`, `g1`, … of a large group between A and B, one in three of them from B to A. */
const largeGroup = (count: number, said: Partial<EdgeSpec> = {}): EdgeSpec[] =>
  Array.from({ length: count }, (_, nth) => ({ id: `g${nth}`, source: nth % 3 === 0 ? 'B' : 'A', target: nth % 3 === 0 ? 'A' : 'B', ...said }))

/**
 * `count` connectors between two tall shapes A and B that stand far apart, with one small box in every lane of
 * the group: no line of the group has its whole lane clear. Far to the west stands a wall with a connector that
 * took the way of the walk.
 */
export function twinsWithABoxInEveryLane(count: number): ArchDocument {
  const { shapes, connectors } = wallToWalkRound(-3000)
  const far = 1000 + 20 * count
  const depth = 14 * count + 400
  shapes.push({ id: 'A', kind: 'roundedBox', label: 'A', x: 0, z: 0, size: { width: 100, depth } })
  shapes.push({ id: 'B', kind: 'roundedBox', label: 'B', x: far, z: 0, size: { width: 100, depth } })
  for (let nth = 0; nth < count; nth++) shapes.push({ id: `n${nth}`, kind: 'roundedBox', label: '', x: far / 2 + (nth % 5) * 30, z: (nth - (count - 1) / 2) * 14, size: { width: 8, depth: 8 } })
  return makeDoc(shapes, [...connectors, ...largeGroup(count)])
}

/**
 * `count` connectors from the north side of A to the north side of B, two wide shapes whose footprints overlap
 * by a strip: the lanes of the group lie the whole spacing apart. Small boxes are strewn by a rule over and
 * about both shapes. Far to the west stands a wall with a connector that took the way of the walk.
 */
export function twinsOfShapesThatOverlap(count: number): ArchDocument {
  const { shapes, connectors } = wallToWalkRound(-3000)
  const side = 60 * count + 400
  shapes.push({ id: 'A', kind: 'roundedBox', label: 'A', x: 0, z: 0, size: { width: side, depth: 200 } })
  shapes.push({ id: 'B', kind: 'roundedBox', label: 'B', x: side - 20, z: 0, size: { width: side, depth: 200 } })
  const strewn = Math.min(6000, 40 * count)
  for (let nth = 0; nth < strewn; nth++) {
    const x = -side + ((nth * 7919) % (side * 2)) + ((nth * 31) % 7)
    const z = -side + ((nth * 104729) % (side * 2)) + ((nth * 17) % 5)
    shapes.push({ id: `n${nth}`, kind: 'roundedBox', label: '', x, z, size: { width: 6, depth: 6 } })
  }
  return makeDoc(shapes, [...connectors, ...largeGroup(count, { sourceSide: 'n', targetSide: 'n' })])
}

/**
 * Three connectors from the north side of A to the north side of B, two shapes whose footprints overlap by a
 * strip, and with `boxed` a small box in the whole lane of the first, `g0`, where it leaves A. Far to the west
 * stands a wall with a connector that took the way of the walk.
 */
export function threeOfShapesThatOverlap(boxed: boolean): ArchDocument {
  const { shapes, connectors } = wallToWalkRound(-3000)
  shapes.push({ id: 'A', kind: 'roundedBox', label: 'A', x: 0, z: 0, size: { width: 400, depth: 200 } })
  shapes.push({ id: 'B', kind: 'roundedBox', label: 'B', x: 380, z: 0, size: { width: 400, depth: 200 } })
  if (boxed) shapes.push({ id: 'n0', kind: 'roundedBox', label: '', x: -14, z: -121, size: { width: 6, depth: 6 } })
  const three: EdgeSpec[] = Array.from({ length: 3 }, (_, nth) => ({ id: `g${nth}`, source: 'A', target: 'B', sourceSide: 'n', targetSide: 'n' }))
  return makeDoc(shapes, [...connectors, ...three])
}

/** The groups of two or more connectors between the same two shapes, either way; a connector from a shape to itself is in none. */
export function groupsOfTwins(doc: ArchDocument): ID[][] {
  const groups = new Map<string, ID[]>()
  for (const edge of Object.values(doc.edges)) {
    if (edge.source.nodeId === edge.target.nodeId) continue
    const key = [edge.source.nodeId, edge.target.nodeId].sort().join('|')
    groups.set(key, [...(groups.get(key) ?? []), edge.id])
  }
  return [...groups.values()].filter((ids) => ids.length > 1)
}

/** How the connectors of a group lie to one another. */
export interface Apart {
  /** The connectors that have the very corner points of another of the group, either way: two drawn as one line. */
  asOne: ID[]
  /** The least distance between two of them where their straight pieces run side by side for thirty units or more; null where none do. */
  least: number | null
}

/** The straight pieces of a route that run along an axis: which axis, where on the other, and from where to where. */
function piecesOf(route: RoutedEdge): { alongX: boolean; at: number; from: number; to: number }[] {
  return route.points.slice(1).flatMap((q, nth) => {
    const p = route.points[nth]
    const [alongX, alongZ] = [Math.abs(p.z - q.z) < 1e-6, Math.abs(p.x - q.x) < 1e-6]
    if (alongX === alongZ) return []
    return [alongX ? { alongX, at: p.z, from: Math.min(p.x, q.x), to: Math.max(p.x, q.x) } : { alongX, at: p.x, from: Math.min(p.z, q.z), to: Math.max(p.z, q.z) }]
  })
}

/** How these connectors lie to one another as they are routed. */
export function apartOf(routes: ReadonlyMap<ID, RoutedEdge>, ids: readonly ID[]): Apart {
  const corners = (route: RoutedEdge, backwards: boolean): string => {
    const points = route.points.map((point) => `${Math.round(point.x * 100) / 100},${Math.round(point.z * 100) / 100}`)
    return (backwards ? points.reverse() : points).join(' ')
  }
  const asOne = new Set<ID>()
  let least: number | null = null
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const [one, other] = [routes.get(ids[i]), routes.get(ids[j])]
      if (!one || !other) continue
      if (corners(one, false) === corners(other, false) || corners(one, false) === corners(other, true)) {
        asOne.add(ids[i])
        asOne.add(ids[j])
      }
      for (const piece of piecesOf(one)) {
        for (const beside of piecesOf(other)) {
          if (piece.alongX !== beside.alongX || Math.min(piece.to, beside.to) - Math.max(piece.from, beside.from) < 30) continue
          const distance = Math.abs(piece.at - beside.at)
          if (distance < 40) least = Math.min(least ?? Infinity, distance)
        }
      }
    }
  }
  return { asOne: [...asOne], least: least === null ? null : Math.round(least * 10) / 10 }
}
