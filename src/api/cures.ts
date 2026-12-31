import { searchSteps } from '../geometry/path'
import { isCompassSide } from '../geometry/outline'
import { routeEdge } from '../geometry/routing'
import { turningCorners } from '../geometry/selfCross'
import { contentOf, flattenToRoot, newSubDiagram } from '../model/diagrams'
import { openLaidApart } from '../model/layersApart'
import { dropEmptyLayers } from '../model/layersLeft'
import { isLoop } from '../model/loopLogic'
import { phasesOf, ranksOf, thereAsOf } from '../model/phases'
import { readSankeys } from '../model/sankey'
import type { AnchorSide, ArchDocument, EdgeEnd, EdgeItem, ID, Vec2 } from '../model/types'
import { LIMITS, WORLD } from '../model/validate'
import { checkReport, SIDE_STEP_WORK } from './check'
import type { Finding, FindingKind } from './check'
import { CHECK_STEPS_AT_MOST, checkSteps, CheckStopped, layingSteps, routeSteps, STEPS_OF_A_BEND_POINT, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_SEARCH_STEP, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS } from './checkBound'
import type { CheckSteps } from './checkBound'
import { candidateOf, givenUp, measureDrawing, sameRoute, TIDY_WEIGHTS } from './connectorTidy'
import type { TidyWeights } from './connectorTidy'
import { roomOnLine, labelsApart } from './labelRoom'
import { opened } from './pictureNames'

/**
 * The plan of cures: the operations that cure what the check finds about connectors, and that take out the empty
 * layer that a diagram started with. No shape moves, no word and no colour changes, no connector is made or
 * removed, a connector that has no finding stays as it is, and so does a layer that somebody named or locked.
 *
 * WHAT IS HANDED OUT. `planCures(doc)` answers a `CurePlan`:
 *  - `cures`, in the order they are to be sent, each with the findings that go with it and the one operation;
 *  - `operations`, the same operations alone. Each was tried on the drawing with those before it, so the whole
 *    list is what was proven: `applyOps(doc, plan.operations)` gives the drawing that the plan judged. One of
 *    them alone is likely and not proven;
 *  - `left`, every finding that stands afterwards and why (`WhyLeft`);
 *  - `before`, how many findings there were, and `ended`, true where the bound stopped the plan: what it holds
 *    then is good, and there may be more.
 * An operation holds ids, numbers and fixed words, never a word of the drawing.
 *
 * THE RULE. A cure is kept only where the check of its diagram then has fewer findings and none that was not
 * there. The check is the app's own (`checkReport`), whole, of everything in the diagram, so the plan promises
 * nothing that `check` would not say.
 *
 * WHAT IS TRIED for one finding, the first that holds is kept. An empty layer is taken out. For a connector:
 *  1. a label: the free places along its line, where nobody put it by hand;
 *  2. a connector that loops over itself: its sides free, then its bend points out;
 *  3. a right-angled connector: the best pair of sides (`candidateOf` of ./connectorTidy.ts);
 *     a straight or curved one: the way that a right-angled one would take there, its corners as bend points.
 *     The connector keeps its kind;
 *  4. every other pair of sides;
 *  5. the way of a right-angled one that goes round every shape, those of the layers between its two shapes as
 *     well, its corners as bend points.
 * Every finding is tried by the first three before any is tried by all five: they cure most, and quickly.
 * The empty layers of every diagram go before any connector is tried: each costs one check, and a layer that
 * went later would have every connector that no way cured tried again.
 * A connector from a shape to itself keeps its sides and its bend points, and the band of a Sankey stays whole.
 * A connector with an end on a locked layer is not turned, and neither is one that is not there in the first phase
 * of the drawing: nobody who looks at it would see that it changed.
 *
 * THE BOUND is one for the whole drawing, over all its diagrams, and is counted in the steps of the check
 * (./checkBound.ts), never by a clock: the same drawing gives the same plan on every machine. A check copies the
 * diagram that it looks at, and those copies stay until the plan has ended: so the plan reads the shapes without
 * the texts of their pictures, and each letter of what is left counts as a step of every check.
 *
 * TO ADD A KIND: its name in `CURED_KINDS`, in the place where it is to be cured, and its ways in `waysOf`.
 */

