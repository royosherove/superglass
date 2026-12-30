import { labelBox } from '../geometry/connectorText'
import { fromPathEnd, headInSight, standing, standsBefore } from '../geometry/lineOfSight'
import type { Standing } from '../geometry/lineOfSight'
import { standingOutline } from '../geometry/outline'
import { measurePath } from '../geometry/path'
import type { RoutedEdge } from '../geometry/routeTypes'
import { SOLID_FROM, standingBody } from '../geometry/standingBody'
import { brandTypeOf } from '../look/brandType'
import { basesOf, footprintBounds, leastAndMost, sheetRect } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleEdges, visibleNodes } from '../model/layers'
import { startViewOf } from '../model/startView'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID, NodeItem, Vec3 } from '../model/types'
import { lyingNames, namesWithoutPlate } from './pictureNames'
import type { LyingName, SeenName } from './pictureNames'
import { segmentHits } from './segmentHits'

/**
 * WHAT A READER OF THE 3D VIEW CANNOT READ, by reckoning alone: names that a shape in front of them hides, and
 * words of connectors that lie on an arrowhead. Seen from the view that the diagram opens with, else from the
 * usual one, in a picture of the size that a picture has unless one is asked.
 *
 * A name lies flat, on its shape or under it, and is hidden where BOTH hold:
 *
 * - at least half of it has the body of another shape between itself and the eye;
 * - no plate shows it. The app draws a name that is too small to read again on a plate that lies over every
 *   body. A name that is large enough has no plate, and one that finds no free place beside its shape has none.
 *
 * A name that lies under its shape without a plate can also have the line of another connector through its letters,
 * on its own layer or on one above.
 *
 * What cannot be told for certain is left out: a view near level, where the names stand up; bodies that are
 * see-through; a name that floats over its shape.
 */

/** Seen from lower than this, in degrees over the ground, the names of a drawing stand up. */
const LOWEST = 26
/** The usual view: from this far round the south and this far up, in degrees. */
const ROUND = 35
const UP = 35
/** The lens of the stage, in degrees from the top of the picture to its foot. */
const LENS = 35
/** The part of the picture that the stage leaves free on each side of a drawing. */
const MARGIN = 0.11
/** The part of a name that has to be behind other shapes. */
const HIDDEN = 0.5
/** A name is looked at in this many places along its line and across it. */
const ALONG = 7
const ACROSS = 3
/** How much of its height a shape fills for certain: a picture that stands has a top that narrows, a plain body a round edge. */
const FILLS_ART = 0.6
const FILLS = 0.95
/** The side of a square of the ground, for finding what stands near a line of sight. */
const SQUARE = 160

export interface Hidden {
  name: NodeItem
  /** The shape that hides the most of it. */
  by: NodeItem
}

export interface OnHead {
  /** The connector whose words lie on the head. */
  words: EdgeItem
  /** The connector whose head it is: the same or another. */
  head: EdgeItem
}

/** A name under its shape, and the connector whose line runs through it. */
export interface Crossed {
  name: NodeItem
  line: EdgeItem
}

interface Body extends Standing {
  node: NodeItem
}

const degrees = (angle: number): number => (angle * Math.PI) / 180
const less = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z) || 1
  return { x: a.x / length, y: a.y / length, z: a.z / length }
}

/** The eye that a diagram is looked at with: where a place lands in the picture, and the way from a place to the eye. */
export interface Eye {
  /** A place in the picture, y down, and how many pixels a unit is there; null behind the eye. */
  seen: (at: Vec3) => { x: number; y: number; scale: number } | null
  /** The whole way from a place to the eye. */
  toward: (at: Vec3) => Vec3
}

interface Frame {
  width: number
  height: number
}

/** The frame of an eye that looks along `ahead`: what is right of it and what is up. */
function turned(ahead: Vec3): { right: Vec3; up: Vec3 } {
  const right = unit({ x: -ahead.z, y: 0, z: ahead.x })
  return { right, up: { x: right.y * ahead.z - right.z * ahead.y, y: right.z * ahead.x - right.x * ahead.z, z: right.x * ahead.y - right.y * ahead.x } }
}

