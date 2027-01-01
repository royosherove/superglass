import { arrowOf, cornersOf, countJoins, isLedApart, joinNamed, joinsBetween, shareAShape } from './arrowsJoined'
import type { DrawnArrow, Join, Spot } from './arrowsJoined'
import { bodyOf, checkWork, hasCaption, labelBox, legsOf, loopWay, SHARED_MIN, sharedLength, shrink, SIDE_STEP_WORK, SLACK } from './check'
import { edgeRunsIn, hasLegs, runsAlongEdge } from './edgeRuns'
import { segmentHits } from './segmentHits'
import type { Leg } from './check'
import { searchSteps } from '../geometry/path'
import { loopPlaces } from '../geometry/loops'
import type { RoutedEdge } from '../geometry/routeTypes'
import { getRoutes, routeEdge, ROUTE_METRICS } from '../geometry/routing'
import type { KeptRoutes, KeptWays } from '../geometry/routing'
import { selfCrossings, turnsBack } from '../geometry/selfCross'
import { isCompassSide } from '../geometry/outline'
import { measuredAs } from '../look/brandType'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { ownWidth } from '../model/lineAtRest'
import { isLoop } from '../model/loopLogic'
import { openLaidApart } from '../model/layersApart'
import { readSankeys } from '../model/sankey'
import { connectorTextSize } from '../model/textSize'
import type { AnchorSide, ArchDocument, ArrowHead, EdgeEnd, EdgeItem, ID, Vec3 } from '../model/types'
import { countCrossings, cutsBetween, drawnConnectors, planLegs } from './connectorCrossings'
import type { PlanLeg } from './connectorCrossings'
import { holdLines, near } from './linesHeld'
import type { DrawnLine, LinesHeld } from './linesHeld'
import type { Count } from './layoutShapes'

/**
 * "Tidy the connectors": the plan of one press. Pure: the document is read and never written.
 *
 * A connector is GIVEN UP first: it loses its bend points, and each end on a side (n, s, e, w) goes back to
 * automatic and loses its place along that side with it. An end on a top or bottom face stays: which face is a
 * thing the app cannot guess. Then, for a right-angled connector, the best of the 25 pairs of automatic and
 * the four sides is its CANDIDATE: each pair is routed alone by the app's own router and rated as
 * `chooseSides` (./reroute.ts) rates one, plus a price for every crossing with another connector. A straight
 * or curved connector's candidate is the connector given up and no more: a straight line is straight whatever
 * stands on it.
 *
 * Whether a candidate is TAKEN is judged on the whole drawing, routed by the document's own router with the
 * candidate in it: by what the app's check counts about connectors, by the crossings, and by the cost. Two ways:
 *  - a selection (`whole`) is given up whole, and each right-angled connector then takes its candidate where the
 *    drawing's cost falls;
 *  - with nothing selected the pass starts from the drawing as it is, and a candidate is taken only when the
 *    drawing then has no more connectors through a shape, no more crossings and no higher cost than with the
 *    connector as it stood (a tie goes to the app's route), and no more of the three other things the app's
 *    check counts: pairs of connectors on one line, labels on a shape, and connectors that loop over themselves. Else that connector stays exactly
 *    as it was. A pair on one line that is still there is then mended, as a selection's is, where that leaves
 *    no more labels on a shape and no more crossings than the drawing had before the press, and the pass
 *    settles once more. So a press with nothing selected never leaves the check more to find, nor more
 *    crossings, than it found before: a promise of the press, not of each of its steps.
 * Connectors are tried in one fixed order, in rounds, until a round changes nothing: a selection in the order of
 * its ids; with nothing selected the connectors whose two shapes stand closest first (then by id), so that a
 * short connector, which has few ways to go, takes its own before the long ones are led round it. A selection
 * that is left with something for the check is tried once more in the opposite order, and the cheaper drawing
 * is kept. A pair of connectors on one line that either way still holds is then mended: two connectors that
 * have nothing to do with each other and run along one line read as one connector, which is worse than a few
 * crossings (`mended`).
 *
 * A STRAIGHT STEP is a right-angled connector between two shapes that face each other with nothing in between: by
 * itself it is one straight line, through no shape and along the edge of none. A reader follows those lines first, so where the drawing ends with one of them
 * bent, the others that come against it make way (`straightened`). For all its steps together a drawing takes one
 * crossing more at the most, and nothing more for the check to find; with nothing selected no crossing more than
 * before the press, and a step that is straight is bent only for two crossings less. Straight is what the flat view
 * draws straight: between two layers too.
 *
 * AN ARROWHEAD NEEDS A STRAIGHT STRETCH of its own length before the shape: one that lies round a corner is drawn
 * aslant. At the end a connector whose arrowhead has no such room takes other sides, where that costs the drawing
 * nothing (`givenRoom`); and nothing that stands well is changed for a way without it. A connector that runs along the
 * edge of a shape that it does not join (./edgeRuns.ts) is led clear of it in the same way, and one that somebody led
 * clear stays so: back along the edge it costs more, unless that spares a crossing, a meeting or a cramped arrowhead.
 *
 * At the end two connectors that meet so that one is taken for the other (./arrowsJoined.ts) are led
 * apart (`parted`): one of them takes other sides, where the check then finds no more and the drawing gains by it, a
 * meeting priced above one crossing and below two. With nothing selected that leaves no more crossings than before
 * the press, and no such meeting that was not there before it: two that somebody led apart stay so (`careful`).
 *
 * A drawing in which the check finds nothing and no connector crosses is clean: with nothing selected a connector of
 * it then stays as it is, its bend points too, unless the drawing gains by the prices above. A tie leaves it alone.
 *
 * The same drawing always gives the same plan, and the plan of a planned drawing changes nothing.
 */

/** What each thing costs. `chooseSides` has the first six; a crossing, a loop, a bent step and a join are this pass's own. */
export interface TidyWeights {
  /** A shape the connector runs through. */
  through: number
  /** A line shared with a connector it has nothing to do with. */
  shared: number
  /** Its label on a shape. */
  label: number
  /** A head-to-tail meeting: it arrives at a shape along the line on which another leaves it. */
  opposed: number
  /** A name written under a shape that it leaves or arrives through. */
  caption: number
  /** An end that is given a side. */
  chosen: number
  /** A crossing with another connector. */
  crossing: number
  /** It loops over itself: it goes round its own end, doubles back or crosses itself. */
  round: number
  /** A straight step that is bent: more than one crossing and less than two. No part of the cost of a measure, nor of the choice of two sides. */
  bent: number
  /** Two connectors that meet so that one is taken for the other (./arrowsJoined.ts): priced as a bent step is, and in the same places. */
  joined: number
  /** An end whose arrowhead has less than its own length of straight line before the shape. It is worth two sides given and the way past a name, and no crossing. */
  cramped: number
  /** A shape along whose edge it runs and that it does not join (./edgeRuns.ts): less than a crossing, and less than an arrowhead with no room. */
  alongEdge: number
}

export const TIDY_WEIGHTS: TidyWeights = { through: 1000, shared: 100, label: 60, opposed: 40, caption: 10, chosen: 4, crossing: 30, round: 100, bent: 45, joined: 45, cramped: 20, alongEdge: 15 }

