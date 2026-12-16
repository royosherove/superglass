import { trailOf, subDiagramsOf } from '../../model/diagrams'
import { outcomeTone, resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, DiagramContent, EdgeRef, ID, LinkId, LinkRole, NodeItem, NodeRef, StationId } from '../../model/types'
import { insideLeftOut } from '../engine/bound'
import { saysNo } from '../engine/problems'
import { inReadingOrder } from '../engine/readingOrder'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { isStore } from '../lenses/rules'
import { TOO_LARGE_TO_RUN } from '../words/tooLarge'
import type { Finding, Way } from './types'

/**
 * "A store", what reads it and what writes it are the lenses' (docs/design/ai-factory-spec.md, 2.7), under the
 * names this module has always had for them: a store is a shape of the family Context that takes part, or an
 * agent's session, a secret or a checkpoint; a connector into it writes when it carries a memory write, a trace
 * or a file, and reads otherwise; a hand-off or a relation out of it reads it too. So the legend's "Never read",
 * the rule A6 and whoever asks here name the same shapes.
 */
export { isStore, readsOf, writesOf } from '../lenses/rules'

/**
 * The one reading of a drawing that the advice and the Build view stand on (docs/design/ai-factory-build.md,
 * 3.6 and 7.1): the words the rules use, as small functions over a `FactoryGraph`. Pure: no React, no three.js,
 * no store, no clock.
 *
 * `g` is always the graph of the whole document (`readFactory(doc)`). A graph is read as it was made: these
 * functions keep an index of it, so it must not be changed afterwards.
 */

/* ------------------------------------------------------------------- the index */

interface Index {
  /** The place of each station in the graph: the order the shapes were drawn in, diagram by diagram. */
  order: Map<StationId, number>
  /** The stations of each diagram, by the station it is inside ('' for the main one). */
  byParent: Map<StationId, Station[]>
  /** The first station of each shape, by `placeKey`. */
  byNode: Map<string, Station>
  /** The first link of each connector, by `placeKey`. */
  byEdge: Map<string, Link>
  into: Map<StationId, Link[]>
  out: Map<StationId, Link[]>
}

const indexes = new WeakMap<FactoryGraph, Index>()
const NO_LINKS: readonly Link[] = Object.freeze([])
const NO_STATIONS: readonly Station[] = Object.freeze([])

/** A shape or a connector of one diagram. No id holds the separator. */
function placeKey(diagram: ID | null | undefined, id: ID): string {
  return `${diagram ?? ''}\u0000${id}`
}

function indexOf(g: FactoryGraph): Index {
  const known = indexes.get(g)
  if (known) return known
  const index: Index = { order: new Map(), byParent: new Map(), byNode: new Map(), byEdge: new Map(), into: new Map(), out: new Map() }
  for (const station of g.stations.values()) {
    index.order.set(station.id, index.order.size)
    const scope = station.parent ?? ''
    const here = index.byParent.get(scope)
    if (here) here.push(station)
    else index.byParent.set(scope, [station])
    const key = placeKey(station.diagram, station.nodeId)
    if (!index.byNode.has(key)) index.byNode.set(key, station)
  }
  for (const link of g.links.values()) {
    const key = placeKey(link.diagram, link.edgeId)
    if (!index.byEdge.has(key)) index.byEdge.set(key, link)
    const into = index.into.get(link.to)
    if (into) into.push(link)
    else index.into.set(link.to, [link])
    const out = index.out.get(link.from)
    if (out) out.push(link)
    else index.out.set(link.from, [link])
  }
  indexes.set(g, index)
  return index
}

/**
 * The connectors that leave a shape as a run reads them: its own, in the order they were drawn, then the ones of
 * the diagram outside that say they come out of it (`Station.outer`): its hand-offs, its calls, what it uses.
 * The shape's own list itself where no connector says so.
 */
function leaving(g: FactoryGraph, id: StationId): readonly Link[] {
  const own = indexOf(g).out.get(id) ?? NO_LINKS
  const outer = g.stations.get(id)?.outer
  if (!outer) return own
  const more = [...outer.flows, ...outer.calls, ...outer.uses].map((linkId) => g.links.get(linkId)).filter((link): link is Link => link !== undefined)
  return more.length > 0 ? [...own, ...more] : own
}