/**
 * The eye of a diagram: of its start view, else the usual one, drawn back until every one of `places` is in the
 * picture. Null where it looks from so low, or so straight down, that no lying name is hidden.
 */
export function eyeOf(view: ArchDocument, places: readonly Vec3[], frame: Frame): Eye | null {
  const pose = startViewOf(view.views)?.pose
  const away = pose
    ? unit({ x: pose.position[0] - pose.target[0], y: pose.position[1] - pose.target[1], z: pose.position[2] - pose.target[2] })
    : { x: Math.sin(degrees(ROUND)) * Math.cos(degrees(UP)), y: Math.sin(degrees(UP)), z: Math.cos(degrees(ROUND)) * Math.cos(degrees(UP)) }
  if (!(away.y > Math.sin(degrees(LOWEST))) || away.y > 0.999 || places.length === 0) return null
  const ahead = { x: -away.x, y: -away.y, z: -away.z }
  const { right, up } = turned(ahead)
  const tall = Math.tan(degrees(LENS / 2))
  if (pose?.projection === 'orthographic') {
    const target = { x: pose.target[0], y: pose.target[1], z: pose.target[2] }
    const far = 1e6
    return {
      seen: (at) => ({ x: frame.width / 2 + dot(less(at, target), right) * pose.zoom, y: frame.height / 2 - dot(less(at, target), up) * pose.zoom, scale: pose.zoom }),
      toward: () => ({ x: away.x * far, y: away.y * far, z: away.z * far }),
    }
  }
  let position: Vec3
  if (pose) position = { x: pose.position[0], y: pose.position[1], z: pose.position[2] }
  else {
    // As near as every place is in the picture: on the two planes that bound them each way, and between them.
    const room = tall * (1 - MARGIN)
    const between = (along: Vec3, wide: number): { middle: number; nearest: number } => {
      const { most } = leastAndMost(places.map((at) => dot(at, along) - wide * dot(at, ahead)))
      const { least } = leastAndMost(places.map((at) => dot(at, along) + wide * dot(at, ahead)))
      return { middle: (least + most) / 2, nearest: (least - most) / (2 * wide) }
    }
    const across = between(right, room * (frame.width / frame.height))
    const high = between(up, room)
    const back = Math.min(across.nearest, high.nearest)
    const at = (axis: 'x' | 'y' | 'z'): number => right[axis] * across.middle + up[axis] * high.middle + ahead[axis] * back
    position = { x: at('x'), y: at('y'), z: at('z') }
  }
  const pixels = frame.height / 2 / tall
  return {
    seen: (at) => {
      const from = less(at, position)
      const depth = dot(from, ahead)
      if (depth < 1) return null
      const scale = pixels / depth
      return { x: frame.width / 2 + dot(from, right) * scale, y: frame.height / 2 - dot(from, up) * scale, scale }
    },
    toward: (at) => less(position, at),
  }
}

/** What stands on the ground near a way, by squares: every body is asked at the most once for one way. */
function bodiesNear(bodies: readonly Body[]): (at: Vec3, way: Vec3) => Iterable<Body> {
  const squares = new Map<string, Body[]>()
  let highest = -Infinity
  for (const body of bodies) {
    highest = Math.max(highest, body.top)
    const xs = leastAndMost(body.outline.map((p) => p.x))
    const zs = leastAndMost(body.outline.map((p) => p.z))
    for (let i = Math.floor(xs.least / SQUARE); i <= Math.floor(xs.most / SQUARE); i++) {
      for (let j = Math.floor(zs.least / SQUARE); j <= Math.floor(zs.most / SQUARE); j++) {
        const key = `${i} ${j}`
        const held = squares.get(key)
        if (held) held.push(body)
        else squares.set(key, [body])
      }
    }
  }
  return (at, way) => {
    const found = new Set<Body>()
    const to = way.y > 0 ? Math.min(1, Math.max(0, (highest - at.y) / way.y)) : 0
    const steps = Math.max(1, Math.ceil((Math.hypot(way.x, way.z) * to) / (SQUARE / 4)))
    let last = ''
    for (let step = 0; step <= steps; step++) {
      const key = `${Math.floor((at.x + (way.x * to * step) / steps) / SQUARE)} ${Math.floor((at.z + (way.z * to * step) / steps) / SQUARE)}`
      if (key === last) continue
      last = key
      for (const body of squares.get(key) ?? []) found.add(body)
    }
    return found
  }
}

