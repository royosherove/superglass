import { flattenToRoot, subDiagramsOf } from '../../../model/diagrams'
import type { DiagramContent, EdgeRef, FactoryRun, NodeRef, RunItem, ScenarioChange, Seconds, StationId, WhatIf } from '../../../model/types'
import { comesFrom, goesTo, usesOf } from '../../engine'
import type { FactoryGraph, Link, Station } from '../../engine'
import { saysNo } from '../../engine/problems'
import { servedBy, THRESHOLDS, unitWords } from '../../findings'
import { expand, offerOf, tryAllHours, tryLetGo } from '../../simulate'
import { groundOf, sayKind } from '../../waits'
import type { ConstraintKind } from '../../waits'
import { formatCount, formatShare, formatSpan } from '../../words'
import { callHoldsWords, FREE_ITS_PLACE, TRY_FREE_ITS_PLACE } from '../../words/callWaits'
import { gained } from '../proof'
import type { Kept, Offer, Play, PlayContext, Tried } from '../types'
import { allLead, ALREADY_DRAWN, ALREADY_IN_SCENARIO, ALREADY_IN_WHAT_IF, alreadySo, bottleneckOf, feeding, inForceAt, linkRefOf, makerOf, nameOf, nobodySet, NONE_NAMED, refOf } from './reads'

/*
 * The things to try under "2 Get the most out of it" (ai-factory-toc.md, T5.1 to T5.3): plays 3 to 13 of T5.3's
 * table, in its order. Nothing is bought here: each asks what the bottleneck does that it need not.
 *
 * A play is one function: it answers an offer, or the reason it does not fit, in a sentence. It is offered only
 * for the bottleneck (C of T5.3: `Constraint.at`, and where the run keeps up the shape most of the waiting is
 * for) or for what feeds it, never for a shape picked by its own numbers; its numbers are `THRESHOLDS`'; and it
 * is not offered when its change is in force already. A ready-made change is made by its one writer (`expand` of
 * Simulate's face, by the id of its row); Simulate's own things to try are asked of their own rules
 * (`tryAllHours`, `tryLetGo`). What `usual` reads is said at each play: the numbers its own condition reads.
 *
 * What every play of the playbook reads the same way (which shape is C, what feeds it, "the maker", a number in
 * force, "already so", "nobody set it") is `./reads.ts`'s, so that two plays never mean two shapes by one word.
 * What only the plays of 1 and 2 read stands here, before the plays; `./find.ts` reads it too.
 */

/* ----------------------------------------------------------------- what a play answers */

/** What a play answers: its offer, or the reason it does not fit. */
export type Answer = Offer | { not: string }

/** The reason a play does not fit, as its answer. */
export const no = (not: string): { not: string } => ({ not })

/** Said by a play that is for the shape most of the waiting is for, when the run keeps up and no wait is a tenth of the lead time. */
export const NO_WAIT = 'No wait is a tenth of the lead time.'
/**
 * The button of an idea (T5.2), which the engine cannot try, and the title of `bottleneck.ask` while an agent can be
 * asked (earlier "Ask the agent"): the question goes into the chat's message box
 * and nothing is sent. With nobody signed in the view's button and the command read "Copy the question".
 */
export const PUT_IN_THE_CHAT = 'Put this question in the chat'

/**
 * T5.4: in this view a Try puts the thing's own what-if on the stage alone and compares it with "No what-if". So
 * where a what-if is on the stage and every number an offer sets is the number of the scenario's own ground
 * already (only that what-if differs), the Try would change nothing: the thing is not offered, and says where the
 * number is set ("The drawing already has this.", "This scenario already has this."). Every play of 1 and 2 answers through this.
 */
export function onItsOwn(ctx: PlayContext, answer: Answer): Answer {
  if ('not' in answer || ctx.whatIf === null || !answer.changes || answer.changes.length === 0) return answer
  const so = alreadySo({ ...ctx, whatIf: null }, answer.changes)
  return so === null ? answer : no(so)
}

/** The three sentences of a change that is in force already (T5.2, and the scenario's own). */
const SO_ALREADY: ReadonlySet<string> = new Set([ALREADY_DRAWN, ALREADY_IN_WHAT_IF, ALREADY_IN_SCENARIO])

/**
 * T5.2: a thing to try is not offered when its change is in force already, and then says so. Its own what-if on
 * the stage (the one a Try marked with its `play`, T5.4), or what "Keep this change and look for the next bottleneck" kept of it, may have
 * moved the bottleneck or left none to name: the thing is then asked of another run than the one it was offered
 * on, and the reason of that run is of a shape it was never for ("No timer holds work at Reviewer." under the
 * result of the timer at an hour). So where it does not fit there it says that it is so already: in this what-if,
 * or in this scenario for as long as the scenario stands on what was kept. A thing that still fits (the next
 * number on top) is offered all the same, and a reason that already says where the number is set is kept. Every
 * play of 1 and 2 answers through this, after `onItsOwn`.
 */
export function soAlready(ctx: PlayContext, id: string, answer: Answer): Answer {
  if (!('not' in answer) || SO_ALREADY.has(answer.not)) return answer
  if (ctx.whatIf !== null && ctx.whatIf.play === id) return no(ALREADY_IN_WHAT_IF)
  return keptOf(ctx, id) ? no(ALREADY_IN_SCENARIO) : answer
}

/** Why a play that is for C has no C to be for. */
export function noneWords(ctx: PlayContext): string {
  return ctx.constraint.none === 'keepsUp' ? NO_WAIT : NONE_NAMED
}

/* ------------------------------------------------------------------------ the shapes */

/**
 * Where the line of C is seen, as Simulate's own things to try read it (T4.4): the waiting place C serves, when
 * the rule says its line stands there (`Constraint.seenAt`, and `servedBy` leads from that place to C); else C
 * itself. In a run in which a rule fails the work `seenAt` is where the work ended, which is no line of C's.
 */
export function lineOf(ctx: PlayContext, c: Station): StationId {
  const seen = ctx.constraint.seenAt
  if (seen === null || seen === c.id) return c.id
  let here = seen
  for (let depth = 0; depth < 8; depth++) {
    if (ctx.graph.stations.get(here)?.role !== 'wait') return c.id
    const next = servedBy(ctx.run, ctx.graph, here)
    if (next === c.id) return seen
    if (next === null) return c.id
    here = next
  }
  return c.id
}

/** The connectors that end at each shape, by what they are in a run. Read once a drawing. */
interface Into {
  flows: Map<StationId, Link[]>
  calls: Map<StationId, Link[]>
  uses: Map<StationId, Link[]>
}
const INTO = new WeakMap<FactoryGraph, Into>()

function intoOf(graph: FactoryGraph): Into {
  let into = INTO.get(graph)
  if (into) return into
  into = { flows: new Map(), calls: new Map(), uses: new Map() }
  for (const link of graph.links.values()) {
    const map = link.role === 'flow' ? into.flows : link.role === 'call' ? into.calls : link.role === 'uses' ? into.uses : null
    if (!map) continue
    // A use ends at the shape that lends the unit: a shape inside its end, where the connector says one (`goesTo`).
    const end = link.role === 'uses' ? goesTo(link) : link.to
    const list = map.get(end)
    if (list) list.push(link)
    else map.set(end, [link])
  }
  INTO.set(graph, into)
  return into
}

