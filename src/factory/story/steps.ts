import { trailOf } from '../../model/diagrams'
import { createScenario, isBadOutcome, scenariosOf } from '../../model/factory'
import { newId } from '../../model/ids'
import type { ArchDocument, FactoryRun, ID, LinkId, NodeRef, Scenario, ScenarioStep, StationId, StepHop, WorkKindId } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { checkScenario } from '../engine/graph'
import { saysNo } from '../engine/problems'
import type { FactoryGraph, Link, RunReader, Station, WayOn } from '../engine/types'
import { kindName } from '../words'
import { describeStep } from './captions'
import { comesIn, linkOfHop, pathAsSteps } from './path'
import type { StepContext } from './path'

/**
 * From a path to steps (docs/design/ai-factory-spec.md, 9.6): the one way in the product from the path a piece
 * of work took, from the shapes a person selected and from a way on to steps a person can edit, each with its
 * sentence as its caption. `scenario.fromHere`, Build, Observe and the server all end here. Pure: nothing here
 * mutates what it is given, and nothing is put in the document.
 *
 * The walker that reads a run and the edits of a list of steps are in path.ts; the sentence is `describeStep`
 * of captions.ts, the one writer of a hop in words.
 */

export { insertStep, insertSteps, moveStep, removeSteps } from './path'

/* ---------------------------------------------------------------- from a run */

/**
 * The path one piece of work took, as steps a person can edit: one step for each hand-off, in order; after
 * each, one step for the first call along each connector the visit makes, a nested call after the call that
 * makes it; a split as one step and the parts that come together as one. Every step's caption is its sentence.
 *
 * `caseId`: the piece of work; absent, the lead: the case `reader.cases()` marks, else the first that entered.
 *
 * A path that went inside a shape is kept from the outside: what happened in the diagram inside is not made
 * into steps, and the stay inside is the one visit of the shape that holds it. The work runs the inside by
 * itself when the story is told (T7), so no step names a connector of an inner diagram.
 */
export function stepsFromRun(doc: ArchDocument, graph: FactoryGraph, run: FactoryRun, reader: RunReader, caseId?: number): ScenarioStep[] {
  return pathAsSteps(graph, run, reader, { caseId, describe: (hops, context) => describeStep(doc, graph, hops, context) })
}

/* ------------------------------------------------- what the work is, from the drawing */

const arrivals = new WeakMap<FactoryGraph, Map<StationId, Link[]>>()

/** The hand-offs that arrive at a shape, in the order they were drawn. */
function arriving(graph: FactoryGraph, id: StationId): readonly Link[] {
  let index = arrivals.get(graph)
  if (!index) {
    index = new Map()
    for (const link of graph.links.values()) {
      if (link.role !== 'flow') continue
      const list = index.get(link.to)
      if (list) list.push(link)
      else index.set(link.to, [link])
    }
    arrivals.set(graph, index)
  }
  return index.get(id) ?? []
}

/** The hand-offs out of a shape, in the order they were drawn. */
function flowsOf(graph: FactoryGraph, station: Station): Link[] {
  const out: Link[] = []
  for (const id of station.flows) {
    const link = graph.links.get(id)
    if (link) out.push(link)
  }
  return out
}

/**
 * Work goes straight through the shape: it comes and leaves in one instant. What such a shape makes shows on
 * the hop that brings the work to it, because the tile turns on the first hop of an instant ("Coding agent
 * hands it on to Pull request, as a pull request.").
 */
function straightThrough(station: Station): boolean {
  return (
    station.role === 'work' &&
    !station.inner &&
    station.takes === 0 &&
    station.calls.length === 0 &&
    station.hours === 'always' &&
    !station.joins &&
    !(station.gathers > 1) &&
    station.flows.length > 0
  )
}

/**
 * What the work is when it comes to a shape, as far as the drawing says: the nearest kind made upstream along
 * hand-offs, else a task. The way of work that goes well is asked first (no hand-off for a bad outcome or a
 * warning: those lead back, or round the line), then every way.
 */
