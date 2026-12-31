import { AIR, bodyOnStage, HIDDEN, hiderOf, hiderOfName, hiderWithOwn, NAME_HIDDEN, placesOnName, shapeBehind, standsIn } from '../geometry/behindBodies'
import type { Body, Hider } from '../geometry/behindBodies'
import { labelBox } from '../geometry/connectorText'
import { fromPathEnd, headInSight, standsBefore } from '../geometry/lineOfSight'
import { measurePath } from '../geometry/path'
import type { RoutedEdge } from '../geometry/routeTypes'
import { standingBody } from '../geometry/standingBody'
import { brandTypeOf } from '../look/brandType'
import { basesOf, footprintBounds, leastAndMost, sheetRect } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleEdges, visibleNodes } from '../model/layers'
import { readSankeys } from '../model/sankey'
import { startViewOf } from '../model/startView'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, CameraPose, EdgeItem, ID, NodeItem, Projection, Vec3 } from '../model/types'
import { STEPS_OF_A_BODY, STEPS_OF_A_PAIR, STEPS_OF_TWO_FIGURES } from './checkBound'
import type { CheckSteps } from './checkBound'
import { lyingNames, namesWithoutPlate, tooSmall, zoneTitles } from './pictureNames'
import type { LyingName, SeenName, SeenTitle, SmallName, WithoutPlate } from './pictureNames'
import { segmentHits } from './segmentHits'

/**
 * WHAT A READER OF THE 3D VIEW CANNOT READ, by reckoning alone: shapes, names and words of connectors that a shape
 * in front of them hides, and words of connectors that lie on an arrowhead. Seen from the view that the diagram opens with, else from the
 * usual one, in a picture of the size that a picture has unless one is asked.
 *
 * A name lies flat, on its shape or under it, and is hidden where BOTH hold:
 *
 * - at least a quarter of the letters of one of its lines has the body of another shape between itself and the eye:
 *   a name of six letters that lacks two is not read, nor one of three lines that lacks a word;
 * - no plate shows it. The app draws a name that is too small to read, and one that a shape hides, again on a plate
 *   that lies over every body. One that finds no free place beside its shape has none, nor has one beside the stage.
 *   Its own shape hides a name so as well, from an eye on its far side.
 *
 * So is a name that is too small to read where the only place left for its plate is on the body of another shape: there
 * it would be read as the name of that one, and the app shows it nowhere.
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
/** From this share of it on a shape is partly behind another. */
const PARTLY = 0.1
/** The words of a connector are looked at in this many places along their line, the middle one first of all. */
const ALONG_WORDS = 7
/** The side of a square of the picture, for finding what the eye sees around a place. */
const SQUARE = 40

