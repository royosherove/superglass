import { pictureRoomLeft, takeRoom } from './drawingPictureRoom'
import { keepExplanations } from './explanation'
import { rectCenter, snap } from './geometry'
import type { Rect2 } from './geometry'
import { groupCopies } from './group'
import { dropHomeLoops, homeLoopsInAll, homeLoopsOf } from './homeLoop'
import { carryHomeLoops, homeLoopsTravel } from './homeLoopTravel'
import { readsAsMarkdown } from './noteDoc'
import { shapeIdsInAll, sankeysInAll } from './held'
import { copyMarks, copyShape } from './phases'
import { asPlainConnector, createSankey, framesNamed, freeSankeyId, readSankeys, SANKEY_LIMITS, sankeysCarried, sankeysHeld, sankeysMadeTrue, sankeysOf, withSankey } from './sankey'
import { placeMoved, placesMoved } from './shapeDiffers'
import type { ArchDocument, DiagramContent, DocSettings, EdgeItem, Explanation, HomeLoop, ID, NodeItem, Sankey, Vec2 } from './types'
import { LIMITS, WORLD } from './validate'

/**
 * How copies of shapes are laid into a diagram: the one rule of a copy. Paste, Duplicate and every other copy
 * a person makes go through it by the store's `insertFragment`, and an agent's copy by the operation
 * `copyShapes` (src/api/ops.ts). Copied bars with the bands between them are a Sankey of their own through
 * every one of them: no copy is a band of the Sankey of its original. A loop between two copied shapes comes
 * with them, between their copies.
 */

/** A self-contained set of nodes and the edges between them (clipboard / duplicate / templates). */
export interface Fragment {
  nodes: NodeItem[]
  edges: EdgeItem[]
  /** The explanations that arrive with these items (a paste), by id: kept in the step that inserts the items that show them. */
  explanations?: Record<ID, Explanation>
  /**
   * The record of every Sankey that a connector of the fragment is a band of, by the id that the band names
   * (`sankeysCopied`): its style, its colours, its unit and its frame. The copies are laid as a Sankey of their
   * own under a new id. A connector that names a Sankey of which no record is here is copied as a plain connector.
   */
  sankeyRecords?: Record<ID, Sankey>
  /**
   * The loops that come with these shapes, by id (`homeLoopsCopied`): each is laid between the copies of its
   * home and its end under a new id, as it was. One whose home or end is no shape of the fragment is not copied.
   */
  homeLoops?: Record<ID, HomeLoop>
}

/** What `layCopies` laid. */
export interface CopiesLaid {
  /** The ids of the copied shapes, in the order of the fragment. */
  nodeIds: ID[]
  /** The ids of the copied connectors, in the order of the fragment. */
  edgeIds: ID[]
  /** The Sankeys that the copied bands are bands of, each made for them under an id of its own, in the order made. */
  sankeyIds: ID[]
  /** Which of the two holds as many Sankeys as it keeps, where copied bands came as plain connectors for it. */
  full?: 'diagram' | 'document'
  /** With `full`: how many Sankeys of the fragment found no room. `sankeyIds` says those that found it. */
  sankeysLeft?: number
  /** How many copied bands came as plain connectors because their Sankey holds as many bands as a Sankey keeps. */
  bandsPast?: number
  /** How many pictures of copied sticky notes are gone in their copies because the pictures of the drawing left them no room. */
  picturesPast?: number
  /** The ids of the copied loops, in the order laid. Left out where no loop was copied. */
  homeLoopIds?: ID[]
  /** How many loops of the fragment were not copied because the diagram or the document holds as many loops as it keeps. */
  homeLoopsPast?: number
}

/** That only some copied Sankeys found room, in the words that end the sentence of what is full, for a person and for an agent alike. */
export function someFoundRoom(made: number, left: number): string {
  return `${made.toLocaleString('en')} of the ${(made + left).toLocaleString('en')} copied Sankeys found room, and the bands of the other${left === 1 ? '' : 's'} are plain connectors`
}