/** The kinds of finding that a plan can cure, in the order it takes them. */
export const CURED_KINDS = ['empty-layer', 'loop', 'through', 'shared', 'label'] as const satisfies readonly FindingKind[]
export type CuredKind = (typeof CURED_KINDS)[number]

/** The rounds of a plan: which kinds are tried in each, and by which ways. */
const ROUNDS: ReadonlyArray<{ of: (kind: CuredKind) => boolean; ways: Ways }> = [
  { of: (kind) => kind === 'empty-layer', ways: 'every' },
  { of: (kind) => kind !== 'empty-layer', ways: 'likely' },
  { of: (kind) => kind !== 'empty-layer', ways: 'every' },
]

/** One operation of a plan. */
export type CureOperation = ConnectorOperation | LayerOperation

/** What `updateConnector` takes, and only the fields that change. */
export interface ConnectorOperation {
  op: 'updateConnector'
  /** The diagram inside a shape; absent for the main one. */
  diagram?: ID
  connector: ID
  fromSide?: AnchorSide
  toSide?: AnchorSide
  /** Null: the place along the side goes. */
  fromOffset?: null
  toOffset?: null
  /** The bend points; empty: they go. */
  waypoints?: Vec2[]
  labelAlong?: number
}

/** What `removeLayer` takes. */
export interface LayerOperation {
  op: 'removeLayer'
  /** The diagram inside a shape; absent for the main one. */
  diagram?: ID
  layer: ID
}

/** How a connector is cured: its label moves along it, it takes other sides, or it is bent. */
export type CureWay = 'label' | 'sides' | 'bends'

export type Cure = ConnectorCure | LayerCure

export interface ConnectorCure {
  /** The findings that go with it: one at the least. */
  gone: Finding[]
  connector: ID
  way: CureWay
  /** True where the connector had bend points and loses them. */
  bendPointsGone: boolean
  operation: ConnectorOperation
}

/** An empty layer that goes. */
export interface LayerCure {
  gone: Finding[]
  way: 'layer'
  layer: ID
  operation: LayerOperation
}

/** Why a finding stands. */
export type WhyLeft =
  /** Its kind is none that a plan cures: a shape has to move, or words or an amount have to change. */
  | 'shape'
  /** It is a colour that somebody chose: whoever draws decides. */
  | 'colour'
  /** It comes from shapes of different layers that lie over one another in the flat view: lay the layers apart first. */
  | 'layers'
  /** Every way was tried and none was clear. */
  | 'no-way'
  /** Its kind was not asked for, or none of its connectors was. */
  | 'not-asked'
  /** Its connectors have an end on a locked layer. */
  | 'locked'
  /** Its connectors are not there in the first phase of the drawing. */
  | 'later'
  /** The bound came before it was tried to the end. */
  | 'bound'

export interface CurePlan {
  cures: Cure[]
  operations: CureOperation[]
  /** Only where it was asked for: what slides labels apart that read as one. No finding goes with it, and it is sent behind `operations`. */
  apart?: ConnectorOperation[]
  left: Array<{ finding: Finding; why: WhyLeft }>
  before: number
  ended: boolean
  /** Where a check of the plan came to the bound: a diagram, null for the main one, in which that check had found shapes that overlap. */
  overlapIn?: ID | null
}

export interface CuresAsked {
  /** Which diagram alone: null the main one, or a diagram inside a shape by its id. Absent: every one. */
  diagram?: ID | null
  /** The kinds to cure. Absent: all of them. */
  kinds?: readonly CuredKind[]
  /** The connectors that may be turned. Absent: every one. */
  connectors?: ReadonlySet<ID>
  /** True: labels that read as one are slid apart too, once the findings are cured. */
  apart?: boolean
  /** The most steps of the whole plan. */
  stepsAtMost?: number
  /** In the place of `stepsAtMost`: the count of a caller that has one bound over several plans. */
  steps?: CheckSteps
}