function flowsOut(g: FactoryGraph, id: StationId): Link[] {
  return leaving(g, id).filter((link) => link.role === 'flow')
}

function flowsInto(g: FactoryGraph, id: StationId): Link[] {
  return (indexOf(g).into.get(id) ?? NO_LINKS).filter((link) => link.role === 'flow')
}

function own<T>(record: Record<string, T> | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined
}

/* ------------------------------------------------------------ finding one's way */

/**
 * The diagram on the stage as the engine names it: '' for the main one, else the shapes that were opened,
 * joined by '/'. The pure twin of the runtime's `stageScope()`.
 */
export function scopeOf(doc: ArchDocument): StationId {
  return trailOf(doc)
    .map((frame) => frame.viaNodeId)
    .join('/')
}

/** Every shape of one diagram, those that take no part included, in the order they were drawn. */
export function inScope(g: FactoryGraph, scope: StationId): Station[] {
  return [...(indexOf(g).byParent.get(scope) ?? NO_STATIONS)]
}

/** True for a shape that takes part in a run. */
export function takesPart(s: Station): boolean {
  return s.role !== 'none'
}

/**
 * The content of a diagram, right whichever diagram is open. `diagram` absent or null: the main one, whose
 * content is in `doc.trail` while a diagram inside a shape is open.
 */
export function diagramOf(doc: ArchDocument, diagram?: ID | null): DiagramContent | undefined {
  const trail = trailOf(doc)
  const open = doc.openDiagramId ?? null
  if (diagram === undefined || diagram === null) {
    if (trail.length === 0) return doc
    return trail.find((frame) => frame.diagramId === null) ?? (open === null ? doc : undefined)
  }
  // The open diagram's live content is the document's own; its entry in `diagrams` is out of date meanwhile.
  if (open === diagram) return doc
  return trail.find((frame) => frame.diagramId === diagram) ?? own(subDiagramsOf(doc) as Record<ID, DiagramContent>, diagram)
}

/** The shape a reference names, right whichever diagram is open. */
export function nodeOf(doc: ArchDocument, ref: NodeRef): NodeItem | undefined {
  return own(diagramOf(doc, ref.diagram)?.nodes, ref.node)
}

/** The station of a shape: the first copy when several shapes share one inner diagram. */
export function stationOf(g: FactoryGraph, ref: NodeRef): Station | undefined {
  return indexOf(g).byNode.get(placeKey(ref.diagram, ref.node))
}

/** The link of a connector: the first copy when several shapes share one inner diagram. */
export function linkOf(g: FactoryGraph, ref: EdgeRef): Link | undefined {
  return indexOf(g).byEdge.get(placeKey(ref.diagram, ref.edge))
}

/** The connectors that arrive at a shape, of one role when given, in the order they were drawn. */
export function linksInto(g: FactoryGraph, s: Station, role?: LinkRole): Link[] {
  const all = indexOf(g).into.get(s.id) ?? NO_LINKS
  return role === undefined ? [...all] : all.filter((link) => link.role === role)
}

/** The connectors that leave a shape, of one role when given, in the order they were drawn. */
export function linksOut(g: FactoryGraph, s: Station, role?: LinkRole): Link[] {
  const all = leaving(g, s.id)
  return role === undefined ? [...all] : all.filter((link) => link.role === role)
}

/**
 * Shapes in the order findings are listed in (11.11): as their diagram is read, which is the engine's to say
 * (`inReadingOrder`). The order is worked out over every shape of the diagram, so a few shapes come out in the
 * order the whole diagram gives. Stations of several diagrams: diagram by diagram, in the order given. A station
 * whose shape is gone: last.
 */
export function readingOrder(doc: ArchDocument, stations: readonly Station[]): Station[] {
  const ranks = new Map<ID | null, Map<ID, number>>()
  const rankOf = (s: Station): number => {
    let rank = ranks.get(s.diagram)
    if (!rank) {
      rank = readingRank(diagramOf(doc, s.diagram))
      ranks.set(s.diagram, rank)
    }
    return rank.get(s.nodeId) ?? Infinity
  }
  const diagrams: Array<ID | null> = []
  for (const s of stations) if (!diagrams.includes(s.diagram)) diagrams.push(s.diagram)
  return stations
    .map((station, place) => ({ station, place, diagram: diagrams.indexOf(station.diagram), rank: rankOf(station) }))
    .sort((a, b) => a.diagram - b.diagram || (a.rank === b.rank ? 0 : a.rank < b.rank ? -1 : 1) || a.place - b.place)
    .map((entry) => entry.station)
}

