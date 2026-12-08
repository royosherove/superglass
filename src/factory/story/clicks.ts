import type { EdgeRef, ID, NodeRef, Scenario, StationId, StepHop } from '../../model/types'
import { passedOver } from '../engine/passedOver'
import { startOf } from '../engine/toldSteps'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { followers, insertSteps, recordingWays, routesTo, stepsFor } from './path'
import type { RecordingWay } from './path'

/**
 * What a click adds to a story while it is recorded (docs/design/ai-factory-story.md, 4.4, rules 3 to 9, 11 and
 * 12): the one decision behind a click on the stage, Shift+7 on the selection and a choice of the list "Ways
 * on". Pure: it reads the graph and the scenario and says what to do; src/ui/factory/story/recording.ts does it.
 *
 * It never invents a step. Every step it gives is a way `recordingWays` offers, or a chain of hand-offs that begins
 * with one and goes on from shape to shape, and before it says "add" it tells the story with the new steps in
 * it (`checkScenario`, the engine's own word on what can happen): a step the engine would pass over is never
 * added, and one that would leave later steps behind is asked about first.
 */

/** The most hops a click adds at once; a longer chain is offered, not taken (rule 6). */
export const CHAIN_AT_ONCE = 6

/** What the stage card asks before anything is added: the four cases of the view's `Asking`, under the same names. */
export type ClickAsking =
  /** Several connectors lead to the shape clicked. */
  | { kind: 'which'; ways: RecordingWay[] }
  /** The shape is more than six hand-offs away. */
  | { kind: 'far'; way: RecordingWay }
  /** No connector leads there. Both shapes are in the diagram of the shape clicked. */
  | { kind: 'connect'; from: NodeRef; to: NodeRef }
  /** A hand-off in the middle of a story: `lost` steps after it would no longer follow. */
  | { kind: 'replace'; way: RecordingWay; lost: number }

/** What a click does. */
export type Click =
  /** The work starts at this shape. */
  | { do: 'start'; at: NodeRef }
  /** The steps of this way are added. `other`: a chain just as short that was not taken, for the toast to name. */
  | { do: 'add'; way: RecordingWay; other?: RecordingWay }
  /** A caption with nothing moving, pointing at this shape. */
  | { do: 'note'; at: NodeRef }
  /** The stage card asks first. */
  | { do: 'ask'; asking: ClickAsking }
  /** Nothing is added, and this is why. */
  | { do: 'say'; text: string }

const say = (text: string): Click => ({ do: 'say', text })

function sameRef(a: NodeRef, b: NodeRef): boolean {
  return a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)
}

function sameHop(a: StepHop, b: StepHop): boolean {
  return a.edge === b.edge && (a.diagram ?? null) === (b.diagram ?? null) && !!a.back === !!b.back
}

/** A shape as a scenario names it. */
function refOf(station: Station): NodeRef {
  return station.diagram ? { node: station.nodeId, diagram: station.diagram } : { node: station.nodeId }
}

/** A reference with nothing in it but what a file keeps. */
function plain(ref: NodeRef): NodeRef {
  return ref.diagram ? { node: ref.node, diagram: ref.diagram } : { node: ref.node }
}

/** Every copy of a shape: one in the main diagram, one for each shape that opens the diagram it is in. */
function shapesNamed(graph: FactoryGraph, ref: NodeRef): Station[] {
  const diagram = ref.diagram ?? null
  const out: Station[] = []
  for (const station of graph.stations.values()) {
    if (station.nodeId === ref.node && station.diagram === diagram) out.push(station)
  }
  return out
}

function connectorsNamed(graph: FactoryGraph, ref: EdgeRef): Link[] {
  const diagram = ref.diagram ?? null
  const out: Link[] = []
  for (const link of graph.links.values()) {
    if (link.edgeId === ref.edge && link.diagram === diagram) out.push(link)
  }
  return out
}

function nameOf(station: Station | undefined): string {
  return station?.label || 'that shape'
}

function nameAt(graph: FactoryGraph, ref: NodeRef): string {
  return nameOf(shapesNamed(graph, ref)[0])
}

/** "A", "A and B", "A, B and C". */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** The story has a beginning: a step, or a start somebody chose. Until then a click says where the work starts (rule 3). */
function begun(scenario: Scenario): boolean {
  return scenario.steps.length > 0 || scenario.starts.length > 0
}