const NO_LINKS: readonly Link[] = Object.freeze([])

/** The calls that end at a shape. */
function callsInto(graph: FactoryGraph, id: StationId): readonly Link[] {
  return intoOf(graph).calls.get(id) ?? NO_LINKS
}

/** The shapes that use a shape: the ones that hold a unit of it while they work. */
function usersOf(graph: FactoryGraph, id: StationId): Station[] {
  const out: Station[] = []
  for (const link of intoOf(graph).uses.get(id) ?? NO_LINKS) {
    // The shape that takes the unit: a shape inside the connector's start, where it says one (`comesFrom`).
    const user = graph.stations.get(comesFrom(link))
    if (user && !out.includes(user)) out.push(user)
  }
  return out
}

/**
 * The shapes whose ask waits for one of these shapes: those on a chain of calls that ends there, the nearest
 * first, eight links back at most. A lead agent that asks a tool that asks the inbox waits for whoever serves it.
 */
function askersOf(graph: FactoryGraph, ends: readonly StationId[]): Station[] {
  const out: Station[] = []
  const seen = new Set<StationId>(ends)
  let ring: StationId[] = [...ends]
  for (let depth = 0; depth < 8 && ring.length > 0; depth++) {
    const next: StationId[] = []
    for (const at of ring) {
      for (const link of callsInto(graph, at)) {
        const station = graph.stations.get(link.from)
        if (!station || seen.has(station.id)) continue
        seen.add(station.id)
        out.push(station)
        next.push(station.id)
      }
    }
    ring = next
  }
  return out
}

/** Whether a shape only passes asks on: work reaches it by calls alone, and it makes a call itself (a tool such as "Ask a person"). */
function passesOn(graph: FactoryGraph, id: StationId): boolean {
  const station = graph.stations.get(id)
  if (!station || station.calls.length === 0) return false
  const into = intoOf(graph)
  return (into.calls.get(id)?.length ?? 0) > 0 && (into.flows.get(id)?.length ?? 0) === 0
}

/**
 * The calls by which work is asked of one of these shapes, each the call of the shape whose ask it is: a call
 * that ends there, and, where its caller only passes asks on, the calls that end at that caller instead (eight
 * links back at most). On the reference the mail agent asks the tool "Ask a person", which asks the inbox: how
 * often a person is asked is set on the mail agent's call.
 */
function asksInto(graph: FactoryGraph, ends: readonly StationId[]): Link[] {
  const out: Link[] = []
  const seen = new Set<StationId>(ends)
  let ring: StationId[] = [...ends]
  for (let depth = 0; depth < 8 && ring.length > 0; depth++) {
    const next: StationId[] = []
    for (const at of ring) {
      for (const call of callsInto(graph, at)) {
        if (!passesOn(graph, call.from)) out.push(call)
        else if (!seen.has(call.from)) {
          seen.add(call.from)
          next.push(call.from)
        }
      }
    }
    ring = next
  }
  return out
}

/** Where an ask stands: the shape a call ends at; when that shape only passes the ask on to a waiting place or a person, that one. */
function askedThrough(graph: FactoryGraph, call: Link): StationId {
  const asked = graph.stations.get(call.to)
  if (!asked || asked.role === 'wait' || asked.by === 'person') return call.to
  for (const id of asked.calls) {
    const on = graph.links.get(id)
    const end = on ? graph.stations.get(on.to) : undefined
    if (end && (end.role === 'wait' || end.by === 'person')) return end.id
  }
  return call.to
}

/** The shape a change names. */
function stationAt(graph: FactoryGraph, target: ScenarioChange['target']): Station | null {
  if (!('node' in target)) return null
  for (const station of graph.stations.values()) if (station.nodeId === target.node && station.diagram === (target.diagram ?? null)) return station
  return null
}

/**
 * What stands before a shape, the nearest first: the shapes that feed it (`feeding`: a way back is no way to it)
 * by hand-offs, each with the hand-off it was reached by. `far`: how far back to go. With false, "just before":
 * the shapes whose hand-off leads to it, and through a waiting place in front of it to what leads into that
 * place, since work that stands in an inbox was sent there for whoever serves it. `forward`: only along hand-offs
 * that carry work toward done, so that a shape reached by a way back alone (it comes after, and sends work round
 * again) is not among them.
 */
function before(graph: FactoryGraph, id: StationId, far: boolean, forward = false): Array<{ station: Station; link: Link }> {
  const into = intoOf(graph).flows
  const feeds = feeding(graph, id)
  const out: Array<{ station: Station; link: Link }> = []
  const seen = new Set<StationId>([id])
  let ring: StationId[] = [id]
  for (let depth = 0; depth < (far ? 64 : 8) && ring.length > 0; depth++) {
    const next: StationId[] = []
    for (const at of ring) {
      for (const link of into.get(at) ?? NO_LINKS) {
        // A hand-off that asks for an outcome that says no carries no work toward done: it is a way back (as `feeding` reads one).
        if (forward && saysNo(link.on)) continue
        const station = graph.stations.get(link.from)
        if (!station || seen.has(station.id) || !feeds.has(station.id)) continue
        seen.add(station.id)
        out.push({ station, link })
        if (far || station.role === 'wait') next.push(station.id)
      }
    }
    ring = next
  }
  return out
}

/* ------------------------------------------------------------- the numbers in force */

/** The number in force for a property of a shape or a connector: the what-if's, else the scenario's own, else what is drawn. */
function valueNow(ctx: PlayContext, target: NodeRef | EdgeRef, field: string): unknown {
  return inForceAt(ctx, target, field)?.value
}

/** `nobodySet` for a connector: none of these numbers is stored on it in the drawing, and neither the scenario nor the what-if on the stage sets one. */
function nobodySetOn(ctx: PlayContext, link: Link, fields: readonly string[]): boolean {
  const flat = flattenToRoot(ctx.doc)
  const content: DiagramContent | undefined = link.diagram === null ? flat : subDiagramsOf(flat)[link.diagram]
  const stored = content?.edges[link.edgeId]?.factory as Record<string, unknown> | undefined
  return fields.every((field) => (stored === undefined || stored[field] === undefined) && inForceAt(ctx, linkRefOf(link), field)?.from === 'drawn')
}

/** A ready-made change by the id of its row, at one shape or connector, from the number in force; and why it changes nothing there. */
function readyMade(ctx: PlayContext, preset: string, target: NodeRef | EdgeRef): { changes: ScenarioChange[]; unfit: string | null } {
  const context = { scenario: ctx.scenario, whatIf: ctx.whatIf }
  const changes = expand(preset, ctx.graph, [target], context)
  return { changes, unfit: changes.length > 0 ? null : (offerOf(preset, ctx.graph, [target], context)?.unfit ?? null) }
}

/* ------------------------------------------------------------- measures of the record */

/**
 * How many visits at the shape a hand-off leaves went its way, by the outcomes the run counted there. A hand-off
 * that asks for no outcome takes what no other hand-off of the shape asks for.
 */
