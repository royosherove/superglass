import type { Rect2 } from '../model/geometry'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID, Vec3 } from '../model/types'
import { labelBox } from './connectorText'
import { distance, dot, measurePath, nearestDistance, normalize, pointAtDistance, sub, tangentAtDistance } from './path'
import type { MeasuredPath } from './path'
import type { RoutedEdge } from './routeTypes'

/**
 * How the texts of connectors between the same two shapes are set apart, in world units: the room left between
 * two plates, how finely the slide is looked for, how far a plate keeps from the ends of the straight stretch it
 * stands on, and how far a line may turn before that stretch ends (the cosine of the angle).
 */
export const TEXTS_APART = { gap: 4, step: 1, endRoom: 6, straight: Math.cos(Math.PI / 6) }

/** A text where the app put it: its connector, its line, its place in the file among the connectors of its two shapes, its plate on the page. */
interface Placed {
  edge: EdgeItem
  route: RoutedEdge
  order: number
  plate: Rect2
}

/** Such a text as it slides: how far along its line it stands, the stretch it may slide on, and half the width of its plate. */
interface Sliding extends Placed {
  path: MeasuredPath
  home: number
  from: number
  to: number
  half: number
}

/**
 * The routes with the texts of connectors between the same two shapes set apart. Two connectors that join
 * the same two shapes run side by side, and each text stands at the middle of its line: one over the other.
 * Where such plates lie over each other on the page, each text slides along its own line, the first of the
 * file up the page (to the left on level lines) and the next down it, until their middles are as far apart as
 * half the width of each and a gap, so that they stand clear however the drawing is turned; no plate leaves
 * the straight stretch its text stands on.
 *
 * A text whose place is said (`EdgeItem.labelAlong`) stays and moves no other; a connector alone between
 * its shapes, and texts that do not meet, keep the very same route. The place is worked out here and written
 * nowhere. The same Map is the answer where nothing moves, and the same Map and route objects are given for
 * the same routes asked again.
 */
export function textsApart(doc: ArchDocument, routes: Map<ID, RoutedEdge>): Map<ID, RoutedEdge> {
  let apart = apartOf.get(routes)
  if (!apart) {
    apart = setApart(doc, routes)
    apartOf.set(routes, apart)
    apartOf.set(apart, apart)
  }
  return apart
}

const apartOf = new WeakMap<Map<ID, RoutedEdge>, Map<ID, RoutedEdge>>()

/** The copy of a route with its text moved, by the route it was made of: a line that stays keeps its copy. */
const movedOf = new WeakMap<RoutedEdge, RoutedEdge>()

function setApart(doc: ArchDocument, routes: Map<ID, RoutedEdge>): Map<ID, RoutedEdge> {
  const moved = new Map<ID, RoutedEdge>()
  for (const placed of betweenSameShapes(doc, routes)) {
    for (const meeting of thoseThatMeet(placed)) {
      const texts = meeting.map(onItsLine)
      slide(texts).forEach((at, i) => {
        if (at !== texts[i].home) moved.set(texts[i].edge.id, movedTo(texts[i], at))
      })
    }
  }
  if (moved.size === 0) return routes
  return new Map([...routes].map(([id, route]) => [id, moved.get(id) ?? route]))
}

function movedTo(text: Sliding, at: number): RoutedEdge {
  const labelAt = pointAtDistance(text.path, at)
  const known = movedOf.get(text.route)
  if (known && distance(known.labelAt, labelAt) === 0) return known
  const route = { ...text.route, labelAt }
  movedOf.set(text.route, route)
  return route
}

