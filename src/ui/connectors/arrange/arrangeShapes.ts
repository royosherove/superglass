import { leftToFixIn, ordersIn } from '../../../api/arrangedLeaves'
import { checkContent } from '../../../api/check'
import { countCrossings } from '../../../api/connectorCrossings'
import { connectorsThrough, leastWorkOf, planTidy, TIDY_WEIGHTS, TIDY_WORK_AT_MOST, tidied } from '../../../api/connectorTidy'
import type { TidyPlan } from '../../../api/connectorTidy'
import { layoutDiagram, pastAFile, sankeysStanding, ZonesTooDeep } from '../../../api/layout'
import type { BarsLeft, LayoutDirection, LeftToFix, PastAFile } from '../../../api/layout'
import type { OrdersAsked } from '../../../api/layoutOrders'
import { floorsKeptClear, liesOn, placeShapes, shownShapes } from '../../../api/layoutShapes'
import type { CloseBy, Count, NoRoom } from '../../../api/layoutShapes'
import { nameReach } from '../../../api/pictureNames'
import { crowdedIn3d } from '../../../api/roomIn3d'
import { tidy as toThreeDecimals } from '../../../commands/arrange'
import { zoneOfNode } from '../../../model/factory'
import { isLoop } from '../../../model/loopLogic'
import type { ArchDocument, DiagramContent, EdgeItem, ID, NodeItem } from '../../../model/types'

/**
 * "Arrange the shapes": the plan of one press. Pure: the document is read and never written.
 *
 * The arrangement is the one an agent's `layout` makes (`layoutDiagram`, api/layout.ts), on a copy: columns (or
 * rows) that follow the connectors, on the grid, a zone carried with what is in it, a band for each layer. It is
 * handed the count that `layout` hands it (`leftToFixIn`, api/arrangedLeaves.ts), so both choose alike where the
 * shapes of a following layer stand over their partners, and tries other orders where connectors cross as `layout`
 * does (`ordersIn`). Where they took another order than the arranger's own, the two are held beside each other as
 * they are once their connectors are tidied, and the arranger's own is taken where it has fewer crossings then.
 *  - Everything: the layers that hold a shape a person can move are arranged; a shape on such a layer that
 *    stays (locked, or off the stage) is marked locked on the copy, so the layout leaves it. The layout does not
 *    go round a shape that stays: where a moved shape would lie on one, nothing is planned. A zone is carried
 *    with ALL that is in it or not at all: where one shape of a zone stays (or the zone itself), the zone and
 *    everything in it stay, and are counted. And nothing is planned where any shape, moved or staying, would
 *    then stand in another zone than it stood in, or in none: a run reads a shape's zone from where it stands.
 *    Where every shape can move, a drawing of several layers gets the wider gaps that `layout` takes for the 3D
 *    view (`crowdedIn3d`, api/roomIn3d.ts). Beside a shape that stays they could end on it: the usual gaps then.
 *  - One layer: everything, asked of that layer alone. The other layers stay as they are and are not counted
 *    as stayed; the layout lines the layer up with the shapes it connects to there and moves it clear of them.
 *  - A selection: the shapes are arranged among themselves, keep their middle and are set down clear of what
 *    stays, each in the zone it stood in, as the operation `layout` arranges the shapes it is given
 *    (`placeShapes`, api/layoutShapes.ts). A selection never moves or resizes a zone, and the bars of a Sankey in it stay
 *    where the Sankey lays them, as they do in every arrangement.
 * Every connector within reach that has a moved shape at an end is then given up (its bend points describe the
 * old arrangement) and tidied as a selection is (api/connectorTidy.ts). Connectors between shapes that did not move keep
 * every hand-made thing, also where a moved shape now stands on their line: the plan counts every connector of
 * the drawing that runs through a shape afterwards and did not before, so that the press can say so.
 * Where no shape moves, the connectors of the shapes that were asked for are tidied with care, as with nothing
 * selected, and only where the drawing is clearer by it (`clearedUp`): the next press then changes nothing.
 * Nothing is planned where a shape would stand outside the drawing or a zone would be fitted too large
 * (`pastAFile`, api/layout.ts): a drawing file holds neither.
 */

