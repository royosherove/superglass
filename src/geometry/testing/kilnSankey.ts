import { createDocument } from '../../model/defaults'
import { withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../../model/types'
import { evenlyAt, hundredth, sankeyLaid } from '../sankeyLaid'
import { withBarsInHand, withSankeysSettled } from '../sankeySettle'
import { opened } from './sankeys'

/** Two small bars feed a long one that gives out far more than they bring: each small bar lies far from its place in the even stack of its column. */
export const KILN_ROWS: readonly Link[] = [
  ['Clay', 'Kiln', 9],
  ['Sand', 'Kiln', 7],
  ['Kiln', 'Tiles', 13],
  ['Kiln', 'Bricks', 12],
  ['Kiln', 'Pots', 10],
  ['Kiln', 'Pipes', 9],
  ['Kiln', 'Vases', 7],
  ['Kiln', 'Bowls', 5],
]

/** The kiln as it lies once it is opened. */
export const kiln = (): ArchDocument => opened(withSankeyOf(createDocument('Kiln'), KILN_ROWS))

const laid = (doc: ArchDocument) => sankeyLaid(doc, 'sk1')!

export const at = (doc: ArchDocument, id: ID): Vec2 => doc.nodes[id].position

/** What the record of the kiln says by hand. */
export const said = (doc: ArchDocument): Record<ID, SankeyHand> | undefined => doc.sankeys!.sk1.hand

/** Where the even stack of its column lays the middle of a bar across the flow, as the drawing says a place. */
export const evenly = (doc: ArchDocument, id: ID): number => hundredth(doc.sankeys!.sk1.at.z + evenlyAt(laid(doc).layout, id))

/** The bars that stand elsewhere than their Sankey lays them. */
export function notAsLaid(doc: ArchDocument): ID[] {
  const { sankey, layout } = laid(doc)
  return [...layout.bars].flatMap(([id, place]) => (hundredth(sankey.at.x + place.x) === at(doc, id).x && hundredth(sankey.at.z + place.z) === at(doc, id).z ? [] : [id]))
}

/** The drawing with one bar at a place, in tables of its own. */
export const putAt = <T extends ArchDocument>(doc: T, id: ID, position: Vec2): T => ({ ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position } } })

/** The drawing once a hand that took it at `start` let go of what it holds. */
export const letGo = <T extends ArchDocument>(start: ArchDocument, held: T): T => withSankeysSettled(start, held, true)

/** The drawing once a hand that took one bar has put it at a place and let go: one step under the hand, then the release. */
export const letGoAt = <T extends ArchDocument>(start: T, id: ID, position: Vec2): T => letGo(start, withBarsInHand(start, putAt(start, id, position)))

/** How far the small bar Sand is first placed from where it lies: between its column and the next, far across the flow. */
export const AWAY: Vec2 = { x: 30, z: 120 }

/** The kiln as it lay, and with Sand placed by hand away from where it lay. */
export function sandPlaced(): { start: ArchDocument; placed: ArchDocument } {
  const start = kiln()
  return { start, placed: letGoAt(start, 'Sand', { x: at(start, 'Sand').x + AWAY.x, z: at(start, 'Sand').z + AWAY.z }) }
}
