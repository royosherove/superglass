import { isCompassSide } from '../geometry/outline'
import { openLaidApart } from '../model/layersApart'
import { isLoop } from '../model/loopLogic'
import { ownCopy } from '../model/ownCopy'
import type { AnchorSide, ArchDocument, DiagramContent, EdgeItem, ID, NodeItem } from '../model/types'
import { arrangingCures, checkContent, ROUTE_WORK } from './check'
import type { CheckSteps } from './checkBound'
import { countCrossings, cutsBetween, drawnConnectors, planLegs } from './connectorCrossings'
import { costOfMet, leastWorkOf, metIn, planTidy, sameRoute, TIDY_WEIGHTS, TIDY_WORK_AT_MOST, tidied, writeRoute } from './connectorTidy'
import type { Met } from './connectorTidy'
import type { CureOperation } from './cures'
import { fixingSteps } from './fixOperation'
import type { LeftToFix } from './layout'
import { curesOfLayout } from './layoutCures'
import type { CuresOfLayout } from './layoutCures'
import { ORDERS_WORK_AT_MOST } from './layoutOrders'
import type { Finished, OrdersAsked } from './layoutOrders'
import type { Count } from './layoutShapes'
import { labelsWork, lookWork, workOfSteps } from './lookWork'
import { chooseSides } from './reroute'

/** What was worked out for one arrangement: a layout comes back to the same one more than once. */
interface Kept {
  /** The connectors whose sides were set, with their two sides, and the work of choosing them. */
  sides: ReadonlyArray<readonly [ID, AnchorSide, AnchorSide]>
  units: number
  /** The connectors that the best way leads that was found for it, once one was looked for: none where the sides that were chosen stand. */
  led?: Readonly<Record<ID, EdgeItem>>
}

/** The arrangements of one layout by where every shape stands and how every connector runs (`arrangementOf`). It holds for one document. */
export type ArrangementsKept = Map<string, Kept>

const arrangementOf = (content: DiagramContent, movedIds: readonly ID[]): string =>
  JSON.stringify([
    movedIds,
    Object.values(content.nodes).map(({ id, position, size, rotation }) => [id, position, size, rotation]),
    Object.values(content.edges).map(({ id, source, target, waypoints }) => [id, source, target, waypoints]),
  ])

/** What a choosing of sides is handed besides the drawing. */
interface SidesAsked {
  /** Hears the work of the choosing: the same for an arrangement that is kept, so that a bound of work ends at the same place. */
  told?: Count
  workAtMost?: number
  kept?: ArrangementsKept
}

/** The connectors of the shapes that moved, with their sides given again. */
interface SidesGiven {
  /** Those that were given sides. */
  rerouted: ID[]
  /** The ends that were on a side before, of each connector that had one. */
  sidedEnds: ReadonlyMap<ID, ReadonlyArray<EdgeItem['source']>>
  /** How many connectors the choosing did not look at. */
  notLookedAt: number
  /** What is kept of this arrangement, where it is. */
  known?: Kept
  /** The connectors from a shape to itself that were on a side, as they were but for their bend points. */
  loops: Readonly<Record<ID, EdgeItem>>
}

/** The connectors of which a side stood and is automatic now: nothing in a file says who set a side, so every one is named. */
const backOnAutomatic = (sidedEnds: SidesGiven['sidedEnds']): ID[] => [...sidedEnds].filter(([, ends]) => ends.some((end) => end.side === 'auto')).map(([id]) => id)

/**
 * Gives the connectors of the shapes that moved their sides again, in `content`. The choosing (`chooseSides`) ends at
 * `workAtMost` where one is handed.
 */