/** How many crossings more a tidy may leave for the straight steps of a drawing, all of them together. */
const CROSSINGS_FOR_STEPS = 1

/**
 * The most work that the tidy of one arrangement tells where two are held beside each other, and at the end of a
 * layout: about a second. The dearest example that comes with the app tells 16 million.
 */
export const TIDY_WORK_AT_MOST = 20_000_000

/**
 * The least work that a plan of so many drawn connectors tells: each reading of the drawing holds each pair of
 * them against each other (`read`), before any connector is asked. A plan that gives connectors up reads it twice.
 */
export function leastWorkOf(connectors: number, readings: 1 | 2): number {
  return (readings * connectors * (connectors - 1)) / 2
}

/** How many rounds a press takes at most. */
export const TIDY_ROUNDS = 8

const SIDES: readonly AnchorSide[] = ['auto', 'n', 's', 'e', 'w']

/** What the whole drawing is judged by. */
export interface TidyMeasure {
  /** Connectors that run through a shape they are not attached to. */
  through: number
  /** Pairs of connectors that share no shape and run along one line. */
  shared: number
  /** Connectors whose label lies on a shape. */
  label: number
  /** Connectors that loop over themselves, as the check finds them: 0 where they have no price. */
  round: number
  /** Crossings on the plan (./connectorCrossings.ts). */
  crossings: number
  /** Arrowheads with less than their own length of straight line before the shape. */
  cramped: number
  /** How often a connector runs along the edge of a shape that it does not join. */
  alongEdge: number
  cost: number
}

export interface TidyPlan {
  /** The connectors that change, as they will be, by id. Empty when the set is tidy already. */
  edges: Record<ID, EdgeItem>
  /** Connectors of the set that had bend points and lose them. */
  handMadeGone: number
  /** Connectors of the set that had bend points and keep them: the app found no better way. */
  handMadeKept: number
  /** Straight and curved connectors that lose their bend points: nothing more is done for them. */
  freedOnly: number
  /** Connectors of the set that run through a shape afterwards, and how many of those are straight and curved: no side leads one of them round. */
  through: number
  straightThrough: number
  curvedThrough: number
  /** Connectors of the set that loop over themselves afterwards. */
  round: number
  /** Straight steps of the whole drawing that are bent afterwards. */
  bent: number
  /** Meetings of the whole drawing afterwards in which one connector is taken for another. */
  joined: number
  /** The whole drawing before the press and after it. */
  before: TidyMeasure
  after: TidyMeasure
  /** The rounds of its longest settling, the one that changed nothing included. */
  rounds: number
  /** The pairs of sides it rated, each a route worked out: what the work of a press is counted by. */
  rated: number
}

/** A hand-made route, in every count of this seat: a connector that has bend points. */
export function isHandMade(edge: EdgeItem): boolean {
  return (edge.waypoints?.length ?? 0) + (edge.waypointsApart?.length ?? 0) > 0
}

function isFace(side: AnchorSide): boolean {
  return side === 'up' || side === 'down'
}

/** An end given up: a side goes back to automatic and its place along the side goes with it. Every other field stays. */
function freeEnd(end: EdgeEnd): EdgeEnd {
  if (isFace(end.side) || (end.side === 'auto' && end.offset === undefined)) return end
  const next: EdgeEnd = { ...end, side: 'auto' }
  delete next.offset
  return next
}

/**
 * A connector given up: no bend points, no side but a top or bottom face, no place along a side. Where it had bend
 * points the place of its words was chosen for them, and goes with them. The kind of line, the look, the words and
 * the role are what they were. The connector itself when it has nothing to give up.
 */
export function givenUp(edge: EdgeItem): EdgeItem {
  const source = freeEnd(edge.source)
  const target = freeEnd(edge.target)
  if (source === edge.source && target === edge.target && edge.waypoints === undefined && edge.waypointsApart === undefined) return edge
  const next: EdgeItem = { ...edge, source, target }
  delete next.waypoints
  delete next.waypointsApart
  if (isHandMade(edge)) delete next.labelAlong
  return next
}

function sameEnd(a: EdgeEnd, b: EdgeEnd): boolean {
  return a.side === b.side && a.offset === b.offset
}

function sameBends(a: EdgeItem['waypoints'], b: EdgeItem['waypoints']): boolean {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  return a.every((p, i) => p.x === b[i].x && p.z === b[i].z)
}

/** True when two versions of one connector say the same route: all a tidy ever writes. */
export function sameRoute(a: EdgeItem, b: EdgeItem): boolean {
  return a === b || (sameEnd(a.source, b.source) && sameEnd(a.target, b.target) && sameBends(a.waypoints, b.waypoints) && sameBends(a.waypointsApart, b.waypointsApart))
}

/* ------------------------------------------------------------ the drawing, read */

/** A shape as the check sees it: what a connector must not run through, and what a label must not lie on. */
interface Body {
  id: ID
  /** The shape with the name under it, a little smaller: what `through` is measured against. */
  body: Rect2
  /** The footprint, a little smaller: what a label is measured against. */
  face: Rect2
  /** The footprint as it is: what a line along its edge is measured against. */
  footprint: Rect2
}

/** One connector as the document's router draws it. */
interface Line extends DrawnLine {
  through: boolean
  label: boolean
  round: boolean
  /** A straight step that is bent: false where that has no price. */
  bent: boolean
  /** How many of its arrowheads have no straight stretch of their length. */
  cramped: number
  /** Along the edge of how many shapes it runs that it does not join. */
  alongEdge: number
}

interface Reading extends TidyMeasure {
  lines: readonly Line[]
  /** The pairs of connectors on one line, each by its two connectors in the document's order. */
  pairs: Array<[ID, ID]>
  /** The straight steps that are bent. */
  bent: ID[]
  /** The meetings that are to be led apart: none are looked for where they have no price. */
  joins: Join[]
  /** All that do not read: those, and the connectors that run along one line. */
  all: Join[]
  /** All of them by name. */
  met: ReadonlySet<string>
}

/** What one press holds: the shapes, what was worked out for a route, and the count of its work. */
interface Ground {
  bodies: Body[]
  weights: TidyWeights
  lines: WeakMap<RoutedEdge, Line>
  /** The connectors of the reading before, held against each other. */
  last: LinesHeld | null
  /**
   * What the router found for each connector on its own (`routedAlone`): a round asks for the same sides again. It
   * holds because a press moves no shape, and it goes with the press: the next one may find the shapes elsewhere.
   */
  kept: Map<ID, { ways: KeptWays; routes: KeptRoutes }>
  /** What was measured of such a route by itself. */
  alone: WeakMap<RoutedEdge, Alone>
  /** Which connectors are straight steps (`isStraightStep`), of those that were asked. */
  straight: Map<ID, boolean>
  /** The pairs of sides rated so far. */
  rated: number
  /** The steps of the router's searches when work was last told: what a route took is their count before and after. */
  steps: number
  /** The work told so far: `workAtMost` is held against it. */
  work: number
  told?: Count
  workAtMost: number
}

