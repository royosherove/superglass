import { nameInMarksWhole } from '../../api/labelSaid'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, StationId } from '../../model/types'
import { onlyAnswer } from '../engine/graph'
import { outOf, saysNo } from '../engine/problems'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { LEVELS, nameOf, refOf, sentence, TITLES } from './rules'
import type { Sighting } from './rules'
import type { BuildCode } from './types'

/**
 * The ideas about ways in and out of a diagram inside a shape (`EdgeEnd.inside`, "doors"):
 * where saying on a connector which shape inside it goes in at or comes out of would change what a run does.
 * Each is an idea (`hint`): the drawing runs as it is, and the sentence says what it does.
 */

const linksOf = (g: FactoryGraph, ids: readonly string[]): Link[] => ids.map((id) => g.links.get(id)).filter((link): link is Link => link !== undefined)

function seen(code: BuildCode, door: Station, say: string, links: readonly Link[], idAt: string): Sighting {
  const at = refOf(door)
  return { level: LEVELS[code], code, at, say: sentence(say), id: '', title: TITLES[code], all: [at], involves: { nodes: [door.nodeId], edges: links.map((link) => link.edgeId) }, intendedAt: at, idAt }
}

/**
 * "Starts inside, holds nothing": a scenario starts its work at a shape inside a shape, so the outer shape is not
 * visited (I14): what it uses is not held for that work and its calls are not made, unless the connector says
 * which shape inside it comes out of. Once for each such shape and scenario.
 */
export function startsInsideHoldsNothing(doc: ArchDocument, g: FactoryGraph): Sighting[] {
  const out: Sighting[] = []
  for (const scenario of scenariosOf(doc)) {
    const told = new Set<StationId>()
    for (const start of scenario.starts ?? []) {
      const at = start.at
      if (!at || at.diagram === undefined || at.diagram === null) continue
      let inside: Station | undefined
      for (const station of g.stations.values()) {
        if (station.nodeId !== at.node || station.diagram !== at.diagram || station.parent === null) continue
        inside = station
        break
      }
      const door = inside && inside.parent !== null ? g.stations.get(inside.parent) : undefined
      if (!door || door.role === 'none' || told.has(door.id)) continue
      told.add(door.id)
      const uses = linksOf(g, door.uses).filter((link) => link.fromInside === undefined)
      const calls = linksOf(g, door.calls).filter((link) => link.fromInside === undefined)
      const links = [...uses, ...calls]
      if (links.length === 0) continue
      const name = nameOf(door)
      const lenders: string[] = []
      for (const link of uses) {
        const lender = nameOf(g.stations.get(link.toInside ?? link.to))
        if (!lenders.includes(lender)) lenders.push(lender)
      }
      const holds = uses.length > 0 ? `holds no ${lenders.join(' or ')} for it` : ''
      const makes = calls.length > 0 ? (uses.length > 0 ? 'makes none of its calls' : 'makes none of its calls for it') : ''
      const where = links.length === 1 ? 'say on that connector which shape inside it comes out of' : 'say on those connectors which shape inside they come out of'
      out.push(seen('startsInsideHoldsNothing', door, `${nameInMarksWhole(scenario.name)} starts its work inside ${name}, so ${name} ${[holds, makes].filter((part) => part !== '').join(' and ')}: ${where}.`, links, `startsInsideHoldsNothing:${door.id}:${scenario.id}`))
    }
  }
  return out
}

/**
 * The shapes inside a shape that could take the work first, as the graph chooses the way in when no shape inside
 * starts work: every shape that takes part, does not only answer a call or lend a unit, and that no hand-off
 * brings work to going forward (a hand-off for a bad outcome or a warning is a way back, not an arrival).
 */
export function couldTakeFirst(g: FactoryGraph, door: Station): Station[] {
  const inside: Station[] = []
  for (const station of g.stations.values()) if (station.parent === door.id && station.role !== 'none') inside.push(station)
  const into = new Map<StationId, Link[]>()
  const asked = new Set<StationId>()
  for (const station of inside) {
    for (const link of linksOf(g, station.flows)) {
      const there = into.get(link.to)
      if (there) there.push(link)
      else into.set(link.to, [link])
    }
    for (const link of linksOf(g, [...station.calls, ...station.uses])) asked.add(link.to)
  }
  const answers = onlyAnswer(asked, into, g.stations, g.links)
  return inside.filter((station) => {
    if (answers.has(station.id)) return false
    for (const link of into.get(station.id) ?? []) if (link.from !== station.id && !answers.has(link.from) && !saysNo(link.on)) return false
    return true
  })
}