function giveSidesAgain(doc: ArchDocument, content: DiagramContent, movedIds: readonly ID[], { told, workAtMost = Infinity, kept }: SidesAsked): SidesGiven {
  // The sides of a connector describe the arrangement it was drawn in, as its bend points do: where a shape
  // moved they start again from automatic, and the ones whose automatic route crosses a shape or shares a
  // line with an unrelated connector are given the sides that keep them clear.
  const moved = new Set(movedIds)
  const sidedEnds = new Map<ID, EdgeItem['source'][]>()
  const loops: Record<ID, EdgeItem> = {}
  for (const edge of Object.values(content.edges)) {
    if (!moved.has(edge.source.nodeId) && !moved.has(edge.target.nodeId)) continue
    const sided = [edge.source, edge.target].filter((end) => isCompassSide(end.side))
    if (sided.length > 0) sidedEnds.set(edge.id, sided)
    if (sided.length > 0 && isLoop(edge)) loops[edge.id] = { ...edge, source: { ...edge.source }, target: { ...edge.target } }
    // A place along a side goes with the side, as in updateConnector.
    for (const end of sided) delete end.offset
    if (edge.source.side !== 'up' && edge.source.side !== 'down') edge.source.side = 'auto'
    if (edge.target.side !== 'up' && edge.target.side !== 'down') edge.target.side = 'auto'
  }
  const arrangement = kept ? arrangementOf(content, movedIds) : ''
  const known = kept?.get(arrangement)
  if (known && known.units < workAtMost) {
    for (const [id, source, target] of known.sides) {
      content.edges[id].source.side = source
      content.edges[id].target.side = target
    }
    told?.(known.units)
    return { rerouted: known.sides.map(([id]) => id), sidedEnds, notLookedAt: 0, known, loops }
  }
  let notLookedAt = 0
  let units = 0
  const hears: Count = (work) => {
    units += work
    told?.(work)
  }
  const rerouted = chooseSides(doc, content, moved, hears, workAtMost, (connectors) => (notLookedAt = connectors))
  if (!kept || notLookedAt > 0) return { rerouted, sidedEnds, notLookedAt, loops }
  const made: Kept = { sides: rerouted.map((id) => [id, content.edges[id].source.side, content.edges[id].target.side]), units }
  kept.set(arrangement, made)
  return { rerouted, sidedEnds, notLookedAt, known: made, loops }
}

/** All that the check finds in an arrangement, and what of it there is still to fix. */
function leftIn(doc: ArchDocument, content: DiagramContent, diagramId: ID | null): { findings: ReturnType<typeof checkContent>; found: ReturnType<typeof checkContent> } {
  const found = checkContent(doc, content, diagramId)
  return { findings: found.filter(arrangingCures), found }
}

/**
 * What an arrangement leaves once the connectors of the shapes that moved have their sides again
 * (`giveSidesAgain`): what there is still to fix, and all that the check finds.
 */
export function arrangedLeaves(
  doc: ArchDocument,
  content: DiagramContent,
  diagramId: ID | null,
  movedIds: readonly ID[],
  asked: SidesAsked = {},
): SidesGiven & ReturnType<typeof leftIn> {
  const sides = giveSidesAgain(doc, content, movedIds, asked)
  return { ...sides, ...leftIn(doc, content, diagramId) }
}

/**
 * From so many connectors on an arrangement is counted by the straight lines between its shapes (`straightCrossings`).
 * The bound of one layout has room for few counts of so many routes, and such a drawing has hundreds of orders to
 * try: many tries by a rough count leave fewer crossings than a few by the exact one.
 */
const MANY_CONNECTORS = 60

const hasMany = ({ edges }: Pick<DiagramContent, 'edges'>): boolean => Object.keys(edges).length > MANY_CONNECTORS

/**
 * Whether the labels of a diagram are so long that measuring them for two arrangements beside each other, their sides and
 * then their check, is all that the tries of one layout may do: no other order is tried then.
 */
const longLabelled = (content: Pick<DiagramContent, 'nodes' | 'edges'>): boolean => 4 * labelsWork(content) > ORDERS_WORK_AT_MOST

/** What laying one shape out counts as beside a straight count, in the unit of `checkWork`: a try that works out no route is told by it. */
const WORK_OF_A_SHAPE_LAID = 10

/** A line passes over a shape where it comes nearer to its middle than this part of its shorter side. */
const NEAR_THE_MIDDLE = 0.35

/**
 * How often the connectors of a diagram of `doc` would cross as straight lines from shape to shape, and how often they
 * would pass over another shape: a connector goes round that, or runs through it. It works out no route.
 */