/** Where and how the copies of a fragment are laid. */
export interface CopyPlace {
  /** How far every copy is moved from the place of its original; the bend points of the connectors move along. */
  offset?: Vec2
  /** The one layer every copy stands on. Absent: each keeps its layer where the diagram has it. */
  layerId?: ID
  /** The layer of a copy whose own layer the diagram does not have. */
  fallbackLayerId: ID
  /** The phase in hand, which a copy comes in with; null: a copy keeps what its original says of phases. */
  inHand: ID | null
  /** Makes the id of a new shape ('n'), connector ('e') or loop ('h'), and the word of a new group ('u'). */
  id: (prefix: 'n' | 'e' | 'u' | 'h') => ID
  /** Makes the id of a new Sankey. Absent: the first of sk1, sk2 … that the diagram has free and that no shape of the document bears. */
  sankeyId?: () => ID
}

/**
 * How far copies are moved so that the middle of `bounds`, the room their originals take together, lands on
 * `point`. Where the drawing snaps to its grid the shift is snapped, not the shapes: they stay on the grid
 * exactly as far as their originals were.
 */
export function shiftOnto(bounds: Rect2, point: Vec2, settings: Pick<DocSettings, 'snapToGrid' | 'gridSize'>): Vec2 {
  const centre = rectCenter(bounds)
  const dx = point.x - centre.x
  const dz = point.z - centre.z
  return settings.snapToGrid ? { x: snap(dx, settings.gridSize), z: snap(dz, settings.gridSize) } : { x: dx, z: dz }
}

/**
 * The storeys a stack of layers lacks for copies that keep their storeys. The anchor layer of the copies lands
 * on the layer at index `active` of a stack whose top layer is at index `top`; the copies reach from `lowest`
 * storeys under the anchor (0 or less) to `highest` above it. Each lacking storey is said by its distance from
 * the anchor, the nearest to the stack first.
 */
export function storeysLacking(active: number, top: number, lowest: number, highest: number): { above: number[]; below: number[] } {
  const above: number[] = []
  for (let offset = top - active + 1; offset <= highest; offset++) above.push(offset)
  const below: number[] = []
  for (let offset = -active - 1; offset >= lowest; offset--) below.push(offset)
  return { above, below }
}

const tableOf = <Item extends { id: ID }>(items: readonly Item[]): Record<ID, Item> => Object.fromEntries(items.map((item) => [item.id, item]))

/** Of what a Sankey says by the ids of shapes, what it says of these (`asId`: under which id each is said); nothing where none is left. */
function ofThese<T>(said: Record<ID, T> | undefined, asId: (shape: ID) => ID | undefined): Record<ID, T> | undefined {
  const own = Object.entries(said ?? {}).flatMap(([shape, value]): Array<[ID, T]> => {
    const id = asId(shape)
    return id === undefined ? [] : [[id, value]]
  })
  return own.length > 0 ? Object.fromEntries(own) : undefined
}

/**
 * The records to copy with shapes of a diagram (`Fragment.sankeyRecords`): one for each Sankey of the diagram
 * that a copied connector is a band of. Where not every bar of a Sankey is copied, the frame is the room round
 * the copied bars, and what the record says by the ids of bars it says of the copied bars alone.
 */
