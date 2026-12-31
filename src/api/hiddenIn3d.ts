import { artworkFor } from '../art/registry'
import { standsSolid } from '../art/standsSolid'
import { labelBox } from '../geometry/connectorText'
import { fromPathEnd, headInSight, standing, standsBefore } from '../geometry/lineOfSight'
import type { Standing } from '../geometry/lineOfSight'
import { pointInOutline, standingOutline } from '../geometry/outline'
import { measurePath } from '../geometry/path'
import type { RoutedEdge } from '../geometry/routeTypes'
import { SOLID_FROM, standingBody } from '../geometry/standingBody'
import { brandTypeOf } from '../look/brandType'
import { basesOf, footprintBounds, leastAndMost, sheetRect } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleEdges, visibleNodes } from '../model/layers'
import { startViewOf } from '../model/startView'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, CameraPose, EdgeItem, ID, NodeItem, Projection, Vec3 } from '../model/types'
import { STEPS_OF_A_BODY, STEPS_OF_A_PAIR, STEPS_OF_TWO_FIGURES } from './checkBound'
import type { CheckSteps } from './checkBound'
import { lyingNames, namesWithoutPlate } from './pictureNames'
import type { LyingName, SeenName } from './pictureNames'
import { segmentHits } from './segmentHits'

/**
 * WHAT A READER OF THE 3D VIEW CANNOT READ, by reckoning alone: shapes, names and words of connectors that a shape
 * in front of them hides, and words of connectors that lie on an arrowhead. Seen from the view that the diagram opens with, else from the
 * usual one, in a picture of the size that a picture has unless one is asked.
 *
 * A name lies flat, on its shape or under it, and is hidden where BOTH hold:
 *
 * - at least a quarter of its letters has the body of another shape between itself and the eye: a name of six
 *   letters that lacks two is not read;
 * - no plate shows it. The app draws a name that is too small to read again on a plate that lies over every
 *   body. A name that is large enough has no plate, and one that finds no free place beside its shape has none.
 *
 * A name that lies under its shape without a plate can also have the line of a connector through its letters, on its
 * own layer or on one above; and two such names, each on a layer of its own, can run into each other.
 *
 * A shape is behind another where more than half of its body is. One that shows more of itself all the same than the
 * whole of the shape before it is large, and left out; so are two shapes that stand in one another.
 *
 * What cannot be told for certain is left out: a view near level, where the names stand up; bodies that are
 * see-through; a name that floats over its shape.
 */

/** Seen from lower than this, in degrees over the ground, the names of a drawing stand up. */
const LOWEST = 26
/** The lens of the stage, in degrees from the top of the picture to its foot. */
const LENS = 35
/** The part of the picture that the stage leaves free on each side of a drawing. */
const MARGIN = 0.11
/** A camera without perspective stands this many times the size of the drawing away from it: past all of it. */
const FAR = 2
/** The part of a shape, or of the words of a connector, that has to be behind other shapes. */
const HIDDEN = 0.5
/** The part of the letters of a name that has to be behind them. */
const NAME_HIDDEN = 0.25
/** From this share of it on a shape is partly behind another. */
const PARTLY = 0.1
/** A name is looked at in this many places along its line and across it. */
const ALONG = 7
const ACROSS = 3
/** A shape is looked at in this many places each way over the ground, and at these heights of its body. */
const OVER_THE_GROUND = 4
const AT_HEIGHTS = [0.15, 0.55, 0.95]
/** The words of a connector are looked at in this many places along their line, the middle one first of all. */
const ALONG_WORDS = 7
/**
 * How much of its height a shape fills for certain: a body with a round edge nearly all of it. A figure that narrows
 * upward, and a picture with gaps in it, or one that is not known here, less: the ground that they stand on is
 * mostly bare, so that rather too little is called hidden than too much.
 */
const FILLS = 0.95
const FILLS_NARROW = 0.6
/** The side of a square of the picture, for finding what the eye sees around a place. */
const SQUARE = 40

export interface Hidden {
  name: NodeItem
  /** The shape that hides the most of it. */
  by: NodeItem
  /** True where less than half of its letters is hidden. */
  inPart: boolean
}

/** A shape that is mostly behind another. */
export interface Behind {
  shape: NodeItem
  by: NodeItem
}