/** So many of the free places along its line a label is tried at. */
const LABEL_PLACES_TRIED = 4

const SIDES: readonly AnchorSide[] = ['auto', 'n', 's', 'e', 'w']

/** The pairs of sides that `candidateOf` routes for one connector. */
const PAIRS_OF_SIDES = SIDES.length ** 2

/** What `candidateOf` weighs by here: a line shared with a stranger and a label on a shape are findings, and any number of crossings is none. Loops are left to the check that follows. */
const FINDINGS_FIRST: TidyWeights = { ...TIDY_WEIGHTS, shared: 950, label: 900, round: 0 }

/** What one unit of the work that `candidateOf` tells counts as: a step of the router's searches is `SIDE_STEP_WORK` there. */
const STEPS_OF_A_UNIT = STEPS_OF_A_SEARCH_STEP / SIDE_STEP_WORK

/** How many legs a route has beside one for each of its bend points, and how many pieces a leg of a curve is drawn in: what a reading is reckoned by. */
const LEGS_BESIDE_BENDS = 5
const PIECES_OF_A_CURVE = 24

/** Which ways a finding is tried by: the few that cure most of them, of every finding before any is tried by all. So a plan that the bound ends has cured what is cured quickly. */
type Ways = 'likely' | 'every'

/** Why a connector is not turned. */
type Held = Extract<WhyLeft, 'locked' | 'later' | 'not-asked'>

/** One diagram on its way through a plan. */
interface Level {
  id: ID | null
  /** The document with this diagram alone in it, its shapes, its connectors and its layers as `now` has them. */
  alone: (now: ArchDocument) => ArchDocument
  /** The diagram as the open content of a document, with the cures so far in it. */
  now: ArchDocument
  /** The steps of the searches of its first check. */
  searches: number
  /** How many letters a copy of it holds: a check makes one. */
  letters: number
  /** Its shapes that are shown, all on one layer: the router then goes round every one of them. */
  oneFloor: ArchDocument['nodes']
  /** What the check finds in it, and the keys of that (`findingKey`). */
  found: Finding[]
  keys: ReadonlySet<string>
  /** How many of the findings are of a kind that `measureDrawing` counts too. */
  counted: number
  /** The connectors that loop over themselves. */
  looping: ReadonlySet<ID>
  /** The connectors that are bands of a Sankey: no way changes that. */
  bands: ReadonlySet<ID>
  /** The connectors that are not turned, and why. */
  held: ReadonlyMap<ID, Held>
  /** The findings that the ways did not cure, by key, with the drawing as it stood then. */
  tried: Record<Ways, Map<string, ArchDocument>>
}

/** A connector as one way would have it. */
interface Turned {
  way: CureWay
  edge: EdgeItem
}

/** The plan for a document. Pure: the document is read and never written. */
export function planCures(doc: ArchDocument, asked: CuresAsked = {}): CurePlan {
  const flat = withoutPictures(flattenToRoot(doc))
  const bound = asked.stepsAtMost ?? CHECK_STEPS_AT_MOST
  // A bound that is no number leaves no room at all.
  const steps = asked.steps ?? checkSteps(bound >= 0 ? bound : 0)
  const kinds = new Set<FindingKind>(asked.kinds ?? CURED_KINDS)
  const levels: Level[] = []
  const cures: Cure[] = []
  const apart: ConnectorOperation[] = []
  let ended = false
  let overlapIn: CurePlan['overlapIn']
  let before = 0
  try {
    for (const id of asked.diagram === undefined ? [null, ...Object.keys(flat.diagrams ?? {})] : [asked.diagram]) {
      const level = levelOf(flat, id, asked.connectors)
      if (!level) continue
      levels.push(level)
      const searched = searchSteps()
      stand(level, level.now, findingsOf(level, level.now, steps))
      level.searches = STEPS_OF_A_SEARCH_STEP * (searchSteps() - searched)
      before += level.found.length
    }
    for (const { of, ways } of ROUNDS) {
      const due = CURED_KINDS.filter((kind) => kinds.has(kind) && of(kind))
      for (const level of levels) cureLevel(level, due, ways, steps, (cure) => cures.push(cure))
    }
    if (asked.apart && kinds.has('label')) {
      for (const { id, now, held, bands } of levels) {
        const places = labelsApart(now, (edge) => !held.has(edge.id) && !bands.has(edge.id), aRoute(now), steps)
        apart.push(...places.map((place): ConnectorOperation => ({ op: 'updateConnector', ...(id === null ? {} : { diagram: id }), ...place })))
      }
    }
  } catch (stop) {
    if (!(stop instanceof CheckStopped)) throw stop
    ended = true
    overlapIn = stop.overlapIn
  }
  const left = levels.flatMap((level) => {
    const stacked = stacksOf(level.found)
    return level.found.map((finding) => ({ finding, why: whyLeft(level, finding, kinds, stacked) }))
  })
  return { cures, operations: cures.map((cure) => cure.operation), ...(asked.apart && { apart }), left, before, ended, ...(overlapIn !== undefined && { overlapIn }) }
}