export function sankeysCopied(content: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>, nodes: readonly NodeItem[], edges: readonly EdgeItem[]): Record<ID, Sankey> | undefined {
  const read = readSankeys(content)
  const copied = new Map<ID, Set<ID>>()
  for (const { id } of edges) {
    const edge = Object.hasOwn(content.edges, id) ? content.edges[id] : undefined
    if (!edge || !read.isBand(edge)) continue
    copied.set(edge.sankey, (copied.get(edge.sankey) ?? new Set<ID>()).add(edge.source.nodeId).add(edge.target.nodeId))
  }
  if (copied.size === 0) return undefined
  const frameOf = framesNamed({ nodes: tableOf(nodes), edges: tableOf(edges) })
  const records = [...copied].map(([id, bars]): [ID, Sankey] => {
    const { columns, hand, ...record } = structuredClone(read.sankeyOf(id)!)
    const whole = read.barsOf(id).length === bars.size
    const ofCopied = { columns: ofThese(columns, (bar) => (bars.has(bar) ? bar : undefined)), hand: ofThese(hand, (bar) => (bars.has(bar) ? bar : undefined)) }
    return [id, { ...record, ...(!whole && frameOf(id)), ...(ofCopied.columns && { columns: ofCopied.columns }), ...(ofCopied.hand && { hand: ofCopied.hand }) }]
  })
  return Object.fromEntries(records)
}

/**
 * The loops to copy with shapes of a diagram (`Fragment.homeLoops`): those whose home and end are both among
 * the shapes, in the order of the diagram, the very loops. Nothing where there is none.
 */
export function homeLoopsCopied(content: Pick<DiagramContent, 'nodes' | 'loops'>, nodes: readonly NodeItem[]): Record<ID, HomeLoop> | undefined {
  const among = new Set(nodes.map((node) => node.id))
  const loops = homeLoopsOf(content).filter((loop) => among.has(loop.home) && among.has(loop.end))
  return loops.length > 0 ? tableOf(loops) : undefined
}

/** A corner of a frame moved as the copies are, held to the furthest that a corner stands. */
const cornerMoved = (at: number, by: number): number => Math.max(-SANKEY_LIMITS.at, Math.min(SANKEY_LIMITS.at, at + by))

/**
 * The copied connectors as they are laid, and the Sankeys that the bands among them are bands of. Each record
 * that a copied connector names is made anew under an id of its own (`CopyPlace.sankeyId`), its
 * frame moved as the copies are, and what it says by the ids of bars it says by the ids of their copies
 * (`copyOf`). Where the diagram or the whole document holds as many Sankeys as it keeps (`full` says which),
 * and for a Sankey of which the fragment brings no record, the copied bands are plain connectors. What comes
 * of it is then held to the rules as a diagram of a file is (`sankeysMadeTrue`, asked of the copies alone:
 * they share no shape with what stands): of too many bands of one Sankey the first are bands, and a band goes
 * back only where it closes a ring among the copies.
 */