/** A connector whose words are mostly behind a shape. */
export interface WordsBehind {
  words: EdgeItem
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

/** Two names on two layers whose letters lie over each other in the picture. */
export interface Met {
  one: NodeItem
  other: NodeItem
}

interface Body extends Standing {
  node: NodeItem
  /** Its whole height, of which it fills the part up to `top` for certain. */
  height: number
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

/** A direction that a picture looks from: degrees round from the south, degrees over the ground, and whether what is far is drawn smaller. */
export interface Look {
  round: number
  up: number
  projection: Projection
}

/** The usual view. */
export const USUAL: Look = { round: 35, up: 35, projection: 'perspective' }

/** The camera that looks from there with every one of `places` in the picture, as large as it has room for. */
function poseOf({ round, up: over, projection }: Look, places: readonly Vec3[], frame: Frame): CameraPose {
  const away = { x: Math.sin(degrees(round)) * Math.cos(degrees(over)), y: Math.sin(degrees(over)), z: Math.cos(degrees(round)) * Math.cos(degrees(over)) }
  const ahead = { x: -away.x, y: -away.y, z: -away.z }
  const { right, up } = turned(ahead)
  const depth = leastAndMost(places.map((at) => dot(at, ahead)))
  const middle = (depth.least + depth.most) / 2
  const place = (across: number, high: number, far: number): CameraPose['position'] => [right.x * across + up.x * high + ahead.x * far, right.y * across + up.y * high + ahead.y * far, right.z * across + up.z * high + ahead.z * far]
  if (projection === 'orthographic') {
    const [across, high] = [right, up].map((along) => leastAndMost(places.map((at) => dot(at, along))))
    const [wide, tall] = [across, high].map(({ least, most }) => Math.max(most - least, 1))
    const at = [(across.least + across.most) / 2, (high.least + high.most) / 2] as const
    return { position: place(...at, middle - FAR * Math.max(wide, tall, depth.most - depth.least)), target: place(...at, middle), projection, zoom: (1 - MARGIN) * Math.min(frame.width / wide, frame.height / tall) }
  }
  // As near as every place is in the picture: on the two planes that bound them each way, and between them.
  const room = Math.tan(degrees(LENS / 2)) * (1 - MARGIN)
  const between = (along: Vec3, wide: number): { middle: number; nearest: number } => {
    const { most } = leastAndMost(places.map((at) => dot(at, along) - wide * dot(at, ahead)))
    const { least } = leastAndMost(places.map((at) => dot(at, along) + wide * dot(at, ahead)))
    return { middle: (least + most) / 2, nearest: (least - most) / (2 * wide) }
  }
  const across = between(right, room * (frame.width / frame.height))
  const high = between(up, room)
  return { position: place(across.middle, high.middle, Math.min(across.nearest, high.nearest)), target: place(across.middle, high.middle, middle), projection, zoom: 1 }
}

/** The eye of a camera. Null where it looks from so low, or so straight down, that no lying name is hidden. */
function eyeFrom({ position: from, target: to, projection, zoom }: CameraPose, frame: Frame): Eye | null {
  const [position, target] = [from, to].map(([x, y, z]) => ({ x, y, z }))
  const away = unit(less(position, target))
  if (!(away.y > Math.sin(degrees(LOWEST))) || away.y > 0.999) return null
  const ahead = { x: -away.x, y: -away.y, z: -away.z }
  const { right, up } = turned(ahead)
  if (projection === 'orthographic') {
    const far = 1e6
    return {
      seen: (at) => ({ x: frame.width / 2 + dot(less(at, target), right) * zoom, y: frame.height / 2 - dot(less(at, target), up) * zoom, scale: zoom }),
      toward: () => ({ x: away.x * far, y: away.y * far, z: away.z * far }),
    }
  }
  const pixels = frame.height / 2 / Math.tan(degrees(LENS / 2))
  return {
    seen: (at) => {
      const way = less(at, position)
      const depth = dot(way, ahead)
      if (depth < 1) return null
      const scale = pixels / depth
      return { x: frame.width / 2 + dot(way, right) * scale, y: frame.height / 2 - dot(way, up) * scale, scale }
    },
    toward: (at) => less(position, at),
  }
}

/** The camera that a diagram is looked at with: `look`, else its start view, else the usual one with every one of `places` in the picture. */
const cameraOf = (view: ArchDocument, places: readonly Vec3[], frame: Frame, look?: Look): CameraPose | null =>
  places.length === 0 ? null : look ? poseOf(look, places, frame) : (startViewOf(view.views)?.pose ?? poseOf(USUAL, places, frame))

/** The eye of a diagram: of its start view, else the usual one. */
export function eyeOf(view: ArchDocument, places: readonly Vec3[], frame: Frame): Eye | null {
  const pose = cameraOf(view, places, frame)
  return pose && eyeFrom(pose, frame)
}

/** The bodies that a place may be behind: those that the eye sees around it, by squares of the picture. */
function bodiesAt(bodies: readonly Body[], eye: Eye, frame: Frame, steps?: CheckSteps): (at: Vec3) => readonly Body[] {
  const columns = Math.ceil(frame.width / SQUARE)
  const rows = Math.ceil(frame.height / SQUARE)
  // What is beside the picture is held in the squares along its edge.
  const column = (x: number): number => Math.min(columns - 1, Math.max(0, Math.floor(x / SQUARE)))
  const row = (y: number): number => Math.min(rows - 1, Math.max(0, Math.floor(y / SQUARE)))
  const squares = Array.from({ length: columns * rows }, (): Body[] => [])
  for (const body of bodies) {
    const [west, north, east, south] = body.around
    const seen = [body.base, body.top].flatMap((y) => [eye.seen({ x: west, y, z: north }), eye.seen({ x: east, y, z: north }), eye.seen({ x: east, y, z: south }), eye.seen({ x: west, y, z: south })])
    const corners = seen.filter((corner) => corner !== null)
    // One that reaches behind the eye may stand before anything.
    const whole = corners.length === seen.length
    const xs = whole ? leastAndMost(corners.map(({ x }) => x)) : { least: 0, most: frame.width }
    const ys = whole ? leastAndMost(corners.map(({ y }) => y)) : { least: 0, most: frame.height }
    steps?.take((column(xs.most) - column(xs.least) + 1) * (row(ys.most) - row(ys.least) + 1))
    for (let i = column(xs.least); i <= column(xs.most); i++) for (let j = row(ys.least); j <= row(ys.most); j++) squares[i * rows + j].push(body)
  }
  return (at) => {
    const here = eye.seen(at)
    return here ? squares[column(here.x) * rows + row(here.y)] : bodies
  }
}

/** How much of its height a shape fills for certain. */
function filledOf(node: NodeItem): number {
  if (node.kind === 'actor') return FILLS_NARROW
  if (node.kind !== 'art') return FILLS
  const art = artworkFor(node)
  return art && standsSolid(art) ? 1 : FILLS_NARROW
}

/** The places of a name that are looked at: on its letters, not on the room over and under them. */
function* placesOf({ corners: [nw, ne, , sw], y, lines }: LyingName): Iterable<Vec3> {
  const air = AIR / Math.max(lines.length, 1)
  for (let i = 0; i < ALONG; i++) {
    for (let j = 0; j < ACROSS; j++) {
      const along = (i + 0.5) / ALONG
      const across = air + ((j + 0.5) / ACROSS) * (1 - 2 * air)
      yield { x: nw.x + (ne.x - nw.x) * along + (sw.x - nw.x) * across, y, z: nw.z + (ne.z - nw.z) * along + (sw.z - nw.z) * across }
    }
  }
}

const within = (frame: Frame, at: { x: number; y: number }): boolean => at.x >= 0 && at.y >= 0 && at.x <= frame.width && at.y <= frame.height

/** What a reader of the 3D view of a diagram cannot read, and the eye that it was looked at with; null where it looks from too low or from straight above. */
export interface SeenIn3d {
  behind: Behind[]
  wordsBehind: WordsBehind[]
  hidden: Hidden[]
  onHeads: OnHead[]
  crossed: Crossed[]
  met: Met[]
  eye: Eye | null
  /** How many shapes more are behind another with a part of them under the half; counted where a `look` was given alone. */
  partly: number
  /** The camera that it was looked at with; null where nothing is shown. */
  pose: CameraPose | null
  /** The names that are seen as they lie and in no other way: no plate shows them. Reckoned when it is first asked. */
  lying: () => ReadonlySet<ID>
}

/** Every place that a picture of the diagram has in it: the corners of its shapes, its names and the sheets that it shows, and the ways of its connectors. */
function placesShown(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, baseOf: (node: NodeItem) => number, names: readonly LyingName[]): Vec3[] {
  const places: Vec3[] = []
  for (const node of visibleNodes(view)) {
    const { minX, maxX, minZ, maxZ } = footprintBounds(node)
    const base = baseOf(node)
    const tops = node.kind === 'zone' || node.kind === 'text' ? [base] : [base, base + node.size.height]
    for (const y of tops) places.push({ x: minX, y, z: minZ }, { x: maxX, y, z: minZ }, { x: maxX, y, z: maxZ }, { x: minX, y, z: maxZ })
  }
  for (const { corners, y } of names) for (const corner of corners) places.push({ x: corner.x, y, z: corner.z })
  for (const edge of visibleEdges(view)) places.push(...(routes.get(edge.id)?.points ?? []))
  // The sheets of the layers are in the picture where the drawing shows them.
  if (view.settings.showLayerPlanes) {
    const { minX, maxX, minZ, maxZ } = sheetRect(view)
    const heights = layerHeights(view, view.settings.layerSpacing)
    for (const layer of view.layers) {
      const y = heights.get(layer.id)
      if (layer.visible && y !== undefined) places.push({ x: minX, y, z: minZ }, { x: maxX, y, z: minZ }, { x: maxX, y, z: maxZ }, { x: minX, y, z: maxZ })
    }
  }
  return places
}

/** The eye of the open diagram: of the view that it opens with, else of the usual one. */
export function eyeIn3d(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, frame: Frame): Eye | null {
  const baseOf = basesOf(view)
  return eyeOf(view, placesShown(view, routes, baseOf, lyingNames(view, baseOf)), frame)
}

/**
 * What a reader of the 3D view of the open diagram cannot read: seen from `look`, else from the view that it opens with, else from the usual one.
 * @throws CheckStopped where that takes more than `steps` has left
 */
export function hiddenIn3d(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, frame: Frame, look?: Look, steps?: CheckSteps): SeenIn3d {
  const baseOf = basesOf(view)
  const shown = visibleNodes(view)
  const names = lyingNames(view, baseOf)
  const edges = visibleEdges(view)
  const pose = cameraOf(view, placesShown(view, routes, baseOf, names), frame, look)
  const eye = pose && eyeFrom(pose, frame)
  if (!eye) return { behind: [], wordsBehind: [], hidden: [], onHeads: [], crossed: [], met: [], partly: 0, eye, pose, lying: () => new Set() }

  const bodies: Body[] = shown
    .filter((node) => node.kind !== 'zone' && node.kind !== 'text' && !node.parts && node.size.height > 2 && node.style.opacity >= SOLID_FROM)
    .map((node) => {
      const base = baseOf(node)
      return { node, height: node.size.height, ...standing(standingOutline(node).map((p) => ({ x: p.x + node.position.x, z: p.z + node.position.z })), base, base + node.size.height * filledOf(node)) }
    })
  const near = bodiesAt(bodies, eye, frame, steps)
  const before = (at: Vec3, but?: ID): NodeItem[] => {
    const way = eye.toward(at)
    const around = near(at)
    steps?.take(STEPS_OF_A_BODY * around.length)
    return around.flatMap((body) => (body.node.id !== but && standsBefore(body, at, way) ? [body.node] : []))
  }
  // A camera that is chosen is judged by what is partly behind as well.
  const shares = shapesBehindOthers(bodies, before, look ? PARTLY : HIDDEN)
  const shapesBehind = shares.filter(({ share }) => share > HIDDEN).map(({ shape, by }) => ({ shape, by }))
  const partly = shares.length - shapesBehind.length
  const wordsBehind = wordsMostlyBehind(view, edges, routes, eye, before)
  const behind = new Map<ID, { by: NodeItem; share: number }>()
  for (const lying of names) {
    const hider = hiderOf([...placesOf(lying)], NAME_HIDDEN, (at) => before(at, lying.node.id))
    if (hider) behind.set(lying.node.id, hider)
  }
  const unseen = new Set(wordsBehind.map(({ words }) => words.id))
  const onHeads = wordsOnHeads(view, edges, routes, baseOf, eye, (at) => before(at).length > 0, steps).filter(({ words }) => !unseen.has(words.id))
  const under = namesSeen(names, eye)
  const through = linesThroughNames(under, edges, routes, eye, steps)
  const meeting = namesThatMeet(under, steps)
  let known: ReadonlySet<ID> | undefined
  const lying = (): ReadonlySet<ID> => (known ??= namesLying(view, shown, names, edges, baseOf, eye, frame))
  const found = { behind: shapesBehind, wordsBehind, onHeads, partly, eye, pose, lying }
  if (behind.size === 0 && through.length === 0 && meeting.length === 0) return { ...found, hidden: [], crossed: [], met: [] }

  const inSight = (node: NodeItem): boolean => lying().has(node.id) && !behind.has(node.id)
  // Of a shape that is behind another its name goes without saying.
  const goneWhole = new Set(shapesBehind.map(({ shape }) => shape.id))
  return {
    ...found,
    hidden: names.flatMap(({ node }) => {
      const hider = behind.get(node.id)
      return hider && lying().has(node.id) && !goneWhole.has(node.id) ? [{ name: node, by: hider.by, inPart: hider.share < HIDDEN }] : []
    }),
    crossed: through.filter(({ name }) => inSight(name)),
    met: meeting.filter(({ one, other }) => inSight(one) && inSight(other)),
  }
}

/** The names that no plate shows, of those that lie. */
function namesLying(view: ArchDocument, shown: readonly NodeItem[], names: readonly LyingName[], edges: readonly EdgeItem[], baseOf: (node: NodeItem) => number, eye: Eye, frame: Frame): Set<ID> {
  const degree = new Map<ID, number>()
  for (const edge of edges) for (const id of [edge.source.nodeId, edge.target.nodeId]) degree.set(id, (degree.get(id) ?? 0) + 1)
  const seen: SeenName[] = names.flatMap((lying) => {
    const middle = { x: (lying.corners[0].x + lying.corners[2].x) / 2, y: lying.y, z: (lying.corners[0].z + lying.corners[2].z) / 2 }
    const here = eye.seen(middle)
    const along = eye.seen({ ...middle, x: middle.x + 1 })
    const up = eye.seen({ ...middle, z: middle.z - 1 })
    if (!here || !along || !up || !within(frame, here)) return []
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
  const lyingAlone = namesWithoutPlate(seen, boxes, frame, brandTypeOf(view.settings))
  const laidOut = new Set(seen.map(({ lying }) => lying.node.id))
  // The stage lays out the plates of the names it shows. A picture frames the whole diagram anew: a name beside the stage is in it, as it lies.
  return new Set(names.map(({ node }) => node.id).filter((id) => lyingAlone.has(id) || !laidOut.has(id)))
}

/** Of the shapes before each of these places, the one that is before the most of them, where some are before `least` or more of the places; else null. */
function hiderOf(places: readonly Vec3[], least: number, before: (at: Vec3) => NodeItem[]): { by: NodeItem; share: number } | null {
  const times = new Map<NodeItem, number>()
  let open = 0
  for (const at of places) {
    const hiders = before(at)
    // Most have nothing before them: no place more is asked than it takes to know that.
    if (hiders.length === 0 && ++open > places.length * (1 - least)) return null
    for (const node of hiders) times.set(node, (times.get(node) ?? 0) + 1)
  }
  if (times.size === 0) return null
  return { by: [...times].reduce((most, one) => (one[1] > most[1] ? one : most))[0], share: 1 - open / places.length }
}

/** Whether two bodies stand in one another: they are drawn so, or it is a finding of the flat view. */
const inOneAnother = (a: Body, b: Body): boolean =>
  a.around[0] < b.around[2] && b.around[0] < a.around[2] && a.around[1] < b.around[3] && b.around[1] < a.around[3] && a.base < b.base + b.height && b.base < a.base + a.height

const groundOf = ({ around: [west, north, east, south] }: Body): number => (east - west) * (south - north)

/** The shapes that are behind another with more than `least` of their body, and how much of it is. */
function shapesBehindOthers(bodies: readonly Body[], before: (at: Vec3, but: ID) => NodeItem[], least: number): Array<Behind & { share: number }> {
  const bodyOf = new Map(bodies.map((body) => [body.node.id, body]))
  return bodies.flatMap((body): Array<Behind & { share: number }> => {
    const { node, base, height, outline, around: [west, north, east, south] } = body
    const place = (right: number, under: number, over: number): Vec3 => ({ x: west + (east - west) * right, y: base + height * over, z: north + (south - north) * under })
    const others = (at: Vec3): NodeItem[] => before(at, node.id).filter((one) => !inOneAnother(body, bodyOf.get(one.id)!))
    // Most shapes have nothing before them: a few places tell that one is not mostly behind.
    if (least >= HIDDEN && ![[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].some(([right, under]) => others(place(right, under, AT_HEIGHTS[1])).length > 0)) return []
    const steps = Array.from({ length: OVER_THE_GROUND }, (_, i) => (i + 0.5) / OVER_THE_GROUND)
    const places = AT_HEIGHTS.flatMap((over) => steps.flatMap((right) => steps.map((under) => place(right, under, over)))).filter((at) => pointInOutline(outline, at))
    const hider = hiderOf(places, least, others)
    if (!hider || hider.share <= least) return []
    return (1 - hider.share) * groundOf(body) > groundOf(bodyOf.get(hider.by.id)!) ? [] : [{ shape: node, by: hider.by, share: hider.share }]
  })
}

/** The connectors whose words, which face the eye, are half behind shapes or more. */
function wordsMostlyBehind(view: ArchDocument, edges: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>, eye: Eye, before: (at: Vec3) => NodeItem[]): WordsBehind[] {
  return edges.flatMap((words): WordsBehind[] => {
    const route = routes.get(words.id)
    const block = route && labelBox(words.label, route.labelAt, connectorTextSize(words, view.settings))
    if (!block || before(route.labelAt).length === 0) return []
    const { right } = turned(unit(less({ x: 0, y: 0, z: 0 }, eye.toward(route.labelAt))))
    const places = Array.from({ length: ALONG_WORDS }, (_, i) => {
      const far = ((i + 0.5) / ALONG_WORDS - 0.5) * (block.maxX - block.minX)
      return { x: route.labelAt.x + right.x * far, y: route.labelAt.y, z: route.labelAt.z + right.z * far }
    })
    const hider = hiderOf(places, HIDDEN, before)
    return hider ? [{ words, by: hider.by }] : []
  })
}

/** The part of a name of one line, from its top and from its foot, that a line may touch: the room over and under its letters. */
const AIR = 0.2
/** The same for a connector of the shape itself, which starts or ends at the edge of its name: its line has to reach the middle of the letters. */
const AIR_OF_ITS_OWN = 0.4

interface InPicture {
  x: number
  y: number
}

/** A name that lies under its shape, as the eye sees it: its first corner, its line and the way to its foot. */
interface UnderName {
  node: NodeItem
  /** The height that it lies at. */
  height: number
  /** The part of it over and under its letters that is bare. */
  air: number
  at: InPicture
  along: InPicture
  down: InPicture
}

const namesSeen = (names: readonly LyingName[], eye: Eye): UnderName[] =>
  names.flatMap(({ node, lies, corners: [nw, ne, , sw], y, lines }) => {
    if (lies !== 'under') return []
    const [a, b, c] = [nw, ne, sw].map((corner) => eye.seen({ x: corner.x, y, z: corner.z }))
    return a && b && c ? [{ node, height: y, air: AIR / Math.max(lines.length, 1), at: a, along: { x: b.x - a.x, y: b.y - a.y }, down: { x: c.x - a.x, y: c.y - a.y } }] : []
  })

/** The corners of the letters of a name in the picture, without the room over and under them. */
const lettersOf = ({ at, along, down, air }: UnderName): InPicture[] =>
  [[0, air], [1, air], [1, 1 - air], [0, 1 - air]].map(([right, under]) => ({ x: at.x + along.x * right + down.x * under, y: at.y + along.y * right + down.y * under }))

/** The names that lie under their shape and have the line of a connector through their letters, as the eye sees both. */
function linesThroughNames(under: readonly UnderName[], edges: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>, eye: Eye, steps?: CheckSteps): Crossed[] {
  if (under.length === 0) return []
  const lines = edges.flatMap((edge) => {
    const path = (routes.get(edge.id)?.samples ?? []).map(eye.seen)
    if (path.length < 2 || path.some((at) => at === null)) return []
    const seen = path as InPicture[]
    return [{ edge, seen, x: leastAndMost(seen.map((at) => at.x)), y: leastAndMost(seen.map((at) => at.y)) }]
  })
  return under.flatMap(({ node, air, at, along, down }): Crossed[] => {
    const area = along.x * down.y - along.y * down.x
    if (Math.abs(area) < 1) return []
    const xs = leastAndMost([at.x, at.x + along.x, at.x + down.x, at.x + along.x + down.x])
    const ys = leastAndMost([at.y, at.y + along.y, at.y + down.y, at.y + along.y + down.y])
    // A place in the name's own measure: from 0 to 1 along its line, and from its top to its foot.
    const own = (p: InPicture): Vec3 => ({ x: ((p.x - at.x) * down.y - (p.y - at.y) * down.x) / area, y: 0, z: ((p.y - at.y) * along.x - (p.x - at.x) * along.y) / area })
    steps?.take(lines.length)
    const by = lines.find(({ edge, seen, x, y }) => {
      if (x.most < xs.least || x.least > xs.most || y.most < ys.least || y.least > ys.most) return false
      steps?.take(STEPS_OF_A_BODY * seen.length)
      const bare = edge.source.nodeId === node.id || edge.target.nodeId === node.id ? AIR_OF_ITS_OWN : air
      const path = seen.map(own)
      return path.some((p, i) => i > 0 && segmentHits(path[i - 1], p, { minX: 0, maxX: 1, minZ: bare, maxZ: 1 - bare }))
    })
    return by ? [{ name: node, line: by.edge }] : []
  })
}

/** Whether two figures of four corners have a place in common: no side of either has all of the other beyond it. */
function overlap(a: readonly InPicture[], b: readonly InPicture[]): boolean {
  return [a, b].every((figure) =>
    figure.every((from, i) => {
      const to = figure[(i + 1) % figure.length]
      const over = (p: InPicture): number => (to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x)
      const [one, other] = [a, b].map((of) => leastAndMost(of.map(over)))
      return one.most > other.least && other.most > one.least
    }),
  )
}

/** The names under their shapes that something of the picture lies over: `over` holds the four corners of each such thing. */
export function namesCovered(view: ArchDocument, eye: Eye, over: ReadonlyArray<readonly InPicture[]>, steps: CheckSteps): NodeItem[] {
  return namesSeen(lyingNames(view, basesOf(view)), eye).flatMap((name) => {
    steps.take(STEPS_OF_TWO_FIGURES * over.length)
    const letters = lettersOf(name)
    return over.some((one) => overlap(letters, one)) ? [name.node] : []
  })
}

/** The names that run into each other in the picture though each lies on a layer of its own. In the order of their left edges, so that each is held against those near it alone. */
function namesThatMeet(under: readonly UnderName[], steps?: CheckSteps): Met[] {
  const seen = under.map((name) => {
    const letters = lettersOf(name)
    return { name, letters, ...leastAndMost(letters.map((at) => at.x)) }
  })
  const met: Met[] = []
  let open: typeof seen = []
  for (const next of seen.sort((a, b) => a.least - b.least)) {
    open = open.filter((one) => one.most > next.least)
    steps?.take(open.length)
    for (const one of open) {
      if (Math.abs(one.name.height - next.name.height) <= 1) continue
      steps?.take(STEPS_OF_TWO_FIGURES)
      if (!overlap(one.letters, next.letters)) continue
      steps?.take(STEPS_OF_A_PAIR)
      met.push({ one: one.name.node, other: next.name.node })
    }
    open.push(next)
  }
  return met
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
function wordsOnHeads(view: ArchDocument, edges: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>, baseOf: (node: NodeItem) => number, eye: Eye, hides: (at: Vec3) => boolean, steps?: CheckSteps): OnHead[] {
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
    if (!at) return []
    const wide = ((block.maxX - block.minX) / 2) * at.scale
    const high = ((block.maxZ - block.minZ) / 2) * at.scale
    steps?.take(heads.length)
    const head = heads.find((one) => Math.abs(one.at.x - at.x) < wide && Math.abs(one.at.y - at.y) < high && !hides(one.place))
    return head ? [{ words, head: head.edge }] : []
  })
}