/** The document with no shape that carries the text of its picture: the check and the router read none of it, and it can be most of a file. */
export function withoutPictures(doc: ArchDocument): ArchDocument {
  const bare = <Diagram extends Pick<ArchDocument, 'nodes'>>(diagram: Diagram): Diagram => ({
    ...diagram,
    nodes: Object.fromEntries(Object.entries(diagram.nodes).map(([id, { imageSrc: _picture, ...node }]) => [id, node])),
  })
  return { ...bare(doc), ...(doc.diagrams && { diagrams: Object.fromEntries(Object.entries(doc.diagrams).map(([id, sub]) => [id, bare(sub)])) }) }
}

function levelOf(flat: ArchDocument, id: ID | null, connectors?: ReadonlySet<ID>): Level | null {
  const now = opened(flat, id)
  if (!now) return null
  // The room that a layer needs is read off its shapes once where their list cannot be written, and at every route else.
  Object.freeze(now.nodes)
  const { isBand } = readSankeys(now)
  const level: Omit<Level, 'alone'> = { id, now, searches: 0, letters: JSON.stringify(contentOf(now)).length, oneFloor: onOneFloor(now), found: [], keys: new Set<string>(), counted: 0, looping: new Set<ID>(), bands: new Set(Object.values(now.edges).filter(isBand).map((edge) => edge.id)), held: heldIn(now, connectors), tried: { likely: new Map(), every: new Map() } }
  if (id === null) return { ...level, alone: ({ nodes, edges, layers, groundLayerId }) => ({ ...flat, nodes, edges, layers, groundLayerId, diagrams: undefined }) }
  const sub = flat.diagrams![id]
  // The check names a diagram inside a shape by its id, so it stays inside: under a main diagram with nothing in it.
  const outer = { ...flat, ...contentOf(newSubDiagram('')) }
  return { ...level, alone: ({ nodes, edges, layers, groundLayerId }) => ({ ...outer, diagrams: { [id]: { ...sub, nodes, edges, layers, groundLayerId } } }) }
}

/** The connectors of a diagram that no way turns: those that were not asked for, and by its layers and the phases of its document. */
function heldIn(now: ArchDocument, asked?: ReadonlySet<ID>): ReadonlyMap<ID, Held> {
  const locked = new Set(now.layers.filter((layer) => layer.locked).map((layer) => layer.id))
  const ranks = ranksOf(phasesOf(now))
  return new Map(
    Object.values(now.edges).flatMap((edge): Array<[ID, Held]> => {
      if (asked && !asked.has(edge.id)) return [[edge.id, 'not-asked']]
      const ends = [now.nodes[edge.source.nodeId], now.nodes[edge.target.nodeId]]
      if (ends.some((end) => end && locked.has(end.layerId))) return [[edge.id, 'locked']]
      return [edge, ...ends].every((item) => !item || thereAsOf(item, 0, ranks)) ? [] : [[edge.id, 'later']]
    }),
  )
}

/** Why none of the connectors of a finding is turned; undefined where one may be, and for a finding with none. */
const heldOf = ({ held }: Level, { connectors }: Finding): Held | undefined => (connectors.every((id) => held.has(id)) ? held.get(connectors[0]) : undefined)