function sentAlong(ctx: PlayContext, link: Link): number {
  const row = ctx.run.stations[link.from]
  const from = ctx.graph.stations.get(link.from)
  if (!row || !from) return 0
  if (link.on !== '') return row.outcomes[link.on] ?? 0
  let asked = 0
  for (const id of from.flows) {
    const other = ctx.graph.links.get(id)
    if (other && other.id !== link.id && other.on !== '') asked += row.outcomes[other.on] ?? 0
  }
  return Math.max(0, row.finished - asked)
}

/** The most times one piece of work came to a shape. One pass over the record, kept for as long as the record stands. */
const LAPS = new WeakMap<FactoryRun, { spans: number; at: Map<StationId, number> }>()

function mostLapsAt(run: FactoryRun, at: StationId): number {
  let kept = LAPS.get(run)
  if (!kept || kept.spans !== run.spans.length) {
    kept = { spans: run.spans.length, at: new Map() }
    LAPS.set(run, kept)
  }
  const known = kept.at.get(at)
  if (known !== undefined) return known
  let most = 0
  for (const span of run.spans) {
    if (span.at !== at || span.lap === undefined || span.kind === 'move' || span.via !== undefined) continue
    // An arrival that gave up did no work: the work came back, and that lap was not made.
    const made = span.outcome === 'gaveUp' ? span.lap - 1 : span.lap
    if (made > most && !run.items[span.item]?.call) most = made
  }
  kept.at.set(at, most)
  return most
}

/**
 * Whether a shape's name plainly says many of a thing ("Reviewers", "Coding agents"), so that a verb agrees with
 * it: one of them, as the findings read a name (`unitWords`: "a Cloud computer" of "Cloud computers"), is
 * another word than the name. A name that does not plainly say so is taken as one.
 */
function saysMany(name: string): boolean {
  const one = unitWords(name)
  return /^an? /.test(one) && one.replace(/^an? /, '') !== name.trim()
}

/** Whether work came to a shape in this run. One that took no part did nothing in it, so a change there is no thing to try for it. */
function cameTo(run: FactoryRun, id: StationId): boolean {
  return (run.stations[id]?.arrived ?? 0) > 0
}

/** The kind a piece of work is at a moment. */
function kindAt(item: RunItem, time: Seconds): string {
  let kind = item.kinds[0]?.[1] ?? ''
  for (const [from, next] of item.kinds) if (from <= time) kind = next
  return kind
}

/* -------------------------------------------------------------------------- 3 allHours */

/**
 * 3 Open when work is waiting. Simulate's rule, asked of its one writer (`tryAllHours`): a person works at C, not
 * at all hours, and over half of the waiting where its line is seen fell outside its hours. Its why is the
 * bottleneck's kind in `sayKind`'s sentence, taken, where that is its hours. `usual`: nobody set who works at C
 * or its hours.
 *
 * Where the run keeps up and two waits of about one size are named (`Constraint.also`; on the reference's
 * "Month-end close" the timer Wait for documents and Reviewer, its hours), C is either of them: the thing is for
 * the first where it fits there, else for the second when its kind is its hours, with the share of its own line
 * in the why (T4.2: "a reviewer on all hours takes as much off the lead time as the timer does").
 */
function allHours(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  const first = c ? allHoursAt(ctx, c, lineOf(ctx, c), true) : null
  if (first !== null && !('not' in first)) return first
  // Two waits of about one size are named side by side, never ranked (T4.1, row 6): where the first is no line
  // of closed hours, the thing is for the second, when its kind is its hours.
  const also = ctx.constraint.also
  const second = c !== null && also !== null && also.kind === 'hours' && also.at !== c.id ? ctx.graph.stations.get(also.at) : undefined
  if (second) {
    const other = allHoursAt(ctx, second, servedLineOf(ctx, second), false)
    if (!('not' in other)) return other
  }
  // Its own change on the stage: with those hours open that wait is named no longer (the second of two, or the
  // only one: no wait may be a tenth of the lead time any more), and the reason is that it is so already, not
  // what the run on the stage names instead.
  if (ctx.whatIf !== null && ctx.whatIf.changes.some((change) => opensHoursAt(ctx, [change]) !== null)) return no(ALREADY_IN_WHAT_IF)
  return first ?? no(noneWords(ctx))
}

/** Where the line of a shape that is not C is seen: the waiting place just before it that it serves and in which work waited longest; else the shape itself. */
function servedLineOf(ctx: PlayContext, station: Station): StationId {
  let line = station.id
  let most = ctx.run.stations[station.id]?.waited ?? 0
  for (const { station: place } of before(ctx.graph, station.id, false)) {
    if (place.role !== 'wait' || servedBy(ctx.run, ctx.graph, place.id) !== station.id) continue
    const waited = ctx.run.stations[place.id]?.waited ?? 0
    if (waited > most) {
      most = waited
      line = place.id
    }
  }
  return line
}

/** Play 3 for one shape and the place its line is seen in. `named`: the shape is the one the rule names, so its kind is the rule's to say. */
function allHoursAt(ctx: PlayContext, c: Station, line: StationId, named: boolean): Answer {
  const { run, graph, constraint } = ctx
  const name = nameOf(graph, c.id)
  const target = refOf(c)
  const seen = run.stations[line]
  const share = seen && seen.waited > 0 ? seen.waitedClosed / seen.waited : 0
  const made = tryAllHours(c.id, line, run, graph, { scenario: ctx.scenario, whatIf: ctx.whatIf })
  if (!made) {
    if (valueNow(ctx, target, 'by') !== 'person') return no(`${name} is not worked by a person.`)
    const so = alreadySo(ctx, [{ target, set: { hours: 'always' } }])
    if (so) return no(so)
    return no(share > 0 ? `${formatShare(share)} of the waiting for ${name} fell outside its hours: not over half.` : `None of the waiting for ${name} fell outside its hours.`)
  }
  const kind = named && constraint.kind === 'hours' ? sayKind(constraint, run, graph, 'named') : ''
  const fact = kind !== '' ? kind : `${formatShare(share)} of the waiting for ${name} fell outside its hours.`
  return {
    why: `${fact} This is what the closed hours cost, not a plan for a person.`,
    watch: "People's time and what it costs. Work that agents do at night fills the morning's line.",
    usual: nobodySet(ctx, [c], ['by', 'hours']),
    at: target,
    makes: 'whatIf',
    button: made.label,
    changes: made.changes,
  }
}

/* ------------------------------------------------------------------------ 4 coverHours */

/** The name of play 3, as play 4 says it of what was tried. */
const ALL_HOURS = 'Open when work is waiting'

/**
 * The play a row of what was tried is of: the one the row names, else the one its what-if of the scenario was
 * made by (`WhatIf.play`, which stays when a number of the what-if is changed afterwards).
 */
export function playOfRow(ctx: PlayContext, row: Tried): string | null {
  if (row.play !== null) return row.play
  return whatIfOfRow(ctx, row)?.play ?? null
}

/** The what-if of the scenario a row of what was tried is of; undefined for "No what-if", a trial, and one that is gone. */
export function whatIfOfRow(ctx: PlayContext, row: Tried): WhatIf | undefined {
  return row.whatIf === null ? undefined : ctx.scenario.whatIfs?.find((one) => one.id === row.whatIf)
}

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b)
  return a === b
}

/** The numbers a change sets, without the ones it leaves unsaid. */
function setOf(change: ScenarioChange): Array<[string, unknown]> {
  return Object.entries(change.set as Record<string, unknown>).filter(([, value]) => value !== undefined)
}