function groundOf(doc: ArchDocument, weights: TidyWeights, told?: Count, workAtMost = Infinity): Ground {
  const hidden = new Set(doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  const bodies: Body[] = measuredAs(doc, () =>
    Object.values(doc.nodes)
      .filter((node) => node.kind !== 'zone' && node.kind !== 'text' && !hidden.has(node.layerId))
      .map((node) => ({ node, footprint: footprintBounds(node) }))
      .map(({ node, footprint }) => ({ id: node.id, body: shrink(bodyOf(node), SLACK + 2), face: shrink(footprint, SLACK), footprint })),
  )
  return { bodies, weights, lines: new WeakMap(), last: null, kept: new Map(), alone: new WeakMap(), straight: new Map(), rated: 0, steps: searchSteps(), work: 0, told, workAtMost }
}

/**
 * Tells the work done since the last telling, in the unit of a layout's budget: the steps that the router's
 * searches took (`SIDE_STEP_WORK` each) and `held`, how many things were held against another.
 */
function tell(ground: Ground, held: number): void {
  const steps = searchSteps()
  const work = (steps - ground.steps) * SIDE_STEP_WORK + held
  ground.steps = steps
  ground.work += work
  ground.told?.(work)
}

/** The route of a connector on its own, the others left out. `edge` is no object of the document: that one is answered with its lane among the others. */
function routedAlone(doc: ArchDocument, edge: EdgeItem, ground: Ground): RoutedEdge | null {
  let kept = ground.kept.get(edge.id)
  if (!kept) ground.kept.set(edge.id, (kept = { ways: new Map(), routes: new Map() }))
  return routeEdge(doc, edge, kept.ways, kept.routes)
}

/** Whether the work told has reached the bound. A bound that is no number counts as reached. */
function atBound(ground: Ground): boolean {
  return !(ground.work < ground.workAtMost)
}

function boundsOf(points: readonly Vec3[]): Rect2 {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
  }
  return { minX, maxX, minZ, maxZ }
}

function overlap(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

/** The shapes a path runs through, its own two aside: the check's rule for "through". */
function crossedBodies(path: readonly Vec3[], bounds: Rect2, edge: EdgeItem, bodies: readonly Body[]): number {
  let crossed = 0
  for (const { id, body } of bodies) {
    if (id === edge.source.nodeId || id === edge.target.nodeId || !overlap(bounds, body)) continue
    for (let i = 1; i < path.length; i++) {
      if (!segmentHits(path[i - 1], path[i], body)) continue
      crossed++
      break
    }
  }
  return crossed
}

/** Whether a connector as it is drawn runs through a shape that is not one of its own two. */
function runsThrough(edge: EdgeItem, route: RoutedEdge, bodies: readonly Body[]): boolean {
  // The drawn path for curves, the corner points otherwise: as the check measures.
  const path = edge.routing === 'curved' ? route.samples : route.points
  return crossedBodies(path, boundsOf(path), edge, bodies) > 0
}

/** Whether the flat view draws a route as one straight line: a riser between two layers has no length there. */
const isStraight = (route: RoutedEdge): boolean => cornersOf(route.points).length === 2

/** The length of an arrowhead on a line of this width, as the stage draws it (`arrowSize`, src/scene/edges/look.ts). */
export const headLength = (width: number): number => Math.max(11, 7 + 3.2 * width)

/** How many arrowheads of a right-angled connector have a corner nearer to the shape than their own length. */
function crampedHeads(edge: EdgeItem, { points }: RoutedEdge): number {
  if (edge.routing !== 'orthogonal' || isLoop(edge)) return 0
  const corners = cornersOf(points)
  if (corners.length < 3) return 0
  const length = headLength(ownWidth(edge))
  const cramped = (head: ArrowHead, tip: Spot, corner: Spot): number => (head === 'arrow' && Math.hypot(tip.x - corner.x, tip.z - corner.z) < length ? 1 : 0)
  return cramped(edge.style.arrowStart, corners[0], corners[1]) + cramped(edge.style.arrowEnd, corners[corners.length - 1], corners[corners.length - 2])
}

/** Along the edge of how many shapes a connector runs that it does not join. */
function edgesAlong(edge: EdgeItem, legs: readonly Leg[], bounds: Rect2, bodies: readonly Body[]): number {
  if (!hasLegs(edge)) return 0
  return bodies.filter(({ id, footprint }) => id !== edge.source.nodeId && id !== edge.target.nodeId && near(bounds, footprint) && runsAlongEdge(legs, footprint)).length
}

/**
 * Whether a right-angled connector, given up and routed alone, is one straight line with no shape on it and along the
 * edge of none: one that lies on an edge is to be led clear of it, and bent for that. A press moves no shape, so the
 * answer holds for all of it.
 */
function isStraightStep(doc: ArchDocument, edge: EdgeItem, ground: Ground): boolean {
  if (edge.routing !== 'orthogonal' || isLoop(edge)) return false
  let straight = ground.straight.get(edge.id)
  if (straight === undefined) {
    const route = routedAlone(doc, { ...givenUp(edge) }, ground)
    straight = !!route && isStraight(route) && !runsThrough(edge, route, ground.bodies) && edgesAlong(edge, legsOf(route.points), boundsOf(route.points), ground.bodies) === 0
    ground.straight.set(edge.id, straight)
  }
  return straight
}

function lineOf(doc: ArchDocument, edge: EdgeItem, route: RoutedEdge, ground: Ground): Line {
  const box = labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings))
  const legs = legsOf(route.points)
  const bounds = boundsOf(route.points)
  return {
    edge,
    legs,
    plan: planLegs(route.points),
    arrow: arrowOf(edge, route.points, box),
    bounds,
    through: runsThrough(edge, route, ground.bodies),
    label: !!box && ground.bodies.some(({ face }) => overlap(box, face)),
    round: false,
    bent: ground.weights.bent > 0 && !isStraight(route) && isStraightStep(doc, edge, ground),
    cramped: ground.weights.cramped > 0 ? crampedHeads(edge, route) : 0,
    alongEdge: ground.weights.alongEdge > 0 ? edgesAlong(edge, legs, bounds, ground.bodies) : 0,
  }
}

/** Whether a route may loop over itself, by its corners alone: every one that the check says does is among these. */
function mayGoRound(edge: EdgeItem, points: readonly Vec3[]): boolean {
  if (loopPlaces(points, ROUTE_METRICS.stub).length > 0 || selfCrossings(points) > 0) return true
  // The app's own way with both ends free may turn back twice.
  return (isHandMade(edge) || isCompassSide(edge.source.side) || isCompassSide(edge.target.side)) && turnsBack(points) >= 2
}

/** Says of these lines whether each loops over itself, as the check finds it. */
function askLoops(doc: ArchDocument, lines: readonly Line[], routes: ReadonlyMap<ID, RoutedEdge>, ground: Ground): void {
  // Told as a check of the whole drawing, whose work the bounds of a tidy are set by.
  tell(ground, checkWork(doc))
  // The question routes among the shapes of the connector alone: their names are measured in the font of the drawing.
  measuredAs(doc, () => {
    for (const line of lines) line.round = loopWay(doc, line.edge, routes.get(line.edge.id)!.points) !== null
  })
}