/** The place of every shape of a diagram in reading order (the engine's `inReadingOrder`). */
function readingRank(content: DiagramContent | undefined): Map<ID, number> {
  const rank = new Map<ID, number>()
  if (!content) return rank
  for (const node of inReadingOrder(content)) rank.set(node.id, rank.size)
  return rank
}

/* ------------------------------------------------------------ the words of 7.1 */

const REVIEW_CONCEPTS: ReadonlySet<string> = new Set(['evaluator', 'holdout-scenarios', 'code-review'])
const RELEASE_CONCEPTS: ReadonlySet<string> = new Set(['production', 'release', 'deploy', 'octopus-deploy', 'cd-pipeline', 'merge-queue'])
const MEMORY_CONCEPTS: ReadonlySet<string> = new Set(['long-term-memory', 'short-term-memory', 'memory-index'])
/** The whole word, whatever its case; a letter or a digit on either side makes it another word. */
const RELEASE_WORD = /(?<![\p{L}\p{N}_])(?:production|release|deploy|merge)(?![\p{L}\p{N}_])/iu

/**
 * A check: a shape with an outcome that is bad or a warning. It can say no.
 * Read as: a shape that does work (only such a shape ends a visit with one of its own outcomes) and gives
 * that outcome a share above none. For a shape with a diagram inside these are its own outcomes, the short
 * version of what the inside does.
 */
export function isCheck(s: Station): boolean {
  if (s.role !== 'work') return false
  for (const [name, share] of Object.entries(s.outcomes)) {
    if (share > 0 && saysNo(name)) return true
  }
  return false
}

/** A review: a check worked by a person or an agent, or a shape of concept evaluator, holdout-scenarios or code-review that takes part. */
export function isReview(s: Station): boolean {
  if (isCheck(s) && (s.by === 'person' || s.by === 'agent')) return true
  return takesPart(s) && s.concept !== undefined && REVIEW_CONCEPTS.has(s.concept)
}

/** A person answers what is called here: a person, or a waiting place whose hand-offs lead to one. */
function personAnswers(t: Station, g: FactoryGraph): boolean {
  if (t.role !== 'work' && t.role !== 'wait') return false
  if (t.by === 'person') return true
  if (t.role !== 'wait') return false
  const seen = new Set<StationId>([t.id])
  const walk: Station[] = [t]
  while (walk.length > 0) {
    const at = walk.pop() as Station
    for (const link of flowsOut(g, at.id)) {
      const next = g.stations.get(link.to)
      if (!next || seen.has(next.id)) continue
      seen.add(next.id)
      if (next.by === 'person' && (next.role === 'work' || next.role === 'wait')) return true
      // Work waits its way through one waiting place after another until somebody takes it.
      if (next.role === 'wait') walk.push(next)
    }
  }
  return false
}

function asks(s: Station, g: FactoryGraph, depth: number, trail: Set<StationId>): boolean {
  const called: Station[] = []
  for (const link of indexOf(g).out.get(s.id) ?? NO_LINKS) {
    if (link.role !== 'call') continue
    const to = g.stations.get(link.to)
    if (!to) continue
    if (personAnswers(to, g)) return true
    called.push(to)
  }
  trail.add(s.id)
  try {
    if (depth > 1) {
      for (const to of called) if (!trail.has(to.id) && asks(to, g, depth - 1, trail)) return true
    }
    // The calls of a shape with a diagram inside are the calls made inside it.
    if (s.inner) {
      for (const inside of indexOf(g).byParent.get(s.id) ?? NO_STATIONS) {
        if (!trail.has(inside.id) && asks(inside, g, depth, trail)) return true
      }
    }
  } finally {
    trail.delete(s.id)
  }
  return false
}

/**
 * Asks a person: makes a call that a person answers: straight to a person, into a waiting place people serve,
 * or to a shape that itself asks a person (three calls deep at most). A shape with a diagram inside asks a
 * person when a shape inside it does.
 */