/** The places of a name that are looked at. */
function* placesOf({ corners: [nw, ne, , sw], y }: LyingName): Iterable<Vec3> {
  for (let i = 0; i < ALONG; i++) {
    for (let j = 0; j < ACROSS; j++) {
      const along = (i + 0.5) / ALONG
      const across = (j + 0.5) / ACROSS
      yield { x: nw.x + (ne.x - nw.x) * along + (sw.x - nw.x) * across, y, z: nw.z + (ne.z - nw.z) * along + (sw.z - nw.z) * across }
    }
  }
}

/** What a reader of the 3D view of a diagram cannot read, and the eye that it was looked at with; null where it looks from too low or from straight above. */
export interface SeenIn3d {
  hidden: Hidden[]
  onHeads: OnHead[]
  crossed: Crossed[]
  eye: Eye | null
}

/** Which names of the open diagram are hidden in 3D or have a line through them, and which words lie on an arrowhead. */
export function hiddenIn3d(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, frame: Frame): SeenIn3d {
  const baseOf = basesOf(view)
  const shown = visibleNodes(view)
  const names = lyingNames(view, baseOf)
  const edges = visibleEdges(view)
  const places: Vec3[] = []
  for (const node of shown) {
    const { minX, maxX, minZ, maxZ } = footprintBounds(node)
    const base = baseOf(node)
    const tops = node.kind === 'zone' || node.kind === 'text' ? [base] : [base, base + node.size.height]
    for (const y of tops) places.push({ x: minX, y, z: minZ }, { x: maxX, y, z: minZ }, { x: maxX, y, z: maxZ }, { x: minX, y, z: maxZ })
  }
  for (const { corners, y } of names) for (const corner of corners) places.push({ x: corner.x, y, z: corner.z })
  for (const edge of edges) places.push(...(routes.get(edge.id)?.points ?? []))
  // The sheets of the layers are in the picture where the drawing shows them.
  if (view.settings.showLayerPlanes) {
    const { minX, maxX, minZ, maxZ } = sheetRect(view)
    const heights = layerHeights(view, view.settings.layerSpacing)
    for (const layer of view.layers) {
      const y = heights.get(layer.id)
      if (layer.visible && y !== undefined) places.push({ x: minX, y, z: minZ }, { x: maxX, y, z: minZ }, { x: maxX, y, z: maxZ }, { x: minX, y, z: maxZ })
    }
  }
  const eye = eyeOf(view, places, frame)
  if (!eye) return { hidden: [], onHeads: [], crossed: [], eye }

  const bodies: Body[] = shown
    .filter((node) => node.kind !== 'zone' && node.kind !== 'text' && !node.parts && node.size.height > 2 && node.style.opacity >= SOLID_FROM)
    .map((node) => {
      const base = baseOf(node)
      return { node, ...standing(standingOutline(node).map((p) => ({ x: p.x + node.position.x, z: p.z + node.position.z })), base, base + node.size.height * (node.kind === 'art' ? FILLS_ART : FILLS)) }
    })
  const near = bodiesNear(bodies)
  const behind = new Map<ID, NodeItem>()
  for (const lying of names) {
    let covered = 0
    const by = new Map<NodeItem, number>()
    for (const at of placesOf(lying)) {
      const way = eye.toward(at)
      let is = false
      for (const body of near(at, way)) {
        if (body.node.id === lying.node.id || !standsBefore(body, at, way)) continue
        is = true
        by.set(body.node, (by.get(body.node) ?? 0) + 1)
      }
      if (is) covered++
    }
    if (covered >= ALONG * ACROSS * HIDDEN) behind.set(lying.node.id, [...by].reduce((most, one) => (one[1] > most[1] ? one : most))[0])
  }
  const hides = (at: Vec3): boolean => {
    const way = eye.toward(at)
    return [...near(at, way)].some((body) => standsBefore(body, at, way))
  }
  const onHeads = wordsOnHeads(view, edges, routes, baseOf, eye, frame, hides)
  const through = linesThroughNames(names, edges, routes, eye)
  if (behind.size === 0 && through.length === 0) return { hidden: [], onHeads, crossed: [], eye }

  const degree = new Map<ID, number>()
  for (const edge of edges) for (const id of [edge.source.nodeId, edge.target.nodeId]) degree.set(id, (degree.get(id) ?? 0) + 1)
  const seen: SeenName[] = names.flatMap((lying) => {
    const middle = { x: (lying.corners[0].x + lying.corners[2].x) / 2, y: lying.y, z: (lying.corners[0].z + lying.corners[2].z) / 2 }
    const here = eye.seen(middle)
    const along = eye.seen({ ...middle, x: middle.x + 1 })
    const up = eye.seen({ ...middle, z: middle.z - 1 })
    if (!here || !along || !up || here.x < 0 || here.y < 0 || here.x > frame.width || here.y > frame.height) return []
    return [{ lying, here, along, up, degree: degree.get(lying.node.id) ?? 0 }]
  })
  const boxes = shown.flatMap((node) => {
    if (node.kind === 'zone' || node.kind === 'text') return []
    const { minX, maxX, minZ, maxZ } = footprintBounds(node)
    const base = baseOf(node)
    const corners = [base, base + node.size.height].flatMap((y) => [eye.seen({ x: minX, y, z: minZ }), eye.seen({ x: maxX, y, z: minZ }), eye.seen({ x: maxX, y, z: maxZ }), eye.seen({ x: minX, y, z: maxZ })])
    if (corners.some((corner) => corner === null)) return []
    const xs = leastAndMost(corners.map((corner) => corner!.x))
    const ys = leastAndMost(corners.map((corner) => corner!.y))
    return [{ id: node.id, box: { x: xs.least, y: ys.least, width: xs.most - xs.least, height: ys.most - ys.least } }]
  })
  const bare = namesWithoutPlate(seen, boxes, frame, brandTypeOf(view.settings))
  return { hidden: seen.flatMap(({ lying: { node } }) => (bare.has(node.id) && behind.has(node.id) ? [{ name: node, by: behind.get(node.id)! }] : [])), onHeads, crossed: through.filter(({ name }) => bare.has(name.id) && !behind.has(name.id)), eye }
}