/**
 * The whole drawing as the document's own router draws it, measured as the check and the crossings count it.
 * It tells the steps of the routes worked out for it, the shapes for each route that it measures anew, and its
 * pairs of connectors.
 */
function read(doc: ArchDocument, ground: Ground): Reading {
  const routes = getRoutes(doc)
  const lines: Line[] = []
  let through = 0
  let label = 0
  let cramped = 0
  let alongEdge = 0
  /** The lines measured anew that may loop over themselves. */
  const turning: Line[] = []
  let measured = 0
  for (const edge of drawnConnectors(doc)) {
    const route = routes.get(edge.id)
    if (!route) continue
    let line = ground.lines.get(route)
    if (!line || line.edge !== edge) {
      line = lineOf(doc, edge, route, ground)
      ground.lines.set(route, line)
      if (mayGoRound(edge, route.points)) turning.push(line)
      measured++
    }
    lines.push(line)
    if (line.through) through++
    if (line.label) label++
    cramped += line.cramped
    alongEdge += line.alongEdge
  }
  // Without a price nobody asks for them.
  if (turning.length > 0 && ground.weights.round > 0) askLoops(doc, turning, routes, ground)
  const round = lines.filter((line) => line.round).length
  const bent = lines.filter((line) => line.bent).map((line) => line.edge.id)
  const held = holdLines(lines, ground.weights.joined > 0, ground.last)
  ground.last = held
  const pairs = held.pairs.filter(({ shared }) => shared).map(({ at }): [ID, ID] => [lines[Math.floor(at / lines.length)].edge.id, lines[at % lines.length].edge.id])
  const all = held.pairs.flatMap(({ joins }) => joins)
  const crossings = held.pairs.reduce((sum, pair) => sum + pair.crossings, 0)
  tell(ground, measured * ground.bodies.length + (lines.length * (lines.length - 1)) / 2)
  const { weights } = ground
  const shared = pairs.length
  return { lines, pairs, bent, joins: all.filter(isLedApart), all, met: new Set(all.map(joinNamed)), through, shared, label, round, crossings, cramped, alongEdge, cost: through * weights.through + shared * weights.shared + label * weights.label + round * weights.round + crossings * weights.crossing }
}

function measureOf({ through, shared, label, round, crossings, cramped, alongEdge, cost }: Reading): TidyMeasure {
  return { through, shared, label, round, crossings, cramped, alongEdge, cost }
}

/** The whole drawing as a tidy judges it: the check's four counts about connectors, the crossings, and the cost. With a loop weighted 0 the loops are not looked for. */
export function measureDrawing(doc: ArchDocument, weights: TidyWeights = TIDY_WEIGHTS): TidyMeasure {
  return measureOf(read(doc, groundOf(doc, { ...withoutSteps(weights), cramped: weights.cramped, alongEdge: weights.alongEdge })))
}

/**
 * The connectors of the whole drawing that run through a shape they are not attached to, as the app's check
 * finds them. Whoever moves a shape asks this before and after: a shape may be set down on the line of a
 * connector that nobody touched.
 */
export function connectorsThrough(doc: ArchDocument): Set<ID> {
  const { bodies } = groundOf(doc, TIDY_WEIGHTS)
  const routes = getRoutes(doc)
  const through = new Set<ID>()
  for (const edge of drawnConnectors(doc)) {
    const route = routes.get(edge.id)
    if (route && runsThrough(edge, route, bodies)) through.add(edge.id)
  }
  return through
}

/** What a reader meets in a drawing besides what the check finds to fix. */
export interface Met {
  /** How often its connectors cross. */
  crossings: number
  /** How often two meet so that one is taken for the other (./arrowsJoined.ts). */
  joins: number
  /** Arrowheads with less than their own length of straight line before the shape. */
  cramped: number
  /** How often a connector runs along the edge of a shape that it does not join (./edgeRuns.ts). */
  alongEdge: number
}

/** What a reader meets in the open diagram, as the flat view draws it. */
export function metIn(doc: ArchDocument): Met {
  const routes = getRoutes(doc)
  let cramped = 0
  for (const edge of drawnConnectors(doc)) {
    const route = routes.get(edge.id)
    if (route) cramped += crampedHeads(edge, route)
  }
  return { crossings: countCrossings(doc), joins: countJoins(doc), cramped, alongEdge: edgeRunsIn(doc, routes).length }
}

/** What that costs, by the prices of a tidy: two ways to lead the connectors of one arrangement are held against each other by it. */
export const costOfMet = ({ crossings, joins, cramped, alongEdge }: Met, weights: TidyWeights = TIDY_WEIGHTS): number =>
  crossings * weights.crossing + joins * weights.joined + cramped * weights.cramped + alongEdge * weights.alongEdge

/* ---------------------------------------------------------------- the candidate */

/** What the route of a connector on its own is, whatever the other connectors do. */
interface Alone {
  bounds: Rect2
  legs: Leg[]
  plan: PlanLeg[]
  arrow: DrawnArrow
  /** The shapes it runs through. */
  crossed: number
  /** Whether its label lies on a shape. */
  covered: boolean
  cramped: number
  alongEdge: number
  /** Whether it may loop over itself. */
  round: boolean
}

function aloneOf(doc: ArchDocument, edge: EdgeItem, route: RoutedEdge, ground: Ground): Alone {
  let alone = ground.alone.get(route)
  if (!alone) {
    const { bodies } = ground
    const bounds = boundsOf(route.points)
    const legs = legsOf(route.points)
    const box = labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings))
    alone = {
      bounds,
      legs,
      plan: planLegs(route.points),
      arrow: arrowOf(edge, route.points, box),
      crossed: crossedBodies(route.points, bounds, edge, bodies),
      covered: box !== null && bodies.some(({ body }) => overlap(box, body)),
      cramped: crampedHeads(edge, route),
      alongEdge: edgesAlong(edge, legs, bounds, bodies),
      round: mayGoRound(edge, route.points),
    }
    ground.alone.set(route, alone)
  }
  return alone
}

/**
 * What one pair of sides costs a connector: routed alone, the others as they stand. `chooseSides`' own cost
 * (a second copy: its `rate` is a closure), plus the price of every crossing with another connector and of a way
 * that may loop over itself.
 */