/** The shapes of a drawing that are shown, all on its ground layer. */
function onOneFloor({ layers, nodes, groundLayerId }: ArchDocument): ArchDocument['nodes'] {
  const shown = new Set(layers.filter((layer) => layer.visible).map((layer) => layer.id))
  return Object.freeze(Object.fromEntries(Object.values(nodes).flatMap((node) => (shown.has(node.layerId) ? [[node.id, { ...node, layerId: groundLayerId }]] : []))))
}

/** Lays a drawing in its level, with what the check finds in it. */
function stand(level: Level, now: ArchDocument, found: Finding[]): void {
  if (now.groundLayerId !== level.now.groundLayerId) level.oneFloor = onOneFloor(now)
  level.now = now
  level.found = found
  level.keys = new Set(found.map(findingKey))
  level.counted = found.filter(({ kind }) => kind === 'through' || kind === 'shared' || kind === 'label').length
  level.looping = new Set(found.flatMap(({ kind, connectors }) => (kind === 'loop' ? connectors : [])))
}

/** What the check finds in a level as `now` has it. @throws CheckStopped where the steps are spent. */
function findingsOf(level: Level, now: ArchDocument, steps: CheckSteps): Finding[] {
  steps.take(level.letters)
  const { findings } = checkReport(level.alone(now), {}, steps, { notes: false })
  if (steps.spent) {
    const overlap = findings.find(({ kind }) => kind === 'overlap')
    throw new CheckStopped(overlap && (overlap.diagram ?? null))
  }
  return findings.filter((finding) => (finding.diagram ?? null) === level.id)
}

/** What makes a finding the same one after a connector changed: of connectors its kind and its ids, since its sentence measures the line; of two shapes over one another those, since its sentence may name another cure; of anything else its sentence. */
export function findingKey({ kind, shapes, connectors, message }: Finding): string {
  return JSON.stringify(connectors.length > 0 ? [kind, shapes, connectors] : kind === 'stacked' ? [kind, shapes] : [kind, message])
}

/** The findings of `was` that are not in `now`, and whether `now` holds one that was not there. */
export function findingsApart<Found extends Finding>(was: readonly Found[], now: readonly Finding[]): { gone: Found[]; more: boolean } {
  const stands = new Map<string, number>()
  for (const finding of now) stands.set(findingKey(finding), (stands.get(findingKey(finding)) ?? 0) + 1)
  const gone = was.filter((finding) => {
    const count = stands.get(findingKey(finding)) ?? 0
    if (count > 0) stands.set(findingKey(finding), count - 1)
    return count === 0
  })
  return { gone, more: [...stands.values()].some((count) => count > 0) }
}

/** The findings that are gone, where there are fewer now and none that was not there; else null. */
function goneOf(was: readonly Finding[], now: readonly Finding[]): Finding[] | null {
  if (now.length >= was.length) return null
  const { gone, more } = findingsApart(was, now)
  return more ? null : gone
}

/** Cures one level by the likely ways or by every way, in rounds: a finding that they did not cure is tried again where the drawing changed since. */
function cureLevel(level: Level, kinds: readonly CuredKind[], ways: Ways, steps: CheckSteps, keep: (cure: Cure) => void): void {
  const tried = level.tried[ways]
  const due = (): Finding[] => {
    const stacked = stacksOf(level.found)
    return kinds.flatMap((kind) => level.found.filter((finding) => finding.kind === kind && !heldOf(level, finding) && !ofLayers(level.now, finding, stacked) && tried.get(findingKey(finding)) !== level.now))
  }
  let round = due()
  // The routes of the level as it was read are worked out once more, for the level's own copy of the drawing: they take the searches that its first check took.
  if (ways === 'likely' && round.length > 0) steps.take(Object.keys(level.now.edges).length * aRoute(level.now) + level.searches)
  for (; round.length > 0; round = due()) {
    for (const finding of round) {
      const key = findingKey(finding)
      if (!level.keys.has(key)) continue
      const cure = cureOf(level, finding, ways, steps)
      if (cure) keep(cure)
      else tried.set(key, level.now)
    }
  }
}