/** The texts that the app placed, by the two shapes their connectors join (either way round), in the file's order; only where there are several. */
function betweenSameShapes(doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>): Placed[][] {
  const byShapes = new Map<string, Placed[]>()
  for (const [id, route] of routes) {
    const edge = doc.edges[id]
    // The band of a Sankey says its words by its own rules.
    if (!edge || edge.labelAlong !== undefined || route.reach !== undefined) continue
    const plate = labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings))
    if (!plate) continue
    const shapes = JSON.stringify([edge.source.nodeId, edge.target.nodeId].sort())
    const placed = byShapes.get(shapes) ?? []
    byShapes.set(shapes, placed)
    placed.push({ edge, route, order: placed.length, plate })
  }
  return [...byShapes.values()].filter((placed) => placed.length > 1)
}

const liesOver = (a: Rect2, b: Rect2): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ

/** The texts whose plates lie over each other, each such set in the file's order. */
function thoseThatMeet(placed: readonly Placed[]): Placed[][] {
  let sets: Placed[][] = []
  for (const text of placed) {
    const meets = (set: Placed[]): boolean => set.some((other) => liesOver(other.plate, text.plate))
    sets = [...sets.filter((set) => !meets(set)), [...sets.filter(meets).flat(), text].sort((p, q) => p.order - q.order)]
  }
  return sets.filter((set) => set.length > 1)
}

function onItsLine(text: Placed): Sliding {
  const path = measurePath(text.route.samples, text.route.tangentAt(0))
  const home = nearestDistance(path, text.route.labelAt)
  const half = (text.plate.maxX - text.plate.minX) / 2
  const heading = tangentAtDistance(path, home)
  // How far the plate reaches along its line: its width on a level line, its height on one that runs down the page.
  const reach = half * Math.abs(heading.x) + ((text.plate.maxZ - text.plate.minZ) / 2) * Math.abs(heading.z)
  return { ...text, path, home, ...stretchAt(path, home, reach + TEXTS_APART.endRoom), half }
}

/** The straight stretch of a line round a place on it, less `room` at each end; never less than the place itself. */
function stretchAt(path: MeasuredPath, at: number, room: number): { from: number; to: number } {
  const { samples, stations } = path
  const heading = tangentAtDistance(path, at)
  const runsOn = (piece: number): boolean => dot(normalize(sub(samples[piece + 1], samples[piece]), heading), heading) >= TEXTS_APART.straight
  let first = 0
  while (first + 2 < samples.length && stations[first + 1] <= at) first++
  let last = first
  while (first > 0 && runsOn(first - 1)) first--
  while (last + 2 < samples.length && runsOn(last + 1)) last++
  return { from: Math.min(at, stations[first] + room), to: Math.max(at, stations[last + 1] - room) }
}

/** Down the page, and to the right for a level line: the way the texts of a set follow each other. */
function wayOf(text: Sliding): Vec3 {
  const along = tangentAtDistance(text.path, text.home)
  const flat = normalize({ x: along.x, y: 0, z: along.z })
  return flat.z < -1e-6 || (Math.abs(flat.z) <= 1e-6 && flat.x < 0) ? { x: -flat.x, y: 0, z: -flat.z } : flat
}

/**
 * Where each text of a set stands along its own line once they are apart: spread evenly round where they
 * stood, further and further until every text is clear of every other or no text can go further.
 */
function slide(texts: readonly Sliding[]): number[] {
  const way = wayOf(texts[0])
  const turns = texts.map((text) => (dot(tangentAtDistance(text.path, text.home), way) < 0 ? -1 : 1))
  const placesAt = (spread: number): number[] =>
    texts.map((text, i) => Math.min(text.to, Math.max(text.from, text.home + turns[i] * (i - (texts.length - 1) / 2) * spread)))
  const clear = (places: readonly number[]): boolean => {
    const middles = texts.map((text, i) => pointAtDistance(text.path, places[i]))
    return texts.every((text, i) => texts.every((other, j) => j <= i || distance(middles[i], middles[j]) >= text.half + other.half + TEXTS_APART.gap))
  }
  let places = texts.map((text) => text.home)
  for (let spread = TEXTS_APART.step; !clear(places); spread += TEXTS_APART.step) {
    const next = placesAt(spread)
    if (next.every((at, i) => at === places[i])) break
    places = next
  }
  return places
}