function shapesAt(graph: FactoryGraph, at: readonly StationId[]): Station[] {
  const out: Station[] = []
  for (const id of at) {
    const station = graph.stations.get(id)
    if (station) out.push(station)
  }
  return out
}

/** A shape stands in the diagram inside another, however deep. */
function isInside(graph: FactoryGraph, station: Station, door: Station): boolean {
  for (let up = station.parent; up !== null; up = graph.stations.get(up)?.parent ?? null) if (up === door.id) return true
  return false
}

/** Two shapes stand in the same copy of the same diagram. */
function together(a: Station, b: Station): boolean {
  return a.diagram === b.diagram && a.parent === b.parent
}

/**
 * Where a chain to a shape may set out from: a shape the work is at in the same diagram, the entries of a shape
 * the work is at whose diagram it is in (the work goes in there, I1), and the shape whose diagram the work is
 * inside when the click is outside it (rule 11: the next click outside is a hop out of the shape).
 */
function setOutPoints(graph: FactoryGraph, here: readonly Station[], to: Station): Station[] {
  const out: Station[] = []
  const add = (station: Station | undefined): void => {
    if (station && !out.includes(station)) out.push(station)
  }
  for (const station of here) {
    if (together(station, to)) {
      add(station)
    } else if (to.parent === station.id) {
      for (const entry of station.inner?.entries ?? []) add(graph.stations.get(entry))
    } else {
      for (let up = station.parent; up !== null; ) {
        const outer = graph.stations.get(up)
        if (!outer) break
        if (together(outer, to)) add(outer)
        up = outer.parent
      }
    }
  }
  return out
}

/** One of the ways on is a hand-off that travels this hop first, neither against an arrow nor as new work from a source. */
function leadsOnWith(ways: readonly RecordingWay[], hop: StepHop): boolean {
  return ways.some(
    (way) => way.role === 'flow' && way.kind !== 'back' && way.kind !== 'newWork' && way.kind !== 'route' && (way.hops[0] ?? []).some((first) => sameHop(first, hop)),
  )
}

/**
 * The chains of hand-offs to a shape, the shortest first and among those the one drawn first. `open`: those
 * whose first hop is a way on (after it every hop leaves the shape the work has just reached). `shut`: connectors
 * do lead there, but the story cannot take the first of them from where it is.
 */
function chainsTo(graph: FactoryGraph, ways: readonly RecordingWay[], here: readonly Station[], copies: readonly Station[]): { open: RecordingWay[]; shut: RecordingWay[] } {
  const open: RecordingWay[] = []
  const shut: RecordingWay[] = []
  for (const to of copies) {
    for (const from of setOutPoints(graph, here, to)) {
      if (from === to) continue
      for (const chain of routesTo(graph, from.id, to.id)) {
        const first = chain.hops[0]?.[0]
        if (first) (leadsOnWith(ways, first) ? open : shut).push(chain)
      }
    }
  }
  // Array.prototype.sort is stable: chains of one length stay in the order they were found.
  const byLength = (a: RecordingWay, b: RecordingWay): number => a.hops.length - b.hops.length
  return { open: open.sort(byLength), shut: shut.sort(byLength) }
}

/** A call leads straight from where the work can set out to the shape. */
function isCalledFrom(graph: FactoryGraph, here: readonly Station[], copies: readonly Station[]): boolean {
  for (const to of copies) {
    for (const from of setOutPoints(graph, here, to)) {
      if (from.calls.some((id) => graph.links.get(id)?.to === to.id)) return true
    }
  }
  return false
}

/**
 * The shape of a diagram that work at a shape is seen at: the shape itself, or the one whose diagram it is inside
 * (work that rests at the way in of the diagram inside Infra agent is at Infra agent for whoever looks at the
 * diagram Infra agent is in). When it is in neither, the shape of the main diagram it is at or inside.
 */
function seenIn(graph: FactoryGraph, station: Station, diagram: ID | null): Station {
  let outer = station
  for (let one: Station | undefined = station; one; one = one.parent === null ? undefined : graph.stations.get(one.parent)) {
    if (one.diagram === diagram) return one
    outer = one
  }
  return outer
}