/** Tries the ways for one finding and lays the first that holds in the level; null where none does. */
function cureOf(level: Level, finding: Finding, ways: Ways, steps: CheckSteps): Cure | null {
  if (finding.kind === 'empty-layer') return withLayerOut(level, finding, steps)
  const seen: EdgeItem[] = []
  for (const { way, edge } of waysOf(level, finding, ways, steps)) {
    const was = level.now.edges[edge.id]
    if ([was, ...seen].some((one) => one.labelAlong === edge.labelAlong && sameRoute(one, edge))) continue
    seen.push(edge)
    const next = withEdge(level.now, edge)
    if (!mayCure(level, edge.id, next, steps)) continue
    const found = findingsOf(level, next, steps)
    const gone = goneOf(level.found, found)
    if (!gone) continue
    stand(level, next, found)
    return { gone, connector: edge.id, way, bendPointsGone: bendsOf(was) > 0 && bendsOf(edge) === 0, operation: operationOf(was, edge, level.id) }
  }
  return null
}

/** Takes the empty layer of one finding out by the rule of `removeLayer`; null where the check then finds something new. */
function withLayerOut(level: Level, { layers = [] }: Finding, steps: CheckSteps): LayerCure | null {
  const [layer] = layers
  // The rule writes the layers that it is handed.
  const stack = { nodes: level.now.nodes, layers: structuredClone(level.now.layers), groundLayerId: level.now.groundLayerId }
  dropEmptyLayers(stack, [layer])
  const next = { ...level.now, layers: stack.layers, groundLayerId: stack.groundLayerId }
  const found = findingsOf(level, next, steps)
  const gone = goneOf(level.found, found)
  if (!gone) return null
  stand(level, next, found)
  return { gone, way: 'layer', layer, operation: { op: 'removeLayer', ...(level.id === null ? {} : { diagram: level.id }), layer } }
}

/**
 * Whether the check may find fewer things in `next`, where the connector `id` alone changed: by the count of
 * `measureDrawing`, which goes by the rules of the check for all but a connector that loops over itself. It
 * routes again only what changed, where a check routes the whole drawing, so most ways are turned down here;
 * none is kept without the check.
 */
function mayCure(level: Level, id: ID, next: ArchDocument, steps: CheckSteps): boolean {
  const searched = searchSteps()
  steps.take(aRoute(next) + STEPS_OF_A_BEND_POINT * bendsOf(next.edges[id]) + aReading(next))
  // As the check judges it: with its layers laid apart where the drawing says so. Every route is then worked out again.
  if (next.settings.layersApart) steps.take(layingSteps(next.nodes) + Object.keys(next.edges).length * aRoute(next))
  const { through, shared, label } = measureDrawing(openLaidApart(next), FINDINGS_FIRST)
  steps.take(STEPS_OF_A_SEARCH_STEP * (searchSteps() - searched))
  return through + shared + label < level.counted + (level.looping.has(id) ? 1 : 0)
}

/** The ways for one finding, the least change first; for two connectors on one line each way is asked of both before the next. */
function* waysOf(level: Level, finding: Finding, ways: Ways, steps: CheckSteps): Generator<Turned> {
  const { now: doc, bands, held } = level
  const edges = finding.connectors.filter((id) => !bands.has(id) && !held.has(id)).map((id) => doc.edges[id])
  if (finding.kind === 'label') for (const edge of edges) yield* labelElsewhere(level, edge, steps)
  const free = edges.filter((edge) => !isLoop(edge))
  if (finding.kind === 'loop') for (const edge of free) yield* straightened(edge)
  for (const edge of free) yield* edge.routing === 'orthogonal' ? bestSides(doc, edge, steps) : bentRound(level, edge, 'its layers', steps)
  if (ways === 'likely') return
  for (const edge of free) yield* everyPair(edge)
  for (const edge of free) yield* bentRound(level, edge, 'every layer', steps)
}