function sameTarget(a: ScenarioChange['target'], b: ScenarioChange['target']): boolean {
  if ('node' in a) return 'node' in b && a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)
  if ('edge' in a) return 'edge' in b && a.edge === b.edge && (a.diagram ?? null) === (b.diagram ?? null)
  return 'concept' in b && a.concept === b.concept
}

/**
 * T5.4: a what-if holds exactly these changes: the same shapes and connectors, each with the same numbers, in any
 * order. Such a what-if is the thing to try's whoever made it and whatever it is called (Simulate's own "Try: works
 * all hours" makes one with no `play`). Read as `triedOf` of `../plays.ts` reads it for the tab's row.
 */
export function holdsExactly(held: readonly ScenarioChange[], changes: readonly ScenarioChange[]): boolean {
  if (held.length !== changes.length || held.length === 0) return false
  return held.every((one) =>
    changes.some((other) => {
      if (!sameTarget(one.target, other.target)) return false
      const left = setOf(one)
      const right = new Map(setOf(other))
      return left.length === right.size && left.every(([field, value]) => right.has(field) && sameValue(value, right.get(field)))
    }),
  )
}

/**
 * What "Keep this change and look for the next bottleneck" kept of a play, where the scenario still stands on what that keep left: its
 * ground is the fingerprint of the scenario's own changes from the first to some place among them (`groundOf`).
 * The view's store keeps an entry for this browser and an undo does not reach it, so an entry whose ground the
 * scenario no longer stands on says nothing: what it kept was undone or taken back since.
 */
function keptOf(ctx: PlayContext, play: string): Kept | undefined {
  const changes = ctx.scenario.changes ?? []
  const grounds = new Set<string>()
  for (let length = 1; length <= changes.length; length++) grounds.add(groundOf({ changes: changes.slice(0, length) }))
  return ctx.kept.find((one) => one.play === play && grounds.has(one.ground))
}

/**
 * The shape whose closed hours a what-if opens, when that is all it does: it holds exactly the change "Open when
 * work is waiting" makes (one shape a person works at on this ground, "works all hours"). Null: it is another thing.
 */
function opensHoursAt(ctx: PlayContext, changes: readonly ScenarioChange[]): Station | null {
  if (changes.length !== 1) return null
  const set = setOf(changes[0])
  if (set.length !== 1 || set[0][0] !== 'hours' || set[0][1] !== 'always') return null
  const station = stationAt(ctx.graph, changes[0].target)
  return station && inForceAt({ ...ctx, whatIf: null }, refOf(station), 'by')?.value === 'person' ? station : null
}

/**
 * Whether "Open when work is waiting" was tried and gained, and at which shape: a what-if of it (one a Try
 * marked with its `play`, or one that holds exactly its change, T5.4) has a row with numbers in what was tried,
 * and by the one rule (`gained`, T5.4) it got more than "No what-if" on the same ground, judged by what that
 * ground's run was limited in. Null: it was not tried, or there is nothing to compare it with yet. `at`: the
 * shape whose hours it opened; null where the row and its what-if do not say.
 */
function hoursTried(ctx: PlayContext): { gain: boolean; at: Station | null } | null {
  let answer: { gain: boolean; at: Station | null } | null = null
  for (const row of ctx.tried) {
    if (row.totals === null) continue
    const whatIf = whatIfOfRow(ctx, row)
    const opened = whatIf ? opensHoursAt(ctx, whatIf.changes) : null
    if (playOfRow(ctx, row) !== 'allHours' && opened === null) continue
    const was = ctx.tried.find((one) => one.whatIf === null && !one.trial && one.before === row.before && one.totals !== null)
    if (!was || was.totals === null) continue
    // A what-if a Try marked may have had a number changed since: the shape of its change of hours, else the one the row names.
    const marked = whatIf?.changes.find((change) => (change.set as { hours?: unknown }).hours !== undefined)
    const at = opened ?? (marked ? stationAt(ctx.graph, marked.target) : null) ?? (row.at === undefined ? null : (ctx.graph.stations.get(row.at) ?? null))
    if (gained(row.totals, was.totals, was.constraint?.limits ?? ctx.constraint.limits, row.constraint) === 'more') return { gain: true, at }
    answer ??= { gain: false, at }
  }
  return answer
}

/** The shape whose hours a keep opened: of the scenario's own changes the one that opens the hours of the shape the keep was for, else the last that opens any; else that shape. */
function keptHoursAt(ctx: PlayContext, kept: Kept): Station | null {
  let last: Station | null = null
  for (const change of ctx.scenario.changes ?? []) {
    if ((change.set as { hours?: unknown }).hours !== 'always') continue
    const station = stationAt(ctx.graph, change.target)
    if (!station) continue
    if (station.id === kept.for) return station
    last = station
  }
  return last ?? (kept.for === null ? null : (ctx.graph.stations.get(kept.for) ?? null))
}

/**
 * 4 Cover the closed hours: an idea, once "Open when work is waiting" was tried and gained. That is read from
 * what was tried, by the one rule of a gain; and from what was kept: "Keep this change and look for the next bottleneck" is offered only
 * for what gained (T5.6), and on that ground this is the first thing in hand, for as long as the scenario stands
 * on it (a keep that was undone or taken back counts for nothing). It is for the shape whose closed hours were
 * opened (the what-if's, the keep's), which need not be the shape the run on the stage names: with those hours
 * open the line stands somewhere else, or no wait is a tenth of the lead time any more and the rule names no
 * shape at all. So the keep and what was tried are read first, and "no shape is named" is the reason only where
 * neither says a shape. `usual`: never: its condition reads what was tried, not a number of the drawing.
 */
function coverHours(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  const kept = keptOf(ctx, 'allHours')
  let opened: Station | null
  if (kept) opened = keptHoursAt(ctx, kept)
  else {
    const tried = hoursTried(ctx)
    // Not tried, and no shape is named: there is nobody to cover for, and that is the reason.
    if (tried === null) return no(c ? `"${ALL_HOURS}" was not tried yet.` : noneWords(ctx))
    if (!tried.gain) return no(`"${ALL_HOURS}" was tried and gained nothing.`)
    opened = tried.at
  }
  const shape = opened ?? c
  if (!shape) return no(noneWords(ctx))
  return {
    why: 'An on-call person who works all hours, or an agent that takes the routine ones at night, covers them.',
    watch: 'The line each morning: about a day of its work, not a week.',
    usual: false,
    at: refOf(shape),
    makes: 'idea',
    button: PUT_IN_THE_CHAT,
    ask: `Draw an on-call reviewer beside ${nameOf(ctx.graph, shape.id)} who works all hours, and try it`,
  }
}

/* ----------------------------------------------------------------------------- 5 letGo */