function bandsOfCopies(doc: ArchDocument, into: DiagramContent, fragment: Fragment, copies: readonly NodeItem[], edges: readonly EdgeItem[], copyOf: ReadonlyMap<ID, ID>, { offset = { x: 0, z: 0 }, sankeyId }: Pick<CopyPlace, 'offset' | 'sankeyId'>): { edges: readonly EdgeItem[]; sankeys: readonly Sankey[] } & Pick<CopiesLaid, 'full' | 'sankeysLeft' | 'bandsPast'> {
  const named = new Set(edges.map((edge) => edge.sankey))
  named.delete(undefined)
  if (named.size === 0) return { edges, sankeys: [] }
  const wanted = Object.entries(fragment.sankeyRecords ?? {}).filter(([id]) => named.has(id))
  const room = { diagram: SANKEY_LIMITS.sankeys - sankeysHeld(into), document: SANKEY_LIMITS.sankeysOfDocument - sankeysInAll(doc) }
  const full = wanted.length > room.diagram ? 'diagram' : wanted.length > room.document ? 'document' : undefined
  let held = sankeysCarried(into)
  let own: Pick<DiagramContent, 'sankeys'> = {}
  const idOf = new Map<ID, ID>()
  let borne: ReadonlySet<ID> | undefined
  const freeId = (): ID => freeSankeyId(held, (id) => (borne ??= shapeIdsInAll(doc)).has(id))
  for (const [id, { columns, hand, ...record }] of wanted.slice(0, Math.max(0, Math.min(room.diagram, room.document)))) {
    const anew = { ...record, at: { x: cornerMoved(record.at.x, offset.x), z: cornerMoved(record.at.z, offset.z) }, columns: ofThese(columns, (bar) => copyOf.get(bar)), hand: ofThese(hand, (bar) => copyOf.get(bar)) }
    // The id is free, so a record that is not made breaks a bound.
    const made = createSankey(held, { ...anew, id: (sankeyId ?? freeId)() })
    if (!made) continue
    held = withSankey(held, made)
    own = withSankey(own, made)
    idOf.set(id, made.id)
  }
  const said = edges.map((edge) => {
    if (edge.sankey === undefined) return edge
    const sankey = idOf.get(edge.sankey)
    return sankey === undefined ? asPlainConnector(edge) : { ...edge, sankey }
  })
  const made = sankeysMadeTrue({ nodes: tableOf(copies), edges: tableOf(said), ...own }, 0)
  const bandsPast = [...idOf.values()].reduce((past, sankey) => past + Math.max(0, said.filter((edge) => edge.sankey === sankey).length - SANKEY_LIMITS.bands), 0)
  return { edges: said.map((edge) => made.edges[edge.id]), sankeys: sankeysOf(made), ...(full && { full, sankeysLeft: wanted.length - idOf.size }), ...(bandsPast > 0 && { bandsPast }) }
}

/** How many loops more the document keeps, over every diagram of it. */
function homeLoopRoom(doc: ArchDocument): number {
  return Math.max(0, LIMITS.loopsInAll - homeLoopsInAll(doc))
}

/**
 * Diagrams that come into `doc` inside pasted shapes, each with as many of its loops as the document still has
 * room for. They take the room in the order handed, each keeps the first of its loops, and `homeLoopsPast`
 * counts the loops that stay out: a diagram keeps its shapes and connectors whatever becomes of its loops.
 * Nothing handed is changed, and a diagram that keeps every loop is handed back as it came.
 */
export function carriedInLoopRoom<D extends Pick<DiagramContent, 'nodes' | 'loops'>>(doc: ArchDocument, diagrams: readonly D[]): { diagrams: D[]; homeLoopsPast: number } {
  let room = homeLoopRoom(doc)
  let homeLoopsPast = 0
  const held = diagrams.map((diagram) => {
    const loops = homeLoopsOf(diagram)
    const past = loops.slice(room)
    room -= loops.length - past.length
    if (past.length === 0) return diagram
    homeLoopsPast += past.length
    const kept = { ...diagram }
    dropHomeLoops(kept, past.map((loop) => loop.id))
    return kept
  })
  return { diagrams: held, homeLoopsPast }
}

/**
 * Lays the loops that came with a fragment between the copies of their shapes (`copyOf`), by the one rule of
 * loops that travel (./homeLoopTravel.ts), with the fragment as the diagram that gives: each under a new id,
 * after the loops that stand in `into`, in the order it had. The first that find room in the diagram and in the
 * document are laid, and the answer counts the rest.
 */
export function loopsOfCopies(doc: ArchDocument, into: DiagramContent, fragment: Pick<Fragment, 'nodes' | 'homeLoops'>, copyOf: ReadonlyMap<ID, ID>, id: CopyPlace['id']): Pick<CopiesLaid, 'homeLoopIds' | 'homeLoopsPast'> {
  if (!fragment.homeLoops) return {}
  // A copy of the record: the carry takes its loops out of what gives, and the originals keep theirs.
  const giving = { nodes: tableOf(fragment.nodes), loops: JSON.parse(JSON.stringify(fragment.homeLoops)) as Record<ID, HomeLoop> }
  if (Object.keys(giving.loops).length === 0) return {}
  const travel = homeLoopsTravel(giving, into, copyOf, () => id('h'), { room: homeLoopRoom(doc) })
  carryHomeLoops(giving, into, copyOf, travel)
  return { ...(travel.go.length > 0 && { homeLoopIds: travel.go.map((loop) => loop.id) }), ...(travel.full.length > 0 && { homeLoopsPast: travel.full.length }) }
}