function straightCrossings(doc: ArchDocument, content: DiagramContent, told?: Count): number {
  const flat = openLaidApart({ ...doc, ...content, diagrams: undefined, openDiagramId: null, trail: [] })
  const bodies = Object.values(flat.nodes).filter(({ kind }) => kind !== 'zone')
  const lines = drawnConnectors(flat).map(({ source, target }) => ({ source: flat.nodes[source.nodeId], target: flat.nodes[target.nodeId] }))
  const legs = lines.map(({ source, target }) => planLegs([source, target].map(({ position }) => ({ ...position, y: 0 }))))
  let met = 0
  for (const [i, { source, target }] of lines.entries()) {
    for (let j = i + 1; j < legs.length; j++) met += cutsBetween(legs[i], legs[j])
    for (const body of bodies) if (body !== source && body !== target && passesOver(source, target, body)) met++
  }
  told?.((legs.length * (legs.length - 1)) / 2 + WORK_OF_A_SHAPE_LAID * Object.keys(content.nodes).length)
  return met
}

/** Whether the straight line between two shapes passes over a third. */
export function passesOver({ position: from }: NodeItem, { position: to }: NodeItem, { position, size }: NodeItem): boolean {
  const [dx, dz, x, z] = [to.x - from.x, to.z - from.z, position.x - from.x, position.z - from.z]
  const [square, along] = [dx * dx + dz * dz, x * dx + z * dz]
  return along > 0 && along < square && Math.abs(x * dz - z * dx) < NEAR_THE_MIDDLE * Math.min(size.width, size.depth) * Math.sqrt(square)
}

/**
 * The count a layout is handed to choose between two arrangements of a following layer (`layoutDiagram`): how
 * much each leaves to fix in a diagram of `doc`, and where it has many connectors what they meet as straight lines.
 * `diagramId` names the diagram in a finding, `told` hears the work of each count as `arrangedLeaves` tells it,
 * and each count is handed `sidesWorkAtMost` whole.
 */
export function leftToFixIn(doc: ArchDocument, diagramId: ID | null, told?: Count, sidesWorkAtMost?: number, kept?: ArrangementsKept): LeftToFix {
  return (arranged, moved) =>
    hasMany(arranged) ? straightCrossings(doc, arranged, told) : arrangedLeaves(doc, arranged, diagramId, moved, { told, workAtMost: sidesWorkAtMost, kept }).findings.length
}

/** How often the connectors of a diagram of `doc` cross. Routes are remembered per object, and sides are set in place: so they are counted on a copy, as the flat view shows it. */
export function crossingsIn(doc: ArchDocument, content: DiagramContent): number {
  return countCrossings(openLaidApart(viewOf(doc, content)))
}

/** A diagram of `doc` as a drawing of its own, on objects of its own. */
const viewOf = (doc: ArchDocument, content: DiagramContent): ArchDocument => ownCopy({ ...doc, ...content, diagrams: undefined, openDiagramId: null, trail: [] })

/** A diagram of `doc` as a drawing of its own once the cures are carried out. */
function onceCured(doc: ArchDocument, content: DiagramContent, cures: readonly CureOperation[]): ArchDocument {
  const view = viewOf(doc, content)
  turnConnectors(view, cures)
  return view
}

/** Turns the connectors of `content` as the operations of a cure say, their words too: where those stand says whether another comes onto the line under them. */
function turnConnectors(content: Pick<DiagramContent, 'edges'>, operations: readonly CureOperation[]): void {
  for (const operation of operations) {
    if (operation.op !== 'updateConnector') continue
    const edge = content.edges[operation.connector]
    const { fromSide, toSide, fromOffset, toOffset, waypoints, labelAlong } = operation
    for (const [end, side, offset] of [[edge.source, fromSide, fromOffset], [edge.target, toSide, toOffset]] as const) {
      if (side) end.side = side
      if (side || offset === null) delete end.offset
    }
    if (waypoints) edge.waypoints = waypoints
    if (labelAlong !== undefined) edge.labelAlong = labelAlong
  }
}