/** The offer of letting one call go: who keeps what while it asks whom. */
function letGoOffer(ctx: PlayContext, call: Link, button: string): Offer {
  const { graph } = ctx
  const caller = graph.stations.get(call.from)
  // What the caller uses, and who lends it, as a run reads them (`usesOf`, `goesTo`: a shape inside a shape may hold the unit).
  const first = caller ? usesOf(graph, caller)[0] : undefined
  const used = first === undefined ? undefined : graph.links.get(first)
  const lender = used ? goesTo(used) : undefined
  const unit = lender === undefined ? '' : ` and ${unitWords(nameOf(graph, lender))}`
  const target = linkRefOf(call)
  return {
    why: `${nameOf(graph, call.from)} ${callHoldsWords(false)}${unit} while it asks ${nameOf(graph, askedThrough(graph, call))}.`,
    watch: 'When the answer comes the work needs a place again and stands in line for one.',
    usual: nobodySetOn(ctx, call, ['parks']),
    at: target,
    makes: 'whatIf',
    button,
    changes: [{ target, set: { parks: true } }],
  }
}

/** The label of Simulate's own button for letting go, said the same where the finding brings the call. */
const LET_GO = TRY_FREE_ITS_PLACE

/**
 * 5 Let go while it waits: C, or a shape that uses C, makes a call that ends at a waiting place or at a person
 * and keeps its place; or the finding `heldMachine` there. In this order:
 *
 * 1. Simulate's rule, asked of its one writer (`tryLetGo`), for C and then for each shape that uses C; and where
 *    that finds none, a call of theirs that ends there through a shape that only passes the ask on (on the
 *    reference the lead agent asks the tool "Ask a person", which asks the inbox: T5.3 says of it "while it
 *    asks Inbox").
 * 2. The finding `heldMachine`, which names the call: at C, at a shape that uses C, or at a shape whose ask
 *    waits for C (it asks C or the waiting place in front of it, itself or through shapes that pass the ask on).
 * 3. A shape whose ask waits for C and that has something to keep meanwhile (a limit on how many at once, or a
 *    machine it uses): its call on the way to C, where that keeps its place.
 *
 * Only shapes that work came to in this run are read: one that took no part asked nothing in it. `usual`: nobody
 * set whether that call lets go.
 */
function letGo(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { run, graph } = ctx
  const context = { scenario: ctx.scenario, whatIf: ctx.whatIf }
  const line = lineOf(ctx, c)
  const keeps = (call: Link): boolean => valueNow(ctx, linkRefOf(call), 'parks') !== true
  // A shape that work never came to in this run asked nothing in it: only C and the shapes that took part are read.
  const tookPart = (one: Station): boolean => one.id === c.id || cameTo(run, one.id)
  const near = [c, ...usersOf(graph, c.id)].filter(tookPart)
  for (const one of near) {
    const made = tryLetGo(one.id, one.id === c.id ? line : one.id, run, graph, context)
    const target = made?.changes[0]?.target
    if (made && target && 'edge' in target) {
      const call = one.calls.map((id) => graph.links.get(id)).find((link) => link !== undefined && link.edgeId === target.edge && link.diagram === (target.diagram ?? null))
      if (call) return letGoOffer(ctx, call, made.label)
    }
    for (const id of one.calls) {
      const call = graph.links.get(id)
      if (call && askedThrough(graph, call) !== call.to && keeps(call)) return letGoOffer(ctx, call, LET_GO)
    }
  }
  const askers = askersOf(graph, line === c.id ? [c.id] : [c.id, line]).filter(tookPart)
  const there = [...near, ...askers]
  for (const finding of ctx.findings) {
    const at = finding.advice?.at
    if (finding.code !== 'heldMachine' || !at || !('edge' in at) || !there.some((one) => one.id === finding.at)) continue
    const call = [...graph.links.values()].find((link) => link.role === 'call' && link.edgeId === at.edge && link.diagram === (at.diagram ?? null))
    if (call && keeps(call)) return letGoOffer(ctx, call, LET_GO)
  }
  const way = new Set<StationId>(there.map((one) => one.id)).add(line)
  for (const one of askers) {
    const atOnce = valueNow(ctx, refOf(one), 'workers')
    if (!(typeof atOnce === 'number' && atOnce > 0) && usesOf(graph, one).length === 0) continue
    for (const id of one.calls) {
      const call = graph.links.get(id)
      if (call && way.has(call.to) && keeps(call)) return letGoOffer(ctx, call, LET_GO)
    }
  }
  // A call lets go already: say where that is set. Of C and of what uses it, a call to a person or a waiting
  // place, itself or through a shape that passes the ask on; of a shape whose ask waits for C, a call on the way
  // to C that the what-if or the scenario lets go (one that is drawn so was never this play's to change).
  for (const one of there) {
    const own = near.includes(one)
    for (const id of one.calls) {
      const call = graph.links.get(id)
      const asked = call ? graph.stations.get(call.to) : undefined
      if (!call || !asked || !(own ? asked.role === 'wait' || asked.by === 'person' || askedThrough(graph, call) !== call.to : way.has(asked.id))) continue
      const so = alreadySo(ctx, [{ target: linkRefOf(call), set: { parks: true } }])
      if (so && (own || so !== ALREADY_DRAWN)) return no(so)
    }
  }
  return no('Nothing here asks a person and keeps its place.')
}

/* -------------------------------------------------------------------------- 6 sendLess */

/**
 * 6 Send it only what needs it. A router just before C (a risk router whose hand-off for the risky ones leads to
 * C or to the waiting place in front of it) sent it nine tenths of its work or more (`THRESHOLDS.allThrough`,
 * by the outcomes the run counted at the router); or a call to C is made in every visit: the call of the shape
 * whose ask it is (`asksInto`: to C or to the waiting place in front of it, itself or through a shape that only
 * passes the ask on), by a shape that work came to in this run. `usual`: nobody set the router's shares, or how
 * often the call is made. The watch says so too when nobody set what C catches.
 */
function sendLess(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { run, graph } = ctx
  const name = nameOf(graph, c.id)
  const watch = `Escaped, as a count and as a share of what was done: more done means more escaped.${nobodySet(ctx, [c], ['catches']) ? ` What ${name} catches is a usual number.` : ''}`
  const why = `All the work goes through ${name}. Send it one in ten: see what gets done, and what escapes.`
  let under: string | null = null
  for (const { station, link } of before(graph, c.id, false)) {
    if (station.concept !== 'risk-router' || link.on !== 'risky') continue
    const target = refOf(station)
    // One in ten to people is in force already: say where that is set.
    const now = valueNow(ctx, target, 'outcomes')
    const oneInTen = now !== null && typeof now === 'object' ? Object.fromEntries(Object.keys(now).map((outcome) => [outcome, outcome === 'risky' ? 0.1 : outcome === 'routine' ? 0.9 : 0])) : null
    const so = oneInTen ? alreadySo(ctx, [{ target, set: { outcomes: oneInTen } }]) : null
    if (so) {
      under ??= so
      continue
    }
    const finished = run.stations[station.id]?.finished ?? 0
    const share = finished > 0 ? sentAlong(ctx, link) / finished : 0
    if (share < THRESHOLDS.allThrough) {
      // A share that reads as the bar itself once rounded is "just under" it: "90% …: under 90%" would say two things.
      const bar = formatShare(THRESHOLDS.allThrough)
      const router = nameOf(graph, station.id)
      under ??= formatShare(share) === bar ? `${router} sends ${name} just under ${bar} of its work.` : `${router} sends ${name} ${formatShare(share)} of its work: under ${bar}.`
      continue
    }
    const { changes, unfit } = readyMade(ctx, 'router.fewToPeople', target)
    if (changes.length === 0) return no(unfit ?? `${nameOf(graph, station.id)} cannot send less to ${name}.`)
    return { why, watch, usual: nobodySet(ctx, [station], ['outcomes']), at: target, makes: 'whatIf', button: 'Try: sends one in ten to people', changes }
  }
  const line = lineOf(ctx, c)
  for (const call of asksInto(graph, line === c.id ? [c.id] : [c.id, line])) {
    // A shape that work never came to in this run asked nothing in it: its call sent C none of this run's work.
    if (!cameTo(run, call.from)) continue
    const target = linkRefOf(call)
    const share = valueNow(ctx, target, 'share')
    if (!(typeof share === 'number' && share >= 1)) {
      const so = alreadySo(ctx, [{ target, set: { share: 0.1 } }])
      if (so) under ??= so
      continue
    }
    const { changes, unfit } = readyMade(ctx, 'call.tenth', target)
    if (changes.length === 0) return no(unfit ?? `${nameOf(graph, call.from)} cannot ask ${name} less often.`)
    return { why, watch, usual: nobodySetOn(ctx, call, ['share']), at: target, makes: 'whatIf', button: 'Try: asks one time in ten', changes }
  }
  return no(under ?? `No router stands just before ${name}, and no call to it is made in every visit.`)
}