/**
 * How many parts the nearest split inside sends out, when one of them reaches this shape before the parts are
 * joined again: walking back along the hand-offs of the shape's own diagram, a shape that sends to all down two
 * or more ways is the split, and a shape that waits for every part is where the walk stops. 0: none.
 */
function partsBefore(g: FactoryGraph, shape: Station): number {
  const into = new Map<StationId, Link[]>()
  for (const station of g.stations.values()) {
    if (station.parent !== shape.parent) continue
    for (const link of linksOf(g, station.flows)) {
      const there = into.get(link.to)
      if (there) there.push(link)
      else into.set(link.to, [link])
    }
  }
  const walked = new Set<StationId>([shape.id])
  const walk: StationId[] = [shape.id]
  while (walk.length > 0) {
    const id = walk.pop() as StationId
    for (const link of into.get(id) ?? []) {
      const from = g.stations.get(link.from)
      if (!from || walked.has(from.id)) continue
      walked.add(from.id)
      const ways = outOf(g.links, from, 'flows').length
      if (from.sends === 'all' && ways > 1) return ways
      // Past a shape that waits for every part the work is whole again.
      if (!from.joins) walk.push(from.id)
    }
  }
  return 0
}

/**
 * "Leaves as one part": a hand-off of the diagram outside comes out of a shape that a split inside reaches before
 * its parts are joined. That shape works on one part: what leaves along the connector leaves alone, and the other
 * parts go on inside. Said at the outer shape, once for each shape inside it is true of.
 */
export function leavesAsOnePart(_doc: ArchDocument, g: FactoryGraph): Sighting[] {
  const out: Sighting[] = []
  for (const shape of g.stations.values()) {
    if (!shape.outer || shape.outer.flows.length === 0 || shape.parent === null || shape.joins) continue
    const door = g.stations.get(shape.parent)
    if (!door) continue
    const parts = partsBefore(g, shape)
    if (parts < 2) continue
    out.push(seen('leavesAsOnePart', door, `${nameOf(shape)} works on one of ${parts} parts: what leaves here leaves alone, and the other parts go on.`, linksOf(g, shape.outer.flows), `leavesAsOnePart:${shape.id}`))
  }
  return out
}

/**
 * "Way in not said": work comes to a shape with a diagram inside along a hand-off or a call that says no way in,
 * no shape inside starts work, and the app chose where the work goes in among two or more shapes. One row for a
 * diagram, at the first shape that opens it. Not said where a shape inside starts work: there the kind of the
 * work decides, which is a rule and not a guess.
 */
export function wayInNotSaid(_doc: ArchDocument, g: FactoryGraph): Sighting[] {
  const out: Sighting[] = []
  const arriving = new Map<StationId, Link[]>()
  for (const link of g.links.values()) {
    if ((link.role !== 'flow' && link.role !== 'call') || link.toInside !== undefined) continue
    const there = arriving.get(link.to)
    if (there) there.push(link)
    else arriving.set(link.to, [link])
  }
  const told = new Set<string>()
  for (const door of g.stations.values()) {
    if (!door.inner || door.inner.entries.length !== 1 || door.role === 'wait') continue
    const entry = g.stations.get(door.inner.entries[0])
    if (!entry || entry.role === 'source') continue
    const arrives = arriving.get(door.id)
    if (!arrives) continue
    const diagram = entry.diagram ?? ''
    if (told.has(diagram)) continue
    const among = couldTakeFirst(g, door).length
    if (among < 2) continue
    told.add(diagram)
    const name = nameOf(door)
    out.push(
      seen(
        'wayInNotSaid',
        door,
        `Work that comes to ${name} goes in at ${nameOf(entry)}, which the app chose among ${among} shapes inside it: say on the connector where it goes in, and it stays so.`,
        arrives,
        `wayInNotSaid:${diagram}`,
      ),
    )
  }
  return out
}