/** Where the work is, in words, by the shapes seen in the diagram of what was clicked: for a click that adds nothing. */
function whereItIs(graph: FactoryGraph, here: readonly Station[], diagram: ID | null): string {
  if (here.length === 0) return 'The work is nowhere at this point of the story'
  const names: string[] = []
  for (const station of here) {
    const name = nameOf(seenIn(graph, station, diagram))
    if (!names.includes(name)) names.push(name)
  }
  return `The work is at ${listed(names)}`
}

/** What a click that could not be taken ends on, after the reason. */
export const NOTHING_ADDED = ' Nothing was added.'

/**
 * Why a way cannot be taken, in words: the engine, told the story with the step in it, passes a step over. (A
 * diagram that several shapes open is no reason any more: each of them has its own copy, the core's I4, and a
 * step inside is told in the one the work is in.)
 */
const CANNOT_GO = 'The work cannot go that way from here.'

/**
 * What taking a way does: its steps are added after step `afterStep`. In the middle of a story (rule 12) a
 * hand-off asks first, because the steps after it would no longer follow; a call and new work from a source are
 * put in as they are, unless the story told with them in it shows that a later step can then no longer happen.
 * A way that the engine would pass over, or that would leave a step before it behind, adds nothing.
 */
export function taking(graph: FactoryGraph, scenario: Scenario, afterStep: number, way: RecordingWay, other?: RecordingWay): Click {
  const middle = afterStep < scenario.steps.length - 1
  const lost = middle ? followers(graph, scenario, afterStep) : 0
  if (lost > 0 && way.role === 'flow' && way.kind !== 'newWork') return { do: 'ask', asking: { kind: 'replace', way, lost } }
  // The story is told with the new steps in it: what the engine then passes over that it did not before.
  const fresh = stepsFor(way)
  const before = passedOver(graph, scenario)
  const after = passedOver(graph, insertSteps(scenario, afterStep, fresh))
  const behind = new Set([...after].filter((id) => !before.has(id)))
  if (behind.size > 0) {
    const mine = fresh.some((step) => behind.has(step.id))
    const earlier = scenario.steps.slice(0, Math.max(0, afterStep + 1)).some((step) => behind.has(step.id))
    if (mine || earlier || lost === 0) return say(CANNOT_GO + NOTHING_ADDED)
    return { do: 'ask', asking: { kind: 'replace', way, lost } }
  }
  return other ? { do: 'add', way, other } : { do: 'add', way }
}

function onShape(graph: FactoryGraph, scenario: Scenario, afterStep: number, at: readonly StationId[], target: NodeRef): Click {
  const copies = shapesNamed(graph, target)
  if (copies.length === 0) return say('No work can reach that shape, so a story cannot go there.')
  if (copies.every((station) => station.role === 'none')) return say(`${nameOf(copies[0])} takes no part in a run, so the work cannot go there.`)
  // Rule 3.
  if (!begun(scenario)) return { do: 'start', at: plain(target) }
  const here = shapesAt(graph, at)
  // Rule 9: the shape the work is at, or the shape whose diagram it is inside.
  if (here.some((station) => sameRef(refOf(station), target) || copies.some((copy) => isInside(graph, station, copy)))) return { do: 'note', at: plain(target) }
  // The shape the work goes in at, inside a shape it is at, is where it stands on this diagram.
  if (here.some((station) => (station.inner?.entries ?? []).some((entry) => copies.some((copy) => copy.id === entry)))) {
    return say(`The work comes in at ${nameOf(copies[0])}. Click the shape it goes to next.`)
  }
  const ways = recordingWays(graph, scenario, afterStep, at)
  // Rules 4 and 5: one connector away, along its arrow.
  const leading = ways.filter((way) => way.kind !== 'route' && way.kind !== 'newWork' && sameRef(way.to, target))
  const forward = leading.filter((way) => way.kind !== 'back')
  if (forward.length === 1) return taking(graph, scenario, afterStep, forward[0])
  if (forward.length > 1) return { do: 'ask', asking: { kind: 'which', ways: forward } }
  // Against an arrow only when nothing else leads there (rule 4): neither a connector nor a chain the click adds at once.
  const against = leading.filter((way) => way.kind === 'back')
  // Rule 6: further away.
  const chains = chainsTo(graph, ways, here, copies)
  const [chain, next] = chains.open
  if (chain && (against.length === 0 || chain.hops.length <= CHAIN_AT_ONCE)) {
    if (chain.hops.length > CHAIN_AT_ONCE) return { do: 'ask', asking: { kind: 'far', way: chain } }
    const along = taking(graph, scenario, afterStep, chain, next && next.hops.length === chain.hops.length ? next : undefined)
    // A chain the engine will not take leaves the way against the arrow, where there is one.
    if (along.do !== 'say' || against.length === 0) return along
  }
  if (against.length === 1) return taking(graph, scenario, afterStep, against[0])
  if (against.length > 1) return { do: 'ask', asking: { kind: 'which', ways: against } }
  // Connectors do lead there, but the story cannot take the first of them from here: another would not help.
  if (chains.shut.length > 0 || isCalledFrom(graph, here, copies)) return say(CANNOT_GO + NOTHING_ADDED)
  // Rule 7: no way there. A connector can be drawn only between two shapes of the diagram that was clicked.
  for (const to of copies) {
    const [from] = setOutPoints(graph, here, to)
    if (from && from !== to) return { do: 'ask', asking: { kind: 'connect', from: refOf(from), to: plain(target) } }
  }
  const where = whereItIs(graph, here, target.diagram ?? null)
  return say(here.length === 0 ? `${where}, so there is nowhere to go on from.` : `${where}, which is not in this diagram.`)
}