function arrivesAs(graph: FactoryGraph, station: Station): WorkKindId {
  for (const well of [true, false]) {
    const seen = new Set<StationId>([station.id])
    const walk: Station[] = [station]
    for (let i = 0; i < walk.length; i++) {
      for (const link of arriving(graph, walk[i].id)) {
        if (well && saysNo(link.on)) continue
        const from = graph.stations.get(link.from)
        if (!from) continue
        const kind = link.carries || from.makes
        if (kind) return kind
        if (seen.has(from.id)) continue
        seen.add(from.id)
        walk.push(from)
      }
    }
  }
  return 'task'
}

/** What the work is while it stands at a shape: what a source makes, what a shape it goes straight through makes, else what it came as. */
function standsAs(graph: FactoryGraph, station: Station): WorkKindId {
  if (station.role === 'source') return station.makes || 'task'
  if (straightThrough(station) && station.makes) return station.makes
  return arrivesAs(graph, station)
}

/**
 * The kind of the work before a hand-off and after it (R11): it leaves as what the connector carries, else as
 * what the shape it leaves makes, else as it was; and it shows as what the shape it comes to makes when it
 * goes straight through that shape. Against the arrow nothing changes.
 */
function kindsAlong(graph: FactoryGraph, link: Link, back: boolean, was: WorkKindId): { before: WorkKindId; after: WorkKindId } {
  if (back) return { before: was, after: was }
  const to = graph.stations.get(link.to)
  let after: WorkKindId = link.carries || graph.stations.get(link.from)?.makes || was
  if (to && straightThrough(to) && to.makes) after = to.makes
  return { before: was, after }
}

/**
 * True when the way of work that goes well leads from one shape to another, however many shapes lie between:
 * work that stands at the second has come by the first. A way back in the drawing says nothing of that (a
 * reviewer who sends work back to the agent has not seen the work the agent gives up on).
 */
function leadsTo(graph: FactoryGraph, from: Station, to: Station): boolean {
  const seen = new Set<StationId>([from.id])
  const walk: Station[] = [from]
  for (let i = 0; i < walk.length; i++) {
    for (const link of flowsOf(graph, walk[i])) {
      // A hand-off that asks for an outcome that says no (failed, sent back with changes, gave up) is a way back:
      // it leads round the line, not along it.
      if (saysNo(link.on)) continue
      if (link.to === to.id) return true
      const next = seen.has(link.to) ? undefined : graph.stations.get(link.to)
      if (!next) continue
      seen.add(next.id)
      walk.push(next)
    }
  }
  return false
}

/* ---------------------------------------------------------------- from a way on */

/**
 * The step that takes a way on, with its sentence as its caption, for a caller that knows more than the
 * drawing says (Story's actions have the run): `context` gives what is known, and the rest is read from the
 * drawing as `stepFor` reads it.
 *
 * - `before`: what the lead is now. Used for a hand-off of the work itself; a call is called by what its
 *   connector carries (a request when it carries nothing), and new work from a source by what the source makes.
 * - `after`: by R11 from `before`, unless given.
 * - `first`: the first step of the story that moves. It is written as the first row of 9.6 ("A request comes in
 *   at …") where the hop leaves a source, and as the hop it is anywhere else (`comesIn`). Unless given: true for
 *   new work, and for the lead's own hand-off out of a source, which it leaves once.
 * - `been`: the work has been at the shape it goes to ("goes back to"). Unless given: true when the way of work
 *   that goes well leads from that shape to the one the hop leaves, and for a hop against its arrow. A way back
 *   in the drawing alone does not say so: "Gave up at Coding agent. The task goes to Reviewer."
 * - `passedOn`: unless given, true for a way out of a shape the last step called, and for a call picked up
 *   from where it waits.
 */