/** The part of a name, from its top and from its foot, that a line may touch: the room over and under its letters. */
const AIR = 0.2

/**
 * The names that lie under their shape and have the line of a connector through their letters, as the eye sees both.
 * A connector of the shape itself starts beside its name and is left out: it leads the reader to that name.
 */
function linesThroughNames(names: readonly LyingName[], edges: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>, eye: Eye): Crossed[] {
  const under = names.flatMap(({ node, lies, corners: [nw, ne, , sw], y }) => {
    if (lies !== 'under') return []
    const [a, b, c] = [nw, ne, sw].map((corner) => eye.seen({ x: corner.x, y, z: corner.z }))
    return a && b && c ? [{ node, at: a, along: { x: b.x - a.x, y: b.y - a.y }, down: { x: c.x - a.x, y: c.y - a.y } }] : []
  })
  if (under.length === 0) return []
  const lines = edges.flatMap((edge) => {
    const path = (routes.get(edge.id)?.samples ?? []).map(eye.seen)
    if (path.length < 2 || path.some((at) => at === null)) return []
    const seen = path as Array<{ x: number; y: number }>
    return [{ edge, seen, x: leastAndMost(seen.map((at) => at.x)), y: leastAndMost(seen.map((at) => at.y)) }]
  })
  return under.flatMap(({ node, at, along, down }): Crossed[] => {
    const area = along.x * down.y - along.y * down.x
    if (Math.abs(area) < 1) return []
    const xs = leastAndMost([at.x, at.x + along.x, at.x + down.x, at.x + along.x + down.x])
    const ys = leastAndMost([at.y, at.y + along.y, at.y + down.y, at.y + along.y + down.y])
    // A place in the name's own measure: from 0 to 1 along its line, and from its top to its foot.
    const own = (p: { x: number; y: number }): Vec3 => ({ x: ((p.x - at.x) * down.y - (p.y - at.y) * down.x) / area, y: 0, z: ((p.y - at.y) * along.x - (p.x - at.x) * along.y) / area })
    const letters = { minX: 0, maxX: 1, minZ: AIR, maxZ: 1 - AIR }
    const by = lines.find(({ edge, seen, x, y }) => {
      if (edge.source.nodeId === node.id || edge.target.nodeId === node.id || x.most < xs.least || x.least > xs.most || y.most < ys.least || y.least > ys.most) return false
      const path = seen.map(own)
      return path.some((p, i) => i > 0 && segmentHits(path[i - 1], p, letters))
    })
    return by ? [{ name: node, line: by.edge }] : []
  })
}

