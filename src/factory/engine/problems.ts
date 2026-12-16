import { isBadOutcome, outcomeTone } from '../../model/factory'
import type { EdgeRef, ID, LinkId, NodeRef, StationId } from '../../model/types'
import type { FactoryGraph, FactoryProblem, Link, ProblemCode, Station } from './types'

/**
 * What would not run, in words (docs/design/ai-factory-core.md, section 3.2), and how much each thing matters
 * (docs/design/ai-factory-spec.md, 3.2 "Levels"). The engine keeps the codes and the levels; the advice module
 * (`src/factory/advice`, 8.5) gives each its one wording and its fixes. The sentences here are for a log and as
 * a fallback, in the words people see on screen: work, shape, connector, hand-off, call, outcome, lap.
 */

/**
 * What each problem is called in a list: the short names of the specification's 8.5 (the column "Title"), word
 * for word, so that the fallback says what advice says. `unreached` has three there, by what the shape is; this
 * is the one of a shape with a connector that carries work. The sentence that says what to do is made where the
 * problem is found.
 */
export const PROBLEM_TITLES: Record<ProblemCode, string> = {
  noSource: 'Nothing starts work',
  unreached: 'No way in',
  badEndsHere: 'No way on',
  outcomeNeverGiven: 'Never ends that way',
  loopWithoutLimit: 'Goes round for ever',
  joinWithoutSplit: 'Nothing to wait for',
  callIntoNothing: 'Calls nothing',
  usesWithoutUnits: 'Never short',
  stepCannotHappen: 'A step cannot happen',
  stepWithoutConnector: 'A step with no connector',
  innerWithoutEntry: 'No way inside',
  namesNothing: 'Names something that is gone',
  sourceGoesNowhere: 'Starts nothing',
  insideNamesNothing: 'Names no shape inside',
  tooMuchInside: 'Too much inside',
}

type Level = FactoryProblem['level']

/**
 * The one level of every code (3.2, "Levels"): an `error` is listed under "Will not run", a `warning` under
 * "Worth fixing", a `hint` under "Ideas". One code has a second level: `unreached` is a hint at a shape that no
 * connector that carries work touches (`NOT_CONNECTED`), which is "Not connected" on screen.
 */
export const PROBLEM_LEVELS: Readonly<Record<ProblemCode, Level>> = {
  callIntoNothing: 'error',
  innerWithoutEntry: 'error',
  stepWithoutConnector: 'error',
  tooMuchInside: 'error',
  noSource: 'warning',
  unreached: 'warning',
  badEndsHere: 'warning',
  outcomeNeverGiven: 'warning',
  loopWithoutLimit: 'warning',
  joinWithoutSplit: 'warning',
  usesWithoutUnits: 'warning',
  stepCannotHappen: 'warning',
  namesNothing: 'warning',
  insideNamesNothing: 'warning',
  sourceGoesNowhere: 'hint',
}

/** The level of `unreached` at a shape with no hand-off, call or use at either end. */
export const NOT_CONNECTED: Level = 'hint'

/** The most shapes one problem lights: a list that lights two hundred shapes says no more than one that lights them all. */
const INVOLVES_MOST = 200