function rate(doc: ArchDocument, base: EdgeItem, source: AnchorSide, target: AnchorSide, others: readonly Line[], ground: Ground, weights: TidyWeights): number | null {
  ground.rated++
  const turned = { ...base, source: { ...base.source, side: source }, target: { ...base.target, side: target } }
  const route = routedAlone(doc, turned, ground)
  tell(ground, ground.bodies.length + others.length)
  if (!route) return null
  const { bounds, legs, plan, arrow, crossed, covered, cramped, alongEdge, round } = aloneOf(doc, turned, route, ground)
  const from = base.source.nodeId
  const to = base.target.nodeId
  let shared = 0
  let opposed = 0
  let crossings = 0
  let joined = 0
  for (const other of others) {
    if (!near(bounds, other.bounds)) continue
    crossings += cutsBetween(plan, other.plan)
    const theirs = other.edge
    if (weights.joined > 0) joined += joinsBetween(arrow, other.arrow).filter(isLedApart).length
    if (shareAShape(base, theirs)) {
      // One that arrives at a shape along the line on which another leaves it reads as one arrow with two
      // heads; two connectors between the same two shapes, there and back, are a pair and may look like one.
      const meets = theirs.source.nodeId === to || theirs.target.nodeId === from
      const pair = theirs.source.nodeId === to && theirs.target.nodeId === from
      if (meets && !pair && sharedLength(legs, other.legs) >= SHARED_MIN) opposed++
      continue
    }
    if (sharedLength(legs, other.legs) >= SHARED_MIN) shared++
  }
  // A connector that leaves or arrives underneath a shape whose name is written there runs through the name.
  const caption = (route.sourceSide === 's' && hasCaption(doc.nodes[from]) ? 1 : 0) + (route.targetSide === 's' && hasCaption(doc.nodes[to]) ? 1 : 0)
  const chosen = (source === 'auto' ? 0 : 1) + (target === 'auto' ? 0 : 1)
  return (
    crossed * weights.through +
    shared * weights.shared +
    (covered ? weights.label : 0) +
    opposed * weights.opposed +
    caption * weights.caption +
    chosen * weights.chosen +
    crossings * weights.crossing +
    joined * weights.joined +
    cramped * weights.cramped +
    alongEdge * weights.alongEdge +
    (round ? weights.round : 0) +
    route.points.length +
    route.length / 1000
  )
}

function withSides(base: EdgeItem, source: AnchorSide, target: AnchorSide): EdgeItem {
  if (base.source.side === source && base.target.side === target) return base
  return {
    ...base,
    source: base.source.side === source ? base.source : { ...base.source, side: source },
    target: base.target.side === target ? base.target : { ...base.target, side: target },
  }
}

/** One pair of sides for a connector, and what it costs. */
interface Way {
  edge: EdgeItem
  cost: number
}

/** The pairs of sides that a connector given up can take, in one fixed order. A straight one has none to choose, and a curved one only where `curvedToo` says so. */
function waysFor(doc: ArchDocument, edge: EdgeItem, reading: Reading, ground: Ground, weights: TidyWeights, curvedToo = false): Way[] {
  const base = givenUp(edge)
  if (base.routing !== 'orthogonal' && !(curvedToo && base.routing === 'curved')) return [{ edge: base, cost: 0 }]
  const others = reading.lines.filter((line) => line.edge.id !== edge.id)
  const sidesOf = ({ side }: EdgeEnd): readonly AnchorSide[] => (isFace(side) ? [side] : SIDES)
  return sidesOf(base.source).flatMap((source) =>
    sidesOf(base.target).flatMap((target) => {
      const cost = rate(doc, base, source, target, others, ground, weights)
      return cost === null ? [] : [{ edge: withSides(base, source, target), cost }]
    }),
  )
}

function candidate(doc: ArchDocument, edge: EdgeItem, reading: Reading, ground: Ground, weights: TidyWeights): EdgeItem {
  let best: Way | null = null
  for (const way of waysFor(doc, edge, reading, ground, weights)) if (!best || way.cost < best.cost - 1e-9) best = way
  return best?.edge ?? givenUp(edge)
}

/**
 * The candidate of one connector of a document: the connector given up, a right-angled one with the best of
 * the 25 pairs of sides in the flat view, the other connectors as they stand. With a crossing weighted 0 it chooses as
 * `chooseSides` does; neither a loop nor a bent step has a price here, for whoever asks judges the drawing. `told` hears the work as `planTidy` tells it: what it throws ends the asking.
 */
export function candidateOf(doc: ArchDocument, id: ID, weights: TidyWeights = TIDY_WEIGHTS, told?: Count): EdgeItem | null {
  const drawn = openLaidApart(doc)
  const edge = drawn.edges[id]
  if (!edge) return null
  const ground = groundOf(drawn, withoutSteps(withoutLoops(weights)), told)
  return candidate(drawn, edge, read(drawn, ground), ground, ground.weights)
}

/** The weights with no price for a loop: most ways that turn back twice are none, and only a reading knows. */
const withoutLoops = (weights: TidyWeights): TidyWeights => ({ ...weights, round: 0 })

/** The weights with no price for a join, for a cramped arrowhead nor for a line along an edge: only `parted` and `givenRoom` ask for one, of a drawing that is settled. */
const settling = (weights: TidyWeights): TidyWeights => ({ ...weights, joined: 0, cramped: 0, alongEdge: 0 })

/** The weights with no price for a bent step: for whoever asks for no plan, and then none is looked for. */
const withoutSteps = (weights: TidyWeights): TidyWeights => ({ ...weights, bent: 0, joined: 0, cramped: 0, alongEdge: 0 })

/* --------------------------------------------------------------------- the plan */

function withEdges(doc: ArchDocument, changed: readonly EdgeItem[]): ArchDocument {
  if (changed.length === 0) return doc
  const edges = { ...doc.edges }
  for (const edge of changed) edges[edge.id] = edge
  return { ...doc, edges }
}

/**
 * The order of the careful way: the connectors whose two shapes stand closest come first, then by id. On the
 * brief's five examples, as they stood on 23 November, it left less than the order of the ids did (the
 * reference: nothing for the check and 56 crossings, where by id 5 pairs shared a line and 58 crossed; a
 * selection gained nothing by it and keeps the order of its ids). Since the robots of Icon tiles stand level
 * the two orders leave the same on all five. A tidy moves no shape, so a second press asks in the same order.
 */
function nearestFirst(doc: ArchDocument, ids: readonly ID[]): ID[] {
  const apart = new Map<ID, number>()
  for (const id of ids) {
    const from = doc.nodes[doc.edges[id].source.nodeId]
    const to = doc.nodes[doc.edges[id].target.nodeId]
    apart.set(id, from && to ? Math.hypot(from.position.x - to.position.x, from.position.z - to.position.z) : Infinity)
  }
  // The sort is stable: connectors as far apart as each other stay in the order of their ids.
  return [...ids].sort((a, b) => apart.get(a)! - apart.get(b)!)
}

/** A drawing on its way through a press: the document, and how it reads. */
interface Drawing {
  now: ArchDocument
  reading: Reading
}

/**
 * The drawing with a connector on its candidate; null where that is the connector as it stands. Where one more
 * connector would then loop over itself, the connector is asked once more with a price on ways that may.
 */
function turnedTo(now: ArchDocument, edge: EdgeItem, reading: Reading, ground: Ground, weights: TidyWeights): Drawing | null {
  const next = candidate(now, edge, reading, ground, withoutLoops(settling(weights)))
  if (sameRoute(next, edge)) return null
  const tried = withEdges(now, [next])
  const then = read(tried, ground)
  if (then.round <= reading.round) return { now: tried, reading: then }
  const other = candidate(now, edge, reading, ground, settling(weights))
  if (sameRoute(other, edge)) return null
  const again = withEdges(now, [other])
  return { now: again, reading: read(again, ground) }
}

/** What a press with nothing selected leaves at the most. */
interface Most {
  crossings: number
  /** Whether the meetings in which one connector is taken for another may stand so: absent for any. */
  holds?: (reading: Reading) => boolean
}

/** Whether all the meetings of a reading are among these. */
const metAmong = ({ met }: Reading, those: ReadonlySet<string>): boolean => [...met].every((name) => those.has(name))