/**
 * The middle of each arrowhead of a connector, as the 3D view draws it: half its length back from the end of the
 * line, and further back where its own shape would hide it there.
 */
function headsOf(view: ArchDocument, edge: EdgeItem, route: RoutedEdge, baseOf: (node: NodeItem) => number, eye: Eye): Vec3[] {
  const { points } = route
  if (points.length < 2) return []
  const length = Math.max(11, 7 + 3.2 * edge.style.width)
  const place = (tip: Vec3, from: Vec3, end: 'start' | 'end', { nodeId }: EdgeItem['source']): Vec3 => {
    const way = unit(less(from, tip))
    const at = { x: tip.x + (way.x * length) / 2, y: tip.y + (way.y * length) / 2, z: tip.z + (way.z * length) / 2 }
    const shape = view.nodes[nodeId]
    const body = shape && standingBody(shape, baseOf(shape), view.files)
    if (!body || !standsBefore(body, at, eye.toward(at))) return at
    const path = measurePath(route.samples)
    const back = headInSight(path, end, length, body, eye.toward)
    return back === 0 ? at : fromPathEnd(path, end, back + length / 2)
  }
  return [
    ...(edge.style.arrowEnd === 'arrow' ? [place(points[points.length - 1], points[points.length - 2], 'end', edge.target)] : []),
    ...(edge.style.arrowStart === 'arrow' ? [place(points[0], points[1], 'start', edge.source)] : []),
  ]
}

/**
 * The words that lie on the middle of an arrowhead, as the eye sees both: the words of a connector face it.
 * `hides` says of a place that a shape stands before it: words cover no head that is not seen.
 */
function wordsOnHeads(view: ArchDocument, edges: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>, baseOf: (node: NodeItem) => number, eye: Eye, frame: Frame, hides: (at: Vec3) => boolean): OnHead[] {
  const heads = edges.flatMap((edge) => {
    const route = routes.get(edge.id)
    return route ? headsOf(view, edge, route, baseOf, eye).flatMap((place) => {
      const at = eye.seen(place)
      return at ? [{ edge, at, place }] : []
    }) : []
  })
  return edges.flatMap((words) => {
    const route = routes.get(words.id)
    const block = route && labelBox(words.label, route.labelAt, connectorTextSize(words, view.settings))
    const at = block && eye.seen(route.labelAt)
    if (!at || at.x < 0 || at.y < 0 || at.x > frame.width || at.y > frame.height) return []
    const wide = ((block.maxX - block.minX) / 2) * at.scale
    const high = ((block.maxZ - block.minZ) / 2) * at.scale
    const head = heads.find((one) => Math.abs(one.at.x - at.x) < wide && Math.abs(one.at.y - at.y) < high && !hides(one.place))
    return head ? [{ words, head: head.edge }] : []
  })
}