export function asksPerson(s: Station, g: FactoryGraph): boolean {
  return asks(s, g, 3, new Set())
}

/**
 * A release point: a shape of concept production, release, deploy, octopus-deploy, cd-pipeline or merge-queue; or a basic
 * shape (one made from no concept) whose name has the whole word production, release, deploy or merge.
 */
export function isReleasePoint(s: Station): boolean {
  if (s.concept !== undefined) return RELEASE_CONCEPTS.has(s.concept)
  return RELEASE_WORD.test(s.label)
}

/** A memory: a store (2.7) of concept long-term-memory, short-term-memory or memory-index. */
export function isMemory(s: Station): boolean {
  return s.concept !== undefined && MEMORY_CONCEPTS.has(s.concept) && isStore(s)
}

const stood = new WeakMap<FactoryGraph, Set<StationId>>()

/** Every shape work stands at in a run: what the starts lead to along hand-offs, the ways into inner diagrams included. */
export function whereWorkStands(g: FactoryGraph): Set<StationId> {
  const known = stood.get(g)
  if (known) return known
  const reached = new Set<StationId>()
  const walk: StationId[] = [...g.entries]
  while (walk.length > 0) {
    const id = walk.pop() as StationId
    if (reached.has(id)) continue
    reached.add(id)
    const station = g.stations.get(id)
    if (!station) continue
    for (const link of flowsOut(g, id)) walk.push(link.to)
    if (station.inner) walk.push(...station.inner.entries)
  }
  stood.set(g, reached)
  return reached
}

/**
 * The ends of a diagram (the main one when no scope is given): the shapes work ends at, which a hand-off
 * reaches, no hand-off leaves and work can get to (what the starts lead to along hand-offs), in the order they
 * were drawn. A shape at the end of a chain that nothing leads to is not an end: no work ends there.
 */
export function endsOf(g: FactoryGraph, scope: StationId = ''): Station[] {
  const index = indexOf(g)
  const stands = whereWorkStands(g)
  return (index.byParent.get(scope) ?? NO_STATIONS).filter((s) => stands.has(s.id) && flowsInto(g, s.id).length > 0 && flowsOut(g, s.id).length === 0)
}

/**
 * True for a hand-off out of a shape that only mends beside the line: not the way the work came. Such a shape
 * starts no work and every hand-off into it asks for a bad outcome (a CI fixer takes what failed), and the
 * shape this hand-off leads to is handed work by another shape as well. The hand-off is then the mended work
 * coming back (it leads to a shape the mender's own work came from), or what the mender could not mend going
 * on to somebody else (it asks for a bad outcome itself: what a CI fixer gave up on goes to a person).
 */
function mendsBeside(g: FactoryGraph, link: Link, s: Station, back: Station): boolean {
  if (s.role === 'source') return false
  const into = flowsInto(g, s.id)
  if (into.length === 0 || !into.every((one) => one.on !== '' && outcomeTone(one.on) === 'bad')) return false
  // The only shape that hands work there is where the work comes from, whatever it asks to be handed itself.
  if (!flowsInto(g, back.id).some((one) => one.from !== s.id)) return false
  if (link.on !== '' && outcomeTone(link.on) === 'bad') return true
  return shortestWay(g, back, s) !== null
}

/**
 * The upstream agent: the nearest shape worked by an agent, walking hand-offs backwards from a shape, breadth
 * first; the one drawn first when two are as near. Never the shape itself. The walk is the way the work came:
 * it does not go back into a shape that only mends what went wrong and hands it back, or hands on what it could
 * not mend (`mendsBeside`), so a CI fixer beside the line is not taken for whoever did the work.
 */
export function upstreamAgent(s: Station, g: FactoryGraph): Station | null {
  const order = indexOf(g).order
  const seen = new Set<StationId>([s.id])
  let level: Station[] = [s]
  while (level.length > 0) {
    const next: Station[] = []
    for (const at of level) {
      for (const link of flowsInto(g, at.id)) {
        const from = g.stations.get(link.from)
        if (!from || seen.has(from.id)) continue
        if (mendsBeside(g, link, from, at)) continue
        seen.add(from.id)
        next.push(from)
      }
    }
    let found: Station | null = null
    for (const candidate of next) {
      if (candidate.by !== 'agent') continue
      if (found === null || (order.get(candidate.id) ?? Infinity) < (order.get(found.id) ?? Infinity)) found = candidate
    }
    if (found) return found
    level = next
  }
  return null
}