const withinMost = (reading: Reading, most: Most | undefined): boolean => !most || (reading.crossings <= most.crossings && (!most.holds || most.holds(reading)))

/** A pair on one line weighed above any number of crossings, and a shape run through above any number of pairs. */
function pairsFirst(weights: TidyWeights): TidyWeights {
  return { ...weights, through: weights.through * 1e6, shared: weights.shared * 1e3 }
}

/** A meeting in which one connector is taken for another weighed above any number of crossings, and below what the check finds. */
const joinsFirst = (weights: TidyWeights): TidyWeights => ({ ...weights, joined: weights.joined * 1e3 })

/**
 * The pairs of connectors on one line that a drawing holds, mended. A candidate is rated alone, the others
 * as they stand, so the tries can come to rest on a pair that one of its two connectors could leave for a few
 * crossings. Each of the two that `may` change chooses its sides once more with a pair weighed first, and of
 * the two drawings the cheaper is taken (a tie goes to the connector that comes first in the document),
 * where it has fewer pairs and no more connectors through a shape. A pair that neither can leave stays.
 * `most`: what a press with nothing selected leaves at the most; its mend may leave no more labels on a shape
 * than there are, either. At the bound of the work no further
 * connector is asked, and the mend ends with what it took.
 */
function mended(drawing: Drawing, may: ReadonlySet<ID>, ground: Ground, most?: Most): Drawing {
  const weights = pairsFirst(ground.weights)
  const stays = new Set<string>()
  let { now, reading } = drawing
  for (;;) {
    const pair = reading.pairs.find((ids) => !stays.has(ids.join(' ')) && ids.some((id) => may.has(id)))
    if (!pair) return { now, reading }
    let best: Drawing | null = null
    for (const id of pair) {
      if (!may.has(id)) continue
      if (atBound(ground)) return best ?? { now, reading }
      const turned = turnedTo(now, now.edges[id], reading, ground, weights)
      if (!turned) continue
      const { now: tried, reading: then } = turned
      if (then.through > reading.through || then.round > reading.round || then.shared >= reading.shared) continue
      if (most && (then.label > reading.label || !withinMost(then, most))) continue
      if (!best || then.shared < best.reading.shared || (then.shared === best.reading.shared && then.cost < best.reading.cost)) best = { now: tried, reading: then }
    }
    if (best) ({ now, reading } = best)
    else stays.add(pair.join(' '))
  }
}

/** The cost of a drawing with its bent steps, its joins, its cramped arrowheads and its lines along an edge priced. */
const withSteps = ({ cost, bent, joins, cramped, alongEdge }: Reading, weights: TidyWeights): number =>
  cost + bent.length * weights.bent + joins.length * weights.joined + cramped * weights.cramped + alongEdge * weights.alongEdge

/** Whether a reading leaves the check no more to find about connectors than another. */
const noMoreToFix = (then: TidyMeasure, reading: TidyMeasure): boolean => then.through <= reading.through && then.shared <= reading.shared && then.label <= reading.label && then.round <= reading.round

/**
 * The bent steps of a drawing led straight. Each is given up, and while others still hold it off its line, those
 * that arrive where it leaves or leave where it arrives choose their sides anew. The drawing is taken so where that
 * is worth its crossings, the check finds no more, and all the steps together take no more than `CROSSINGS_FOR_STEPS`.
 * `weights` price the two drawings, and `most` is as in `mended`. At the bound of the work no further connector is asked.
 */
function straightened(drawing: Drawing, may: ReadonlySet<ID>, ground: Ground, weights: TidyWeights, most?: Most): Drawing {
  let { now, reading } = drawing
  const crossings = reading.crossings + CROSSINGS_FOR_STEPS
  for (const step of drawing.reading.bent) {
    if (!may.has(step) || !reading.bent.includes(step)) continue
    if (atBound(ground)) break
    const { source, target } = now.edges[step]
    let tried = withEdges(now, [givenUp(now.edges[step])])
    let then = read(tried, ground)
    for (const { edge } of reading.lines) {
      if (atBound(ground) || !then.bent.includes(step)) break
      if (edge.id === step || !may.has(edge.id) || (edge.target.nodeId !== source.nodeId && edge.source.nodeId !== target.nodeId)) continue
      const next = candidate(tried, edge, then, ground, withoutLoops(settling(ground.weights)))
      if (sameRoute(next, edge)) continue
      tried = withEdges(tried, [next])
      then = read(tried, ground)
    }
    if (noMoreToFix(then, reading) && then.crossings <= crossings && withinMost(then, most) && withSteps(then, weights) < withSteps(reading, weights)) ({ now, reading } = { now: tried, reading: then })
  }
  return { now, reading }
}

/** So many of the cheapest ways of a connector are tried on the drawing to lead it apart from another, or to give its arrowhead room: a way is rated alone, and among the others it may lie elsewhere. */
const WAYS_APART = 8

/**
 * A drawing with one connector on the first of its cheapest ways, as `weights` price them, that `gains`: null where none of the
 * first `WAYS_APART` does. A way is rated alone, so a cheaper one before it may be no gain. `curvedToo` is as in `waysFor`.
 */
function firstGain({ now, reading }: Drawing, id: ID, ground: Ground, weights: TidyWeights, gains: (then: Reading) => boolean, curvedToo = false): Drawing | null {
  const ways = waysFor(now, now.edges[id], reading, ground, withoutLoops(weights), curvedToo).sort((a, b) => a.cost - b.cost)
  for (const { edge } of ways.slice(0, WAYS_APART)) {
    if (sameRoute(edge, now.edges[id])) continue
    const tried = withEdges(now, [edge])
    const then = read(tried, ground)
    if (gains(then)) return { now: tried, reading: then }
  }
  return null
}

/**
 * The connectors of a drawing that meet so that one is taken for the other (./arrowsJoined.ts), led apart. Of each two
 * the one that arrives and then the other is given the cheapest sides, a join priced, that leave fewer joins and no
 * more for the check to find, and the cheaper of the two drawings is taken, within `most`. A curved
 * connector takes other sides for this too, and for nothing else. At the bound of the work no further connector is asked.
 */
function parted(drawing: Drawing, may: ReadonlySet<ID>, ground: Ground, most?: Most, weights = ground.weights): Drawing {
  const stays = new Set<string>()
  let { now, reading } = drawing
  while (reading.joins.length > 0) {
    const join = reading.joins.find((one) => !stays.has(joinNamed(one)))
    if (!join) break
    let best: Drawing | null = null
    const stood: Drawing = { now, reading }
    for (const { id } of [join.arrives, join.other]) {
      if (!may.has(id)) continue
      if (atBound(ground)) return best ?? stood
      const cost = withSteps((best ?? stood).reading, weights)
      const gains = (then: Reading): boolean => then.joins.length < stood.reading.joins.length && withinMost(then, most) && noMoreToFix(then, stood.reading) && withSteps(then, weights) < cost
      best = firstGain(stood, id, ground, weights, gains, true) ?? best
    }
    if (best) ({ now, reading } = best)
    else stays.add(joinNamed(join))
  }
  return { now, reading }
}