/** The connectors of an arrangement as a layout ends with them. */
export interface ConnectorsFinished {
  /** Those that were given sides, before the cures. */
  rerouted: ID[]
  /** Those of which a side stood and is automatic now, before the cures. */
  reset: ID[]
  /** How many connectors a choosing of sides that ended at its bound did not look at. */
  notLookedAt: number
  /** The cures of what is left, still to be carried out. */
  cures: CuresOfLayout
  /** How often the connectors cross once the cures are carried out: null where some were not looked at. */
  crossings: number | null
}

/** How much work a tidy may tell, and who hears it. */
export interface TidyAsked {
  workAtMost: number
  told?: Count
}

/** Those of `drawn` that join a shape of `shapes` to another. */
function connectorsOf(drawn: readonly EdgeItem[], shapes: readonly ID[]): ID[] {
  const among = new Set(shapes)
  return drawn.filter(({ source, target }) => among.has(source.nodeId) || among.has(target.nodeId)).map(({ id }) => id)
}

/** So often at the most the connectors of a layout are tidied once more, from where the tidy before came to rest. */
const SETTLES_AT_MOST = 2

/** A tidy looks so often at the most at the whole drawing with its labels: its loops on other sides, the connectors given up, and each settling. */
const MOST_LOOKS = 2 + SETTLES_AT_MOST

/** So much work the labels may be in all those looks, about two seconds. A drawing of more than about 400,000 letters is not tidied. */
const LETTERS_WORK_AT_MOST = 8_000_000

/** What a finished arrangement leaves in the connectors for the check to find: a connector that loops over itself counts here. */
const toFixIn = ({ left }: CuresOfLayout): number => left.filter(({ finding }) => arrangingCures(finding) || finding.kind === 'loop').length

/** One way to lead the connectors of an arrangement, on objects of its own. */
interface Led {
  /** The connectors that it leads. */
  edges: Readonly<Record<ID, EdgeItem>>
  cures: CuresOfLayout
  /** The drawing once those are carried out, and what a reader meets in it. */
  drawn: ArchDocument
  met: Met
}

/** Whether a way leaves no more to fix than another, and a reader meets less in it by the prices of a tidy. */
const clearer = (way: Led, than: Led): boolean => toFixIn(way.cures) <= toFixIn(than.cures) && cost(way) < cost(than)

/** What a way costs: what it leaves to fix is priced as a connector that loops over itself is. */
const cost = ({ met, cures }: Led): number => costOfMet(met) + toFixIn(cures) * TIDY_WEIGHTS.round

/**
 * The clearest way that a tidy finds for the connectors that the shapes `movedIds` have, in `view`. In `stands` each
 * has its sides chosen. `loops`: the connectors from a shape to itself on the sides that they had before, which a tidy
 * passes over; they stay there where that is clearer. The others are given up whole, as after "Arrange the shapes" in
 * the app, and cured; then the clearest way is tidied with care, its cures in it, until nothing changes,
 * `SETTLES_AT_MOST` times. At the bound of the work the clearest one so far stands. Of many connectors (`hasMany`) none
 * is given up: they are tidied with care from where they stand, and as far as the bound allows. Where the labels are so
 * long that looking at them takes more than `LETTERS_WORK_AT_MOST`, nothing is tidied.
 */
