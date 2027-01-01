import type { Rect2 } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { MOST_IDS_SHOWN, show } from './fields'
import { zoneFinder } from './layoutShapes'

/**
 * A zone holds the shapes whose centre is inside it, so a zone that grows for one shape takes in whatever stands
 * where it grows to. What a batch took into a zone so is kept here until the batch ends: no operation put it there.
 */

/** The shapes that no operation put in the zone they came to stand in, a diagram at a time, each with those zones. */
export type GrownOver = Map<DiagramContent, Map<ID, Set<ID>>>

/** A zone that grew, and its frame before and after. */
export interface ZoneGrown {
  zone: NodeItem
  from: Rect2
  to: Rect2
}

const holds = (frame: Rect2, at: Vec2): boolean => at.x >= frame.minX && at.x <= frame.maxX && at.z >= frame.minZ && at.z <= frame.maxZ

const areaOf = (node: NodeItem): number => node.size.width * node.size.depth

function note(kept: GrownOver, content: DiagramContent, shape: ID, zone: ID): void {
  const shapes = kept.get(content) ?? new Map<ID, Set<ID>>()
  kept.set(content, shapes)
  shapes.set(shape, (shapes.get(shape) ?? new Set<ID>()).add(zone))
}

/** Notes what these zones grew over. `expected` says which shapes the operation itself put, moved or named. */
export function noteGrownOver(kept: GrownOver, content: DiagramContent, grown: readonly ZoneGrown[], expected: (id: ID) => boolean): void {
  const nodes = Object.values(content.nodes)
  for (const { zone, from, to } of grown) {
    for (const node of nodes) {
      if (node === zone || node.layerId !== zone.layerId || !holds(to, node.position) || holds(from, node.position)) continue
      // A zone stands only in a larger one.
      if ((node.kind === 'zone' && areaOf(node) >= areaOf(zone)) || expected(node.id)) continue
      note(kept, content, node.id, zone.id)
    }
  }
}

/** Whether a zone grew over a shape that no operation put in it. */
export const isStranger = (kept: GrownOver, content: DiagramContent, shape: ID, zone: ID): boolean => kept.get(content)?.get(shape)?.has(zone) ?? false

/** An operation said where these shapes stand: wherever that is, it is meant. */
export function putByHand(kept: GrownOver, content: DiagramContent, shapes: readonly NodeItem[]): void {
  const noted = kept.get(content)
  if (noted) for (const { id } of shapes) noted.delete(id)
}

/** The shapes of a diagram that stand in no zone. */
export function standInNone(content: DiagramContent): NodeItem[] {
  const zoneOf = zoneFinder(content)
  return Object.values(content.nodes).filter((node) => !zoneOf(node))
}

/**
 * After a layout: lets go of each shape that stands outside the zones that grew over it, and notes which of the
 * shapes that stood in no zone stand in one now.
 */
export function noteLaidOut(kept: GrownOver, content: DiagramContent, stoodInNone: readonly NodeItem[]): void {
  const zoneOf = zoneFinder(content)
  const noted = kept.get(content)
  for (const [id, zones] of noted ?? []) {
    const zone = content.nodes[id] && zoneOf(content.nodes[id])
    if (!zone || !zones.has(zone.id)) noted?.delete(id)
  }
  for (const { id } of stoodInNone) {
    const zone = zoneOf(content.nodes[id])
    if (zone) note(kept, content, id, zone.id)
  }
}

/** The shapes of a diagram that stand in a zone that no operation put them in, each with its zone, in the order of the drawing. */
function strangersIn(content: DiagramContent, noted: ReadonlyMap<ID, ReadonlySet<ID>>): Array<{ shape: NodeItem; zone: NodeItem }> {
  if (noted.size === 0) return []
  const zoneOf = zoneFinder(content)
  return Object.values(content.nodes).flatMap((shape) => {
    const zones = noted.get(shape.id)
    const zone = zones && zoneOf(shape)
    return zone && zones.has(zone.id) ? [{ shape, zone }] : []
  })
}

/** The shapes that no operation put in one of these zones, and that stand there. */
export const strangersOf = (kept: GrownOver, content: DiagramContent, zones: ReadonlySet<ID>): NodeItem[] =>
  strangersIn(content, kept.get(content) ?? new Map()).flatMap(({ shape, zone }) => (zones.has(zone.id) ? [shape] : []))

/**
 * What a batch says at its end of the shapes of one diagram that stand in a zone that no operation put them in:
 * one sentence with their names by zone, and the operation that takes them out. Null where there are none.
 * @param diagram the sub-diagram, for the operation; null for the main one
 */
export function strangersSaid(kept: GrownOver, content: DiagramContent, diagram: ID | null, name: (node: NodeItem) => string): string | null {
  const strangers = strangersIn(content, kept.get(content) ?? new Map())
  if (strangers.length === 0) return null
  const named = strangers.slice(0, MOST_IDS_SHOWN)
  const more = strangers.length - named.length
  const byZone = new Map<NodeItem, NodeItem[]>()
  for (const { shape, zone } of named) byZone.set(zone, [...(byZone.get(zone) ?? []), shape])
  const one = strangers.length === 1
  const stand = [...byZone].map(([zone, shapes], at) => `${shapes.map(name).join(', ')} ${at > 0 ? '' : one ? 'now stands ' : 'now stand '}in the zone ${name(zone)}`).join('; ')
  const which = one ? `"shape": ${show(named[0].shape.id)}` : `"shapes": [${named.map(({ shape }) => show(shape.id)).join(', ')}]`
  const takeOut = `{ "op": "updateShape", ${diagram === null ? '' : `"diagram": ${show(diagram)}, `}${which}, "in": null }`
  const rest = more > 0 ? ` The outline says where the other ${more} ${more === 1 ? 'stands' : 'stand'}.` : ''
  return `${stand}${more > 0 ? `; and ${more} more in a zone` : ''}. No operation put ${one ? 'it' : 'them'} there. To take ${one ? 'it' : more > 0 ? 'the ones named' : 'them'} out: ${takeOut}.${rest}`
}