/* --------------------------------------------------------------------------- 7 shorter */

/**
 * 7 Shorter visits there: C is worked by a person and is too few at once (the bottleneck's kind). Half the time,
 * from the number in force; then an idea, as the question the agent is asked. `usual`: nobody set who works at C,
 * how long a visit takes or how many work at once.
 */
function shorter(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const name = nameOf(ctx.graph, c.id)
  const target = refOf(c)
  if (valueNow(ctx, target, 'by') !== 'person') return no(`${name} is not worked by a person.`)
  if (ctx.constraint.kind !== 'tooFew') return no(`Too few at once is not what holds work up at ${name}.`)
  const { changes, unfit } = readyMade(ctx, 'person.faster', target)
  if (changes.length === 0) return no(unfit ?? `A visit at ${name} cannot be made shorter here.`)
  return {
    why: `Half the time at ${name} is twice what it can take, with nobody hired. This is what the long visit costs, not a plan for a person.`,
    watch: 'Reading faster catches less, and the engine does not lower Catches flawed work by itself: watch Escaped.',
    usual: nobodySet(ctx, [c], ['by', 'takes', 'workers']),
    at: target,
    makes: 'whatIf',
    button: 'Try: twice as fast',
    changes,
    ask: `What would halve a visit at ${name}: smaller pieces of work, a summary by an agent, the evidence attached?`,
  }
}

/* ----------------------------------------------------------------------- 8 catchBefore */

/**
 * The nearest shape before C that work came to in this run and that catches flawed work: the check in front of it,
 * with the share it catches. Before C: on a way of hand-offs that carry work toward done. Not a shape reached by a
 * way back alone, and not one whose ask C answers (an approval gate that asks the reviewer through the inbox):
 * its visit is that ask, it stands in front of nothing, and the engine does nothing with what it catches.
 */
function checkBefore(ctx: PlayContext, c: Station): { station: Station; catches: number } | null {
  // Whose ask C answers: a shape that asks C, or a waiting place just before it, itself or through shapes that pass the ask on.
  const places = before(ctx.graph, c.id, false).filter(({ station }) => station.role === 'wait')
  const asks = new Set<StationId>(askersOf(ctx.graph, [c.id, lineOf(ctx, c), ...places.map(({ station }) => station.id)]).map((one) => one.id))
  for (const { station } of before(ctx.graph, c.id, true, true)) {
    // A check that work never came to in this run caught nothing in it, and twice that is nothing.
    if (!cameTo(ctx.run, station.id) || asks.has(station.id)) continue
    const catches = valueNow(ctx, refOf(station), 'catches')
    if (typeof catches === 'number' && catches > 0) return { station, catches }
  }
  return null
}

/**
 * 8 Catch flawed work before it. A tenth or more of what C finished went back (`THRESHOLDS.roundShare`: by the
 * outcomes the run counted at C, along its hand-offs to a shape that feeds it), or C caught flawed work. With a
 * check before C (`checkBefore`: the nearest on the way toward done that work came to in this run, never a shape
 * whose ask C answers): twice its "Catches flawed work", written out (no ready-made change does it), all of it at
 * the most; where it catches all of it already, that is so already. With none: an idea. `usual`: nobody set how
 * visits at C end or what it catches.
 */
function catchBefore(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { run, graph } = ctx
  const name = nameOf(graph, c.id)
  const row = run.stations[c.id]
  // A way back: a hand-off of C that leads to a shape that feeds it.
  const feeders = feeding(graph, c.id)
  let back = 0
  for (const id of c.flows) {
    const link = graph.links.get(id)
    if (link && feeders.has(link.to)) back += sentAlong(ctx, link)
  }
  const finished = row?.finished ?? 0
  const share = finished > 0 ? back / finished : 0
  const caught = row?.caught ?? 0
  if (!(share >= THRESHOLDS.roundShare) && !(caught > 0)) return no(`Under a tenth of what ${name} finished went back, and it caught no flawed work.`)
  const maker = makerOf(ctx, c)
  const makerName = maker ? nameOf(graph, maker.id) : 'where the work came from'
  const fact =
    share >= THRESHOLDS.roundShare
      ? `${formatShare(share)} of what ${name} ${saysMany(name) ? 'finish' : 'finishes'} is sent back.`
      : `${name} caught ${formatCount(caught)} flawed ${caught === 1 ? 'piece of work' : 'pieces of work'}.`
  const why = `${fact} A check in front would catch some before it costs a visit.`
  const watch = `The check needs a way back, or the catch changes nothing. Rework and cost rise at ${makerName}; Escaped must not rise.`
  const usual = nobodySet(ctx, [c], ['outcomes', 'catches'])
  const check = checkBefore(ctx, c)
  if (!check) {
    return { why, watch, usual, at: refOf(c), makes: 'idea', button: PUT_IN_THE_CHAT, ask: `Put a check by an agent in front of ${name}, with what it fails handed back to ${makerName}` }
  }
  const target = refOf(check.station)
  // Twice stops at all of it; a check that catches all of it already has nothing left to double.
  if (check.catches >= 1) return no(alreadySo(ctx, [{ target, set: { catches: check.catches } }]) ?? `${nameOf(graph, check.station.id)} catches all flawed work already.`)
  return { why, watch, usual, at: target, makes: 'whatIf', button: 'Try: catches twice as much', changes: [{ target, set: { catches: Math.min(1, check.catches * 2) } }] }
}

/* --------------------------------------------------------------------------- 9 capLaps */

/** Over this many visits of one piece of work to C a cap on laps is worth trying (T5.3: "the most laps over three"). */
const MANY_LAPS = 3

/**
 * 9 A cap on laps. The finding `wentRound` (a tenth of the work went round again), and one piece of work came to
 * C more than three times: each lap passes C. The cap, "Gives up after two laps", is set at the maker; where the
 * maker is no agent's shape the same number is written out. `usual`: nobody set the maker's laps.
 *
 * The cap in force already is asked before the laps are counted (T5.2): with two laps at the most no piece of
 * work comes to C four times, and the count would be the reason under the cap's own result.
 */