export function stepAlong(doc: ArchDocument, graph: FactoryGraph, way: WayOn, context: Partial<StepContext> = {}): ScenarioStep {
  const hop: StepHop = { ...way.hop }
  const link = linkOfHop(graph, hop)
  const known: StepContext = { before: 'task', after: 'task' }
  if (link?.role === 'call') {
    known.before = known.after = link.carries || 'request'
  } else if (link) {
    const back = hop.back === true
    const from = graph.stations.get(back ? link.to : link.from)
    const to = graph.stations.get(back ? link.from : link.to)
    // The lead's kind is the caller's to say only of a hop the lead itself makes: new work is what its source makes.
    const own = way.kind === 'next' && context.before !== undefined
    const was = own ? (context.before as WorkKindId) : from ? standsAs(graph, from) : 'task'
    const kinds = kindsAlong(graph, link, back, was)
    known.before = kinds.before
    known.after = own && context.after !== undefined ? context.after : kinds.after
    if (context.been ?? (back || (from !== undefined && to !== undefined && from !== to && leadsTo(graph, to, from)))) known.been = true
    if ((context.first ?? (way.kind === 'newWork' || way.kind === 'next')) && comesIn(graph, link, back)) known.first = true
  }
  if (context.passedOn ?? (way.kind === 'nested' || way.kind === 'pickUp')) known.passedOn = true
  if (context.inside) known.inside = context.inside
  return { id: newId('st'), hops: [hop], say: describeStep(doc, graph, [hop], known) }
}

/**
 * The step that takes a way on, with its sentence as its caption: `stepAlong` with nothing known but the
 * drawing. Before the hop the work is what the shape it leaves makes when work goes straight through it, else
 * the nearest kind made upstream along hand-offs, else a task; after it, what R11 makes of that.
 */
export function stepFor(doc: ArchDocument, graph: FactoryGraph, way: WayOn): ScenarioStep {
  return stepAlong(doc, graph, way)
}

/* ------------------------------------------------------------ from the selection */

/** A scenario's name is one line of 200 characters at most: each of the two names in it gets this many. */
const NAME_PART = 90
/** How deep the calls of a called shape are followed: an agent asks a gateway, the gateway asks a model. */
const CALLS_DEEP = 3

function nameOf(station: Station): string {
  const name = station.label.replace(/\s+/g, ' ').trim() || 'a shape with no name'
  return name.length > NAME_PART ? `${name.slice(0, NAME_PART - 1).trimEnd()}…` : name
}

