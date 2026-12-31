import { isCompassSide } from '../geometry/outline'
import { openLaidApart } from '../model/layersApart'
import { ownCopy } from '../model/ownCopy'
import type { AnchorSide, ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { countJoins } from './arrowsJoined'
import { arrangingCures, checkContent, checkWork, ROUTE_WORK, SIDE_STEP_WORK } from './check'
import { STEPS_OF_A_SEARCH_STEP } from './checkBound'
import type { CheckSteps } from './checkBound'
import { countCrossings, drawnConnectors } from './connectorCrossings'
import { leastWorkOf, ledApart, planTidy, TIDY_WEIGHTS, TIDY_WORK_AT_MOST, writeRoute } from './connectorTidy'
import type { TidyPlan } from './connectorTidy'
import type { CureOperation } from './cures'
import { fixingSteps } from './fixOperation'
import type { LeftToFix } from './layout'
import { curesOfLayout } from './layoutCures'
import type { CuresOfLayout } from './layoutCures'
import { ORDERS_WORK_AT_MOST } from './layoutOrders'
import type { Finished, OrdersAsked } from './layoutOrders'
import type { Count } from './layoutShapes'
import { chooseSides } from './reroute'

/** A plan that its bound did not end, and the work that it told. */
interface Tidied {
  plan: TidyPlan
  work: number
}

/** What was worked out for one arrangement: a layout comes back to the same one more than once. */
interface Kept {
  /** The connectors whose sides were set, with their two sides, and the work of choosing them. */
  sides: ReadonlyArray<readonly [ID, AnchorSide, AnchorSide]>
  units: number
  /** The plan that tidies its connectors and the work that it told, once one was asked for: null for one that its bound ended. */
  tidy?: Tidied | null
  /** The connectors of that plan that were led apart once more, where that was asked. */
  apart?: Readonly<Record<ID, EdgeItem>>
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
  for (const edge of Object.values(content.edges)) {
    if (!moved.has(edge.source.nodeId) && !moved.has(edge.target.nodeId)) continue
    const sided = [edge.source, edge.target].filter((end) => isCompassSide(end.side))
    if (sided.length > 0) sidedEnds.set(edge.id, sided)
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
    return { rerouted: known.sides.map(([id]) => id), sidedEnds, notLookedAt: 0, known }
  }
  let notLookedAt = 0
  let units = 0
  const hears: Count = (work) => {
    units += work
    told?.(work)
  }
  const rerouted = chooseSides(doc, content, moved, hears, workAtMost, (connectors) => (notLookedAt = connectors))
  if (!kept || notLookedAt > 0) return { rerouted, sidedEnds, notLookedAt }
  const made: Kept = { sides: rerouted.map((id) => [id, content.edges[id].source.side, content.edges[id].target.side]), units }
  kept.set(arrangement, made)
  return { rerouted, sidedEnds, notLookedAt, known: made }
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
 * The count a layout is handed to choose between two arrangements of a following layer (`layoutDiagram`): how
 * much each leaves to fix in a diagram of `doc`. `diagramId` names the diagram in a finding, `told`
 * hears the work of each count as `arrangedLeaves` tells it, and each count is handed `sidesWorkAtMost` whole.
 */
export function leftToFixIn(doc: ArchDocument, diagramId: ID | null, told?: Count, sidesWorkAtMost?: number, kept?: ArrangementsKept): LeftToFix {
  return (arranged, moved) => arrangedLeaves(doc, arranged, diagramId, moved, { told, workAtMost: sidesWorkAtMost, kept }).findings.length
}

/** How often the connectors of a diagram of `doc` cross. Routes are remembered per object, and sides are set in place: so they are counted on a copy, as the flat view shows it. */
function crossingsIn(doc: ArchDocument, content: DiagramContent): number {
  return countCrossings(openLaidApart(viewOf(doc, content)))
}

/** A diagram of `doc` as a drawing of its own, on objects of its own. */
const viewOf = (doc: ArchDocument, content: DiagramContent): ArchDocument => ownCopy({ ...doc, ...content, diagrams: undefined, openDiagramId: null, trail: [] })

/** What a reader meets in a drawing besides what the check finds to fix: how often its connectors cross, and how often two meet so that one is taken for the other (./arrowsJoined.ts). Counted as `crossingsIn` counts. */
function metIn(doc: ArchDocument, content: DiagramContent, cures: readonly CureOperation[]): { crossings: number; joins: number } {
  const view = viewOf(doc, content)
  turnConnectors(view, cures)
  const flat = openLaidApart(view)
  return { crossings: countCrossings(flat), joins: countJoins(flat) }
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

/** What a step of the check counts as in the unit of `checkWork`. */
const WORK_OF_A_STEP = SIDE_STEP_WORK / STEPS_OF_A_SEARCH_STEP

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

/**
 * From here on a tidy is not begun: the work of choosing the sides, times the connectors to tidy. That work says how
 * crowded the drawing is, and a tidy asks each connector again and again. Of 256 arrangements, the examples and
 * made-up drawings of up to 300 shapes, none above 181 million had its tidy end within `TIDY_WORK_AT_MOST`.
 */
const TOO_CROWDED_TO_TIDY = 220_000_000

/** Those of `drawn` that join a shape of `shapes` to another. */
function connectorsOf(drawn: readonly EdgeItem[], shapes: readonly ID[]): ID[] {
  const among = new Set(shapes)
  return drawn.filter(({ source, target }) => among.has(source.nodeId) || among.has(target.nodeId)).map(({ id }) => id)
}

/**
 * The plan of "Tidy the connectors" (./connectorTidy.ts) for the drawn connectors of the shapes that moved, given up
 * whole as after "Arrange the shapes" in the app. Null where it takes more work than it may: the connectors then
 * stay with their sides chosen. `sidesWork`: what choosing those told, where that is known.
 */
function tidyOfMoved(doc: ArchDocument, content: DiagramContent, movedIds: readonly ID[], { workAtMost, told }: TidyAsked, sidesWork = 0): Tidied | null {
  const most = Math.min(workAtMost, TIDY_WORK_AT_MOST)
  const view = viewOf(doc, content)
  const drawn = drawnConnectors(view)
  const touched = connectorsOf(drawn, movedIds)
  if (leastWorkOf(drawn.length, 2) >= most || sidesWork * touched.length >= TOO_CROWDED_TO_TIDY) return null
  let work = 0
  const plan = planTidy(view, touched, true, TIDY_WEIGHTS, (units) => {
    work += units
    told?.(units)
  }, most)
  // A plan that its bound ended is not the one that the app would make.
  return work >= most ? null : { plan, work }
}

/** What a finished arrangement leaves in the connectors for the check to find: a connector that loops over itself counts here. */
const toFixIn = ({ left }: CuresOfLayout): number => left.filter(({ finding }) => arrangingCures(finding) || finding.kind === 'loop').length

/** One way to lead the connectors of an arrangement, on objects of its own. */
interface Led {
  /** The connectors that it leads. */
  edges: Readonly<Record<ID, EdgeItem>>
  turned: DiagramContent
  cures: CuresOfLayout
  crossings: number
  joins: number
}

/**
 * Finishes the connectors of an arrangement of a diagram of `doc`, in place: those of the shapes that moved get
 * their sides again, and the cures of what the check then finds are planned out of `steps`. Where that leaves a
 * crossing, something to fix or two connectors of which one is taken for the other (./arrowsJoined.ts), they are tidied
 * too, as the app tidies them after "Arrange the shapes", and cured. Where that leaves more such meetings than the
 * first way they are led apart once more. They are taken so where one of the three is fewer and none is more. At the
 * bound of that work the first way stands. A connector whose two shapes stayed keeps its route.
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
  const { rerouted, sidedEnds, notLookedAt, found, known } = arrangedLeaves(doc, content, diagramId, movedIds, sides)
  const sided = { rerouted, reset: backOnAutomatic(sidedEnds), notLookedAt, cures: curesIn(content, found, steps) }
  if (notLookedAt > 0) return { ...sided, crossings: null }
  const met = metIn(doc, content, sided.cures.operations)
  const stands = { ...sided, crossings: met.crossings }
  if (movedIds.length === 0 || met.crossings + met.joins + toFixIn(sided.cures) === 0) return stands

  const planned = known?.tidy === undefined ? tidyOfMoved(doc, content, movedIds, tidy, known?.units) : known.tidy
  if (known) known.tidy = planned
  if (!planned || Object.keys(planned.plan.edges).length === 0) return stands
  const { plan, work } = planned
  /** The arrangement with its connectors led so, cured, and what a reader and the check then meet. */
  const led = (edges: Readonly<Record<ID, EdgeItem>>): Led => {
    const turned = { ...content, edges: ownCopy(content.edges) }
    for (const [id, edge] of Object.entries(edges)) writeRoute(turned.edges[id], edge)
    const count = fixingSteps()
    const cures = curesIn(turned, checkContent(doc, turned, diagramId), count)
    tidy.told?.(checkWork(content) + count.taken * WORK_OF_A_STEP + 2 * Object.keys(content.edges).length * ROUTE_WORK)
    return { edges, turned, cures, ...metIn(doc, turned, cures.operations) }
  }
  let way = led(plan.edges)
  if (way.joins > met.joins) {
    // Out of what the plan left of its bound.
    const view = viewOf(doc, way.turned)
    const apart = known?.apart ?? ledApart(view, connectorsOf(drawnConnectors(view), movedIds), met, tidy.told, Math.min(tidy.workAtMost, TIDY_WORK_AT_MOST) - work)
    if (known) known.apart = apart
    if (Object.keys(apart).length > 0) way = led({ ...plan.edges, ...apart })
  }
  const more = [way.crossings - met.crossings, way.joins - met.joins, toFixIn(way.cures) - toFixIn(sided.cures)]
  if (more.some((than) => than > 0) || more.every((than) => than === 0)) return stands
  for (const [id, edge] of Object.entries(way.edges)) writeRoute(content.edges[id], edge)
  const given = Object.values(content.edges).filter(({ source, target }) => isCompassSide(source.side) || isCompassSide(target.side))
  const turnedHere = new Set([...rerouted, ...Object.keys(way.edges)])
  return { rerouted: given.filter(({ id }) => turnedHere.has(id)).map(({ id }) => id), reset: backOnAutomatic(sidedEnds), notLookedAt, cures: way.cures, crossings: way.crossings }
}

/** What an arrangement of a diagram of `doc` leaves once its connectors are finished (`finishConnectors`), in place. The cures go as far as those of a layout alone in its batch. */
function finishedIn(doc: ArchDocument, diagramId: ID | null, content: DiagramContent, moved: readonly ID[], arranged: ReadonlySet<ID>, told: Count, tidy: TidyAsked, kept?: ArrangementsKept): Finished | null {
  told(checkWork(content))
  const steps = fixingSteps()
  const { cures, crossings } = finishConnectors(doc, content, diagramId, moved, arranged, { steps, sides: { told, workAtMost: ORDERS_WORK_AT_MOST, kept }, tidy })
  told(steps.taken * WORK_OF_A_STEP + Object.keys(content.edges).length * ROUTE_WORK)
  return crossings === null ? null : { crossings, toFix: toFixIn(cures) }
}

/**
 * What a layout is handed to try other orders in a diagram of `doc` (./layoutOrders.ts). `workAtMost` ends the
 * tries before the bound of one layout does, where a batch has less of it left, and `told` hears their work.
 * `cured`: whoever asks finishes the connectors at the end, as the operation `layout` does (`finishConnectors`).
 * `kept` holds what was worked out on the way for whoever asks next.
 */
export function ordersIn(doc: ArchDocument, diagramId: ID | null, workAtMost = ORDERS_WORK_AT_MOST, told?: Count, { cured = false, kept }: { cured?: boolean; kept?: ArrangementsKept } = {}): OrdersAsked {
  let left = workAtMost
  const hears: Count = (units) => {
    left -= units
    told?.(units)
  }
  return {
    workAtMost: Math.min(workAtMost, ORDERS_WORK_AT_MOST),
    routeWork: ROUTE_WORK,
    told: hears,
    crossings: (arranged, moved, count) => {
      const { notLookedAt } = giveSidesAgain(doc, arranged, moved, { told: count, workAtMost: ORDERS_WORK_AT_MOST, kept })
      // Some connectors have no sides chosen: what is drawn in the end would be another picture.
      if (notLookedAt > 0) return null
      count(Object.keys(arranged.edges).length * ROUTE_WORK)
      return crossingsIn(doc, arranged)
    },
    toFix: (arranged, count) => {
      count(checkWork(arranged))
      return leftIn(doc, arranged, diagramId).findings.length
    },
    ...(cured && { finished: (content, moved, arranged) => finishedIn(doc, diagramId, content, moved, arranged, hears, { workAtMost: left, told: hears }, kept) }),
  }
}