function capLaps(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { run, graph } = ctx
  const name = nameOf(graph, c.id)
  const maker = makerOf(ctx, c)
  if (!ctx.findings.some((finding) => finding.code === 'wentRound')) return no('Under a tenth of the work went round again.')
  const so = maker ? alreadySo(ctx, [{ target: refOf(maker), set: { laps: 2 } }]) : null
  if (so !== null) return no(so)
  const most = mostLapsAt(run, c.id)
  if (!(most > MANY_LAPS)) return no(`No piece of work came to ${name} more than ${formatCount(MANY_LAPS)} times.`)
  if (!maker) return no(`Nothing with a limit feeds ${name}: there is no shape to cap.`)
  const target = refOf(maker)
  const ready = readyMade(ctx, 'agent.twice', target).changes
  return {
    why: `Work went round up to ${formatCount(most)} times, and each lap passes ${name}.`,
    watch: 'Failed rises unless what gave up has a way on.',
    usual: nobodySet(ctx, [maker], ['laps']),
    at: target,
    makes: 'whatIf',
    button: 'Try: gives up after two laps',
    changes: ready.length > 0 ? ready : [{ target, set: { laps: 2 } }],
  }
}

/* --------------------------------------------------------------------------- 10 carryOn */

/** Whether the record shows a crash at a shape: a visit there was cut short in this run. */
function crashedAt(run: FactoryRun, id: StationId): boolean {
  return run.marks.some((mark) => mark.kind === 'crash' && mark.at === id)
}

/**
 * 10 Carry on after a crash: C, or what it uses, crashes and starts again: its share of visits that crash is
 * above nothing, a visit starts again, and the record of this run shows a crash there. The record is asked
 * because the sentence is of this run and the change must change it: the engine crashes a visit, never a unit
 * that is lent, so a shape that only lends is drawn to crash and nothing crashes there. "Carries on where it was
 * after a crash" there; where that shape is no agent's the same is written out. `usual`: nobody set how often it
 * crashes or what it does then.
 */
function carryOn(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { graph, run } = ctx
  const lenders = usesOf(graph, c).map((id) => {
    const use = graph.links.get(id)
    return use ? graph.stations.get(goesTo(use)) : undefined
  })
  let so: string | null = null
  let none: string | null = null
  for (const station of [c, ...lenders]) {
    if (!station) continue
    const target = refOf(station)
    const fails = valueNow(ctx, target, 'fails')
    if (!(typeof fails === 'number' && fails > 0)) continue
    if (valueNow(ctx, target, 'resumes') === true) {
      so ??= alreadySo(ctx, [{ target, set: { resumes: true } }])
      continue
    }
    if (!crashedAt(run, station.id)) {
      none ??= `Nothing crashed at ${nameOf(graph, station.id)} in this run.`
      continue
    }
    const ready = readyMade(ctx, 'agent.resumes', target).changes
    return {
      why: `A visit that starts again costs ${nameOf(graph, station.id)} its time twice.`,
      watch: 'Carrying on needs a checkpoint in the drawing.',
      usual: nobodySet(ctx, [station], ['fails', 'resumes']),
      at: target,
      makes: 'whatIf',
      button: 'Try: carries on after a crash',
      changes: ready.length > 0 ? ready : [{ target, set: { resumes: true } }],
    }
  }
  return no(so ?? none ?? `Neither ${nameOf(graph, c.id)} nor what it uses crashes.`)
}

/* -------------------------------------------------------------------------- 11 oneByOne */

/**
 * What "passes on one by one" sets. With nothing gathered, a time to gather would be read as the longest a piece
 * of work may wait there before it leaves as timed out (tried: work that arrived by night was lost): one by one,
 * for ever.
 */
const ONE_BY_ONE = { gathers: 0, patience: 0 } as const

/**
 * 11 One by one at it: a shape just before C gathers a batch, and the time work was held there is a tenth of all
 * lead time or more (`THRESHOLDS.lineShare`). It passes on one by one, and keeps what waits for ever; written
 * out (no ready-made change does it).
 *
 * Not where C is busy over `THRESHOLDS.busy` of the time it is open: the sentence says that C stands still while
 * the batch fills, which is untrue there, and a visit takes as long for one as for a batch, so one by one asks
 * that many more visits of a shape that has none to spare (tried: 4 done, was 24). `usual`: nobody set how many
 * it gathers or for how long.
 *
 * Where the what-if on the stage or the scenario already passes a shape just before C on one by one, that is the
 * reason (T5.2), not that nothing gathers: a shape that never gathered a batch is not "drawn so", it was never
 * this thing's to change.
 */
function oneByOne(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { run, graph } = ctx
  const name = nameOf(graph, c.id)
  const lead = allLead(ctx)
  let small: string | null = null
  let already: string | null = null
  for (const { station } of before(graph, c.id, false)) {
    const target = refOf(station)
    const gathers = valueNow(ctx, target, 'gathers')
    if (!(typeof gathers === 'number' && gathers > 1)) {
      const so = alreadySo(ctx, [{ target, set: ONE_BY_ONE }])
      if (so !== null && so !== ALREADY_DRAWN) already ??= so
      continue
    }
    const held = run.stations[station.id]?.held ?? 0
    if (!(lead > 0 && held >= THRESHOLDS.lineShare * lead)) {
      // A share that reads as the bar itself once rounded is "just under" it: "10% …: under a tenth" would say two things.
      const share = formatShare(lead > 0 ? held / lead : 0)
      const where = nameOf(graph, station.id)
      small ??= share === formatShare(THRESHOLDS.lineShare) ? `Work is held at ${where} for just under a tenth of the lead time.` : `Work is held at ${where} for ${share} of the lead time: under a tenth.`
      continue
    }
    const busy = run.stations[c.id]?.busy
    if (typeof busy === 'number' && busy > THRESHOLDS.busy) return no(`${name} is busy ${formatShare(busy)} of the time: it does not stand still while a batch fills.`)
    return {
      why: `${name} stands still while the batch fills at ${nameOf(graph, station.id)}.`,
      watch: 'A batch is right where a visit costs the same however much it carries: compare Cost.',
      usual: nobodySet(ctx, [station], ['gathers', 'patience']),
      at: target,
      makes: 'whatIf',
      button: 'Try: passes on one by one',
      changes: [{ target, set: { ...ONE_BY_ONE } }],
    }
  }
  return no(already ?? small ?? `No shape just before ${name} gathers a batch.`)
}

/* ------------------------------------------------------------------------ 12 oneForMany */

/** The work that stood in a place at the run's worst moment, else at its end, with that moment; null when none stood there. */
function standingIn(ctx: PlayContext, place: Station): { items: readonly RunItem[]; time: Seconds } | null {
  for (const time of [ctx.constraint.moment, ctx.run.ended]) {
    const items = ctx.reader.itemsAt(place.id, time)
    if (items.length > 0) return { items, time }
  }
  return null
}