/** The shape a station is, as a problem points at it. */
export function nodeRefOf(station: Pick<Station, 'nodeId' | 'diagram'>): NodeRef {
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

/** The connector a link is, as a problem points at it. */
export function edgeRefOf(link: Pick<Link, 'edgeId' | 'diagram'>): EdgeRef {
  return link.diagram === null ? { edge: link.edgeId } : { edge: link.edgeId, diagram: link.diagram }
}

/** How a shape is named in a sentence: its label, or "this shape" when it has none. */
export function nameOf(station: Pick<Station, 'label'> | undefined): string {
  return station && station.label ? station.label : 'this shape'
}

function atKey(at: FactoryProblem['at']): string {
  if ('node' in at) return `n:${at.diagram ?? ''}:${at.node}`
  if ('edge' in at) return `e:${at.diagram ?? ''}:${at.edge}`
  return `s:${at.scenario}:${at.step ?? ''}`
}

/** What a problem carries besides its sentence. */
export interface ProblemMore {
  /** Instead of the code's own level (`PROBLEM_LEVELS`): only `unreached` has a second one. */
  level?: Level
  /** What to light with it: ids of shapes and connectors in the diagram of `at`. */
  involves?: { nodes: ID[]; edges: ID[] }
  /** The outcome it is about. */
  outcome?: string
}

/**
 * A list of problems that takes each one once: several doorways into one diagram find the same things in it.
 * The level of a problem is its code's (`PROBLEM_LEVELS`) unless `more.level` says otherwise.
 */
export function problemList(): { add: (code: ProblemCode, at: FactoryProblem['at'], say: string, more?: ProblemMore) => void; all: FactoryProblem[] } {
  const all: FactoryProblem[] = []
  const seen = new Set<string>()
  return {
    all,
    add(code, at, say, more) {
      const key = `${code}|${atKey(at)}|${say}`
      if (seen.has(key)) return
      seen.add(key)
      const problem: FactoryProblem = { level: more?.level ?? PROBLEM_LEVELS[code], code, at, say }
      if (more?.involves) problem.involves = more.involves
      if (more?.outcome !== undefined) problem.outcome = more.outcome
      all.push(problem)
    },
  }
}

export interface GraphParts {
  stations: ReadonlyMap<StationId, Station>
  links: ReadonlyMap<LinkId, Link>
  entries: readonly StationId[]
  /** The shape that stands in as the start because the main diagram has no source of its own. */
  standIn: StationId | null
  /** The first shape of the main diagram that takes part, for a problem that is about the whole diagram. */
  first: StationId | null
  /** Shapes whose inner diagram has shapes that take part but no way in. */
  noWayIn: readonly StationId[]
  /** Calls that were drawn into a shape that takes no part. */
  deadCalls: ReadonlyArray<{ link: Link; to: Station }>
  /** Shapes that start work by default and that no hand-off leaves: they send nothing and are no way in (3.2, a). */
  nowhere: readonly StationId[]
  /** The place of every shape in the reading order of its diagram (3.2, e). */
  rank: ReadonlyMap<StationId, number>
  /** The ends of connectors that say a shape inside which does not hold (I17): each is read as if nothing were said. */
  unsaid?: readonly InsideFault[]
}

/**
 * An end of a hand-off, a call or a use that says a shape inside (`EdgeEnd.inside`) and is not good (I9, I17).
 * `end`: 'target' is the way in, 'source' the way out. `door`: the shape at that end. `why`: that shape has no
 * diagram inside; the diagram has no such shape; or the shape is there and takes no part in a run (`shape`).
 */
export interface InsideFault {
  link: Link
  end: 'source' | 'target'
  door: Station
  why: 'noDiagram' | 'gone' | 'noPart'
  shape?: Station
}

/**
 * A shape's connectors of one role as a run reads them (I11 to I13): its own that do not say they come out of a
 * shape inside it (those are that shape's), then the ones of the diagram outside that come out of this shape, each
 * in document order. The shape's own list itself where no end says a shape inside: nothing is other than it was.
 */
export function outOf(links: ReadonlyMap<LinkId, Link>, station: Station, role: 'flows' | 'calls' | 'uses'): readonly LinkId[] {
  const own = station[role]
  const outer = station.outer?.[role]
  let mine: readonly LinkId[] = own
  for (const id of own) {
    if (links.get(id)?.fromInside === undefined) continue
    mine = own.filter((one) => links.get(one)?.fromInside === undefined)
    break
  }
  return outer === undefined || outer.length === 0 ? mine : [...mine, ...outer]
}

/*
 * The three readings every reader asks (I9, I19). They stand here, beside `outOf`, because this file imports
 * nothing of the engine but its types: the measures, which the run itself imports, ask them too. `graph.ts`
 * passes them on.
 */

/**
 * The shape that hands work on along a connector, makes its call or takes its unit: the shape inside its start
 * that the connector comes out of, where its end says one (`EdgeEnd.inside`), else the shape it starts from.
 */
export function comesFrom(link: Pick<Link, 'from' | 'fromInside'>): StationId {
  return link.fromInside ?? link.from
}

/**
 * The shape a connector leads to: the shape inside its end that it goes in at, where its end says one, else the
 * shape it ends at. For a use, the shape that lends the unit.
 */
export function goesTo(link: Pick<Link, 'to' | 'toInside'>): StationId {
  return link.toInside ?? link.to
}

/**
 * What a shape uses, as a run reads it (I12): its own `uses` connectors that do not say they come out of a shape
 * inside it (those are that shape's), then the ones of the diagram outside that come out of this shape, each in
 * document order. The shape's own list itself where no end says a shape inside.
 */
export function usesOf(graph: Pick<FactoryGraph, 'links'>, station: Station): readonly LinkId[] {
  return outOf(graph.links, station, 'uses')
}

/*
 * What says no, and what a budget watches. They stand here for the reason the three readings do: the run
 * (`simulate.ts`) asks them, and may import this file but never `graph.ts`, which imports the run. The folders
 * round the engine read them from this file by its path.
 */

/**
 * True for an outcome that says no: its tone is bad or a warning (failed, rejected, gave up; changed, objected).
 * Every other name does not, the empty one included. One test that three rules read, each at its own call site:
 * a hand-off that asks for such an outcome is a way back, a visit that ended so is bad news, and the first such
 * outcome of a shape is what a catch ends a visit with (`firstNo`).
 */
export function saysNo(outcome: string): boolean {
  const tone = outcomeTone(outcome)
  return tone === 'bad' || tone === 'warn'
}

/**
 * The first of a shape's outcomes that says no, in the order they are written, whatever its share: the outcome a
 * visit ends with when flawed work is caught there (R20; docs/design/ai-factory-spec.md, 4.5). Undefined for a
 * shape that cannot say no. The run asks it of the outcomes in force, Build of the ones drawn.
 */
export function firstNo(outcomes: Readonly<Record<string, number>>): string | undefined {
  return Object.keys(outcomes).find((name) => saysNo(name))
}

/**
 * R15: true when the budget a shape holds watches another shape: one in the holder's zone, in a zone inside it, or
 * in the diagram inside a shape that is; every shape of the holder's diagram and of the diagrams inside it when
 * the holder stands in no zone. The run asks it once for each holder and shape, and so does its reader; Build asks
 * it to say which budgets a shape's spending counts against, and the waits to find the budget a stopped shape
 * waits for. `station`: the shape, or its id where a record names it: a shape the drawing does not have stands in
 * no zone, so only a budget of the whole diagram watches it.
 */
export function budgetWatches(graph: Pick<FactoryGraph, 'stations'>, holder: Station, station: Station | StationId): boolean {
  const id = typeof station === 'string' ? station : station.id
  if (!id.startsWith(holder.parent === null ? '' : `${holder.parent}/`)) return false
  if (holder.zone === null) return true
  for (let at = typeof station === 'string' ? graph.stations.get(station) : station; at; at = at.parent === null ? undefined : graph.stations.get(at.parent)) {
    let zone = at.zone
    for (let guard = 0; zone !== null && guard < 64; guard++) {
      if (zone === holder.zone) return true
      zone = graph.stations.get(zone)?.zone ?? null
    }
  }
  return false
}

/** I17: what is said of a way in or out that does not hold, at its connector. */
function unsaidWords(fault: InsideFault): string {
  const door = nameOf(fault.door)
  const goesIn = fault.end === 'target'
  const uses = fault.link.role === 'uses'
  // What happens instead: the connector is read as if nothing were said (I8). A call that leaves a shape with a
  // diagram inside is then that shape's own, which it never makes (I2).
  const leaves = uses ? `${door} holds it for its whole visit` : fault.link.role === 'call' ? `${door} makes no call of its own, so the call is not made` : `work leaves ${door} when the inside is done`
  const instead = goesIn ? (uses ? `${door} itself is used` : 'the app chooses where it goes in') : leaves
  const says = goesIn ? 'This connector says it goes in at' : 'This connector says it comes out of'
  if (fault.why === 'noDiagram') return `${says} a shape inside ${door}, but ${door} has no diagram inside.`
  if (fault.why === 'noPart') return `${says} ${nameOf(fault.shape)}, which takes no part in a run: ${instead}.`
  return `${says} a shape that is not inside ${door}: ${instead}.`
}

const isBad = isBadOutcome

const handedOf = new WeakMap<GraphParts, Set<StationId>>()

/** The shapes a hand-off brings work to, from any shape. Found once for a drawing. */
function handedTo(parts: GraphParts): ReadonlySet<StationId> {
  let found = handedOf.get(parts)
  if (!found) {
    found = new Set<StationId>()
    for (const link of parts.links.values()) if (link.role === 'flow') found.add(link.to)
    handedOf.set(parts, found)
  }
  return found
}

/**
 * Every outcome a visit to a shape can end with, as far as the drawing says. Null: anything (a join, a doorway).
 * `inside`: the bad outcomes work can come out of a shape with a diagram inside with (I3), where they are known;
 * such a shape is then no longer "anything", and the answer holds for the bad outcomes only.
 * `asked`: the visit is of a call that the shape answers (`answersOf`), not of work that stands at it.
 */
function outcomesOf(station: Station, parts: GraphParts, trail: Set<StationId> = new Set(), inside?: (door: Station) => ReadonlySet<string>, asked = false): Set<string> | null {
  if (station.inner) return inside ? new Set(inside(station)) : null
  const own = Object.keys(station.outcomes)
  if (station.joins && own.length === 0) return null
  // A shape that starts work sends what it starts on at once (R3): no line, no work and no calls, so that leaves
  // as done whatever the shape's outcomes and limits are. It works like any shape that works on a call it answers
  // and on work a hand-off brings to it; and the shape that stands in as the start works on what
  // it starts: such a visit ends as the shape's own outcomes say, within its limits, and
  // makes its calls.
  const sendsOn = station.role === 'source' && station.id !== parts.standIn
  if (sendsOn && !asked && !handedTo(parts).has(station.id)) return new Set<string>(['done'])
  const works = station.role === 'work' || station.role === 'source'
  const out = new Set<string>(works && own.length > 0 ? own : ['done'])
  if (sendsOn && !asked) out.add('done')
  if (station.laps > 0) out.add('gaveUp')
  if (station.patience > 0 && station.gathers <= 1) out.add('timedOut')
  if (station.holds > 0) out.add('turnedAway')
  // A crash is the end of a try, never of a visit (R14): the visit carries on or starts again, so no visit ends
  // as crashed, whatever `fails` is.
  if (trail.has(station.id)) return out
  trail.add(station.id)
  if (works) {
    // The outcome of an answer becomes the outcome of the visit that asked. I13: the calls a visit makes are the
    // shape's own that say no way out, then the ones of the diagram outside that come out of it.
    for (const id of outOf(parts.links, station, 'calls')) {
      const link = parts.links.get(id)
      const answers = link ? answersOf(link, parts, trail, inside) : new Set<string>()
      if (answers === null) return null
      for (const name of answers) out.add(name)
    }
  }
  trail.delete(station.id)
  return out
}

/**
 * Every outcome the answer to a call can carry: that of the first shape that works on it. A shape that starts
 * work answers a call itself, as a shape that works does: it works on the call, so the answer
 * ends as its own outcomes say, and the call goes no further. A waiting place passes it on to whoever serves it.
 */
function answersOf(link: Link, parts: GraphParts, trail: Set<StationId>, inside?: (door: Station) => ReadonlySet<string>): Set<string> | null {
  const to = parts.stations.get(link.to)
  if (!to) return new Set()
  if (to.role === 'work' || to.role === 'source') return outcomesOf(to, parts, trail, inside, true)
  const out = new Set<string>()
  if (to.patience > 0) out.add('timedOut')
  if (to.holds > 0) out.add('turnedAway')
  if (to.flows.length === 0) out.add('done')
  if (trail.has(to.id)) return out
  trail.add(to.id)
  for (const id of to.flows) {
    const next = parts.links.get(id)
    const answers = next ? answersOf(next, parts, trail, inside) : new Set<string>()
    if (answers === null) return null
    for (const name of answers) out.add(name)
  }
  trail.delete(to.id)
  return out
}

/** The bad outcomes a doorway's own limits can end a visit with, before the work goes in (I2). */
function ownLimits(door: Station): string[] {
  const out: string[] = []
  if (door.laps > 0) out.push('gaveUp')
  if (door.patience > 0 && door.gathers <= 1) out.push('timedOut')
  if (door.holds > 0) out.push('turnedAway')
  return out
}

/**
 * The shapes work stands at: a start, a way in (of the main diagram or of a diagram inside a shape), and every
 * shape a hand-off brings work to. A hand-off out of a waiting place brings what the place was given: a waiting
 * place that is only called passes the call on to whoever serves it (R9), so its hand-offs bring no work of
 * their own. A shape that is not in this set only answers: what it ends with goes back along the call.
 * `reached`: what work can get to. It is asked of a way in of a shape's inside only where a connector that arrives
 * at the shape says which shape inside it goes in at (I10): the app's way in then takes work only where work
 * also comes with nothing said or starts at the shape, so one no work can get to is no shape work stands at.
 */
function whereWorkStands(parts: GraphParts, reached: ReadonlySet<StationId>): Set<StationId> {
  const { stations, links } = parts
  const found = new Set<StationId>(parts.entries)
  /** The shapes a connector arrives at saying which shape inside it goes in at. */
  const saidInto = new Set<StationId>()
  for (const link of links.values()) if (link.toInside !== undefined) saidInto.add(link.to)
  const walk: Station[] = []
  const passes = new Set<StationId>()
  const passesOn = (station: Station): void => {
    if (passes.has(station.id)) return
    passes.add(station.id)
    walk.push(station)
  }
  for (const station of stations.values()) {
    if (station.role === 'source') found.add(station.id)
    if (station.inner) for (const id of station.inner.entries) if (!saidInto.has(station.id) || reached.has(id)) found.add(id)
    // What hands work on: every shape that is not a waiting place, and (below) a waiting place work stands at.
    if (station.role !== 'wait') passesOn(station)
  }
  for (const id of found) {
    const station = stations.get(id)
    if (station) passesOn(station)
  }
  while (walk.length > 0) {
    const from = walk.pop() as Station
    // I18 a: a hand-off also brings work to the shape inside its end that it says it goes in at, and a shape inside
    // hands work on along the hand-offs of the diagram outside that come out of it.
    for (const id of from.outer === undefined ? from.flows : [...from.flows, ...from.outer.flows]) {
      const link = links.get(id)
      const to = stations.get(link?.to ?? '')
      if (!to) continue
      found.add(to.id)
      passesOn(to)
      const goesIn = link?.toInside === undefined ? undefined : stations.get(link.toInside)
      if (goesIn) {
        found.add(goesIn.id)
        passesOn(goesIn)
      }
    }
  }
  return found
}

/** A connector and the shapes at its two ends, to light with a problem at the connector. */
function endsOf(link: Link, parts: GraphParts): { nodes: ID[]; edges: ID[] } {
  const nodes: ID[] = []
  for (const id of [link.from, link.to]) {
    const station = parts.stations.get(id)
    if (station && !nodes.includes(station.nodeId)) nodes.push(station.nodeId)
  }
  return { nodes, edges: [link.edgeId] }
}

/**
 * A shape no work can get to, and what hangs on it: the shapes it leads to along connectors that carry work that
 * no work can get to either, and those connectors.
 */
function hangingOn(station: Station, parts: GraphParts, reached: ReadonlySet<StationId>): { nodes: ID[]; edges: ID[] } {
  const nodes: ID[] = [station.nodeId]
  const edges = new Set<ID>()
  const seen = new Set<StationId>([station.id])
  const walk: Station[] = [station]
  for (let i = 0; i < walk.length; i++) {
    const from = walk[i]
    for (const group of [from.flows, from.calls, from.uses]) {
      for (const id of group) {
        const link = parts.links.get(id)
        const to = link ? parts.stations.get(link.to) : undefined
        if (!link || !to || reached.has(to.id)) continue
        edges.add(link.edgeId)
        if (seen.has(to.id) || nodes.length >= INVOLVES_MOST) continue
        seen.add(to.id)
        nodes.push(to.nodeId)
        walk.push(to)
      }
    }
  }
  return { nodes, edges: [...edges] }
}

/**
 * The shortest loop of hand-offs through a shape, among the shapes of one loop: the shapes from that shape on in
 * the order work goes round, and the hand-offs between them, the last of which leads back to it.
 */
function loopFrom(start: StationId, among: ReadonlySet<StationId>, parts: GraphParts, ways: LoopWays): { nodes: ID[]; edges: ID[] } {
  const { stations } = parts
  const first = stations.get(start)
  /** How the walk came to a shape: from which shape, and along which hand-off (none: in at a way in of a shape's inside). */
  const came = new Map<StationId, { from: StationId; by: Link | null } | null>([[start, null]])
  const walk: StationId[] = [start]
  for (let i = 0; i < walk.length; i++) {
    for (const way of ways(walk[i])) {
      if (!among.has(way.to)) continue
      if (way.to === start) {
        // Back at the start: the way here, then this hand-off.
        const round: Array<{ from: StationId; by: Link | null }> = [{ from: walk[i], by: way.by }]
        for (let at = walk[i]; ; ) {
          const step = came.get(at)
          if (!step) break
          round.unshift(step)
          at = step.from
        }
        // What is lit is in the diagram of the shape the problem is at: a loop that goes in at a shape inside
        // (I18 d) lights its shapes and hand-offs of that diagram, each once.
        const nodes: ID[] = []
        const edges: ID[] = []
        for (const one of round) {
          const from = stations.get(one.from)
          if (from && from.diagram === first?.diagram && !nodes.includes(from.nodeId)) nodes.push(from.nodeId)
          if (one.by && one.by.diagram === first?.diagram && !edges.includes(one.by.edgeId)) edges.push(one.by.edgeId)
        }
        return { nodes, edges }
      }
      if (came.has(way.to)) continue
      came.set(way.to, { from: walk[i], by: way.by })
      walk.push(way.to)
    }
  }
  return { nodes: first ? [first.nodeId] : [], edges: [] }
}

/** What is wrong with the factory as it is drawn. */
export function graphProblems(parts: GraphParts): FactoryProblem[] {
  const { stations, links } = parts
  const list = problemList()
  const takesPart = (station: Station): boolean => station.role !== 'none'

  /* nothing starts work */
  if (parts.standIn !== null) {
    const station = stations.get(parts.standIn)
    if (station) {
      list.add('noSource', nodeRefOf(station), `Nothing starts work here, so ${nameOf(station)} stands in as the start. Add a trigger, or make one shape a source.`)
    }
  } else if (parts.entries.length === 0 && parts.first !== null) {
    const station = stations.get(parts.first)
    if (station) list.add('noSource', nodeRefOf(station), 'Nothing starts work here: add a trigger, or make one shape a source.')
  }

  /* what work can get to */
  const reached = new Set<StationId>()
  /** The shapes with a diagram inside that work arrives at with no way in said: it goes in at their entries. */
  const wentIn = new Set<StationId>()
  const walk: StationId[] = []
  /**
   * I10: work that arrives along a connector that says where it goes in goes in there, not at the entry. So the
   * entries of a shape's inside are reached only where work starts at the shape or a connector arrives with
   * nothing said (`plain`); where no end says a shape inside, wherever the shape is reached, as before.
   */
  const arrive = (id: StationId, plain: boolean): void => {
    if (!reached.has(id)) walk.push(id)
    if (!plain || wentIn.has(id)) return
    wentIn.add(id)
    for (const entry of stations.get(id)?.inner?.entries ?? []) arrive(entry, true)
  }
  for (const id of parts.entries) arrive(id, true)
  while (walk.length > 0) {
    const id = walk.pop() as StationId
    if (reached.has(id)) continue
    reached.add(id)
    const station = stations.get(id)
    if (!station) continue
    // I18 a: what a connector reaches is also the shape inside its end that it says it goes in at; and from a shape
    // inside, what the connectors of the diagram outside that come out of it lead to.
    const outer = station.outer
    for (const group of outer === undefined ? [station.flows, station.calls, station.uses] : [station.flows, station.calls, station.uses, outer.flows, outer.calls, outer.uses]) {
      for (const linkId of group) {
        const link = links.get(linkId)
        if (!link) continue
        arrive(link.to, link.toInside === undefined)
        if (link.toInside !== undefined) arrive(link.toInside, true)
      }
    }
  }
  const arriving = new Map<StationId, Link[]>()
  /** The shapes with a connector that carries work at either end: a hand-off, a call or a use. */
  const connected = new Set<StationId>()
  for (const link of links.values()) {
    if (link.role === 'link') continue
    connected.add(link.from)
    connected.add(link.to)
    if (link.role !== 'flow') continue
    const into = arriving.get(link.to)
    if (into) into.push(link)
    else arriving.set(link.to, [link])
    // I18 e: a hand-off that says where it goes in arrives at that shape too.
    if (link.toInside === undefined) continue
    const inside = arriving.get(link.toInside)
    if (inside) inside.push(link)
    else arriving.set(link.toInside, [link])
  }
  const nowhere = new Set<StationId>(parts.nowhere)
  const stands = whereWorkStands(parts, reached)
  const inside = new Map<StationId, Station[]>()
  for (const station of stations.values()) {
    if (station.parent === null) continue
    const there = inside.get(station.parent)
    if (there) there.push(station)
    else inside.set(station.parent, [station])
  }

  /**
   * The bad outcomes a visit to a shape can end with that no hand-off out of it asks for: where the work would
   * end. `gives`: what a plain shape can end with, when it is known already.
   */
  const lost = (station: Station, gives?: Set<string> | null): string[] => {
    let can = station.inner ? comesOut(station) : gives === undefined ? outcomesOf(station, parts) : gives
    // A shape whose call is answered by a shape with a diagram inside can end with any good outcome, and with the
    // bad ones work comes out of that shape with: those are known, and are what is asked here.
    if (can === null) can = outcomesOf(station, parts, new Set(), comesOut)
    if (can === null) return []
    const out: string[] = []
    for (const outcome of can) {
      if (!isBad(outcome)) continue
      let asked = false
      // I18 b: the hand-offs that count are the run's (`outOf`): at a shape inside, its own and the outer ones that
      // come out of it; at a shape with a diagram inside, its own that say no way out (one that says a way out is
      // no way on for work that ended at another shape).
      for (const id of outOf(links, station, 'flows')) if (links.get(id)?.on === outcome) asked = true
      if (!asked) out.push(outcome)
    }
    return out
  }
  const cameOut = new Map<StationId, Set<string>>()
  /** For each doorway and each bad outcome work can come out of it with: the first shape inside it ends at so. */
  const endedAt = new Map<StationId, Map<string, Station>>()
  /**
   * The bad outcomes work can come out of a doorway with (I3): those of its own limits, and those a shape inside
   * that work stands at can end with and that nothing inside leads on from.
   */
  const comesOut = (door: Station): Set<string> => {
    const known = cameOut.get(door.id)
    if (known) return known
    const out = new Set<string>(ownLimits(door))
    cameOut.set(door.id, out)
    for (const station of inside.get(door.id) ?? []) {
      if (!takesPart(station) || !stands.has(station.id)) continue
      for (const outcome of lost(station)) {
        out.add(outcome)
        let where = endedAt.get(door.id)
        if (!where) endedAt.set(door.id, (where = new Map()))
        if (!where.has(outcome)) where.set(outcome, station)
      }
    }
    return out
  }

  for (const station of stations.values()) {
    if (!takesPart(station)) continue
    const at = nodeRefOf(station)
    const name = nameOf(station)

    if (nowhere.has(station.id)) {
      list.add('sourceGoesNowhere', at, `${name} starts work, but no hand-off leads on from it, so it sends nothing. Draw a hand-off from it to the shape that takes its work, or leave it out of runs.`)
    } else if (!reached.has(station.id) && (station.parent === null || reached.has(station.parent))) {
      const say = `No work can get to ${name}: draw a hand-off or a call into it, or make it a source.`
      if (connected.has(station.id)) list.add('unreached', at, say, { involves: hangingOn(station, parts, reached) })
      else list.add('unreached', at, say, { level: NOT_CONNECTED, involves: { nodes: [station.nodeId], edges: [] } })
    }

    /* outcomes and the ways on */
    const flows = station.flows.map((id) => links.get(id)).filter((link): link is Link => !!link)
    const gives = outcomesOf(station, parts)
    if (gives !== null) {
      // I18 c: a hand-off is read against the shape it comes out of: this shape's own that say no way out, then
      // the ones of the diagram outside that come out of it (the shape's own list where no end says a shape inside).
      for (const id of outOf(links, station, 'flows')) {
        const link = links.get(id)
        if (!link) continue
        if (link.on !== '' && !gives.has(link.on)) {
          list.add(
            'outcomeNeverGiven',
            edgeRefOf(link),
            `This connector waits for the outcome "${link.on}", which ${name} never gives. Add that outcome to the shape, or change what the connector asks for.`,
            { outcome: link.on, involves: endsOf(link, parts) },
          )
        }
      }
    }
    // Work ends where it stands: a shape that only answers a call, straight or through a waiting place, sends what it
    // ends with back to whoever asked (R9). And work that ends inside a shape's diagram comes out of that shape with
    // the outcome it ended with (I3): it is the shape in the main diagram that needs a way on, and is named once.
    if (station.parent === null && stands.has(station.id)) {
      const own = station.inner ? ownLimits(station) : null
      for (const outcome of lost(station, gives)) {
        // I18 b: the one connector for that outcome is spoken for: it comes out of another shape inside.
        const spoken = own !== null && !own.includes(outcome) ? flows.find((link) => link.fromInside !== undefined && link.on === outcome) : undefined
        if (spoken) {
          list.add(
            'badEndsHere',
            at,
            `Work that ends as "${outcome}" at ${nameOf(endedAt.get(station.id)?.get(outcome))} has no way on from ${name}: its connector to ${nameOf(stations.get(spoken.to))} comes out of ${nameOf(stations.get(spoken.fromInside ?? ''))} only. Draw a hand-off for that outcome, or say nothing on that connector.`,
            { outcome, involves: { nodes: [station.nodeId], edges: [spoken.edgeId] } },
          )
          continue
        }
        list.add(
          'badEndsHere',
          at,
          own !== null && !own.includes(outcome)
            ? `Work that ends as "${outcome}" in the diagram inside ${name} comes out of ${name} that way, and has no way on from there: it would end here, failed. Draw a hand-off for that outcome, or leave it when that is what you mean.`
            : `Work that ends as "${outcome}" at ${name} has no way on: it would end here, failed. Draw a hand-off for that outcome, or leave it when that is what you mean.`,
          { outcome },
        )
      }
    }

    // Of a join that no connector that carries work touches nothing more is said than that it is not connected
    // (3.2), and of a join no work can get to nothing more than that (18): what it would wait for is seen once
    // work is led to it.
    if (station.joins && connected.has(station.id) && reached.has(station.id)) {
      const into = arriving.get(station.id) ?? []
      const split = splitsBefore(station, parts, arriving)
      if (into.length < 2 && !split) {
        list.add('joinWithoutSplit', at, `${name} waits for the parts of a split, but only one hand-off arrives here: it has nothing to join. Turn joining off, or draw the other parts in.`)
      } else if (!split) {
        list.add('joinWithoutSplit', at, `${name} waits for the parts of a split, but no shape before it sends a copy each way. Set the shape that fans out to send to all, or tell the split in a story.`)
      }
    }

    for (const id of station.calls) {
      const link = links.get(id)
      // The shape the call goes to: the one inside its end that it goes in at, where it says one (I13).
      const to = link ? stations.get(link.toInside ?? link.to) : undefined
      if (!link || !to) continue
      if (to.role === 'wait' && outOf(links, to, 'flows').length === 0) {
        list.add('callIntoNothing', edgeRefOf(link), `This call goes to ${nameOf(to)}, a waiting place nothing takes work from: nobody would answer. Draw a hand-off from it to whoever answers.`, { involves: endsOf(link, parts) })
      }
      // A call into a shape that starts work is not one into nothing: the call is worked there and answered, and
      // the way straight back to whoever sent the work is its answer.
    }

    for (const id of station.uses) {
      const link = links.get(id)
      // The lender: the shape inside the connector's end that it goes in at, where it says one (I12).
      const to = link ? stations.get(link.toInside ?? link.to) : undefined
      if (link && to && to.workers <= 0) {
        list.add('usesWithoutUnits', edgeRefOf(link), `${nameOf(to)} is used, but it has no limit, so it is never short. Say how many of it there are at once, or make the connector a relation.`, { involves: endsOf(link, parts) })
      }
    }
  }

  for (const { link, to } of parts.deadCalls) {
    list.add('callIntoNothing', edgeRefOf(link), `This call goes to ${nameOf(to)}, which takes no part in a run: nobody would answer. Point it at a shape that does the work, or make the connector a relation.`, { involves: endsOf(link, parts) })
  }
  for (const id of parts.noWayIn) {
    const station = stations.get(id)
    if (station) {
      list.add('innerWithoutEntry', nodeRefOf(station), `The diagram inside ${nameOf(station)} has no way in: every shape in it that takes part only answers a call or is used, so none of them takes the work first. Add a trigger inside, or a shape that takes the work.`)
    }
  }
  // I17: a way in or out that does not hold is read as if nothing were said, and said at its connector.
  for (const fault of parts.unsaid ?? []) {
    list.add('insideNamesNothing', edgeRefOf(fault.link), unsaidWords(fault), { involves: endsOf(fault.link, parts) })
  }

  const ways = loopWays(parts)
  for (const loop of loopsWithoutLimit(parts, ways)) {
    const station = stations.get(loop.at)
    if (station) {
      list.add('loopWithoutLimit', nodeRefOf(station), `Work can come back to ${nameOf(station)} for ever: give the shape a number of laps.`, { involves: loopFrom(loop.at, loop.among, parts, ways) })
    }
  }
  return list.all
}

/** True when some shape that work passes on its way here sends a copy down each of several hand-offs. */
function splitsBefore(station: Station, parts: GraphParts, arriving: ReadonlyMap<StationId, Link[]>): boolean {
  const seen = new Set<StationId>([station.id])
  const walk: StationId[] = [station.id]
  while (walk.length > 0) {
    const id = walk.pop() as StationId
    for (const link of arriving.get(id) ?? []) {
      // I18 e: the shape that hands the work on is the one the hand-off comes out of, where it says one.
      const from = parts.stations.get(link.fromInside ?? link.from)
      if (!from || seen.has(from.id)) continue
      if (from.sends === 'all' && outOf(parts.links, from, 'flows').length > 1) return true
      seen.add(from.id)
      walk.push(from.id)
    }
  }
  return false
}

/** Where work can go on from a shape as a loop is read: the shape, the hand-off that leads there (none: in at an entry), and the shape with a diagram inside it goes in through. */
type LoopWays = (id: StationId) => ReadonlyArray<{ to: StationId; by: Link | null; through?: StationId }>

/**
 * The ways a loop runs along (I18 d). The hand-offs work takes at a shape are the run's (`outOf`): at a shape
 * inside, its own and the outer ones that come out of it. A hand-off that says where it goes in leads to its shape
 * and on through the shape inside it names, so that a number of laps of a shape inside on the loop limits it. And
 * where work arrives at a shape with nothing said while a shape inside it hands work on outside, it goes in at the
 * entries (I10) and the loop runs on through them. Where no end says a shape inside: a shape's own hand-offs, as before.
 */
function loopWays(parts: GraphParts): LoopWays {
  const { stations, links } = parts
  /** The shapes with a diagram inside that a shape directly inside leaves by a hand-off of the diagram outside. */
  const leftInside = new Set<StationId>()
  for (const station of stations.values()) if (station.parent !== null && station.outer !== undefined && station.outer.flows.length > 0) leftInside.add(station.parent)
  /** Of those, the ones a hand-off arrives at with no way in said. */
  const plain = new Set<StationId>()
  if (leftInside.size > 0) for (const link of links.values()) if (link.role === 'flow' && link.toInside === undefined && leftInside.has(link.to)) plain.add(link.to)
  const found = new Map<StationId, ReadonlyArray<{ to: StationId; by: Link | null; through?: StationId }>>()
  return (id) => {
    const known = found.get(id)
    if (known) return known
    const out: Array<{ to: StationId; by: Link | null; through?: StationId }> = []
    const station = stations.get(id)
    for (const linkId of station ? outOf(links, station, 'flows') : []) {
      const link = links.get(linkId)
      if (!link) continue
      if (stations.has(link.to)) out.push({ to: link.to, by: link })
      if (link.toInside !== undefined && stations.has(link.toInside)) out.push({ to: link.toInside, by: link, through: link.to })
    }
    if (station?.inner && plain.has(id)) for (const entry of station.inner.entries) if (stations.has(entry)) out.push({ to: entry, by: null })
    found.set(id, out)
    return out
  }
}

/**
 * Which of some shapes is the first as the drawing is read (3.2 e): the one with the lowest place in the reading
 * order of its diagram. A shape and one inside it, or two copies of a diagram inside, can have the same place, and
 * the order may not be known: of those, the first as the graph holds them. The order of the graph is read once,
 * and only where two of the shapes asked about have the same place.
 */
function firstAsRead(parts: GraphParts): (ids: readonly StationId[]) => StationId {
  const rankOf = (id: StationId): number => parts.rank.get(id) ?? Infinity
  let places: Map<StationId, number> | null = null
  const placeOf = (id: StationId): number => {
    if (places === null) {
      places = new Map()
      for (const each of parts.stations.keys()) places.set(each, places.size)
    }
    return places.get(id) as number
  }
  const isBefore = (a: StationId, b: StationId): boolean => rankOf(a) < rankOf(b) || (rankOf(a) === rankOf(b) && placeOf(a) < placeOf(b))
  return (ids) => ids.reduce((first, id) => (isBefore(id, first) ? id : first))
}

/**
 * The loops of hand-offs that no shape on them limits: for each, the shape the work comes back to (the first of
 * the loop in reading order, 3.2 e: the same shape every time) and the shapes of the loop. Tarjan's strongly
 * connected components, without recursion.
 */
function loopsWithoutLimit(parts: GraphParts, ways: LoopWays): Array<{ at: StationId; among: Set<StationId> }> {
  const { stations } = parts
  const next = (id: StationId): StationId[] => ways(id).map((way) => way.to)
  const index = new Map<StationId, number>()
  const low = new Map<StationId, number>()
  const onStack = new Set<StationId>()
  const stack: StationId[] = []
  const found: Array<{ at: StationId; among: Set<StationId> }> = []
  const first = firstAsRead(parts)
  let counter = 0
  for (const start of stations.keys()) {
    if (index.has(start)) continue
    const work: Array<{ id: StationId; ways: StationId[]; at: number }> = [{ id: start, ways: next(start), at: 0 }]
    index.set(start, counter)
    low.set(start, counter++)
    stack.push(start)
    onStack.add(start)
    while (work.length > 0) {
      const frame = work[work.length - 1]
      if (frame.at < frame.ways.length) {
        const to = frame.ways[frame.at++]
        if (!index.has(to)) {
          index.set(to, counter)
          low.set(to, counter++)
          stack.push(to)
          onStack.add(to)
          work.push({ id: to, ways: next(to), at: 0 })
        } else if (onStack.has(to)) {
          low.set(frame.id, Math.min(low.get(frame.id) as number, index.get(to) as number))
        }
        continue
      }
      work.pop()
      const parent = work[work.length - 1]
      if (parent) low.set(parent.id, Math.min(low.get(parent.id) as number, low.get(frame.id) as number))
      if (low.get(frame.id) !== index.get(frame.id)) continue
      const members: StationId[] = []
      for (;;) {
        const id = stack.pop() as StationId
        onStack.delete(id)
        members.push(id)
        if (id === frame.id) break
      }
      const loops = members.length > 1 || next(frame.id).includes(frame.id)
      if (!loops) continue
      if (members.some((id) => (stations.get(id)?.laps ?? 0) > 0)) continue
      const among = new Set(members)
      // I15: a shape with a diagram inside and a number of laps of its own counts every arrival, also one along a
      // hand-off that says where it goes in: it limits the loop that goes in through it, as it does in a run.
      if (members.some((id) => ways(id).some((way) => among.has(way.to) && (stations.get(way.through ?? '')?.laps ?? 0) > 0))) continue
      found.push({ at: first(members), among })
    }
  }
  return found
}

/* ------------------------------------------------------------------ scenarios */

/** Where a problem of a scenario points. */
export function scenarioRef(scenario: ID, step?: ID): { scenario: ID; step?: ID } {
  return step === undefined ? { scenario } : { scenario, step }
}

/** "Step 3", by its place among the steps. */
export function stepName(index: number): string {
  return `Step ${index + 1}`
}