export interface Hidden {
  name: NodeItem
  /** The shape that hides the most of it: another, or its own. */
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

/** The way from what a camera looks at to the camera. */
const awayFrom = ({ position, target }: Pick<CameraPose, 'position' | 'target'>): Vec3 => {
  const [x, y, z] = position.map((at, axis) => at - target[axis])
  return unit({ x, y, z })
}
const isLow = (away: Vec3): boolean => !(away.y > Math.sin(degrees(LOWEST)))

/** Whether names stand up in a view of the open diagram that is too low for them to be judged: from this camera, or along the ground. Not with one name alone, which nothing covers. */
export const namesStandLow = (view: ArchDocument, from: CameraPose | 'level'): boolean =>
  (from === 'level' || isLow(awayFrom(from))) && visibleNodes(view).filter(({ kind, label }) => kind !== 'zone' && kind !== 'text' && label.trim() !== '').length > 1

/** The eye of a camera. Null where it looks from so low, or so straight down, that no lying name is hidden. */
function eyeFrom({ position: from, target: to, projection, zoom }: CameraPose, frame: Frame): Eye | null {
  const [position, target] = [from, to].map(([x, y, z]) => ({ x, y, z }))
  const away = unit(less(position, target))
  if (isLow(away) || away.y > 0.999) return null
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
  /** The names that are too small to read as they lie, that nothing hides and no plate shows. `roughly`: the page frames the usual view by itself, not from the camera reckoned here, so only those are given that find no plate a pixel or two away either. */
  small: (roughly?: boolean) => SmallName[]
  /** The names under the height that can be read, with no plate: they are not told as crossed or covered. */
  tiny: ReadonlySet<ID>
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
 * `plates`: whether the picture draws the names that would be small or hidden again, on plates. Without them a name that its own shape hides is hidden.
 * @throws CheckStopped where that takes more than `steps` has left
 */
export function hiddenIn3d(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, frame: Frame, look?: Look, steps?: CheckSteps, plates = true): SeenIn3d {
  const baseOf = basesOf(view)
  const shown = visibleNodes(view)
  const names = lyingNames(view, baseOf)
  const edges = visibleEdges(view)
  const pose = cameraOf(view, placesShown(view, routes, baseOf, names), frame, look)
  const eye = pose && eyeFrom(pose, frame)
  if (!eye) return { behind: [], wordsBehind: [], hidden: [], onHeads: [], crossed: [], met: [], partly: 0, small: () => [], tiny: new Set(), eye, pose, lying: () => new Set() }

  const bodies = shown.flatMap((node) => bodyOnStage(node, baseOf(node)) ?? [])
  const near = bodiesAt(bodies, eye, frame, steps)
  const standBefore = (at: Vec3): Body[] => {
    const way = eye.toward(at)
    const around = near(at)
    steps?.take(STEPS_OF_A_BODY * around.length)
    return around.filter((body) => standsBefore(body, at, way))
  }
  const before = (at: Vec3, but?: ID): NodeItem[] => standBefore(at).flatMap(({ node }) => (node.id !== but ? [node] : []))
  // A camera that is chosen is judged by what is partly behind as well.
  const shares = bodies.flatMap((body) => {
    const hider = shapeBehind(body, standBefore, look ? PARTLY : HIDDEN)
    return hider ? [{ shape: body.node, ...hider }] : []
  })
  const shapesBehind = shares.filter(({ share }) => share > HIDDEN).map(({ shape, by }) => ({ shape, by }))
  const partly = shares.length - shapesBehind.length
  const wordsBehind = wordsMostlyBehind(view, edges, routes, eye, before)
  const behind = new Map<ID, { by: NodeItem; share: number }>()
  /** Those that their own shape hides, from its far side. */
  const behindOwn = new Map<ID, Hider>()
  for (const lying of names) {
    const places = placesOnName(lying)
    const hider = hiderOfName(places, NAME_HIDDEN, (at) => before(at, lying.node.id))
    if (hider) behind.set(lying.node.id, hider)
    else {
      const own = hiderWithOwn(lying.node, places, NAME_HIDDEN, before)
      if (own) behindOwn.set(lying.node.id, own)
    }
  }
  const unseen = new Set(wordsBehind.map(({ words }) => words.id))
  const onHeads = wordsOnHeads(view, edges, routes, baseOf, eye, (at) => before(at).length > 0, steps).filter(({ words }) => !unseen.has(words.id))
  const under = namesSeen(names, eye)
  const through = linesThroughNames(under, edges, routes, eye, steps)
  const meeting = namesThatMeet(under, steps)
  // Of a shape that is behind another its name goes without saying, and the app gives it no plate for that.
  const goneWhole = new Set(shapesBehind.map(({ shape }) => shape.id))
  const hiddenHere = new Set([...behind.keys(), ...behindOwn.keys()].filter((id) => !goneWhole.has(id)))
  let known: WithoutPlate | undefined
  const without = (): WithoutPlate => (known ??= namesLying({ view, shown, names, edges, routes, baseOf, eye, frame, behind: hiddenHere, plates }))
  const lying = (): ReadonlySet<ID> => without().names
  const { keptOff } = without()
  const hidden = names.flatMap(({ node }): Hidden[] => {
    const hider = behind.get(node.id) ?? behindOwn.get(node.id)
    if (hider) return hiddenHere.has(node.id) && lying().has(node.id) ? [{ name: node, by: hider.by, inPart: hider.share < HIDDEN }] : []
    const other = keptOff.get(node.id)
    return other !== undefined && !goneWhole.has(node.id) ? [{ name: node, by: view.nodes[other], inPart: false }] : []
  })
  // A name is told once: one that is gone with its shape or hidden is not told as small too, and one that is too small to read not as crossed.
  // Nor is the name of a bar of a Sankey told as small, which its words beside the bar say again.
  const unread = new Set(hidden.map(({ name }) => name.id))
  const small = (roughly = false): SmallName[] => {
    const { sankeyOfBar } = readSankeys(view)
    return (roughly ? without().surelySmall() : without().small).filter(({ node }) => !goneWhole.has(node.id) && !unread.has(node.id) && !sankeyOfBar(node.id))
  }
  const tiny = new Set(tooSmall(without().small).map(({ node }) => node.id))
  const found = { behind: shapesBehind, wordsBehind, onHeads, partly, small, tiny, eye, pose, lying }
  if (through.length === 0 && meeting.length === 0) return { ...found, hidden, crossed: [], met: [] }

  const inSight = (node: NodeItem): boolean => lying().has(node.id) && !behind.has(node.id) && !unread.has(node.id) && !tiny.has(node.id)
  return {
    ...found,
    hidden,
    crossed: through.filter(({ name }) => inSight(name)),
    met: meeting.filter(({ one, other }) => inSight(one) && inSight(other)),
  }
}

interface Pictured {
  view: ArchDocument
  shown: readonly NodeItem[]
  names: readonly LyingName[]
  edges: readonly EdgeItem[]
  routes: ReadonlyMap<ID, RoutedEdge>
  baseOf: (node: NodeItem) => number
  eye: Eye
  frame: Frame
  /** The names that a shape hides where they lie. */
  behind: ReadonlySet<ID>
  plates: boolean
}

/** The names that no plate shows, of those that lie, and what keeps a plate from them. */
function namesLying({ view, shown, names, edges, routes, baseOf, eye, frame, behind, plates }: Pictured): WithoutPlate {
  const degree = new Map<ID, number>()
  for (const edge of edges) for (const id of [edge.source.nodeId, edge.target.nodeId]) degree.set(id, (degree.get(id) ?? 0) + 1)
  const seen: SeenName[] = names.flatMap((lying) => {
    const middle = { x: (lying.corners[0].x + lying.corners[2].x) / 2, y: lying.y, z: (lying.corners[0].z + lying.corners[2].z) / 2 }
    const here = eye.seen(middle)
    const along = eye.seen({ ...middle, x: middle.x + 1 })
    const up = eye.seen({ ...middle, z: middle.z - 1 })
    const corners = lying.corners.map(({ x, z }) => eye.seen({ x, y: lying.y, z })).filter((corner) => corner !== null)
    if (!here || !along || !up || corners.length < 4 || !within(frame, here)) return []
    return [{ lying, here, along, up, corners, degree: degree.get(lying.node.id) ?? 0 }]
  })
  const boxes = shown.flatMap((node) => {
    if (node.kind === 'zone' || node.kind === 'text') return []
    const { minX, maxX, minZ, maxZ } = footprintBounds(node)
    const base = baseOf(node)
    const corners = [base, base + node.size.height].flatMap((y) => [eye.seen({ x: minX, y, z: minZ }), eye.seen({ x: maxX, y, z: minZ }), eye.seen({ x: maxX, y, z: maxZ }), eye.seen({ x: minX, y, z: maxZ })])
    const body = corners.filter((corner) => corner !== null)
    if (body.length < corners.length) return []
    const xs = leastAndMost(body.map(({ x }) => x))
    const ys = leastAndMost(body.map(({ y }) => y))
    return [{ id: node.id, body, box: { x: xs.least, y: ys.least, width: xs.most - xs.least, height: ys.most - ys.least } }]
  })
  // The words of the connectors stand where they are drawn: a name looks for a place beside them.
  const words = () => edges.flatMap((edge) => {
    const block = wordsSeen(view, edge, routes.get(edge.id), eye)
    return block ? [{ x: block.at.x - block.wide, y: block.at.y - block.high, width: block.wide * 2, height: block.high * 2 }] : []
  })
  const titles = zoneTitles(view).flatMap((title): SeenTitle[] => {
    const y = baseOf(title.node)
    const [here, along, up] = [[0, 0], [1, 0], [0, -1]].map(([x, z]) => eye.seen({ x: title.begins.x + x, y, z: title.begins.z + z }))
    const corners = title.corners.map(({ x, z }) => eye.seen({ x, y, z })).filter((corner) => corner !== null)
    if (!here || !along || !up || corners.length < 4) return []
    return [{ title, here, along, up, corners, degree: degree.get(title.node.id) ?? 0 }]
  })
  const stands = (id: ID, other: ID): boolean => standsIn(view.nodes[id], baseOf(view.nodes[id]), view.nodes[other], baseOf(view.nodes[other]))
  const among = namesWithoutPlate(seen, { shapes: boxes, standsIn: stands, frame, behind, words, titles, plates }, brandTypeOf(view.settings))
  const laidOut = new Set(seen.map(({ lying }) => lying.node.id))
  // The stage lays out the plates of the names it shows. A picture frames the whole diagram anew: a name beside the
  // stage is in it, as it lies.
  return { ...among, names: new Set(names.map(({ node }) => node.id).filter((id) => !plates || among.names.has(id) || !laidOut.has(id))) }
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

/** The part of a name (`AIR`) that the line of a connector of the shape itself may touch, which starts or ends at the edge of its name: its line has to reach the middle of the letters. */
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

/** Where the words of a connector are seen, which face the eye: their middle, and how far they reach from it across and down. */
function wordsSeen(view: ArchDocument, edge: EdgeItem, route: RoutedEdge | undefined, eye: Eye): { at: InPicture; wide: number; high: number } | null {
  const block = route && labelBox(edge.label, route.labelAt, connectorTextSize(edge, view.settings))
  const at = block && eye.seen(route.labelAt)
  return at ? { at, wide: ((block.maxX - block.minX) / 2) * at.scale, high: ((block.maxZ - block.minZ) / 2) * at.scale } : null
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
    const block = wordsSeen(view, words, routes.get(words.id), eye)
    if (!block) return []
    const { at, wide, high } = block
    steps?.take(heads.length)
    const head = heads.find((one) => Math.abs(one.at.x - at.x) < wide && Math.abs(one.at.y - at.y) < high && !hides(one.place))
    return head ? [{ words, head: head.edge }] : []
  })
}