function clearestWay(view: ArchDocument, stands: Led, loops: Led['edges'], movedIds: readonly ID[], led: (edges: Led['edges']) => Led, { workAtMost, told }: TidyAsked): Led {
  let left = Math.min(workAtMost, TIDY_WORK_AT_MOST)
  const drawn = drawnConnectors(view)
  const touched = connectorsOf(drawn, movedIds)
  const many = hasMany(view)
  if (leastWorkOf(drawn.length, 2) >= left || MOST_LOOKS * labelsWork(view) > LETTERS_WORK_AT_MOST) return stands
  let best = stands
  /** Takes a way where it is the clearest so far, and says whether it is. */
  const take = (edges: Led['edges']): boolean => {
    const way = led(edges)
    if (!clearer(way, best)) return false
    best = way
    return true
  }
  if (Object.keys(loops).length > 0) take(loops)
  /**
   * The drawing `from` with its connectors tidied: null where nothing changes, and where the bound ended the plan, for
   * that is not the one that the app would make. Of many connectors what was led up to the bound is kept.
   */
  const tidiedFrom = (from: ArchDocument, whole: boolean): ArchDocument | null => {
    const plan = planTidy(from, touched, whole, TIDY_WEIGHTS, (units) => {
      left -= units
      told?.(units)
    }, left, undefined, 'number')
    return (left > 0 || many) && Object.keys(plan.edges).length > 0 ? tidied(from, plan) : null
  }
  /** The connectors that stand otherwise in a drawing than in `view`. Their words go where they were: the cures slide them anew. */
  const changedIn = ({ edges }: ArchDocument): Led['edges'] =>
    Object.fromEntries(touched.flatMap((id) => (sameRoute(edges[id], view.edges[id]) ? [] : [[id, { ...edges[id], labelAlong: view.edges[id].labelAlong }]])))

  // Given up whole, many connectors are led one after the other and the bound comes before the last: with care each step is a gain.
  const first = tidiedFrom({ ...view, edges: { ...view.edges, ...best.edges } }, !many)
  if (!first) return best
  take(changedIn(first))
  for (let settles = 0; settles < SETTLES_AT_MOST && cost(best) > 0 && left > 0; settles++) {
    const again = tidiedFrom(best.drawn, false)
    if (!again || !take(changedIn(again))) break
  }
  return best
}

/**
 * Finishes the connectors of an arrangement of a diagram of `doc`, in place: those of the shapes that moved get
 * their sides again, and the cures of what the check then finds are planned out of `steps`. Where that leaves a
 * crossing, something to fix, two connectors of which one is taken for the other (./arrowsJoined.ts) or an arrowhead
 * with no room, they are tidied too, and cured: the clearest way that is found is taken (`clearestWay`). A connector
 * whose two shapes stayed keeps its route.
 */
export function finishConnectors(
  doc: ArchDocument,
  content: DiagramContent,
  diagramId: ID | null,
  movedIds: readonly ID[],
  arranged: ReadonlySet<ID>,
  { steps, sides, tidy }: { steps: CheckSteps; sides: SidesAsked; tidy: TidyAsked },
): ConnectorsFinished {
  const curesIn = (one: DiagramContent, found: ReturnType<typeof checkContent>, count: CheckSteps): CuresOfLayout =>
    curesOfLayout(diagramId === null ? { ...doc, ...one } : { ...doc, diagrams: { ...doc.diagrams, [diagramId]: { ...doc.diagrams![diagramId], ...one } } }, diagramId, found, arranged, count)
  const { rerouted, sidedEnds, notLookedAt, found, known, loops } = arrangedLeaves(doc, content, diagramId, movedIds, sides)
  const sided = { rerouted, reset: backOnAutomatic(sidedEnds), notLookedAt, cures: curesIn(content, found, steps) }
  if (notLookedAt > 0) return { ...sided, crossings: null }
  const ledBy = (edges: Led['edges'], turned: DiagramContent, cures: CuresOfLayout): Led => {
    const drawn = onceCured(doc, turned, cures.operations)
    return { edges, cures, drawn, met: metIn(openLaidApart(drawn)) }
  }
  const stands = ledBy({}, content, sided.cures)
  if (movedIds.length === 0 || cost(stands) === 0) return { ...sided, crossings: stands.met.crossings }

  /** The arrangement with its connectors led so, cured, and what a reader and the check then meet. */
  const led = (edges: Led['edges']): Led => {
    const turned = { ...content, edges: ownCopy(content.edges) }
    for (const [id, edge] of Object.entries(edges)) writeRoute(turned.edges[id], edge)
    const count = fixingSteps()
    const cures = curesIn(turned, checkContent(doc, turned, diagramId), count)
    tidy.told?.(lookWork(content) + workOfSteps(count.taken) + 2 * Object.keys(content.edges).length * ROUTE_WORK)
    return ledBy(edges, turned, cures)
  }
  const way = known?.led ? (Object.keys(known.led).length > 0 ? led(known.led) : stands) : clearestWay(viewOf(doc, content), stands, loops, movedIds, led, tidy)
  if (known) known.led = way.edges
  if (way === stands) return { ...sided, crossings: stands.met.crossings }
  for (const [id, edge] of Object.entries(way.edges)) writeRoute(content.edges[id], edge)
  const given = Object.values(content.edges).filter(({ source, target }) => isCompassSide(source.side) || isCompassSide(target.side))
  const turnedHere = new Set([...rerouted, ...Object.keys(way.edges)])
  // A cure that a later tidy went on from is part of the way now: its bend points are said all the same.
  const bent = Object.values(way.edges).flatMap(({ id, waypoints }) => (waypoints?.length ? [id] : []))
  return { rerouted: given.filter(({ id }) => turnedHere.has(id)).map(({ id }) => id), reset: backOnAutomatic(sidedEnds), notLookedAt, cures: { ...way.cures, bent: [...new Set([...way.cures.bent, ...bent])] }, crossings: way.met.crossings }
}