/**
 * The nearest of `among` to a shape: by distance on its layer, then on the layers next to it, then on those
 * further off; the one drawn first when two are as near. Only shapes of the same diagram can be near.
 */
export function nearest(doc: ArchDocument, from: Station, among: readonly Station[]): Station | null {
  const content = diagramOf(doc, from.diagram)
  const home = own(content?.nodes, from.nodeId)
  if (!content || !home) return null
  const layerAt = new Map<ID, number>()
  content.layers.forEach((layer, place) => layerAt.set(layer.id, place))
  const homeLayer = layerAt.get(home.layerId)
  let drawn: Map<ID, number> | null = null
  const drawnAt = (id: ID): number => {
    if (!drawn) {
      drawn = new Map()
      for (const key of Object.keys(content.nodes)) drawn.set(key, drawn.size)
    }
    return drawn.get(id) ?? Infinity
  }
  let best: { station: Station; layers: number; distance: number } | null = null
  for (const station of among) {
    if (station.diagram !== from.diagram || station.nodeId === from.nodeId) continue
    const node = own(content.nodes, station.nodeId)
    if (!node) continue
    const layer = layerAt.get(node.layerId)
    const layers = homeLayer === undefined || layer === undefined ? Infinity : Math.abs(layer - homeLayer)
    const distance = Math.hypot(node.position.x - home.position.x, node.position.z - home.position.z)
    if (best !== null) {
      if (layers > best.layers) continue
      if (layers === best.layers) {
        if (distance > best.distance + 1e-6) continue
        if (Math.abs(distance - best.distance) <= 1e-6 && drawnAt(station.nodeId) >= drawnAt(best.station.nodeId)) continue
      }
    }
    best = { station, layers, distance }
  }
  return best ? best.station : null
}

/**
 * The entries of a shape with a diagram inside that work from outside can come in at, in their order. Work
 * appears at the first entry that makes its kind, else at the first entry (core 3.6, I1): so the first one,
 * and every later one that makes a kind no entry before it makes. An entry that makes what an earlier one
 * makes is never chosen, and work is never of no kind.
 */
function waysIn(g: FactoryGraph, door: Station | undefined): Station[] {
  const ways: Station[] = []
  const made = new Set<string>()
  for (const id of door?.inner?.entries ?? []) {
    const entry = g.stations.get(id)
    if (!entry) continue
    if (ways.length === 0 || (entry.makes !== '' && !made.has(entry.makes))) ways.push(entry)
    made.add(entry.makes)
  }
  return ways
}

/**
 * Where work starts in a diagram (the main one when no scope is given), in the order of `g.entries`. A shape
 * that starts work and has no hand-off out is left out (a Product person joined by a relation only is not a
 * start); when that leaves none, `g.entries` as it is. For an inner diagram: the entries of the shape it was
 * opened from, in their order, without one that work from outside can never come in at (two triggers inside
 * that make the same kind: every piece of work comes in at the first); and where the connectors that arrive at
 * that shape say which shape inside they go in at, those shapes, with the entries only when one says nothing or
 * work starts at that shape.
 */
export function startsOf(g: FactoryGraph, scope: StationId = ''): Station[] {
  if (scope !== '') {
    const door = g.stations.get(scope)
    // Work that arrives along a hand-off or a call that says where it goes in goes in there, not at an entry: the
    // shapes those connectors name, each once; and the entries only where one arrives with nothing said. Where none
    // says a shape inside: the entries, as before.
    const said: Station[] = []
    // Work also comes to the shape with nothing said where it starts there (a trigger, or the shape that stands in
    // as the start), and where the shape is itself inside another and work goes in at it: as an entry of that
    // diagram, or as the shape a connector of the diagram outside names (a way is one level deep).
    const outer = door && door.parent !== null ? g.stations.get(door.parent) : undefined
    let plain =
      door !== undefined &&
      (door.role === 'source' || g.entries.includes(door.id) || (outer !== undefined && (outer.inner?.entries.includes(door.id) === true || linksInto(g, outer).some((link) => link.toInside === door.id))))
    for (const link of door ? linksInto(g, door) : []) {
      if (link.role !== 'flow' && link.role !== 'call') continue
      const inside = link.toInside === undefined ? undefined : g.stations.get(link.toInside)
      if (!inside) plain = true
      else if (!said.includes(inside)) said.push(inside)
    }
    if (said.length === 0) return waysIn(g, door)
    const entries = plain ? waysIn(g, door) : []
    return [...entries, ...said.filter((station) => !entries.includes(station))]
  }
  const entries: Station[] = []
  for (const id of g.entries) {
    const station = g.stations.get(id)
    if (station) entries.push(station)
  }
  const leading = entries.filter((s) => flowsOut(g, s.id).length > 0)
  return leading.length > 0 ? leading : entries
}