function* labelElsewhere({ now }: Level, edge: EdgeItem, steps: CheckSteps): Generator<Turned> {
  if (edge.labelAlong !== undefined) return
  steps.take(allRoutes(now))
  for (const labelAlong of roomOnLine(now, edge.id).slice(0, LABEL_PLACES_TRIED)) yield { way: 'label', edge: { ...edge, labelAlong } }
}

function* straightened(edge: EdgeItem): Generator<Turned> {
  const free = givenUp(edge)
  yield { way: 'sides', edge: { ...free, waypoints: edge.waypoints } }
  yield { way: 'bends', edge: withBends(edge, []) }
  yield { way: 'sides', edge: free }
}

function* bestSides(doc: ArchDocument, edge: EdgeItem, steps: CheckSteps): Generator<Turned> {
  const best = candidate(doc, edge.id, steps)
  if (best) yield { way: 'sides', edge: best }
}

/** The corners of the ways that a right-angled connector would take in the place of `edge`, as its bend points: where the router goes round the shapes of its own two layers, then where it goes round every shape that is shown. */
function* bentRound({ now, oneFloor }: Level, edge: EdgeItem, among: 'its layers' | 'every layer', steps: CheckSteps): Generator<Turned> {
  const twin: EdgeItem = { ...edge, routing: 'orthogonal' }
  const doc = among === 'its layers' ? withEdge(now, twin) : { ...now, nodes: oneFloor, edges: { [twin.id]: twin } }
  for (const squared of [candidate(doc, edge.id, steps), twin]) {
    if (!squared) continue
    const searched = searchSteps()
    steps.take(aRoute(now) + STEPS_OF_A_BEND_POINT * bendsOf(squared))
    // On its own, as the best pair was rated: an object that is not the document's own is routed alone.
    const route = routeEdge(doc, { ...squared })
    steps.take(STEPS_OF_A_SEARCH_STEP * (searchSteps() - searched))
    if (!route) continue
    const bends = turningCorners(route.points).map(({ x, z }) => ({ x: wholeOf(x), z: wholeOf(z) }))
    if (bends.length === 0 || bends.length > LIMITS.waypoints || bends.some(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > WORLD)) continue
    const bent = withBends(givenUp(edge), bends)
    yield { way: 'bends', edge: withSides(bent, route.sourceSide, route.targetSide) }
    yield { way: 'bends', edge: bent }
  }
}

function* everyPair(edge: EdgeItem): Generator<Turned> {
  const free = givenUp(edge)
  for (const from of SIDES) for (const to of SIDES) yield { way: 'sides', edge: withSides(free, from, to) }
}

/** The best pair of sides of a connector, its work counted: the routes before they are worked out, and the rest as it is told. */
function candidate(doc: ArchDocument, id: ID, steps: CheckSteps): EdgeItem | null {
  steps.take(PAIRS_OF_SIDES * aRoute(doc) + aReading(doc))
  return candidateOf(doc, id, FINDINGS_FIRST, (units) => steps.take(units * STEPS_OF_A_UNIT))
}

/** The nearest whole number, and nought never with a minus: as a file has it. */
const wholeOf = (place: number): number => Math.round(place) + 0

const aRoute = (doc: ArchDocument): number => routeSteps(Object.keys(doc.nodes).length, Object.keys(doc.edges).length)

/** Every line of a drawing laid anew, with its layers apart where the drawing says so. */
const allRoutes = (doc: ArchDocument): number => Object.keys(doc.edges).length * aRoute(doc) + (doc.settings.layersApart ? layingSteps(doc.nodes) : 0)

/** What `measureDrawing` counts as beside the routes: every leg held against every shape, and against every other leg for a shared line and for a crossing. */
function aReading(doc: ArchDocument): number {
  const edges = Object.values(doc.edges)
  const legs = edges.reduce((sum, edge) => sum + LEGS_BESIDE_BENDS + bendsOf(edge), 0)
  const pieces = edges.reduce((sum, edge) => sum + (LEGS_BESIDE_BENDS + bendsOf(edge)) * (edge.routing === 'curved' ? PIECES_OF_A_CURVE : 1), 0)
  return STEPS_OF_A_LEG_AT_A_SHAPE * pieces * Object.keys(doc.nodes).length + (STEPS_OF_TWO_CONNECTORS * edges.length ** 2) / 2 + STEPS_OF_TWO_LEGS * legs ** 2
}