/** The name, or the name with the first number from 2 up that no scenario of the document has. */
function freeName(doc: ArchDocument, name: string): string {
  const taken = new Set(scenariosOf(doc).map((scenario) => scenario.name))
  if (!taken.has(name)) return name
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`
}

/** The shortest way along hand-offs from one shape to another, by the connectors drawn first; null when there is none. `good`: none for a bad outcome. */
function wayAlongFlows(graph: FactoryGraph, from: Station, target: Station, good: boolean): Link[] | null {
  const came = new Map<StationId, Link | null>([[from.id, null]])
  const walk: Station[] = [from]
  for (let i = 0; i < walk.length; i++) {
    const at = walk[i]
    if (at.id === target.id) {
      const way: Link[] = []
      for (let link = came.get(at.id); link; link = came.get(link.from)) way.push(link)
      return way.reverse()
    }
    for (const link of flowsOf(graph, at)) {
      if ((good && isBadOutcome(link.on)) || came.has(link.to)) continue
      const next = graph.stations.get(link.to)
      if (!next) continue
      came.set(next.id, link)
      walk.push(next)
    }
  }
  return null
}

/**
 * A scenario told along the selected shapes of the diagram on the stage, and how many of its steps cannot
 * happen on the drawing (what `checkScenario` names). Null when nothing that takes part in a run is selected.
 * The scenario is not put in the document: whoever asks does that.
 *
 * `selection`: ids in the open diagram. What is selected is the shapes, in the order they were selected, and
 * the two ends of every selected connector that carries work.
 *
 * The start is the first of them that starts work and hands it on; else the one of them that no other of them
 * hands work to or asks, by one connector, and that leads on to another of them (the letter of 9.6: "the
 * selected shape no selected shape hands off to"; a hand-off that asks for a bad outcome or a warning is a way
 * back and does not count, so a line selected inside a loop starts at its head: Pull request, CI pipeline and
 * Reviewer agent, in whatever order, start at Pull request; where the far end of a selected connector would be
 * a second such shape, the one that was selected as a shape starts, since a marquee catches connectors by their
 * labels); else, where that names no shape or several (two shapes with an unselected one between), the first
 * that no other of them can get work to, along hand-offs and calls, however many shapes lie between; else the
 * first. Of two that would do, one that leads to another selected shape comes before one that leads nowhere.
 *
 * One shape: one piece of work from it, no steps, and the work finds its own way. Several: a walk from the
 * start. At each shape first its calls to selected shapes, in the order drawn, and the calls those make
 * straight after; then its hand-off: a selected connector out of it, else the hand-off to a selected shape
 * the walk has not come to, else the shortest way along hand-offs to the next selected shape in the order of
 * selection, a step for each hop. That holds at every shape the walk comes to, so a way of several hops turns
 * off where a shape on it has a selected connector out, or a hand-off to a selected shape not yet visited.
 *
 * The walk tells the work that goes well: a way that takes no hand-off for a bad outcome (failed, rejected,
 * gave up) comes before a shorter one that does, and such a hand-off is taken only when it is selected or when
 * no other way leads on. A selected shape that no hand-off leads to is reached the way work reaches it: by the
 * call that asks it, through an inbox to the person who answers. The walk stops when no selected shape is left
 * to reach.
 *
 * Every step has its sentence as its caption (`describeStep`), with the kinds the drawing gives the work along
 * the walk; the first says that work comes in only where the walk starts at a source (`comesIn`), and is the
 * sentence of the hop it is anywhere else. The scenario is named "{start} to {end}", the end being the selected
 * shape the walk came to last (the shape it stopped at, when it came to none); with no steps, for the work and
 * the shape it starts at. A selection nothing joins is one piece of work from its start.
 */
export function stepsFromSelection(doc: ArchDocument, graph: FactoryGraph, selection: { nodes: ID[]; edges: ID[] }): { scenario: Scenario; cannotHappen: number } | null {
  const scope = trailOf(doc)
    .map((frame) => frame.viaNodeId)
    .join('/')
  const diagram: ID | undefined = doc.openDiagramId || undefined
  const idHere = (id: ID): string => (scope === '' ? id : `${scope}/${id}`)

  const picked: Station[] = []
  const pick = (station: Station | undefined): void => {
    if (station && station.role !== 'none' && !picked.includes(station)) picked.push(station)
  }
  for (const id of selection.nodes ?? []) pick(graph.stations.get(idHere(id)))
  /** The shapes that were selected themselves; the far end of a selected connector is told along, and is in `picked` only. */
  const shapes = new Set<StationId>(picked.map((station) => station.id))
  const pickedLinks = new Set<LinkId>()
  for (const id of selection.edges ?? []) {
    const link = graph.links.get(idHere(id))
    if (!link || (link.role !== 'flow' && link.role !== 'call')) continue
    pickedLinks.add(link.id)
    pick(graph.stations.get(link.from))
    pick(graph.stations.get(link.to))
  }
  if (picked.length === 0) return null
  const pickedIds = new Set<StationId>(picked.map((station) => station.id))

  // What each selected shape can get work to, along hand-offs and calls, however many shapes lie between.
  const reaches = new Map<StationId, Set<StationId>>()
  for (const from of picked) {
    const seen = new Set<StationId>()
    const walk: Station[] = [from]
    for (let i = 0; i < walk.length; i++) {
      for (const id of [...walk[i].flows, ...walk[i].calls]) {
        const to = graph.links.get(id)?.to
        const next = to === undefined || seen.has(to) ? undefined : graph.stations.get(to)
        if (!next) continue
        seen.add(next.id)
        walk.push(next)
      }
    }
    reaches.set(from.id, seen)
  }
  const leads = (station: Station): boolean => picked.some((other) => other !== station && reaches.get(station.id)?.has(other.id) === true)
  const upstream = picked.filter((station) => !picked.some((other) => other !== station && reaches.get(other.id)?.has(station.id) === true))
  const starts = picked.filter((station) => station.role === 'source' && station.flows.length > 0)
  // "The selected shape no selected shape hands off to" (9.6), asked of one connector: a hand-off that goes well,
  // or a call. A way back does not count, or round a loop every selected shape would be handed to and none start.
  const givenWork = new Set<StationId>()
  for (const from of picked) {
    for (const id of [...from.flows, ...from.calls]) {
      const link = graph.links.get(id)
      if (link && link.to !== from.id && pickedIds.has(link.to) && (link.role === 'call' || !saysNo(link.on))) givenWork.add(link.to)
    }
  }
  const heads = picked.filter((station) => !givenWork.has(station.id) && leads(station))
  // A marquee catches a connector by its label: where its far end would be a second head, the shape that was selected starts.
  const ownHeads = heads.filter((station) => shapes.has(station.id))
  const head = heads.length === 1 ? heads[0] : ownHeads.length === 1 ? ownHeads[0] : undefined
  const start = starts.find(leads) ?? starts[0] ?? head ?? upstream.find(leads) ?? upstream[0] ?? picked.find(leads) ?? picked[0]
  const refOf = (station: Station): NodeRef => (diagram === undefined ? { node: station.nodeId } : { node: station.nodeId, diagram })

  /** One connector of the walk: `lead` when the work itself travels it; false for a call, and for what passes a call on. */
  interface Hop {
    link: Link
    lead: boolean
  }
  /** The walk so far, and whether the work had been at the shape each hop leads to. */
  const walked: Array<Hop & { been: boolean }> = []
  const room = (): boolean => walked.length < FACTORY_LIMITS.steps
  const travelled = new Set<LinkId>()
  const reached = new Set<StationId>([start.id])
  /** The selected shape the walk came to last: what the scenario is named for. */
  let end: Station = start
  /** The shape the last step arrived at, selected or not: the name's end when the walk came to no selected shape. */
  let last: Station = start
  const take = (link: Link, lead: boolean): Station | undefined => {
    travelled.add(link.id)
    walked.push({ link, lead, been: reached.has(link.to) })
    const to = graph.stations.get(link.to)
    if (to) {
      reached.add(to.id)
      last = to
      if (pickedIds.has(to.id) && to.id !== start.id) end = to
    }
    return to
  }
  /** The connectors among these that the walk has not travelled, in the order drawn. */
  const fresh = (ids: readonly LinkId[]): Link[] => {
    const out: Link[] = []
    for (const id of ids) {
      const link = graph.links.get(id)
      if (link && !travelled.has(link.id)) out.push(link)
    }
    return out
  }
  /**
   * What a call does once it has reached a shape: the calls that shape makes to selected shapes, and, at a
   * waiting place, the hand-off that passes the call on to a selected shape that serves it (an inbox, then
   * the person who answers).
   */
  const asked = (at: Station, depth: number): void => {
    if (depth >= CALLS_DEEP) return
    calls(at, depth)
    if (at.role !== 'wait') return
    for (const link of fresh(at.flows)) {
      if (!room()) return
      if (travelled.has(link.id) || !pickedIds.has(link.to) || reached.has(link.to)) continue
      const to = take(link, false)
      if (to) asked(to, depth + 1)
    }
  }
  /** The calls a shape makes to selected shapes, in the order drawn, and what each of those does straight after. */
  const calls = (from: Station, depth: number): void => {
    for (const link of fresh(from.calls)) {
      if (!room()) return
      if (travelled.has(link.id) || !pickedIds.has(link.to)) continue
      const to = take(link, false)
      if (to) asked(to, depth + 1)
    }
  }

  /**
   * The shortest way to a shape that work reaches only by being asked for: the work goes on by hand-offs, then
   * a call goes to what a shape asks, on to what that asks, and through a waiting place to whoever serves it.
   */
  const wayThroughCalls = (from: Station, target: Station): Hop[] | null => {
    const key = (id: StationId, lead: boolean): string => `${lead ? 'w' : 'c'}:${id}`
    const came = new Map<string, { before: string; hop: Hop } | null>([[key(from.id, true), null]])
    const walk: Array<{ at: Station; lead: boolean }> = [{ at: from, lead: true }]
    for (let i = 0; i < walk.length; i++) {
      const { at, lead } = walk[i]
      if (i > 0 && at.id === target.id) {
        const way: Hop[] = []
        for (let step = came.get(key(at.id, lead)); step; step = came.get(step.before)) way.push(step.hop)
        return way.reverse()
      }
      const next: Hop[] = []
      if (lead || at.role === 'wait') for (const link of fresh(at.flows)) next.push({ link, lead })
      for (const link of fresh(at.calls)) next.push({ link, lead: false })
      for (const hop of next) {
        const to = graph.stations.get(hop.link.to)
        if (!to || came.has(key(to.id, hop.lead))) continue
        came.set(key(to.id, hop.lead), { before: key(at.id, lead), hop })
        walk.push({ at: to, lead: hop.lead })
      }
    }
    return null
  }

  /**
   * The hand-off a shape itself says to take: a selected connector out of it, else its hand-off to a selected
   * shape the walk has not come to. One taken for a bad outcome is taken only when it was selected: the
   * search for a way finds it when nothing else leads on.
   */
  const ownWay = (at: Station): Link | undefined => {
    const outs = fresh(at.flows)
    return outs.find((link) => pickedLinks.has(link.id)) ?? outs.find((link) => pickedIds.has(link.to) && !reached.has(link.to) && !isBadOutcome(link.on))
  }
  /** The way on to a selected shape: one that goes well, else the shortest, else through the calls that ask for it. */
  const wayTo = (from: Station, target: Station): Hop[] | null => {
    if (from.id !== target.id) {
      const links = wayAlongFlows(graph, from, target, true) ?? wayAlongFlows(graph, from, target, false)
      if (links && links.length > 0) return links.map((link) => ({ link, lead: true }))
    }
    return wayThroughCalls(from, target)
  }

  let here = start
  if (picked.length > 1) {
    while (room()) {
      calls(here, 0)
      let way: Hop[] | null = null
      const chosen = ownWay(here)
      if (chosen) way = [{ link: chosen, lead: true }]
      else {
        for (const target of picked) {
          if (reached.has(target.id)) continue
          const found = wayTo(here, target)
          if (found && found.length > 0) {
            way = found
            break
          }
        }
      }
      if (way === null) break
      let deep = 0
      for (let i = 0; i < way.length && room(); i++) {
        const to = take(way[i].link, way[i].lead)
        if (!to) break
        if (!way[i].lead) {
          deep++
          // Where the call ends, it goes on to the selected shapes it asks or is passed to.
          if (i === way.length - 1) asked(to, deep)
          continue
        }
        here = to
        // The way goes on from here with a call: the work stays, and asks.
        if (i === way.length - 1 || !way[i + 1].lead) continue
        // What a shape on the way says itself comes before the way: the walk goes on from it.
        if (ownWay(to)) break
        // A shape the way only passes makes its calls to selected shapes as well, before the work goes on.
        calls(to, 0)
      }
    }
  }

  // The words: what the work is along the walk, as the drawing has it, and one sentence for each hop.
  let kind = standsAs(graph, start)
  const steps: ScenarioStep[] = walked.map((one, index) => {
    const hop: StepHop = diagram === undefined ? { edge: one.link.edgeId } : { edge: one.link.edgeId, diagram }
    const context: StepContext = { before: kind, after: kind }
    if (one.link.role === 'call') {
      context.before = context.after = one.link.carries || 'request'
      // The step before was a call into the shape this call leaves: it passes the call on.
      const before = index > 0 ? walked[index - 1] : undefined
      if (before && !before.lead && before.link.to === one.link.from) context.passedOn = true
    } else if (!one.lead) {
      // A call is taken on from where it waits: someone picks it up.
      context.passedOn = true
    } else {
      const kinds = kindsAlong(graph, one.link, false, kind)
      context.before = kinds.before
      context.after = kind = kinds.after
      if (one.been) context.been = true
      // "The first hop, out of a source" (9.6): a walk that starts at any other shape tells its first hop as the hop it is.
      if (index === 0 && comesIn(graph, one.link)) context.first = true
    }
    return { id: newId('st'), hops: [hop], say: describeStep(doc, graph, [hop], context) }
  })

  // Named for the selected shape the walk came to last; a walk that came to none (it was cut short) for where it stopped.
  const named = end !== start ? end : last
  const name = steps.length === 0 ? `One ${kindName(doc, start.makes || 'task')} from ${nameOf(start)}` : `${nameOf(start)} to ${nameOf(named)}`
  const scenario = createScenario({
    name: freeName(doc, name),
    about: 'Told along the selected shapes.',
    load: 'one',
    starts: [{ at: refOf(start), when: 0 }],
    steps,
    changes: [],
    expects: [],
    clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
  })
  const broken = new Set<ID>()
  for (const problem of checkScenario(graph, scenario)) if ('scenario' in problem.at && problem.at.step !== undefined) broken.add(problem.at.step)
  return { scenario, cannotHappen: broken.size }
}