/**
 * Lays copies of a fragment's shapes into `into`, a diagram of `doc`, in place, each under a new id, and copies
 * of its connectors between them: a connector whose two ends are not both in the fragment is left out. The
 * explanations that arrive with the fragment are kept in the same step. Copies that come together out of one
 * group are a group of their own, and no copy is in the group of its original (`groupCopies`). Copied bars
 * with the bands between them are a Sankey of their own, or Sankeys (`bandsOfCopies`). The pictures of copied
 * sticky notes share the one allowance of the drawing with those that stand (./drawingPictureRoom.ts): one that
 * finds no room is gone in its copy, and the answer counts them. A loop of the fragment is laid between the
 * copies of its two shapes (`loopsOfCopies`).
 */
export function layCopies(doc: ArchDocument, into: DiagramContent, fragment: Fragment, place: CopyPlace): CopiesLaid {
  const nodeIds: ID[] = []
  // Asked once, and only of a fragment that brings pictures: the room is counted over every diagram.
  const room = fragment.nodes.some((node) => node.pictures) ? { characters: pictureRoomLeft(doc) } : undefined
  let picturesPast = 0
  // With the items that show them: an explanation that nothing shows does not outlive a step.
  if (fragment.explanations) keepExplanations(doc, Object.values(fragment.explanations))
  const map = new Map<ID, ID>()
  const copies: NodeItem[] = []
  for (const source of fragment.nodes) {
    const copy: NodeItem = JSON.parse(JSON.stringify(source))
    if (place.offset) {
      copy.position = placeMoved(copy.position, place.offset, WORLD)
      // Beside its original in every phase: the places that it says of later phases go the same distance.
      if (copy.later) copy.later = placesMoved(copy.later, place.offset, WORLD)
    }
    copyShape(doc, copy, place.inHand)
    if (room && copy.pictures && readsAsMarkdown(copy)) picturesPast += takeRoom(copy.pictures, room)
    copy.id = place.id('n')
    if (place.layerId) copy.layerId = place.layerId
    else if (!into.layers.some((l) => l.id === copy.layerId)) copy.layerId = place.fallbackLayerId
    map.set(source.id, copy.id)
    into.nodes[copy.id] = copy
    copies.push(copy)
    nodeIds.push(copy.id)
  }
  groupCopies(fragment.nodes, copies, () => place.id('u'))
  const connectors: EdgeItem[] = []
  for (const source of fragment.edges) {
    const a = map.get(source.source.nodeId)
    const b = map.get(source.target.nodeId)
    if (!a || !b) continue
    const copy: EdgeItem = JSON.parse(JSON.stringify(source))
    copyMarks(doc, copy, place.inHand)
    copy.id = place.id('e')
    copy.source.nodeId = a
    copy.target.nodeId = b
    const { offset } = place
    if (copy.waypoints && offset) copy.waypoints = copy.waypoints.map((p) => ({ x: p.x + offset.x, z: p.z + offset.z }))
    connectors.push(copy)
  }
  const { edges, sankeys, ...plain } = bandsOfCopies(doc, into, fragment, copies, connectors, map, place)
  for (const edge of edges) into.edges[edge.id] = edge
  if (sankeys.length > 0) Object.assign(into, sankeys.reduce(withSankey, sankeysCarried(into)))
  const loops = loopsOfCopies(doc, into, fragment, map, place.id)
  return { nodeIds, edgeIds: edges.map((edge) => edge.id), sankeyIds: sankeys.map((sankey) => sankey.id), ...plain, ...(picturesPast > 0 && { picturesPast }), ...loops }
}
