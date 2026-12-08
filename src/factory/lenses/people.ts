import { asksPerson } from '../advice/read'
import type { StationId } from '../../model/types'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { linksInto, linksOut, takesPart } from './rules'

/**
 * The rules of the lens "People" (docs/design/ai-factory-spec.md, 2.7): who is a person, where people are asked
 * (inboxes, conversations, gates), along which connectors they are asked, and who asks them. Who asks by a call a
 * person answers is advice's `asksPerson`, which this file reads. Pure. `graph` is always the graph of the whole
 * document.
 */

/** How many waiting places are looked through for the person behind them. */
const HOPS = 3
/** How many calls deep a shape is followed to the person it asks: as advice's `asksPerson`. */
const CALLS_DEEP = 3

/** The kinds of work that ask a person something: an approval request, a question. */
export const ASK_KINDS: ReadonlySet<string> = new Set(['approval', 'question'])

/** A shape worked by a person. */
export function isPerson(s: Station): boolean {
  return takesPart(s) && s.by === 'person'
}

const served = new WeakMap<FactoryGraph, Map<StationId, Station | null>>()

/**
 * The person a waiting place keeps work for: the first shape worked by a person its hand-offs lead to, through
 * other waiting places. Null for a shape that is no waiting place, and for one whose hand-offs reach nobody.
 */
export function servedBy(place: Station, graph: FactoryGraph): Station | null {
  let known = served.get(graph)
  if (!known) served.set(graph, (known = new Map()))
  const cached = known.get(place.id)
  if (cached !== undefined) return cached
  let found: Station | null = null
  let places: Station[] = place.role === 'wait' ? [place] : []
  const seen = new Set<StationId>([place.id])
  for (let hops = 0; hops < HOPS && found === null && places.length > 0; hops++) {
    const next: Station[] = []
    for (const at of places) {
      for (const link of linksOut(graph, at.id)) {
        if (link.role !== 'flow' || seen.has(link.to)) continue
        const to = graph.stations.get(link.to)
        if (!to) continue
        seen.add(to.id)
        if (to.by === 'person' && to.role === 'work') found ??= to
        else if (to.role === 'wait') next.push(to)
      }
    }
    places = next
  }
  known.set(place.id, found)
  return found
}

/** What a place where people are asked is: a waiting place a person serves, a channel people read, a gate a person answers. */
export type AskedAs = 'inbox' | 'channel' | 'gate'

/**
 * Where people are asked, and as what. An inbox: a waiting place whose hand-offs lead to a person. A channel:
 * any other shape of the family Channels (a conversation, an inbox nobody is drawn behind, an app people read).
 * A gate: a shape of the family Decisions, not worked by a person, whose call a person answers. Null for a
 * person, for a shape that takes no part, and for everything else.
 */
export function askedAt(s: Station, graph: FactoryGraph): AskedAs | null {
  if (!takesPart(s) || s.by === 'person') return null
  if (s.role === 'wait' && servedBy(s, graph) !== null) return 'inbox'
  if (s.family === 'Channels') return 'channel'
  if (s.family === 'Decisions' && asksPerson(s, graph)) return 'gate'
  return null
}

/**
 * The connectors along which what arrives at a place is an ask, which is what the lens counts there with a run:
 * every hand-off and every call into an inbox or a gate; into a channel, only a call that carries an approval
 * request or a question (a message is seen, not answered). A use and a relation carry nothing that travels.
 */
export function asksInto(place: Station, graph: FactoryGraph, as: AskedAs): Link[] {
  return linksInto(graph, place.id).filter((link) => (link.role === 'flow' || link.role === 'call') && (as !== 'channel' || (link.role === 'call' && ASK_KINDS.has(link.carries))))
}

/** True for a shape that sends an approval request or a question, by a call, into a place where people are asked. */
function asksAtPlace(s: Station, graph: FactoryGraph): boolean {
  for (const link of linksOut(graph, s.id)) {
    if (link.role !== 'call' || !ASK_KINDS.has(link.carries)) continue
    const to = graph.stations.get(link.to)
    if (to && to.id !== s.id && askedAt(to, graph) !== null) return true
  }
  return false
}

/**
 * Asks a person, and is neither a person nor a place where people are asked: an agent, a step, a tool that
 * raises the question. By a call a person answers (advice's `asksPerson`), or by a request or a question put
 * where people are asked, whether or not the drawing says who reads it there: what the lens counts as an ask at
 * that place, it says of the shape that asks it.
 */
export function asksThem(s: Station, graph: FactoryGraph): boolean {
  return takesPart(s) && s.by !== 'person' && askedAt(s, graph) === null && (asksPerson(s, graph) || asksAtPlace(s, graph))
}

/** A person answers what is called here: a person, or a waiting place a person serves. */
function personAnswers(t: Station, graph: FactoryGraph): boolean {
  if (t.role !== 'work' && t.role !== 'wait') return false
  return t.by === 'person' || servedBy(t, graph) !== null
}

/**
 * Asks a person on every visit: by calls that every visit makes (a share of 1), straight to a person, into a
 * waiting place a person serves, or to a shape that itself asks every time (three calls deep, as `asksPerson`).
 * A shape that asks by a call only some of its visits make, or somewhere in the diagram inside it, CAN ask a
 * person: `asksPerson` holds for it and this does not.
 */
export function asksEveryTime(s: Station, graph: FactoryGraph, depth: number = CALLS_DEEP): boolean {
  for (const link of linksOut(graph, s.id)) {
    if (link.role !== 'call' || link.share < 1) continue
    const to = graph.stations.get(link.to)
    if (!to || to.id === s.id) continue
    if (personAnswers(to, graph)) return true
    if (depth > 1 && asksEveryTime(to, graph, depth - 1)) return true
  }
  return false
}