/* ------------------------------------------------------------------------ ways */

/** The way that was walked to a station, from the start the search began at. */
function wayTo(g: FactoryGraph, came: ReadonlyMap<StationId, Link | null>, end: Station): Way {
  const stations: Station[] = [end]
  const links: Link[] = []
  let at = end
  for (;;) {
    const link = came.get(at.id)
    const before = link ? g.stations.get(link.from) : undefined
    if (!link || !before) break
    links.push(link)
    stations.push(before)
    at = before
  }
  return { stations: stations.reverse(), links: links.reverse() }
}

/** The shortest way along hand-offs from one shape to another: the shape alone when both are the same. Null when there is none. */
export function shortestWay(g: FactoryGraph, from: Station, to: Station): Way | null {
  return wayAvoiding(g, [from], to, () => false)
}

/**
 * The shortest way along hand-offs from any of `from` to `to` that passes no shape, its two ends apart, for
 * which `avoid` is true. Null when every way passes one, or when there is no way at all. Of two ways as short,
 * the one from the start named first, along the connectors drawn first. `without`: hand-offs the way may not
 * take (what is left once those lead somewhere else).
 */
export function wayAvoiding(g: FactoryGraph, from: readonly Station[], to: Station, avoid: (s: Station) => boolean, without?: ReadonlySet<LinkId>): Way | null {
  const came = new Map<StationId, Link | null>()
  const judged = new Map<StationId, boolean>()
  const walk: Station[] = []
  for (const start of from) {
    if (came.has(start.id)) continue
    came.set(start.id, null)
    walk.push(start)
  }
  for (let i = 0; i < walk.length; i++) {
    const at = walk[i]
    if (at.id === to.id) return wayTo(g, came, at)
    for (const link of flowsOut(g, at.id)) {
      if (came.has(link.to) || without?.has(link.id)) continue
      const next = g.stations.get(link.to)
      if (!next) continue
      if (next.id !== to.id) {
        let avoided = judged.get(next.id)
        if (avoided === undefined) {
          avoided = avoid(next)
          judged.set(next.id, avoided)
        }
        if (avoided) continue
      }
      came.set(next.id, link)
      walk.push(next)
    }
  }
  return null
}

/**
 * The shortest loop of hand-offs through a shape, starting at it. The last link leads back to the shape, which
 * is named once: a loop has as many links as stations. Null when no hand-off brings work back to it.
 */
export function loopOf(s: Station, g: FactoryGraph): Way | null {
  const came = new Map<StationId, Link | null>([[s.id, null]])
  const walk: Station[] = [s]
  for (let i = 0; i < walk.length; i++) {
    const at = walk[i]
    for (const link of flowsOut(g, at.id)) {
      if (link.to === s.id) {
        const way = wayTo(g, came, at)
        way.links.push(link)
        return way
      }
      if (came.has(link.to)) continue
      const next = g.stations.get(link.to)
      if (!next) continue
      came.set(next.id, link)
      walk.push(next)
    }
  }
  return null
}

/**
 * The outcomes of a tone a shape can end with that no hand-off out of it asks for, in the order the shape
 * lists them. What it can end with: its own outcomes that have a share, when it does work and has no diagram
 * inside (a shape with a diagram inside ends as its inside did, which the drawing does not say); for 'bad' also
 * `gaveUp` when it has a number of laps.
 */