/**
 * A drawing without the meetings that were not there in `first`: of the two connectors of each, one is put back as it
 * stood there, or both are. Of those drawings the cheapest is taken that has fewer such meetings, with no more crossings
 * and no more for the check to find than `first`. Where no meeting is left that has such a drawing, both go back. Two
 * that stand as they did may still run otherwise, for the ends at one shape share its sides: then the others at their
 * shapes go back. So it comes to an end, at worst with the drawing as `first`. These are
 * readings of the drawing and no search, so the bound does not end it.
 */
function putBack(drawing: Drawing, first: Drawing, ground: Ground): Drawing {
  const isNew = (name: string): boolean => !first.reading.met.has(name)
  const newIn = ({ met }: Reading): number => [...met].filter(isNew).length
  const passed = new Set<string>()
  let { now, reading } = drawing
  for (;;) {
    const fresh = reading.all.filter((one) => isNew(joinNamed(one)))
    const next = fresh.find((one) => !passed.has(joinNamed(one)))
    const join = next ?? fresh[0]
    const moved = join ? Object.values(first.now.edges).filter((edge) => now.edges[edge.id] !== edge) : []
    if (!join || moved.length === 0) return { now, reading }
    const [arrives, other] = [first.now.edges[join.arrives.id], first.now.edges[join.other.id]]
    let best: Drawing | null = null
    let both: Drawing | null = null
    const ends = new Set([arrives, other].flatMap(({ source, target }) => [source.nodeId, target.nodeId]))
    const beside = moved.filter(({ source, target }) => ends.has(source.nodeId) || ends.has(target.nodeId))
    for (const edges of moved.includes(arrives) || moved.includes(other) ? [[arrives], [other], [arrives, other]] : [beside.length > 0 ? beside : moved]) {
      const tried = withEdges(now, edges)
      const then = read(tried, ground)
      both = { now: tried, reading: then }
      if (newIn(then) >= newIn(reading) || then.crossings > first.reading.crossings || !noMoreToFix(then, first.reading)) continue
      if (!best || withSteps(then, ground.weights) < withSteps(best.reading, ground.weights)) best = both
    }
    if (next && !best) passed.add(joinNamed(next))
    else {
      ;({ now, reading } = best ?? both!)
      passed.clear()
    }
  }
}

/**
 * The arrowheads of a drawing that are cramped, given a straight stretch before their shape, and the connectors that
 * run along the edge of a shape that they do not join led clear of it: each connector that has such a place takes the
 * cheapest sides that leave less of both by their prices, no arrowhead more without room and nothing more of what the drawing is judged by, within `most`. At the bound of the work
 * no further connector is asked.
 */
function givenRoom(drawing: Drawing, may: ReadonlySet<ID>, ground: Ground, most?: Most): Drawing {
  const costOfTight = ({ cramped, alongEdge }: Reading): number => cramped * ground.weights.cramped + alongEdge * ground.weights.alongEdge
  const noMore = (then: Reading, was: Reading): boolean =>
    then.crossings <= was.crossings && then.joins.length <= was.joins.length && then.bent.length <= was.bent.length && then.cramped <= was.cramped && noMoreToFix(then, was) && withinMost(then, most)
  let { now, reading } = drawing
  for (const line of drawing.reading.lines) {
    const { id } = line.edge
    if (line.cramped + line.alongEdge === 0 || !may.has(id)) continue
    if (atBound(ground)) break
    const stood: Drawing = { now, reading }
    ;({ now, reading } = firstGain(stood, id, ground, ground.weights, (then) => noMore(then, stood.reading) && costOfTight(then) < costOfTight(stood.reading)) ?? stood)
  }
  return { now, reading }
}

/**
 * The plan of one press for the connectors `ids` of the open diagram (the ones a person can reach).
 * `whole`: they were pointed at, and are given up whatever comes of it; otherwise the careful way.
 * A loop among them is passed over: it stands on one shape, so there is no pair of sides to choose for it, and
 * the dot it leaves by or the bend points it has are a person's own. The band of a Sankey is passed over too: it
 * lies where its Sankey lays it, whatever its sides say. The drawing is still read with them in it.
 *
 * The drawing is judged as the check judges it: where it lays its layers apart in the flat view, with them apart.
 * A connector of the plan holds no place of that view, for one that takes another way has no bend points.
 *
 * `told` hears the work as it is done, in the unit of a layout's budget: for each route worked out the steps
 * that the router's searches took (`SIDE_STEP_WORK` each) and what the route is held against, and for each
 * reading of the whole drawing its pairs of connectors. `workAtMost` ends the plan: it is asked before each
 * connector is asked, so a connector is asked whole, its candidate and the reading that judges it, or not at
 * all. At the bound the plan ends with what it took: no further round, no second try and no mend begins, and a
 * selection is given up whole all the same. `due` hears how many connectors were due an asking in the round
 * that the bound cut and did not get it: 0 where no round was cut. `hold`: with nothing selected, each two connectors that
 * were not taken for one another before the press are not so after it; for an arrangement, whose connectors nobody led
 * apart yet, their number holds and not which they are. Without a bound the plan is the same with a
 * hearer and without.
 */