export interface ArrangeRequest {
  direction: LayoutDirection
  /** The shapes to arrange among themselves (zones aside), or null for every shape of the open diagram. */
  selection: readonly ID[] | null
  /**
   * The one layer to arrange where every shape is asked for: the shapes of the other layers were not asked for
   * and stay. Without it, every layer.
   */
  layer?: ID
  /** The shapes a person can reach and move. */
  movable: ReadonlySet<ID>
  /** The connectors a person can reach. */
  reach: ReadonlySet<ID>
  /** The connectors of a drawing at rest stay as they are: a later phase draws them, and their routes are of every phase. */
  shapesAlone?: boolean
}

export type ArrangeRefusal =
  /**
   * Shapes that stay stand in the way of the arrangement of everything: a moved shape would lie on one, or a
   * shape would stand in another zone than it stood in. How many, and which: the shapes that cannot move (for a
   * shape that only stays with its zone, the ones of that zone that hold it there).
   */
  | { kind: 'in-the-way'; shapes: number; ids: ID[] }
  /**
   * A selection has no place to stand, arranged. `apart`: its shapes do not all stand in one zone (or all in
   * none), and a block that keeps each of them where it stands is hardly ever there. (Everything arranged says
   * so too where the arrangement itself, with no shape that stays to answer for it, would carry a shape over
   * the edge of a zone.) `enough`: how large the zone that holds them all has to be.
   */
  | ({ kind: 'no-room' } & NoRoom)
  /** The search for room of a selection ended at its bound of work: whether there is room is not known. */
  | { kind: 'too-long'; shapes: number }
  /** The arrangement, of everything, of one layer or of a selection, is one that a drawing file cannot hold. */
  | ({ kind: 'outside' } & PastAFile)
  /** The zones stand deeper inside one another than the arranger carries. */
  | { kind: 'too-deep' }

export interface ArrangePlan {
  /** The shapes that change, as they will be: where they stand and, for a zone, its size and turn. */
  nodes: Record<ID, NodeItem>
  /** The connectors that change, as they will be. */
  edges: Record<ID, EdgeItem>
  /** The layers the moved shapes are on. */
  layers: number
  /** Connectors that had bend points and lose them with the old arrangement. */
  handMade: number
  /**
   * Connectors that run through a shape afterwards and did not before the press: those of the moved shapes,
   * and those between shapes that stayed whose line a moved shape now stands on.
   */
  through: number
  /** Of those, the connectors a person cannot reach: they are not on the stage. */
  throughOffStage: number
  /**
   * Shapes that were asked for and cannot move: locked, or not on the stage. Where everything is arranged a
   * zone is counted like any other shape, as it is among the arranged; a selection never moves a zone.
   */
  stayed: number
  /** Shapes that could move and stay with their zone: it holds a shape that stays, and is carried whole or not at all. */
  held: number
  /** The bars of Sankeys in a selection, which stay and are not among `stayed`. */
  bars?: BarsLeft
  /** Of a selection that found no place with room round it: the two shapes that stand closest (`placeShapes`). */
  close?: CloseBy
  /** Of a selection: one of the connectors that `through` counts, where it is known. */
  ranInto?: RanInto
  /** Of a selection: how often the connectors of the drawing cross after the press and before it. */
  crossings?: { now: number; before: number }
  /** Where no shape moves: how the connectors of the shapes that were asked for are led better, and which were asked. */
  atRest?: { tidy: TidyPlan; ids: ID[] }
  /** Why nothing is planned, where that is so. */
  refusal?: ArrangeRefusal
}

/** A connector that runs through a shape since a press. */
export interface RanInto {
  connector: ID
  shape: ID
  /** Whether "Tidy the connectors" with nothing selected leads it round, and every other one that the press left so. */
  tidies: boolean
}

/** The shapes that were asked for and can move. */
export function shapesToArrange(doc: ArchDocument, { selection, layer, movable }: ArrangeRequest): ID[] {
  const asked = selection ?? Object.keys(doc.nodes).filter((id) => layer === undefined || doc.nodes[id].layerId === layer)
  return asked.filter((id) => movable.has(id))
}

function nothing(stayed: number, refusal?: ArrangeRefusal, held = 0): ArrangePlan {
  return { nodes: {}, edges: {}, layers: 0, handMade: 0, through: 0, throughOffStage: 0, stayed, held, ...(refusal ? { refusal } : {}) }
}

