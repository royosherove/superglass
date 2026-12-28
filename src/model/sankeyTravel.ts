import { asPlainConnector, createSankey, framesNamed, freeSankeyId, laySankeys, readSankeys, SANKEY_LIMITS, sankeysCarried, sankeysHeld, sankeysMadeTrue, withSankey } from './sankey'
import type { DiagramContent, EdgeItem, ID, NodeItem, Sankey, Vec2 } from './types'
import { count } from './validate'

/**
 * A Sankey travels with its bands: where shapes of one diagram go into another (a wrap, an Unwrap, a move into
 * the diagram inside a shape), the bands that go stay bands of a Sankey that looks as theirs did. The one rule of
 * it, in two halves: `sankeysTravel` reads the records before anything moves, `carrySankeys` lays them once the
 * shapes and the connectors stand where they go.
 *
 * A Sankey of which some bands go and some stay is one in each diagram: the one that stays keeps its record and
 * its place, the one that goes has the same unit, style and colours. Where the two come together again they are
 * one Sankey again. Both diagrams are then held to the rules by which a file is read (`sankeysMadeTrue`), so that
 * what a person sees is what the file gives back.
 */

export const tableOf = <Item extends { id: ID }>(items: readonly Item[]): Record<ID, Item> => Object.fromEntries(items.map((item) => [item.id, item]))

/** Of what a Sankey says by the ids of shapes, what it says of these (`asId`: under which id each is said); nothing where none is left. */
export function ofThese<T>(said: Record<ID, T> | undefined, asId: (shape: ID) => ID | undefined): Record<ID, T> | undefined {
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
    const { columns, hand, ...record } = JSON.parse(JSON.stringify(read.sankeyOf(id))) as Sankey
    const whole = read.barsOf(id).length === bars.size
    const ofCopied = { columns: ofThese(columns, (bar) => (bars.has(bar) ? bar : undefined)), hand: ofThese(hand, (bar) => (bars.has(bar) ? bar : undefined)) }
    return [id, { ...record, ...(!whole && frameOf(id)), ...(ofCopied.columns && { columns: ofCopied.columns }), ...(ofCopied.hand && { hand: ofCopied.hand }) }]
  })
  return Object.fromEntries(records)
}

/** A corner of a frame moved as the copies are, held to the furthest that a corner stands. */
export const cornerMoved = (at: number, by: number): number => Math.max(-SANKEY_LIMITS.at, Math.min(SANKEY_LIMITS.at, at + by))

/**
 * How often shapes that go from one diagram into another have the shapes and the connectors of those two read for
 * their Sankeys, at the most: what a batch of operations is told for it. The same number for one Sankey and for as
 * many as a diagram keeps.
 */
export const READINGS_OF_A_MOVE = 3

type Holds = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

/** Under which id each shape and each connector that goes stands where it goes. */
export interface WentUnder {
  shapes: ReadonlyMap<ID, ID>
  edges: ReadonlyMap<ID, ID>
}

/** The records of the Sankeys of `giving` that these connectors are bands of, as they go with them (`sankeysCopied`): read before anything moves. */
export function sankeysTravel(giving: Holds, { shapes, edges }: WentUnder): Record<ID, Sankey> {
  if (sankeysHeld(giving) === 0) return {}
  const among = <T>(held: Record<ID, T>, ids: ReadonlyMap<ID, ID>): T[] => [...ids.keys()].flatMap((id) => (Object.hasOwn(held, id) ? [held[id]] : []))
  return sankeysCopied(giving, among(giving.nodes, shapes), among(giving.edges, edges)) ?? {}
}

/** By the id of the Sankey that they name, the shapes that the connectors of a diagram join, of those connectors that `counts` takes. */
function barsNamed({ edges }: Holds, counts: (edge: ID) => boolean): Map<ID, Set<ID>> {
  const named = new Map<ID, Set<ID>>()
  for (const { id, sankey, source, target } of Object.values(edges)) {
    if (sankey === undefined || !counts(id)) continue
    named.set(sankey, (named.get(sankey) ?? new Set<ID>()).add(source.nodeId).add(target.nodeId))
  }
  return named
}

/** What a move of shapes into another diagram did to the Sankeys beside what was asked: whoever moves them says it (`sankeysLeftSentence`). */
export interface SankeysLeft {
  /** Bands that are plain connectors now. */
  plain: number
  /** The Sankeys that came to a diagram that has another one of their id: the id that each had, and the one that it has there. */
  beside: Array<{ was: ID; is: ID }>
  /** The columns and the places by hand that went, each at a shape that is no bar of its Sankey any more. */
  settings: number
}

/** How many columns and places by hand the Sankeys of a diagram say. */
const settingsOf = ({ sankeys }: Holds): number =>
  Object.values(sankeys ?? {}).reduce((sum, { columns, hand }) => sum + Object.keys(columns ?? {}).length + Object.keys(hand ?? {}).length, 0)