/**
 * 12 One visit for many: a waiting place stands before C, gathers nothing, and its line is of one kind (the work
 * that stood there at the run's worst moment, else at its end). Of several such places: the one C's line is seen
 * in, else the first in which work stood. "Passes on in batches of twenty, or after an hour" there; a plain
 * waiting place is no batch's shape, so the same numbers are written out.
 *
 * Not where what stands there are asks, whoever asks and whether or not the asker lets go: each ask waits for an
 * answer of its own, and gathered into a batch the answers do not come (tried with the engine on what ships:
 * "Month-end close" stops moving with 21 of 40 open; "Every email, filtered, answered" gets 7 done, was 43, and 6
 * once the call lets go; "An alarm at 2 a.m." 5 of 30). It is for plain work that waits to be taken (Task board
 * to Swarm). Nor where the place gathers a batch on the scenario's own ground and only the what-if on the stage
 * passes it on one by one: that would offer the opposite of what is being looked at. `usual`: nobody set what the
 * place gathers.
 */
function oneForMany(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const { graph } = ctx
  const name = nameOf(graph, c.id)
  const places = before(graph, c.id, false)
    .map(({ station }) => station)
    .filter((station) => station.role === 'wait')
  if (places.length === 0) return no(`No waiting place stands in front of ${name}.`)
  const line = lineOf(ctx, c)
  const ordered = [...places.filter((one) => one.id === line), ...places.filter((one) => one.id !== line)]
  const place = ordered.find((one) => standingIn(ctx, one) !== null) ?? ordered[0]
  const where = nameOf(graph, place.id)
  const target = refOf(place)
  const set = { gathers: 20, patience: 3600 }
  const gathers = valueNow(ctx, target, 'gathers')
  if (typeof gathers === 'number' && gathers > 1) return no(alreadySo(ctx, [{ target, set }]) ?? `${where} gathers a batch already.`)
  const own = ctx.whatIf === null ? gathers : inForceAt({ ...ctx, whatIf: null }, target, 'gathers')?.value
  if (typeof own === 'number' && own > 1) return no(`${where} gathers a batch already: only this what-if passes it on one by one.`)
  const standing = standingIn(ctx, place)
  if (!standing) return no(`Nothing stood in line in ${where}.`)
  const kinds = new Set(standing.items.map((item) => kindAt(item, standing.time)))
  if (kinds.size > 1) return no(`Work of ${formatCount(kinds.size)} kinds stands in ${where}: one visit cannot take them together.`)
  // Asks stand there, or a shape that took part in this run asks the place: an answer is not work to take twenty at a time.
  if (standing.items.some((item) => item.call) || callsInto(graph, place.id).some((call) => cameTo(ctx.run, call.from))) {
    return no(`What stands in ${where} are asks, each for an answer of its own: one visit cannot take them together.`)
  }
  const ready = readyMade(ctx, 'batch.twenty', target).changes
  return {
    why: `One visit of ${name} for twenty. Each waits for the batch to fill.`,
    watch: 'Lead time: each piece waits for the batch. A batch that fails goes back whole.',
    usual: nobodySet(ctx, [place], ['gathers']),
    at: target,
    makes: 'whatIf',
    button: 'Try: passes on in batches of twenty',
    changes: ready.length > 0 ? ready : [{ target, set }],
  }
}

/* ---------------------------------------------------------------------------- 13 sooner */

/** An hour: what the timer is tried at. */
const HOUR = 3600

/**
 * 13 Ask for it sooner: C is held on purpose by a timer (the bottleneck's kind, at a waiting place that keeps
 * each piece of work for a time). That timer at an hour, written out; then an idea, as the question the agent is
 * asked. `usual`: nobody set how long the timer keeps the work.
 *
 * Where the run keeps up and two waits of about one size are named (`Constraint.also`: never ranked, T4.1 row 6),
 * C is either of them, as for "Open when work is waiting": the thing is for the first where it fits there, else
 * for the second when that one is held on purpose by a timer (the reference's "Month-end close" with the timer a
 * little shorter names Reviewer first and Wait for documents beside it).
 */
function sooner(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  const first = soonerAt(ctx, c, ctx.constraint.kind)
  if (!('not' in first)) return first
  const also = ctx.constraint.also
  const second = also !== null && also.at !== c.id ? ctx.graph.stations.get(also.at) : undefined
  if (also !== null && second) {
    const other = soonerAt(ctx, second, also.kind)
    if (!('not' in other)) return other
  }
  // Its own change on the stage: with the timer at an hour most of the waiting is for another shape, and the
  // reason is that it is so already, not that the shape named now is no timer.
  if (setsTimerSooner(ctx)) return no(ALREADY_IN_WHAT_IF)
  return first
}

/** Whether the what-if on the stage keeps a timer to an hour or less that keeps work longer on the scenario's own ground: the change this thing makes. */
function setsTimerSooner(ctx: PlayContext): boolean {
  if (ctx.whatIf === null) return false
  return ctx.whatIf.changes.some((change) => {
    const to = (change.set as { takes?: unknown }).takes
    const station = stationAt(ctx.graph, change.target)
    if (typeof to !== 'number' || !(to <= HOUR) || !station || station.role !== 'wait') return false
    const was = inForceAt({ ...ctx, whatIf: null }, refOf(station), 'takes')?.value
    return typeof was === 'number' && was > HOUR
  })
}

/** Play 13 for one of the shapes the rule names, with the kind it names it by. */
function soonerAt(ctx: PlayContext, c: Station, kind: ConstraintKind | null): Answer {
  const name = nameOf(ctx.graph, c.id)
  const target = refOf(c)
  const takes = valueNow(ctx, target, 'takes')
  if (kind !== 'onPurpose' || c.role !== 'wait' || !(typeof takes === 'number' && takes > 0)) return no(`No timer holds work at ${name}.`)
  if (!(takes > HOUR)) return no(alreadySo(ctx, [{ target, set: { takes: HOUR } }]) ?? `${name} keeps each piece of work ${formatSpan(takes)}: under an hour already.`)
  return {
    why: `${name} keeps each piece of work ${formatSpan(takes)}. See what an hour would do.`,
    watch: 'The next wait in line: what stood behind it stands somewhere else now.',
    usual: nobodySet(ctx, [c], ['takes']),
    at: target,
    makes: 'whatIf',
    button: 'Try: the timer at an hour',
    changes: [{ target, set: { takes: HOUR } }],
    ask: 'Ask for it at the start, beside the work',
  }
}

/* -------------------------------------------------------------------------- the list */

const play = (id: string, name: string, offer: (ctx: PlayContext) => Answer): Play => Object.freeze({ id, of: 2 as const, name, offer: (ctx: PlayContext) => soAlready(ctx, id, onItsOwn(ctx, offer(ctx))) })

/** The things to try under "2 Get the most out of it": plays 3 to 13 of T5.3, in its order. `../plays.ts` gathers the five lists into `PLAYS`. */
export const MOST: readonly Play[] = Object.freeze([
  play('allHours', ALL_HOURS, allHours),
  play('coverHours', 'Cover the closed hours', coverHours),
  play('letGo', FREE_ITS_PLACE, letGo),
  play('sendLess', 'Send it only what needs it', sendLess),
  play('shorter', 'Shorter visits there', shorter),
  play('catchBefore', 'Catch flawed work before it', catchBefore),
  play('capLaps', 'A cap on laps', capLaps),
  play('carryOn', 'Carry on after a crash', carryOn),
  play('oneByOne', 'One by one at it', oneByOne),
  play('oneForMany', 'One visit for many', oneForMany),
  play('sooner', 'Ask for it sooner', sooner),
])