/**
 * The loops of moved shapes that have bend points, carried: a tidy passes a loop over, so its bend points go as
 * far as its shape does, as they do when a person moves the shape. The dot it leaves by goes with the shape.
 */
function loopsCarried(doc: ArchDocument, nodes: Record<ID, NodeItem>, touched: readonly ID[]): Record<ID, EdgeItem> {
  const carried: Record<ID, EdgeItem> = {}
  for (const id of touched) {
    const edge = doc.edges[id]
    if (!isLoop(edge) || !edge.waypoints?.length) continue
    const from = doc.nodes[edge.source.nodeId].position
    const to = nodes[edge.source.nodeId].position
    if (to.x === from.x && to.z === from.z) continue
    carried[id] = { ...edge, waypoints: edge.waypoints.map((point) => ({ x: toThreeDecimals(point.x + to.x - from.x), z: toThreeDecimals(point.z + to.z - from.z) })) }
  }
  return carried
}

/** The document with its shapes as an arrangement has them, and its connectors tidied for that. */
interface Tidied {
  arranged: ArchDocument
  carried: Record<ID, EdgeItem>
  tidy: TidyPlan
}

/** The connectors of moved shapes, given up and tidied in the document as it will be; a loop is carried instead. `workAtMost` ends the tidy, and `told` hears its work (`planTidy`). */
function tidiedWith(doc: ArchDocument, nodes: Record<ID, NodeItem>, reach: ReadonlySet<ID>, told?: Count, workAtMost?: number): Tidied {
  const touched = Object.values(doc.edges)
    .filter((edge) => reach.has(edge.id) && (!!nodes[edge.source.nodeId] || !!nodes[edge.target.nodeId]))
    .map((edge) => edge.id)
  const carried = loopsCarried(doc, nodes, touched)
  const arranged: ArchDocument = { ...doc, nodes: { ...doc.nodes, ...nodes }, edges: { ...doc.edges, ...carried } }
  return { arranged, carried, tidy: planTidy(arranged, touched, true, TIDY_WEIGHTS, told, workAtMost) }
}

/** Whether a tidy leaves less for the check to find, fewer crossings, more room for arrowheads or fewer connectors along the edge of a shape. One made with care leaves no more of the first two. */
const clearer = ({ before, after }: TidyPlan): boolean => after.cost < before.cost || (after.cost === before.cost && (after.cramped < before.cramped || after.alongEdge < before.alongEdge))

/**
 * The connectors `ids` of a drawing tidied with care, as with nothing selected: null where the drawing is no clearer by
 * it, and where that takes more work than the tidy of one arrangement may.
 */
function clearedUp(doc: ArchDocument, ids: readonly ID[]): TidyPlan | null {
  if (leastWorkOf(Object.keys(doc.edges).length, 1) >= TIDY_WORK_AT_MOST) return null
  let work = 0
  const tidy = planTidy(doc, ids, false, TIDY_WEIGHTS, (units) => (work += units), TIDY_WORK_AT_MOST)
  if (work >= TIDY_WORK_AT_MOST || !clearer(tidy)) return null
  // Until a tidy finds nothing more, for that is where the next press begins.
  const more = clearedUp(tidied(doc, tidy), ids)
  return more ? { ...more, edges: { ...tidy.edges, ...more.edges }, before: tidy.before, handMadeGone: tidy.handMadeGone + more.handMadeGone, freedOnly: tidy.freedOnly + more.freedOnly } : tidy
}

/** The plan of a press that moves no shape. */
function atRest(doc: ArchDocument, request: ArrangeRequest, stayed: number, held: number): ArrangePlan {
  const plan = nothing(stayed, undefined, held)
  if (request.shapesAlone) return plan
  const asked = new Set(shapesToArrange(doc, request))
  const ids = Object.values(doc.edges)
    .filter(({ id, source, target }) => request.reach.has(id) && (asked.has(source.nodeId) || asked.has(target.nodeId)))
    .map(({ id }) => id)
  const tidy = clearedUp(doc, ids)
  return tidy ? { ...plan, atRest: { tidy, ids } } : plan
}

/** What a press has tidied, by the places of the shapes: the arrangement that it takes is not tidied again. */
type Tidies = Map<string, Tidied>