export function planTidy(
  doc: ArchDocument,
  ids: readonly ID[],
  whole: boolean,
  weights: TidyWeights = TIDY_WEIGHTS,
  told?: Count,
  workAtMost = Infinity,
  due?: (connectors: number) => void,
  hold: 'each' | 'number' = 'each',
): TidyPlan {
  const { isBand } = readSankeys(doc)
  const set = [...new Set(ids)].filter((id) => !!doc.edges[id] && !isLoop(doc.edges[id]) && !isBand(doc.edges[id])).sort()
  const drawn = openLaidApart(doc)
  const ground = groundOf(drawn, weights, told, workAtMost)
  const before = read(drawn, ground)

  let start = drawn
  let startReading = before
  if (whole) {
    start = withEdges(drawn, set.map((id) => givenUp(doc.edges[id])).filter((edge) => edge !== doc.edges[edge.id]))
    startReading = start === drawn ? before : read(start, ground)
  }
  // A selection's straight and curved connectors are given up and that is all; the careful way asks of each
  // connector, of whatever kind, whether the drawing is no worse without what was made by hand.
  const order = whole ? set.filter((id) => start.edges[id].routing === 'orthogonal') : nearestFirst(drawn, set)

  /** A drawing with nothing to cure: what stands in it was drawn so, and a tie leaves it. */
  const clean = !whole && before.through + before.shared + before.label + before.round + before.crossings === 0

  /** The connectors that were due an asking in the round that the bound cut. */
  let notAsked = 0
  /** Whether a drawing has no meeting that was not there before the press; of an arrangement, no more of them than there were. */
  const holds = (reading: Reading): boolean => (hold === 'each' ? metAmong(reading, before.met) : reading.joins.length <= before.joins.length)
  /** With nothing selected: the drawing as it last stood with no meeting of connectors that was not there before the press. */
  let held: Drawing = { now: start, reading: startReading }
  /** One try: in rounds, each connector of `asking` takes its candidate where the drawing gains by it. */
  const settle = (asking: readonly ID[], from: Drawing = held, most?: Most): Drawing & { rounds: number } => {
    let { now, reading } = from
    // A connector is asked again only when the drawing has changed since it was asked: the answer would be the same.
    const asked = new Map<ID, ArchDocument>()
    let rounds = 0
    while (rounds < TIDY_ROUNDS) {
      rounds++
      let taken = 0
      for (const [at, id] of asking.entries()) {
        if (asked.get(id) === now) continue
        if (atBound(ground)) {
          notAsked = asking.slice(at).filter((one) => asked.get(one) !== now).length
          return { now, reading, rounds }
        }
        asked.set(id, now)
        const turned = turnedTo(now, now.edges[id], reading, ground, ground.weights)
        if (!turned) continue
        const { now: tried, reading: then } = turned
        // The careful way takes nothing that leaves more for the check, more crossings or a higher cost, the bent steps priced.
        const better = whole
          ? then.cost < reading.cost
          : noMoreToFix(then, reading) && then.crossings <= reading.crossings && withinMost(then, most) && (withSteps(then, weights) < withSteps(reading, weights) || (!clean && withSteps(then, weights) === withSteps(reading, weights)))
        if (!better) continue
        now = tried
        reading = then
        if (holds(reading)) held = { now, reading }
        taken++
      }
      if (taken === 0) break
    }
    return { now, reading, rounds }
  }

  const may = new Set(order)
  const pointedAt = (): Drawing & { rounds: number } => {
    let settled = settle(order)
    // A selection that is left with something for the check to find is tried once more, in the opposite order,
    // and the cheaper drawing is kept (a tie goes to the first try). Where one order ends on a pair of
    // connectors on one line the other often does not, or ends on less: the reference ends with 59 crossings, a
    // pair on one line and a label on a shape one way, with 56 crossings and a pair on one line the other.
    if (!atBound(ground) && settled.reading.through + settled.reading.shared + settled.reading.label + settled.reading.round > 0) {
      const other = settle([...order].reverse(), { now: start, reading: startReading })
      if (other.reading.cost < settled.reading.cost) settled = other
    }
    // A pair on one line that the drawing still holds is mended: the reference, where both tries end on a pair,
    // is left with 60 crossings and nothing for the check.
    return { ...givenRoom(parted(straightened(mended(settled, may, ground), may, ground, settling(weights)), new Set(set), ground), may, ground), rounds: settled.rounds }
  }
  /** The careful way from a drawing on, which leaves no more than `most`. */
  const withCare = (from: Drawing, most: Most): Drawing & { rounds: number } => {
    /** It settles once more after a mend or a step led straight, until there is neither: a second press finds nothing to do. */
    const mendedWithCare = (last: Drawing & { rounds: number }): Drawing & { rounds: number } => {
      const next = straightened(mended(last, may, ground, most), may, ground, weights, most)
      if (next.now === last.now || atBound(ground)) return { ...next, rounds: last.rounds }
      const again = settle(order, next, most)
      return mendedWithCare({ ...again, rounds: Math.max(last.rounds, again.rounds) })
    }
    /** It then leads apart those that meet so that one is taken for the other, gives the arrowheads room, and settles once more: taken where the drawing as it comes to rest is cheaper, so that a second press finds nothing to do here either. */
    const partedWithCare = (last: Drawing & { rounds: number }): Drawing & { rounds: number } => {
      const next = givenRoom(parted(last, may, ground, most), may, ground, most)
      if (next.now === last.now || atBound(ground)) return { ...next, rounds: last.rounds }
      const again = settle(order, next, most)
      const rest = mendedWithCare({ ...again, rounds: Math.max(last.rounds, again.rounds) })
      return withSteps(rest.reading, weights) < withSteps(last.reading, weights) ? partedWithCare(rest) : last
    }
    return partedWithCare(mendedWithCare(settle(order, from, most)))
  }
  /**
   * A meeting may be taken on the way for two crossings less. Where the press would end with one that was not there
   * before it, those are led apart for whatever crossings the drawing had, or their connectors are put back as they
   * stood (`putBack`), and it goes on taking none; and where one still stands, or that drawing is the dearer, it goes
   * on from where the drawing last held none. So the operation of the check that leads two connectors apart holds when the drawing is tidied after
   * it, for the check names the same meetings (./joinNotes.ts).
   */
  const careful = (): Drawing & { rounds: number } => {
    const most: Most = { crossings: before.crossings }
    const end = withCare(held, most)
    if (holds(end.reading)) return end
    const apart = parted(end, may, ground, most, joinsFirst(weights))
    const back = hold === 'each' && !holds(apart.reading) ? putBack(apart, { now: drawn, reading: before }, ground) : apart
    const fits = holds(back.reading) && back.reading.crossings <= before.crossings && noMoreToFix(back.reading, before)
    const rest = withCare(fits && (hold === 'number' || withSteps(back.reading, weights) <= withSteps(held.reading, weights)) ? back : held, { ...most, holds })
    return { ...rest, rounds: Math.max(end.rounds, rest.rounds) }
  }
  const { now, reading, rounds } = whole ? pointedAt() : careful()

  const edges: Record<ID, EdgeItem> = {}
  let handMadeGone = 0
  let handMadeKept = 0
  let freedOnly = 0
  for (const id of set) {
    const was = doc.edges[id]
    // One that stands as the flat view was handed it stands as the file has it, its bend points too.
    const is = now.edges[id] === drawn.edges[id] ? was : now.edges[id]
    if (!sameRoute(was, is)) edges[id] = is
    if (!isHandMade(was)) continue
    if (isHandMade(is)) handMadeKept++
    else {
      handMadeGone++
      if (was.routing !== 'orthogonal') freedOnly++
    }
  }
  const inSet = new Set(set)
  const left = reading.lines.filter((line) => inSet.has(line.edge.id))
  const through = left.filter((line) => line.through)
  due?.(notAsked)
  return {
    edges,
    handMadeGone,
    handMadeKept,
    freedOnly,
    through: through.length,
    straightThrough: through.filter(({ edge }) => edge.routing === 'straight').length,
    curvedThrough: through.filter(({ edge }) => edge.routing === 'curved').length,
    round: left.filter((line) => line.round).length,
    bent: reading.bent.length,
    joined: reading.joins.length,
    before: measureOf(before),
    after: measureOf(reading),
    rounds,
    rated: ground.rated,
  }
}

/** The document a plan leaves: for tests and for whoever goes on from a tidy. The document itself when nothing changes. */
export function tidied(doc: ArchDocument, plan: TidyPlan): ArchDocument {
  return withEdges(doc, Object.values(plan.edges))
}

/** Writes the route a plan gives a connector: its bend points, its two sides and their places, and the place of its words along it. Nothing else of it. */
export function writeRoute(edge: EdgeItem, planned: EdgeItem): void {
  if (planned.waypoints === undefined) delete edge.waypoints
  else edge.waypoints = planned.waypoints.map((point) => ({ ...point }))
  if (planned.labelAlong === undefined) delete edge.labelAlong
  else edge.labelAlong = planned.labelAlong
  for (const end of ['source', 'target'] as const) {
    edge[end].side = planned[end].side
    if (planned[end].offset === undefined) delete edge[end].offset
    else edge[end].offset = planned[end].offset
  }
}