const bendsOf = (edge: EdgeItem): number => edge.waypoints?.length ?? 0

const withEdge = (doc: ArchDocument, edge: EdgeItem): ArchDocument => ({ ...doc, edges: { ...doc.edges, [edge.id]: edge } })

function withBends(edge: EdgeItem, waypoints: Vec2[]): EdgeItem {
  const { waypoints: _gone, ...rest } = edge
  return waypoints.length > 0 ? { ...rest, waypoints } : rest
}

/** A connector on these sides. An end on a top or bottom face stays there: which face is a thing the app cannot guess. */
function withSides(edge: EdgeItem, from: AnchorSide, to: AnchorSide): EdgeItem {
  const on = (end: EdgeEnd, side: AnchorSide): EdgeEnd => (end.side === 'auto' || isCompassSide(end.side) ? { ...end, side } : end)
  return { ...edge, source: on(edge.source, from), target: on(edge.target, to) }
}

/** What `updateConnector` is sent to make `was` into `is`. */
function operationOf(was: EdgeItem, is: EdgeItem, diagram: ID | null): ConnectorOperation {
  // A place along a side goes by itself with a side that is free again.
  const offsetGoes = (a: EdgeEnd, b: EdgeEnd): boolean => a.offset !== undefined && b.offset === undefined && isCompassSide(b.side)
  return {
    op: 'updateConnector',
    ...(diagram === null ? {} : { diagram }),
    connector: is.id,
    ...(was.source.side === is.source.side ? {} : { fromSide: is.source.side }),
    ...(was.target.side === is.target.side ? {} : { toSide: is.target.side }),
    ...(offsetGoes(was.source, is.source) ? { fromOffset: null } : {}),
    ...(offsetGoes(was.target, is.target) ? { toOffset: null } : {}),
    ...((bendsOf(was) + bendsOf(is) === 0 || was.waypoints === is.waypoints) && was.waypointsApart === is.waypointsApart ? {} : { waypoints: is.waypoints ?? [] }),
    ...(was.labelAlong === is.labelAlong ? {} : { labelAlong: is.labelAlong }),
  }
}

/** For each shape that lies over a shape of another layer in the flat view, those shapes. */
function stacksOf(found: readonly Finding[]): ReadonlyMap<ID, ReadonlySet<ID>> {
  const stacks = new Map<ID, Set<ID>>()
  for (const { kind, shapes } of found) {
    if (kind !== 'stacked') continue
    for (const id of shapes) {
      const over = stacks.get(id) ?? new Set<ID>()
      stacks.set(id, over)
      for (const other of shapes) if (other !== id) over.add(other)
    }
  }
  return stacks
}

/** True for a finding that comes from layers that lie over one another: it names a shape of a stack, or two connectors that an end of each stands in one stack. */
function ofLayers(doc: ArchDocument, { kind, shapes, connectors }: Finding, stacks: ReadonlyMap<ID, ReadonlySet<ID>>): boolean {
  if (stacks.size === 0) return false
  if (kind !== 'shared') return shapes.some((id) => stacks.has(id))
  const [one, other] = connectors.map((id) => [doc.edges[id].source.nodeId, doc.edges[id].target.nodeId])
  return one.some((id) => other.some((over) => stacks.get(id)?.has(over)))
}

function whyLeft(level: Level, finding: Finding, kinds: ReadonlySet<FindingKind>, stacks: ReadonlyMap<ID, ReadonlySet<ID>>): WhyLeft {
  if (finding.kind === 'name-unread') return 'colour'
  if (!CURED_KINDS.some((kind) => kind === finding.kind)) return 'shape'
  if (!kinds.has(finding.kind)) return 'not-asked'
  const held = heldOf(level, finding)
  if (held) return held
  if (ofLayers(level.now, finding, stacks)) return 'layers'
  return level.tried.every.has(findingKey(finding)) ? 'no-way' : 'bound'
}