const placesOf = (nodes: Record<ID, NodeItem>): string => JSON.stringify(Object.values(nodes).map(({ id, position, size, rotation }) => [id, position, size, rotation]))

const shapesOf = (content: DiagramContent, ids: readonly ID[]): Record<ID, NodeItem> => Object.fromEntries(ids.map((id) => [id, content.nodes[id]]))

/**
 * What an arrangement leaves once its connectors are tidied. It is counted among the shapes that the layout is handed.
 * Past `TIDY_WORK_AT_MOST` the order that the tries found stands: that one is tidied to its end all the same where the
 * press takes it (`taken`), and kept for it in `tidies`.
 */
function finishedIn(doc: ArchDocument, reach: ReadonlySet<ID>, tidies?: Tidies): OrdersAsked['finished'] {
  return (content, moved, _, taken) => {
    const among = <Item>(items: Record<ID, Item>, kept: Record<ID, unknown>): Record<ID, Item> => Object.fromEntries(Object.entries(items).filter(([id]) => Object.hasOwn(kept, id)))
    const nodes = shapesOf(content, moved)
    let work = 0
    const done = tidiedWith({ ...doc, nodes: among(doc.nodes, content.nodes), edges: among(doc.edges, content.edges) }, nodes, reach, (units) => (work += units), taken ? Infinity : TIDY_WORK_AT_MOST)
    // A tidy that its bound ended is not the one that the press would make.
    if (taken || work < TIDY_WORK_AT_MOST) tidies?.set(placesOf(nodes), done)
    if (work >= TIDY_WORK_AT_MOST) return null
    const { crossings, through, shared, label, round } = done.tidy.after
    return { crossings, toFix: through + shared + label + round }
  }
}

/** The refusal of an arrangement in which these shapes stand further out than a drawing file can hold. */
function outsideAFile(moved: readonly NodeItem[]): ArrangeRefusal | null {
  const past = pastAFile(moved)
  return past.shapes + past.zones > 0 ? { kind: 'outside', ...past } : null
}

/**
 * One of the connectors within reach that run through a shape in `after` and did not in `doc`, and whether a tidy of every
 * connector within reach leads them all round. A tidy that takes more work than that of one arrangement is not asked.
 */
function ranInto(doc: ArchDocument, after: ArchDocument, reach: ReadonlySet<ID>): RanInto | undefined {
  const was = connectorsThrough(doc)
  const since = (is: ArchDocument): ID[] => [...connectorsThrough(is)].filter((id) => reach.has(id) && !was.has(id))
  const ids = since(after)
  const found = checkContent(after, after, after.openDiagramId ?? null).find(({ kind, connectors }) => kind === 'through' && ids.includes(connectors[0]))
  if (!found) return undefined
  let work = 0
  const tidy = planTidy(after, [...reach], false, TIDY_WEIGHTS, (units) => (work += units), TIDY_WORK_AT_MOST)
  return { connector: found.connectors[0], shape: found.shapes[0], tidies: work < TIDY_WORK_AT_MOST && since(tidied(after, tidy)).length === 0 }
}

/**
 * The plan for shapes that stand as `nodes` has them, with their connectors tidied.
 * Every arrangement comes through here with its shapes as they will stand: one that a file cannot hold ends here.
 */
function withConnectors(doc: ArchDocument, nodes: Record<ID, NodeItem>, request: ArrangeRequest, stayed: number, held = 0, tidies?: Tidies): ArrangePlan {
  const moved = Object.keys(nodes)
  if (moved.length === 0) return atRest(doc, request, stayed, held)
  const outside = outsideAFile(Object.values(nodes))
  if (outside) return nothing(stayed, outside, held)
  const { arranged, carried, tidy } = tidies?.get(placesOf(nodes)) ?? tidiedWith(doc, nodes, request.reach)
  // Counted over the whole drawing, before the press and after it: a moved shape may be set down on the line
  // of a connector between two shapes that stayed, and that connector keeps its route.
  const was = connectorsThrough(doc)
  const through = [...connectorsThrough(tidied(arranged, tidy))].filter((id) => !was.has(id))
  return {
    nodes,
    edges: { ...carried, ...tidy.edges },
    layers: new Set(moved.map((id) => nodes[id].layerId)).size,
    handMade: tidy.handMadeGone,
    through: through.length,
    // A connector may be counted that a person cannot see ("Show only" takes it off the stage): the press says so.
    throughOffStage: through.filter((id) => !request.reach.has(id)).length,
    stayed,
    held,
  }
}