/** Holds a diagram to the rules of a file, in place. Answers how many bands became plain connectors. */
function heldTrue(content: Holds): number {
  if (sankeysHeld(content) === 0) return 0
  const { edges, sankeys, repairs } = sankeysMadeTrue(content, 0)
  if (repairs.length === 0) return 0
  let plain = 0
  for (const id of Object.keys(edges)) {
    if (edges[id] === content.edges[id]) continue
    if (content.edges[id].sankey !== undefined && edges[id].sankey === undefined) plain++
    content.edges[id] = edges[id]
  }
  laySankeys(content, sankeys)
  return plain
}

/**
 * Lays the records that travel in `taking`, in place, once the shapes and the connectors stand there: each under
 * its own id, or under a free one where another Sankey has that id there. Where the Sankey of that id joins a bar
 * of the one that comes, the two are one: they were parted by a wrap. Two whose bars do not touch stay two, since
 * nothing tells a parted Sankey from another one that happens to have its id: that is answered. The frame moves
 * as the shapes did (`move`). Where the diagram has no room for a Sankey more, its bands are plain connectors. Then both
 * diagrams are held to the rules. Answers what became of the Sankeys beside that.
 */
export function carrySankeys(giving: Holds, taking: Holds, records: Readonly<Record<ID, Sankey>>, went: WentUnder, move: Vec2 = { x: 0, z: 0 }): SankeysLeft {
  const said = settingsOf(giving) + settingsOf(taking)
  const beside: SankeysLeft['beside'] = []
  let plain = heldTrue(giving)
  const came = new Set(went.edges.values())
  const under = new Map<ID, ID>()
  const coming = barsNamed(taking, (edge) => came.has(edge))
  const standing = barsNamed(taking, (edge) => !came.has(edge))
  for (const [id, record] of Object.entries(records)) {
    const columns = ofThese(record.columns, (bar) => went.shapes.get(bar))
    const hand = ofThese(record.hand, (bar) => went.shapes.get(bar))
    const { sankeys: keeps = {} } = taking
    const there = Object.hasOwn(keeps, id) ? keeps[id] : undefined
    if (there) {
      if ([...(coming.get(id) ?? [])].some((bar) => standing.get(id)?.has(bar))) {
        const one = { ...there, ...((columns || there.columns) && { columns: { ...columns, ...there.columns } }), ...((hand || there.hand) && { hand: { ...hand, ...there.hand } }) }
        Object.assign(taking, sankeysCarried(withSankey(taking, one)))
        under.set(id, id)
        continue
      }
    }
    const { columns: _columns, hand: _hand, ...look } = record
    const made = createSankey(taking, { ...look, id: there ? freeSankeyId(taking) : id, at: { x: cornerMoved(record.at.x, move.x), z: cornerMoved(record.at.z, move.z) }, ...(columns && { columns }), ...(hand && { hand }) })
    if (!made) continue
    Object.assign(taking, sankeysCarried(withSankey(taking, made)))
    under.set(id, made.id)
    if (made.id !== id) beside.push({ was: id, is: made.id })
  }
  for (const id of came) {
    const edge: EdgeItem | undefined = Object.hasOwn(taking.edges, id) ? taking.edges[id] : undefined
    if (edge?.sankey === undefined) continue
    const sankey = under.get(edge.sankey)
    if (sankey === undefined) plain++
    if (sankey !== edge.sankey) taking.edges[id] = sankey === undefined ? asPlainConnector(edge) : { ...edge, sankey }
  }
  plain += heldTrue(taking)
  return { plain, beside, settings: said - settingsOf(giving) - settingsOf(taking) }
}

/** What is said of bands that are plain connectors now. */
const plainBandsSentence = (plain: number): string =>
  `${count(plain)} ${plain === 1 ? 'band of a Sankey is a plain connector' : 'bands of a Sankey are plain connectors'} now: a shape is a bar of one Sankey, and a diagram keeps ${count(SANKEY_LIMITS.sankeys)} at the most.`

/** The most Sankeys that an answer names one by one. */
const NAMED = 12

/**
 * What the answer of an operation or a message of the app says of the Sankeys after a move of shapes into another
 * diagram: empty where nothing is to be said. An answer names them by their ids (`byId`), which no person reads.
 */
export function sankeysLeftSentence({ plain, beside, settings }: SankeysLeft, byId = false): string {
  const says = plain > 0 ? [plainBandsSentence(plain)] : []
  if (byId && beside.length > 0) {
    const named = beside.slice(0, NAMED).map(({ was, is }) => `${is} here, beside ${was}`)
    const more = beside.length - named.length
    says.push(`${beside.length === 1 ? 'The Sankey that came with them is' : 'Sankeys that came with them are'} ${named.join(', ')}${more > 0 ? ` and ${count(more)} more` : ''}: no two of them are one Sankey.`)
  } else if (beside.length > 0) says.push(beside.length === 1 ? 'The Sankey that came with them is one of its own here.' : `${count(beside.length)} Sankeys that came with them are Sankeys of their own here.`)
  if (settings > 0) says.push(`${count(settings)} ${settings === 1 ? 'column or place by hand of a bar is' : 'columns or places by hand of bars are'} gone: a shape that is no bar of the Sankey any more keeps none.`)
  return says.join(' ')
}