/** What an arrangement of a diagram of `doc` leaves once its connectors are finished (`finishConnectors`), in place. The cures go as far as those of a layout alone in its batch. Null of many connectors: the bound has room for one finish, and that is the layout's own. */
function finishedIn(doc: ArchDocument, diagramId: ID | null, content: DiagramContent, moved: readonly ID[], arranged: ReadonlySet<ID>, told: Count, tidy: TidyAsked, kept?: ArrangementsKept): Finished | null {
  if (hasMany(content)) return null
  told(lookWork(content))
  const steps = fixingSteps()
  const { cures, crossings } = finishConnectors(doc, content, diagramId, moved, arranged, { steps, sides: { told, workAtMost: ORDERS_WORK_AT_MOST, kept }, tidy })
  told(workOfSteps(steps.taken) + Object.keys(content.edges).length * ROUTE_WORK)
  return crossings === null ? null : { crossings, toFix: toFixIn(cures) }
}

/**
 * What a layout is handed to try other orders in a diagram of `doc` (./layoutOrders.ts). `workAtMost` ends the
 * tries before the bound of one layout does, where a batch has less of it left, and `told` hears their work.
 * Where there are many connectors the tries are counted by straight lines alone, and nothing is said of what is left to fix.
 * `cured`: whoever asks finishes the connectors at the end, as the operation `layout` does (`finishConnectors`).
 * `kept` holds what was worked out on the way for whoever asks next.
 */
export function ordersIn(doc: ArchDocument, diagramId: ID | null, workAtMost = ORDERS_WORK_AT_MOST, told?: Count, { cured = false, kept }: { cured?: boolean; kept?: ArrangementsKept } = {}): OrdersAsked {
  let left = workAtMost
  const hears: Count = (units) => {
    left -= units
    told?.(units)
  }
  // The diagram that is open stands in the document itself.
  const content = diagramId === null || diagramId === doc.openDiagramId ? doc : doc.diagrams![diagramId]
  return {
    workAtMost: longLabelled(content) ? 0 : Math.min(workAtMost, ORDERS_WORK_AT_MOST),
    routeWork: ROUTE_WORK,
    told: hears,
    goesOn: hasMany,
    crossings: (arranged, moved, count) => {
      // Each arrangement is laid on a copy, and the labels of a copy are measured anew.
      count(labelsWork(arranged))
      if (hasMany(arranged)) return straightCrossings(doc, arranged, count)
      const { notLookedAt } = giveSidesAgain(doc, arranged, moved, { told: count, workAtMost: ORDERS_WORK_AT_MOST, kept })
      // Some connectors have no sides chosen: what is drawn in the end would be another picture.
      if (notLookedAt > 0) return null
      count(Object.keys(arranged.edges).length * ROUTE_WORK)
      return crossingsIn(doc, arranged)
    },
    toFix: (arranged, count) => {
      if (hasMany(arranged)) return 0
      count(lookWork(arranged))
      return leftIn(doc, arranged, diagramId).findings.length
    },
    ...(cured && { finished: (content, moved, arranged) => finishedIn(doc, diagramId, content, moved, arranged, hears, { workAtMost: left, told: hears }, kept) }),
  }
}