export function lostOutcomes(s: Station, g: FactoryGraph, tone: 'bad' | 'warn'): string[] {
  const can: string[] = []
  if (s.role === 'work' && !s.inner) {
    for (const [name, share] of Object.entries(s.outcomes)) if (share > 0 && outcomeTone(name) === tone) can.push(name)
  }
  if (tone === 'bad' && takesPart(s) && s.laps > 0 && !can.includes('gaveUp')) can.push('gaveUp')
  if (can.length === 0) return can
  const asked = new Set<string>()
  for (const link of flowsOut(g, s.id)) if (link.on !== '') asked.add(link.on)
  return can.filter((name) => !asked.has(name))
}

/* ------------------------------------------------------------------- sentences */

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * "A", "A and B", "A, B and C": never an article, never an inflection. What every sentence of Build names
 * shapes with. A name is said on one line, whatever line breaks it has.
 */
export function listNames(names: readonly string[]): string {
  const said = names.map(oneLine)
  if (said.length <= 1) return said[0] ?? ''
  return `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function said(s: Station): string {
  return oneLine(s.label) || 'a shape with no name'
}

/** Up to four shapes are named; more are counted, as a row of the list does ("6 shapes"). */
function namedOrCounted(stations: readonly Station[]): string {
  return stations.length > 4 ? `${stations.length} shapes` : listNames(stations.map(said))
}

interface Counts {
  shapes: number
  flow: number
  call: number
  uses: number
  link: number
}

/** "40 shapes that take part, 39 hand-offs and 7 relations": kinds of connector with a count of none left out. */
function countWords(counts: Counts): string {
  const parts = [count(counts.shapes, 'shape that takes part', 'shapes that take part')]
  if (counts.flow > 0) parts.push(count(counts.flow, 'hand-off', 'hand-offs'))
  if (counts.call > 0) parts.push(count(counts.call, 'call', 'calls'))
  if (counts.uses > 0) parts.push(count(counts.uses, 'use', 'uses'))
  if (counts.link > 0) parts.push(count(counts.link, 'relation', 'relations'))
  return listNames(parts)
}

function countGraph(g: FactoryGraph, scope: StationId): Counts {
  const index = indexOf(g)
  const counts: Counts = { shapes: 0, flow: 0, call: 0, uses: 0, link: 0 }
  for (const station of index.byParent.get(scope) ?? NO_STATIONS) {
    if (takesPart(station)) counts.shapes += 1
    for (const link of index.out.get(station.id) ?? NO_LINKS) counts[link.role] += 1
  }
  return counts
}

/** The same count for a diagram the graph does not hold (work cannot get into it), read from the drawing. */
function countContent(content: DiagramContent): Counts {
  const counts: Counts = { shapes: 0, flow: 0, call: 0, uses: 0, link: 0 }
  const part = new Map<ID, boolean>()
  for (const node of Object.values(content.nodes)) {
    const takes = resolveNodeFactory(content, node).role !== 'none'
    part.set(node.id, takes)
    if (takes) counts.shapes += 1
  }
  for (const edge of Object.values(content.edges)) {
    const from = part.get(edge.source.nodeId)
    const to = part.get(edge.target.nodeId)
    if (from === undefined || to === undefined) continue
    // Nothing travels to or from a shape that takes no part, whatever the connector says.
    counts[from && to ? resolveEdgeFactory(content, edge).role : 'link'] += 1
  }
  return counts
}

/**
 * The one or two sentences of 3.6 that read the diagram on the stage: "This drawing runs as 40 shapes that
 * take part, 39 hand-offs and 7 relations. Work starts at Chat message, Webhook and Schedule, and ends at
 * Production." Starts and ends are both named in reading order (11.11), whatever order the engine has its
 * entries in; more than four of either are counted ("Work starts at 21 shapes"). With a diagram inside a shape
 * on the stage they read that diagram: "Inside CI pipeline: 6 shapes that take part and 5 hand-offs. Work
 * from outside comes in at Lint.", naming the ways in that work can take (`startsOf`), in reading order too.
 *
 * Never empty. Other sentences: "No shape takes part in a run yet." (alone, also for an empty diagram);
 * "Nothing starts work yet." (also while a shape only stands in as the start, which the list says as a thing
 * to fix: `nothingStarts`); "Work starts at Chat message." (when no hand-off ends anywhere); inside a shape,
 * "No work comes in from outside." and "Inside Sandbox: no shape takes part in a run yet." Of a drawing that is
 * too large to run nothing is said of how it runs: the one line says that it is, and inside a shape it stands
 * where the line of the work from outside would.
 */
export function drawingLines(doc: ArchDocument, g: FactoryGraph): string[] {
  const tooLarge = insideLeftOut(g) !== undefined
  const trail = trailOf(doc)
  if (!doc.openDiagramId || trail.length === 0) {
    if (tooLarge) return [TOO_LARGE_TO_RUN]
    const counts = countGraph(g, '')
    if (counts.shapes === 0) return ['No shape takes part in a run yet.']
    const lines = [`This drawing runs as ${countWords(counts)}.`]
    const starts = readingOrder(doc, startsOf(g))
    if (starts.length === 0 || nothingStarts(doc, g)) {
      lines.push('Nothing starts work yet.')
      return lines
    }
    const ends = readingOrder(doc, endsOf(g))
    const from = namedOrCounted(starts)
    // The comma keeps the "and" of a list of starts apart from the "and" of the sentence.
    const comma = starts.length > 1 && starts.length <= 4 ? ',' : ''
    if (ends.length === 0) lines.push(`Work starts at ${from}.`)
    else lines.push(`Work starts at ${from}${comma} and ends at ${namedOrCounted(ends)}.`)
    return lines
  }

  const scope = scopeOf(doc)
  const door = g.stations.get(scope)
  const frame = trail[trail.length - 1]
  const name = door ? said(door) : oneLine(own(frame.nodes, frame.viaNodeId)?.label ?? '') || 'this shape'
  const inGraph = (indexOf(g).byParent.get(scope) ?? NO_STATIONS).length > 0
  const counts = inGraph ? countGraph(g, scope) : countContent(doc)
  if (counts.shapes === 0) return [`Inside ${name}: no shape takes part in a run yet.`]
  const lines = [`Inside ${name}: ${countWords(counts)}.`]
  const starts = inGraph ? readingOrder(doc, startsOf(g, scope)) : []
  lines.push(tooLarge ? TOO_LARGE_TO_RUN : starts.length > 0 ? `Work from outside comes in at ${namedOrCounted(starts)}.` : 'No work comes in from outside.')
  return lines
}

/**
 * True while nothing starts work in the main diagram as far as anybody has said: no shape starts any, or one
 * only stands in as the start (the engine's `noSource`), which the list says as a thing to fix. Once a person
 * has said that the shape is meant to be the start ("Make … the start", "That is intended": the fact
 * `intended.noSource` on it), it is one: the list leaves the row out, and the lines that read the drawing and
 * an empty list name it ("Work starts at Coding agent and ends at Reviewer.").
 */
export function nothingStarts(doc: ArchDocument, g: FactoryGraph): boolean {
  if (g.entries.length === 0) return true
  for (const problem of g.problems) {
    if (problem.code === 'noSource') return !('node' in problem.at) || !isIntended(doc, problem.at, 'noSource')
  }
  return false
}

/**
 * The id of a finding: its code and what it is at, "releaseWithoutReview:n42". With the diagram's id and a '/'
 * before the shape's or the connector's when it is in an inner diagram ("badEndsHere:g7/n3"); a scenario's id,
 * and a step's after a '/', for a scenario ("stepCannotHappen:s2/t5").
 */
export function findingId(code: string, at: Finding['at']): string {
  if ('scenario' in at) return `${code}:${at.scenario}${at.step === undefined ? '' : `/${at.step}`}`
  const id: LinkId | ID = 'node' in at ? at.node : at.edge
  return `${code}:${at.diagram ? `${at.diagram}/` : ''}${id}`
}

/**
 * What was marked as intended is one fact a code: the name of the fact that marks a rule as intended at a
 * shape, 'intended.' and the code. Its value is 'yes'.
 */
export function intendedFact(code: string): string {
  return `intended.${code}`
}

/**
 * True when that rule was marked as intended at that shape: the shape has the fact `intendedFact(code)`, 'yes'.
 * A start point a person set on the shape that stands in as the start (src/startEnd) says the same of `noSource`.
 */
export function isIntended(doc: ArchDocument, ref: NodeRef, code: string): boolean {
  const node = nodeOf(doc, ref)
  return own(node?.factory?.facts, intendedFact(code)) === 'yes' || (code === 'noSource' && node?.startPoint === true)
}