/**
 * Each zone that stands in no other, with all that stands in it, zones in zones too: the wholes an arrangement
 * of everything carries. A shape that stands in no zone, and a zone with nothing in it, are part of none.
 */
function zoneWholes(doc: ArchDocument): ID[][] {
  const wholes = new Map<ID, ID[]>()
  for (const node of Object.values(doc.nodes)) {
    let outer: NodeItem | null = null
    for (let zone = zoneOfNode(doc, node); zone; zone = zoneOfNode(doc, zone)) outer = zone
    if (!outer) continue
    const whole = wholes.get(outer.id)
    if (whole) whole.push(node.id)
    else wholes.set(outer.id, [outer.id, node.id])
  }
  return [...wholes.values()]
}

function arrangeEverything(doc: ArchDocument, request: ArrangeRequest, leftToFix: LeftToFix, orders: OrdersAsked): ArrangePlan {
  const copy = structuredClone(doc)
  const asked = (id: ID): boolean => request.layer === undefined || doc.nodes[id]?.layerId === request.layer
  // A shape of a layer that was not asked for stays as one that cannot move does, and is not counted.
  const movable = request.layer === undefined ? request.movable : new Set([...request.movable].filter(asked))
  const layerIds = copy.layers.filter((layer) => Object.values(copy.nodes).some((node) => node.layerId === layer.id && movable.has(node.id))).map((layer) => layer.id)
  // A zone is carried with all that is in it, or not at all: where a shape of a whole cannot move, the layout
  // would carry the zone off without it (or the shapes off without their zone). Such a whole stays, and each
  // shape of it that could have moved knows which shapes hold it there.
  const heldBy = new Map<ID, ID[]>()
  for (const whole of zoneWholes(doc)) {
    const fixed = whole.filter((id) => !movable.has(id))
    if (fixed.length > 0) for (const id of whole) if (movable.has(id)) heldBy.set(id, fixed)
  }
  const stays = (id: ID): boolean => !movable.has(id) || heldBy.has(id)
  let stayed = 0
  for (const node of Object.values(copy.nodes)) {
    if (!stays(node.id)) continue
    if (!movable.has(node.id) && asked(node.id)) stayed++
    // The layout leaves a locked shape where it is.
    if (layerIds.includes(node.layerId)) node.locked = true
  }
  const held = heldBy.size
  // As the operation does: with the layers laid apart in the flat view each shape stands over its partner.
  const stacked = doc.settings.layersApart === true
  const roomy = request.layer === undefined && Object.keys(doc.nodes).every((id) => !stays(id))
  const crowded = (arranged: DiagramContent): number => crowdedIn3d({ ...doc, ...arranged })
  const staying = shownShapes(doc).filter((shape) => stays(shape.id))
  /** Why the press does not take an arrangement, in which the shapes `moved` stand elsewhere: null where it does. */
  const refused = (arranged: DiagramContent, moved: readonly ID[]): ArrangeRefusal | null => {
    const placed = moved.map((id) => arranged.nodes[id]).filter((node) => node.kind !== 'zone')
    // The shapes that stay and stand in the way, each named by what holds it where it is.
    const inTheWay = new Set<ID>()
    const blame = (id: ID): void => {
      for (const holder of heldBy.get(id) ?? [id]) inTheWay.add(holder)
    }
    for (const floor of floorsKeptClear(doc, stacked)) {
      const on = (node: NodeItem): boolean => floor.includes(node.layerId)
      for (const node of liesOn(placed.filter(on), staying.filter(on))) blame(node.id)
    }
    // No shape, moved or staying, may stand in another zone than it stood in, or in none.
    let strayed = 0
    for (const node of Object.values(doc.nodes)) {
      const was = zoneOfNode(doc, node)?.id ?? null
      const now = zoneOfNode(arranged, arranged.nodes[node.id])?.id ?? null
      if (was === now) continue
      strayed++
      // A zone was set down round a shape that stays; or a moved shape was set down in a zone that stays.
      if (stays(node.id)) blame(node.id)
      else if (now !== null && stays(now)) blame(now)
      else if (was !== null && stays(was)) blame(was)
    }
    if (inTheWay.size > 0) return { kind: 'in-the-way', shapes: inTheWay.size, ids: [...inTheWay] }
    // The arrangement itself would do it (two zones of one size, each round the other's middle, are fitted one
    // round the other): said as for a selection, whose ways out work here too.
    if (strayed > 0) return { kind: 'no-room', shapes: placed.length, apart: new Set(placed.map((node) => zoneOfNode(doc, doc.nodes[node.id])?.id ?? null)).size > 1 }
    return outsideAFile(moved.map((id) => arranged.nodes[id]))
  }
  const tidies: Tidies = new Map()
  const finishing: Pick<OrdersAsked, 'finished' | 'finishesTaken'> = { finished: finishedIn(doc, request.reach, tidies), finishesTaken: (arranged, moved) => refused(arranged, moved) === null }
  const { moved } = layoutDiagram(copy, { layerIds, grid: doc.settings.gridSize, direction: request.direction, orders: { ...orders, ...finishing }, stacked, nameReach, ...(roomy && { crowded }) }, leftToFix)
  const refusal = refused(copy, moved)
  return refusal ? nothing(stayed, refusal, held) : withConnectors(doc, shapesOf(copy, moved), request, stayed, held, tidies)
}