function onConnector(graph: FactoryGraph, scenario: Scenario, afterStep: number, at: readonly StationId[], target: EdgeRef): Click {
  const copies = connectorsNamed(graph, target)
  if (copies.length === 0) return say('No work can reach that connector, so a story cannot go along it.')
  const [link] = copies
  if (link.role === 'link') return say('Nothing travels along this connector: it is a relation.')
  if (link.role === 'uses') return say('Nothing travels along this connector: it says what a shape uses.')
  if (!begun(scenario)) return say('Click the shape the work starts at first.')
  // Rule 8: it starts where the work is (or where a call of the last step is), or at a source no told work is at.
  const hop: StepHop = target.diagram ? { edge: target.edge, diagram: target.diagram } : { edge: target.edge }
  const along = recordingWays(graph, scenario, afterStep, at).find(
    (way) => way.kind !== 'route' && way.kind !== 'back' && (way.hops[0] ?? []).some((first) => sameHop(first, hop)),
  )
  if (along) return taking(graph, scenario, afterStep, along)
  // Otherwise the card says where the work is (rule 8), by the shape it is seen at in the diagram that was clicked.
  return say(`${whereItIs(graph, shapesAt(graph, at), target.diagram ?? null)}. This connector starts at ${nameOf(graph.stations.get(link.from))}.`)
}

/**
 * What a click on a shape or a connector does while a story is recorded. `afterStep`: the step on the stage (-1:
 * the start, before the first); `at`: where the work is once that step has happened (`whereIsTheWork`).
 * `target` carries the `diagram` of the diagram on the stage when that is one inside a shape (rule 11).
 */
export function clickOn(graph: FactoryGraph, scenario: Scenario, afterStep: number, at: readonly StationId[], target: NodeRef | EdgeRef): Click {
  return 'edge' in target ? onConnector(graph, scenario, afterStep, at, target) : onShape(graph, scenario, afterStep, at, target)
}

/** What the stage card asks, as a sentence. */
export function questionOf(graph: FactoryGraph, asking: ClickAsking): string {
  switch (asking.kind) {
    case 'which':
      return 'Which way?'
    case 'far':
      return `${nameAt(graph, asking.way.to)} is ${asking.way.hops.length} steps away, ${asking.way.label}.`
    case 'connect':
      return `No connector leads from ${nameAt(graph, asking.from)} to ${nameAt(graph, asking.to)}.`
    case 'replace':
      return asking.lost === 1 ? 'The step after this one no longer follows. Replace it?' : `The ${asking.lost} steps after this one no longer follow. Replace them?`
  }
}

/** The shape a way sets out from: where its first connector starts, or ends when the hop goes against the arrow. Null when the connector is gone. */
export function setsOutFrom(graph: FactoryGraph, way: RecordingWay): NodeRef | null {
  const hop = way.hops[0]?.[0]
  if (!hop) return null
  const [link] = connectorsNamed(graph, hop)
  const station = link ? graph.stations.get(startOf(link, hop)) : undefined
  return station ? refOf(station) : null
}