function arrangeSelection(doc: ArchDocument, selection: readonly ID[], request: ArrangeRequest, leftToFix: LeftToFix, orders: OrdersAsked): ArrangePlan {
  const sankeys = sankeysStanding(doc)
  const bars = sankeys.barsAmong(selection)
  if (bars) return { ...arrangeSelection(doc, selection.filter((id) => !sankeys.isBar(id)), request, leftToFix, orders), bars }
  const placed = placeShapes(doc, { shapes: selection, movable: request.movable, direction: request.direction, grid: doc.settings.gridSize, orders: { ...orders, finished: finishedIn(doc, request.reach) }, stacked: doc.settings.layersApart === true }, leftToFix)
  if (placed.tooLong) return nothing(placed.stayed, { kind: 'too-long', ...placed.tooLong })
  if (placed.noRoom) return nothing(placed.stayed, { kind: 'no-room', ...placed.noRoom })
  const plan = withConnectors(doc, placed.nodes, { ...request, selection }, placed.stayed)
  if (plan.refusal) return plan
  const moves = Object.keys(plan.nodes).length > 0
  const after = { ...doc, nodes: { ...doc.nodes, ...plan.nodes }, edges: { ...doc.edges, ...plan.edges } }
  const into = plan.through > 0 ? ranInto(doc, after, request.reach) : undefined
  return { ...plan, ...(into && { ranInto: into }), ...(placed.close && { close: placed.close }), ...(moves && { crossings: { now: countCrossings(after), before: countCrossings(doc) } }) }
}

/** The plan of one press of "Arrange the shapes left to right" or "… top to bottom". */
export function planArrangement(doc: ArchDocument, request: ArrangeRequest): ArrangePlan {
  // Counted on copies alone: what each arrangement of a following layer would leave to fix by hand.
  const leftToFix = leftToFixIn(doc, doc.openDiagramId ?? null)
  const orders = ordersIn(doc, doc.openDiagramId ?? null)
  try {
    return request.selection ? arrangeSelection(doc, request.selection, request, leftToFix, orders) : arrangeEverything(doc, request, leftToFix, orders)
  } catch (error) {
    // The arranger says so in a form of its own: here it is a refusal like every other.
    if (error instanceof ZonesTooDeep) return nothing(0, { kind: 'too-deep' })
    throw error
  }
}

/** The plan of a press, and whether it is of every shape that was asked for or of the shapes `instead`. */
export interface PressPlan {
  plan: ArrangePlan
  asAsked: boolean
}

/**
 * The plan of a press that may take another way: where everything is refused, the shapes `instead` are arranged among
 * themselves, clear of what stays. Not where the arrangement is one that a drawing file cannot hold: those shapes
 * would be set down as far out.
 */
export function planPress(doc: ArchDocument, request: ArrangeRequest, instead: readonly ID[] | null): PressPlan {
  const plan = planArrangement(doc, request)
  if (instead === null || !plan.refusal || plan.refusal.kind === 'outside') return { plan, asAsked: true }
  return { plan: planArrangement(doc, { ...request, selection: instead }), asAsked: false }
}
