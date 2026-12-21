import { isBadOutcome, outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { ArchDocument, FactoryRun, ID, RunItem, RunSpan, Scenario, Seconds, StationId, StepHop, WorkKindId } from '../../model/types'
import { saysNo } from '../engine/problems'
import { hopAlong, hopsIn, stepsIn, travels } from '../engine/toldSteps'
import type { Beat, FactoryGraph, Link, RunReader, Station } from '../engine/types'
import { kindName, outcomeWords } from '../words'
import { stopWords } from '../words/stops'
import { namesWornAt, namesWornAtStep } from './namesWorn'
import type { NamesWorn } from './namesWorn'
import { comesIn, leadCase, stepsOf } from './path'
import type { StepContext } from './path'

/**
 * The words of a story (docs/design/ai-factory-spec.md, 9.6 and 9.5): the sentence for a step nobody
 * captioned, the sentence of one step of a told scenario, the caption of a beat. The product's one writer of
 * step sentences: Build and Observe call `describeStep` too.
 *
 * To write about a path the work finds by itself, the words need to know what a beat is in the record: what
 * moves in it, along which connector, as what, and how the visit it leaves ended. That reading (`readStep`) is
 * here as well, and the facts of a step (facts.ts) and what the stage wears (dress.ts) are built on the same
 * one, so a caption, a card and a plate cannot disagree.
 *
 * A beat can tell several steps (4.6: a step with hops and no caption is told in the beat of the step before
 * it). Its caption is its first step's; what is read from the record is read step by step, by the step each
 * move span was made by.
 *
 * Pure: no React, no stores, no DOM.
 */

export type { StepContext } from './path'

/* --------------------------------------------------------------------- the graph */

interface GraphIndex {
  /** One copy of each connector by the diagram it is in and its id there: every copy has the same names. */
  links: Map<string, Link>
  /** What arrives at each shape: a call, a hand-off. */
  arrivals: Map<StationId, { call: boolean; flow: boolean }>
  /** For each diagram inside a shape, the diagrams the shapes that open into it are in ('' the main one). */
  within: Map<string, Set<string>>
}

const indexes = new WeakMap<FactoryGraph, GraphIndex>()

function indexOf(graph: FactoryGraph): GraphIndex {
  let index = indexes.get(graph)
  if (index) return index
  index = { links: new Map(), arrivals: new Map(), within: new Map() }
  for (const station of graph.stations.values()) {
    const door = station.parent === null ? undefined : graph.stations.get(station.parent)
    if (!door) continue
    const inner = station.diagram ?? ''
    const outer = index.within.get(inner)
    if (outer) outer.add(door.diagram ?? '')
    else index.within.set(inner, new Set([door.diagram ?? '']))
  }
  for (const link of graph.links.values()) {
    const key = `${link.diagram ?? ''}|${link.edgeId}`
    if (!index.links.has(key)) index.links.set(key, link)
    if (link.role !== 'call' && link.role !== 'flow') continue
    const arrives = index.arrivals.get(link.to) ?? { call: false, flow: false }
    arrives[link.role] = true
    index.arrivals.set(link.to, arrives)
  }
  indexes.set(graph, index)
  return index
}

/** A connector travelled from one shape to another: a hop of a step, or a move of the record. */
interface Way {
  link: Link
  /** Where it leaves and where it arrives: the connector's ends, the other way round against the arrow. */
  from: Station
  to: Station
  back: boolean
}

/** The way a hop of a step names; null when its connector is gone or nothing travels along it. */
function wayOf(graph: FactoryGraph, hop: StepHop): Way | null {
  const link = indexOf(graph).links.get(`${hop.diagram ?? ''}|${hop.edge}`)
  if (!link || !travels(link)) return null
  const back = hop.back === true && link.role === 'flow'
  const from = graph.stations.get(back ? link.to : link.from)
  const to = graph.stations.get(back ? link.from : link.to)
  return from && to ? { link, from, to, back } : null
}

/** True when a diagram is inside a shape of another, however deep ('' the main one). */
function isInside(graph: FactoryGraph, inner: string, outer: string): boolean {
  const { within } = indexOf(graph)
  const seen = new Set<string>([inner])
  const left = [inner]
  for (let diagram = left.pop(); diagram !== undefined; diagram = left.pop()) {
    for (const up of within.get(diagram) ?? []) {
      if (up === outer) return true
      if (!seen.has(up)) {
        seen.add(up)
        left.push(up)
      }
    }
  }
  return false
}

/** A shape's name in a sentence: its label as drawn. */
export function shapeName(station: Pick<Station, 'label'> | undefined): string {
  return station?.label.trim() || 'a shape'
}

/**
 * A shape's name in a sentence about a place of a story: the name it wears there (`NamesWorn`: a step may give
 * a shape another name from that step on), and its label as drawn where no names are handed. A worn name is
 * said on one line, as the factory holds a drawn one (`labelOf` of engine/graph.ts).
 */
export function nameWorn(station: Station | undefined, worn: NamesWorn | undefined): string {
  return shapeName(station && worn ? { label: worn(station).replace(/\s+/g, ' ') } : station)
}

/** The names worn at a beat: by the beats where they are handed and hold it, else by the steps that the beat tells. */
function namesAtBeat(scenario: Scenario, beat: Beat, beats: readonly Beat[] | undefined): NamesWorn {
  return beats && beat.index < beats.length ? namesWornAt(scenario, beats, beat.index) : namesWornAtStep(scenario, toldIn(beat))
}

/**
 * The hops of a step in words, from the drawing: "Reviewer approves to Inbox"; a split as "Pull request to
 * Correctness, Security and Tests", parts that come together as "Correctness, Security and Tests to Join";
 * hops that are neither, one after the other. '' when none of its connectors is still there to travel. `worn`:
 * the names that the shapes wear at the place of the story that is told; without it, their names as drawn.
 */
export function hopsInWords(graph: FactoryGraph, hops: readonly StepHop[], worn?: NamesWorn): string {
  const ways: Way[] = []
  for (const hop of hops) {
    const way = wayOf(graph, hop)
    if (way) ways.push(way)
  }
  if (ways.length === 0) return ''
  const names = (ids: Iterable<StationId>): string => listOf([...new Set(ids)].map((id) => nameWorn(graph.stations.get(id), worn)))
  const from = new Set(ways.map((way) => way.from.id))
  const to = new Set(ways.map((way) => way.to.id))
  if (from.size === 1 || to.size === 1) return `${names(from)} to ${names(to)}`
  return ways.map((way) => `${nameWorn(way.from, worn)} to ${nameWorn(way.to, worn)}`).join('; ')
}

/* --------------------------------------------------------------------- the words */

/** With its first letter as a capital: "passed" as "Passed". */
export function capital(text: string): string {
  return text === '' ? text : text[0].toUpperCase() + text.slice(1)
}

/** Acronyms that are said as words: their first sound decides, not the name of their first letter ("a RAG query"). */
const SAID_AS_WORDS = /^(?:RAG|RAM|ROM|REST|LAN|SIM|SOAP|SAML|NASA|NATO|FIFO|LIFO|RAID|HIPAA|LIDAR|RADAR|SCADA)(?![A-Z0-9])/

/** True when a noun is said with "an": by how it sounds, not by how it is spelled. */
function takesAn(noun: string): boolean {
  // A number: "an 8-hour shift", "an 11th try", "an 18,000-token call"; "a 180-day plan".
  const digits = /^\d[\d,]*/.exec(noun)?.[0].replace(/,/g, '')
  if (digits) {
    const lead = digits.slice(0, ((digits.length - 1) % 3) + 1)
    return lead.startsWith('8') || lead === '11' || lead === '18'
  }
  // Letters said one by one, a lone letter or an acronym: "an x-ray", "an MCP call", "an S3 bucket"; U is said "you": "a URL", "a UI change", "a u-turn".
  if (/^[A-Za-z](?![A-Za-z])/.test(noun) || (/^[A-Z][A-Z0-9]+(?![a-z])/.test(noun) && !SAID_AS_WORDS.test(noun))) return /^[AEFHILMNORSX]/i.test(noun)
  if (/^(?:hour|honest|honou?r|heir)/i.test(noun)) return true
  if (!/^[aeiou]/i.test(noun)) return false
  // A vowel said as a consonant: "a European order", "a one-off job", "a user story", "a unit test" (but "an unassigned ticket").
  return !/^(?:eu|one(?![a-z])|once|u[bcdfgjklmpqrstvwxyz][aeiou]|un(?:i(?:t|on|que|ty|fy|son|vers|form|corn|cycle|lateral|x)|anim|ary))/i.test(noun)
}

/** A noun with its article: "a request", "an event", "an approval request", "a user story", "an MCP call", "a URL". */
export function withArticle(noun: string): string {
  return `${takesAn(noun) ? 'an' : 'a'} ${noun}`
}

/** "A", "A and B", "A, B and C". */
function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'] as const

function countWord(count: number): string {
  return COUNTS[count] ?? String(count)
}

/** The families whose shapes a call uses: a tool, an extension, an environment, a gate. */
const USED = new Set<string>(['Tools', 'Extensions', 'Environments', 'Access and safety', 'Decisions'])

/** A call into this shape is a call to a model. */
function isModelCall(way: Way): boolean {
  return way.link.carries === 'model-call' || way.to.family === 'Models'
}

/** The shape stands in front of a model: a gateway by its concept, or because it calls a model itself. */
function isModelGateway(graph: FactoryGraph, station: Station): boolean {
  if (station.concept === 'llm-gateway') return true
  return station.calls.some((id) => {
    const next = graph.links.get(id)
    return next !== undefined && (next.carries === 'model-call' || graph.stations.get(next.to)?.family === 'Models')
  })
}

/**
 * A call into this shape asks a person: it is a place that holds work for people (an inbox), or a person. The
 * call waits there for an answer (9.6: "Mail agent asks Inbox and waits for an answer."), and so does whoever
 * made it.
 */
export function asksAPerson(station: Pick<Station, 'role' | 'by' | 'family'>): boolean {
  return station.role === 'wait' || station.by === 'person' || station.family === 'People'
}

/** The sentence for a call: who is called decides first, then what the call carries, then the family of what is called. */
function callSentence(graph: FactoryGraph, way: Way, context: StepContext, worn: NamesWorn | undefined): string {
  const from = nameWorn(way.from, worn)
  const to = nameWorn(way.to, worn)
  const carries = way.link.carries
  if (asksAPerson(way.to)) return `${from} asks ${to} and waits for an answer.`
  if (way.to.concept === 'traces' || way.to.concept === 'audit-log' || carries === 'trace') return `${from} leaves a record in ${to}.`
  if (carries === 'context') return `${from} reads from ${to}.`
  if (carries === 'memory') return `${from} writes to ${to}.`
  if (isModelCall(way)) {
    if (isModelGateway(graph, way.to)) return `${from} asks a model, through ${to}.`
    return context.passedOn ? `${from} passes the call on to ${to}.` : `${from} asks ${to}.`
  }
  if (way.to.family === 'Channels' || carries === 'message') return `${from} posts to ${to}.`
  if ((way.to.family !== undefined && USED.has(way.to.family)) || carries === 'tool-call') return `${from} uses ${to}.`
  return context.passedOn ? `${from} passes the call on to ${to}.` : `${from} asks ${to}.`
}

/** The sentence for one hand-off. */
function handOffSentence(doc: ArchDocument, graph: FactoryGraph, way: Way, context: StepContext, worn: NamesWorn | undefined): string {
  const from = nameWorn(way.from, worn)
  const to = nameWorn(way.to, worn)
  const before = kindName(doc, context.before)
  const after = kindName(doc, context.after)
  // Someone takes a call out of the place it waits in: an approver, from the inbox.
  if (way.from.role === 'wait' && !way.back) {
    const arrives = indexOf(graph).arrivals.get(way.from.id)
    if (context.passedOn === true || (arrives?.call === true && !arrives.flow)) return `${to} picks it up from ${from}.`
  }
  const as = context.before !== context.after ? `, as ${withArticle(after)}` : ''
  const waits = way.to.role === 'wait' ? ', where it waits' : ''
  if (context.first) return `${capital(withArticle(before))} comes in at ${from} and goes to ${to}${as}${waits}.`
  const on = way.back ? '' : way.link.on
  if (on !== '') {
    // On a good or plain outcome the work goes on; on one that says no it goes back, or just "to" a shape it has not been at.
    const goes = saysNo(on) ? (context.been ? 'goes back to' : 'goes to') : 'goes on to'
    return `${capital(outcomeWords(on))} at ${from}. The ${before} ${goes} ${to}${as}${waits}.`
  }
  if (way.to.role === 'wait') return `${from} puts the ${after} in ${to}, where it waits.`
  if (context.before !== context.after) return `${from} hands it on to ${to}, as ${withArticle(after)}.`
  return `${from} hands the ${after} to ${to}.`
}

/**
 * One sentence for a step, from the drawing: a row of the design's 4.3. `hops`: the connectors the step
 * travels; `kinds`: the kind of the work before the hop and after it, and what only the story knows (the first
 * step, a shape the work has been at, a call passed on, the first step inside a shape). Names are the shapes'
 * labels as drawn, and with `worn` the names that they wear at the place of the story that is told. No hops,
 * or none whose connector is still in the diagram: ''.
 */
export function describeStep(doc: ArchDocument, graph: FactoryGraph, hops: readonly StepHop[], kinds: StepContext, worn?: NamesWorn): string {
  const ways: Way[] = []
  for (const hop of hops) {
    const way = wayOf(graph, hop)
    if (way) ways.push(way)
  }
  if (ways.length === 0) return ''
  const sentence = sentenceOf(doc, graph, ways, kinds, worn)
  return kinds.inside ? `Inside ${kinds.inside}: ${sentence}` : sentence
}

function sentenceOf(doc: ArchDocument, graph: FactoryGraph, ways: readonly Way[], context: StepContext, worn: NamesWorn | undefined): string {
  const handOffs = ways.filter((way) => way.link.role === 'flow')
  if (handOffs.length > 1) {
    const from = new Set(handOffs.map((way) => way.from.id))
    const to = new Set(handOffs.map((way) => way.to.id))
    if (from.size === 1 && to.size > 1) {
      // One name for each shape it goes to, also when two of them are called the same.
      const names = [...to].map((id) => nameWorn(graph.stations.get(id), worn))
      return `${nameWorn(handOffs[0].from, worn)} goes ${countWord(to.size)} ways: to ${listOf(names)}.`
    }
    if (to.size === 1 && from.size > 1) return `The parts come together at ${nameWorn(handOffs[0].to, worn)}.`
  }
  const way = ways[0]
  return way.link.role === 'call' ? callSentence(graph, way, context, worn) : handOffSentence(doc, graph, way, context, worn)
}

/* ------------------------------------------------------- a beat, as the record has it */

/** One connector travelled in a beat: the move span, the item that moved, and where from and to. */
export interface BeatHop extends Way {
  span: RunSpan
  item: RunItem
}

/**
 * What a beat is in the record of a run. A beat that tells one step is that step. A beat that tells several
 * (4.6) is read step by step, and is one stop: it begins with its first step and ends with its last.
 */
export interface StepReading {
  /**
   * The connectors the beat is told by: the hand-offs of the work (a split or a join has several), else the one
   * call that goes out; for a beat of several steps, those of each step, in the order they are told.
   */
  hops: BeatHop[]
  /** The first of them; null for a caption with nothing moving. */
  hop: BeatHop | null
  /**
   * The hop the beat ends on: where the work is once it has played, and whose visit it then leads to. The same
   * as `hop`, but in a beat of several steps: there it is the first hop of the last step that moved.
   */
  last: BeatHop | null
  /** How many calls go out in the beat. */
  calls: number
  /** The kind of what moves, just before the beat and at its end; of the work the story follows when nothing moves. */
  before: WorkKindId
  after: WorkKindId
  /**
   * The outcome the beat leaves on, and the shape whose visit ended that way; '' and null for none. In a beat
   * of several steps: of the last of them that leaves on one, so that a failure told together with the way
   * back keeps its tone and its plate.
   */
  outcome: string
  outcomeAt: Station | null
}

/** How far around a span the record is searched for what happened in the same instant. */
const NEAR = 256

/** A span of the record by its id; undefined when the record does not keep its spans in the order of their ids. */
export function spanOf(run: FactoryRun, id: number): RunSpan | undefined {
  const span = run.spans[id]
  return span !== undefined && span.id === id ? span : undefined
}

/** An item of the record by its id, the same way. */
export function itemOf(run: FactoryRun, id: number): RunItem | undefined {
  const item = run.items[id]
  return item !== undefined && item.id === id ? item : undefined
}

/** What an item was at a moment. */
export function kindAt(item: RunItem, time: Seconds): WorkKindId {
  let kind = item.kinds[0]?.[1] ?? 'task'
  for (const [from, next] of item.kinds) if (from <= time) kind = next
  return kind
}

/**
 * The connectors travelled by some moves of a beat: the work's own hops, else the first call that goes out.
 * Answers on their way back are left out. So are moves in another diagram than the first: a told lead runs a
 * diagram no step tells by itself (4.6, T7), and what it does in there carries the step that brought it to the
 * doorway; the beat is told by the moves of its own diagram, the ones the stage shows for it.
 */
function hopsOfMoves(run: FactoryRun, graph: FactoryGraph, moves: readonly number[]): { hops: BeatHop[]; calls: number } {
  const work: BeatHop[] = []
  const asked: BeatHop[] = []
  let calls = 0
  let scope: StationId | undefined
  for (const id of moves) {
    const span = spanOf(run, id)
    const item = span && span.kind === 'move' ? itemOf(run, span.item) : undefined
    const link = span ? graph.links.get(span.at) : undefined
    if (!span || !item || !link) continue
    const back = span.back === true
    const from = graph.stations.get(back ? link.to : link.from)
    const to = graph.stations.get(back ? link.from : link.to)
    if (!from || !to) continue
    scope ??= from.parent ?? ''
    if ((from.parent ?? '') !== scope) continue
    if (item.call && back) continue
    if (item.call && link.role === 'call') calls++
    ;(item.call ? asked : work).push({ span, item, link, from, to, back })
  }
  return { hops: work.length > 0 ? work : asked.slice(0, 1), calls }
}

/**
 * The kind of what moves, before a hop and after it: the one in force just before the step and the one at its
 * end (6.2). The record says when an item became something else, to the instant, and the stage draws the tile
 * by that: where several hops of the same work fall in one instant (a shape that takes no time, like Pull
 * request), the tile is the new kind from the first of them on. So the first hop of the instant is the one the
 * kind changes on, and the hops after it in that instant carry what it has become: the sentence, the name tag
 * and the facts then say what the tile shows.
 */
function kindsOfHop(run: FactoryRun, hop: BeatHop): { before: WorkKindId; after: WorkKindId } {
  const { item, span } = hop
  const time = span.start
  let before = item.kinds[0]?.[1] ?? 'task'
  let after = before
  for (const [from, kind] of item.kinds) {
    if (from < time) before = kind
    if (from <= time) after = kind
  }
  if (item.call || before === after) return { before: after, after }
  for (let i = span.id - 1; i >= 0 && span.id - i < NEAR && run.spans[i]?.start === time; i--) {
    const earlier = run.spans[i]
    if (earlier.kind === 'move' && earlier.item === item.id) return { before: after, after }
  }
  return { before, after }
}

/** Which visit of the item to the shape a hop arrives at this is, as the span that begins on arrival says; 1 when the record has none. */
function arrivalLap(run: FactoryRun, hop: BeatHop): number {
  const time = hop.span.start
  for (let i = hop.span.id + 1; i - hop.span.id < NEAR; i++) {
    const next = run.spans[i]
    if (next === undefined || next.start !== time) break
    if (next.item === hop.item.id && next.kind !== 'move' && next.at === hop.to.id && next.via === undefined) return next.lap ?? 1
  }
  return 1
}

/** One piece of work of a run, laid out for reading: the spans of each of its items, in order. */
export interface CaseView {
  id: number
  items: readonly RunItem[]
  spans: readonly RunSpan[]
  byItem: Map<number, RunSpan[]>
  /** How many spans the record had when this was made: a record that is still being worked out grows. */
  stamp: number
}

const caseViews = new WeakMap<RunReader, Map<number, CaseView>>()

/** A piece of work for reading, made once for a run and its reader (a working day has 57,000 spans; one piece of work a few dozen). */
export function caseView(run: FactoryRun, reader: RunReader, caseId: number): CaseView {
  let views = caseViews.get(reader)
  if (!views) {
    views = new Map()
    caseViews.set(reader, views)
  }
  const stamp = run.spans.length
  const kept = views.get(caseId)
  if (kept && kept.stamp === stamp) return kept
  if (views.size >= 8) views.clear()
  const { items, spans } = reader.caseOf(caseId)
  const byItem = new Map<number, RunSpan[]>()
  for (const span of spans) {
    const list = byItem.get(span.item)
    if (list) list.push(span)
    else byItem.set(span.item, [span])
  }
  const view: CaseView = { id: caseId, items, spans, byItem, stamp }
  views.set(caseId, view)
  return view
}

/** Where a move is among the spans of its own item; -1 when it is not there. */
function placeOf(view: CaseView, hop: BeatHop): { spans: readonly RunSpan[]; at: number } {
  const spans = view.byItem.get(hop.item.id) ?? []
  return { spans, at: spans.indexOf(hop.span) }
}

/** The visit a hop leads to: what its item does at the shape it arrives at, until it moves again. Units it holds elsewhere are left out. */
export function visitAfter(view: CaseView, hop: BeatHop): RunSpan[] {
  const { spans, at } = placeOf(view, hop)
  const visit: RunSpan[] = []
  if (at < 0) return visit
  for (let i = at + 1; i < spans.length && spans[i].kind !== 'move'; i++) {
    if (spans[i].via === undefined && spans[i].at === hop.to.id) visit.push(spans[i])
  }
  return visit
}

/**
 * The work span of the visit a hop ended: the last one of its item at the shape it leaves. For a shape with a
 * diagram inside that span lies before the hops the work made in there, and ends as its journey inside did (I3).
 */
function visitBefore(view: CaseView, hop: BeatHop): RunSpan | undefined {
  const { spans, at } = placeOf(view, hop)
  for (let i = at - 1; i >= 0; i--) {
    if (spans[i].kind === 'work' && spans[i].via === undefined && spans[i].at === hop.from.id) return spans[i]
  }
  return undefined
}

/**
 * The outcomes that send work along a shape's hand-off that asks for none (R11): those the shape lists and no
 * other connector of it asks for, the bad ones apart. None when the shape can end in one way only, and none
 * when it has several such hand-offs: the outcome then does not say why the work went this way and not that.
 */
function openOutcomes(graph: FactoryGraph, station: Station): string[] {
  const names = Object.keys(station.outcomes)
  if (names.length < 2) return []
  const asked = station.flows.map((id) => graph.links.get(id)?.on ?? '')
  if (asked.filter((on) => on === '').length !== 1) return []
  return names.filter((name) => !asked.includes(name) && !isBadOutcome(name))
}

/** True when the drawing says a visit to the shape can end in more than one way. */
function endsSeveralWays(graph: FactoryGraph, station: Station): boolean {
  return Object.keys(station.outcomes).length > 1 || station.flows.some((id) => (graph.links.get(id)?.on ?? '') !== '')
}

/**
 * The outcome a step leaves on. A hand-off: what its connector asks for (T2); for the one connector that asks
 * for nothing out of a shape that can end in more than one way, how the visit ended by the record, when that is
 * an outcome such a connector takes. A call: how the shape that answered it ended, when that shape can end in
 * more than one way. Nothing is said that the record does not hold: without it, only what the connector asks for.
 */
function outcomeOf(graph: FactoryGraph, hop: BeatHop, view: CaseView | null): { outcome: string; at: Station | null } {
  const none = { outcome: '', at: null }
  if (hop.item.call) {
    if (!view || !endsSeveralWays(graph, hop.to)) return none
    const answered = visitAfter(view, hop).find((span) => span.kind === 'work')?.outcome ?? ''
    return answered === '' || answered === 'done' ? none : { outcome: answered, at: hop.to }
  }
  if (hop.back || hop.link.role !== 'flow') return none
  if (hop.link.on !== '') return { outcome: hop.link.on, at: hop.from }
  if (!view) return none
  const recorded = visitBefore(view, hop)?.outcome ?? ''
  return recorded !== '' && openOutcomes(graph, hop.from).includes(recorded) ? { outcome: recorded, at: hop.from } : none
}

const leads = new WeakMap<RunReader, { stamp: number; lead: number }>()

/**
 * The scenario's lead (2.3): the piece of work the reader's `cases()` marks; where it marks none, and where no
 * reader is given, the first that entered. -1 for a run with no work in it: a tour sends nothing.
 */
export function leadOf(run: FactoryRun, reader?: RunReader | null): number {
  if (!reader || typeof reader.cases !== 'function') return leadCase(run)
  const stamp = run.items?.length ?? 0
  const kept = leads.get(reader)
  if (kept && kept.stamp === stamp) return kept.lead
  const marked = reader.cases().find((one) => one.lead)
  const lead = marked ? marked.case : leadCase(run)
  leads.set(reader, { stamp, lead })
  return lead
}

/** The steps a beat tells, as the engine lists them; the one it shows where it lists none. */
function toldIn(beat: Beat): readonly ID[] {
  const told: readonly ID[] | undefined = beat.steps
  if (Array.isArray(told) && told.length > 0) return told
  return beat.step === undefined ? [] : [beat.step]
}

/**
 * The moves of a beat by the step that made them, in the order the steps are told. One group, with every move,
 * for a beat of one step and for a beat of none.
 */
function movesByStep(run: FactoryRun, beat: Beat): Array<{ step: ID | undefined; moves: number[] }> {
  const told = toldIn(beat)
  if (told.length < 2) return [{ step: told[0], moves: [...beat.moves] }]
  const groups = told.map((step) => ({ step, moves: [] as number[] }))
  const byStep = new Map(groups.map((group) => [group.step, group]))
  let current = groups[0]
  for (const id of beat.moves) {
    const step = spanOf(run, id)?.step
    // A call no step names rides in the beat that is on the stage when it happens (4.6): with the step told then.
    current = (step === undefined ? undefined : byStep.get(step)) ?? current
    current.moves.push(id)
  }
  return groups
}

/**
 * The part of a beat that tells one step, as a beat of its own: the moves that step made, the diagram they are
 * in and what they touch there. The beat itself when it tells that step alone. For reading one step of a beat
 * that tells several (4.6): `readStep` and `factsOf` of a step that is told in the beat of the step before it.
 */
export function beatOfStep(run: FactoryRun, graph: FactoryGraph, beat: Beat, stepId: ID): Beat {
  const groups = movesByStep(run, beat)
  if (groups.length === 1 && groups[0].step === stepId) return beat
  const moves = groups.find((group) => group.step === stepId)?.moves ?? []
  let scope: StationId | undefined
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (const id of moves) {
    const span = spanOf(run, id)
    const link = span && span.kind === 'move' ? graph.links.get(span.at) : undefined
    const from = link ? graph.stations.get(link.from) : undefined
    const to = link ? graph.stations.get(link.to) : undefined
    if (!link || !from || !to) continue
    // The diagram of the step's first move is the one to have on the stage for it; what is lit is what it touches there.
    scope ??= from.parent ?? ''
    if ((from.parent ?? '') !== scope) continue
    edges.add(link.edgeId)
    nodes.add(from.nodeId)
    nodes.add(to.nodeId)
  }
  return { ...beat, step: stepId, steps: [stepId], moves, scope: scope ?? beat.scope, nodes: [...nodes], edges: [...edges] }
}

/** What some moves of a beat are in the record: those of one step. */
function readMoves(run: FactoryRun, graph: FactoryGraph, beat: Beat, moves: readonly number[], reader: RunReader | null | undefined): StepReading {
  const { hops, calls } = hopsOfMoves(run, graph, moves)
  const hop = hops[0] ?? null
  if (hop === null) {
    const lead = itemOf(run, leadOf(run, reader))
    const kind = lead ? kindAt(lead, beat.start) : 'task'
    return { hops, hop, last: null, calls, before: kind, after: kind, outcome: '', outcomeAt: null }
  }
  const kinds = kindsOfHop(run, hop)
  const found = outcomeOf(graph, hop, reader ? caseView(run, reader, hop.span.case) : null)
  return { hops, hop, last: hop, calls, before: kinds.before, after: kinds.after, outcome: found.outcome, outcomeAt: found.at }
}

/**
 * What a beat is in the record. With the `reader` the outcome follows the record where the drawing leaves it
 * open; without it, the drawing alone. A beat that tells several steps (4.6) is one stop: the hops of each step
 * in order, the kind before its first hop and after its last, the hop it ends on (`last`), and the outcome of
 * the last step that leaves on one.
 */
export function readStep(run: FactoryRun, graph: FactoryGraph, beat: Beat, reader?: RunReader | null): StepReading {
  const groups = movesByStep(run, beat)
  const parts = groups.map((group) => readMoves(run, graph, beat, group.moves, reader))
  const moved = parts.filter((part) => part.hop !== null)
  if (parts.length === 1 || moved.length === 0) return parts[0]
  const first = moved[0]
  const last = moved[moved.length - 1]
  let outcome = ''
  let outcomeAt: Station | null = null
  for (const part of moved) {
    if (part.outcome === '') continue
    outcome = part.outcome
    outcomeAt = part.outcomeAt
  }
  return {
    hops: moved.flatMap((part) => part.hops),
    hop: first.hop,
    last: last.hop,
    calls: parts.reduce((sum, part) => sum + part.calls, 0),
    before: first.before,
    after: last.after,
    outcome,
    outcomeAt,
  }
}

/* ------------------------------------------------------------------- the caption */

/**
 * What `captionFor` may also be given. The stage, the cards and the list give all of it (`dressFor`, `rowsOf`),
 * and whoever shows a caption beside theirs should too: the words are the same without it in all but a story
 * that goes several diagrams deep, but the tone is not.
 */
export interface CaptionMore {
  /**
   * The reader of the run. With it the outcome a step leaves on follows the record where the drawing leaves it
   * open (a connector that asks for nothing out of a shape that can end in several ways, the answer to a
   * call): the tone is then the one the plate and the card have. Without it the tone is only what the
   * connector asks for, 'plain' for such a step.
   */
  reader?: RunReader | null
  /** The beats of the run, in order: says exactly which step is the first inside a shape. */
  beats?: readonly Beat[]
  /** A caption or a title being typed for a step: shown in place of what the document holds. */
  draft?: { step: ID; say?: string; title?: string } | null
}

/** What the record adds to a hop for the sentence about it. `worn`: the names that the shapes wear at the beat. */
function contextOf(run: FactoryRun, graph: FactoryGraph, scenario: Scenario, beat: Beat, reading: StepReading, more: CaptionMore | undefined, worn: NamesWorn): StepContext {
  const context: StepContext = { before: reading.before, after: reading.after }
  const inside = insideName(graph, scenario, beat, reading, more?.beats, worn)
  if (inside !== undefined) context.inside = inside
  const hop = reading.hop
  if (hop === null) return context
  if (hop.item.call) {
    const parent = hop.item.parent === null ? undefined : itemOf(run, hop.item.parent)
    if (hop.link.role === 'flow' || parent?.call === true) context.passedOn = true
    return context
  }
  // The first row of 9.6 is of "the first hop, out of a source": a lead that starts at any other shape tells its
  // first hop as the hop it is (the outcome it is taken on, who hands it on), as a kept path does (`comesIn`).
  if (isFirstHop(run, scenario, beat, hop, more) && comesIn(graph, hop.link, hop.back)) context.first = true
  if (arrivalLap(run, hop) > 1) context.been = true
  return context
}

/** True for the first hop of the piece of work: the hop that brings it into the story. */
function isFirstHop(run: FactoryRun, scenario: Scenario, beat: Beat, hop: BeatHop, more: CaptionMore | undefined): boolean {
  if (hop.item.parent !== null) return false
  if (more?.reader) {
    const mine = caseView(run, more.reader, hop.span.case).byItem.get(hop.item.id) ?? []
    return mine.find((span) => span.kind === 'move') === hop.span
  }
  if (beat.step === undefined) return beat.index === 0
  const first = stepsIn(scenario).find((step) => hopsIn(step).length > 0)
  return first !== undefined && first.id === beat.step
}

/**
 * The name of the shape whose diagram a beat is the first in; undefined when it is not the first there. The
 * first since the story came into that diagram: steps in a diagram deeper inside are part of the same visit,
 * so coming back out of one is not coming in again.
 */
function insideName(graph: FactoryGraph, scenario: Scenario, beat: Beat, reading: StepReading, beats: readonly Beat[] | undefined, worn: NamesWorn): string | undefined {
  if (beat.scope === '') return undefined
  let first: boolean
  if (beats) {
    first = true
    for (let i = beat.index - 1; i >= 0; i--) {
      const scope = beats[i]?.scope
      if (scope === beat.scope) first = false
      if (scope === undefined || scope === beat.scope || !scope.startsWith(`${beat.scope}/`)) break
    }
  } else if (beat.step !== undefined) {
    // Without the beats, the same from the steps: by the diagram each hop is in.
    const steps = stepsIn(scenario)
    const at = steps.findIndex((step) => step.id === beat.step)
    const here = at < 0 ? '' : (hopsIn(steps[at])[0]?.diagram ?? '')
    first = at >= 0
    for (let i = at - 1; i >= 0; i--) {
      const hop = hopsIn(steps[i])[0]
      if (hop === undefined) continue
      const diagram = hop.diagram ?? ''
      if (diagram === here) first = false
      if (diagram === here || !isInside(graph, diagram, here)) break
    }
  } else first = reading.hop !== null && (graph.stations.get(beat.scope)?.inner?.entries.includes(reading.hop.from.id) ?? false)
  return first ? nameWorn(graph.stations.get(beat.scope), worn) : undefined
}

/** The first words of a caption, as a list shows them when a step has no title. */
export function firstWords(text: string): string {
  const words = text.trim().split(/\s+/)
  return words.length <= 6 ? words.join(' ') : `${words.slice(0, 6).join(' ')}…`
}

/**
 * The caption of a beat. A told step: its `title` and `say` read from `scenario` (the document's, so that what
 * is typed shows at once), the sentence Story writes when `say` is empty. A beat that tells several steps
 * (4.6) has the caption of its FIRST step alone: the steps told with it have given theirs up, and only the
 * first falls back on the written sentence (`sentenceFor` writes that of any of them). A path the work finds
 * by itself: the sentence for the beat's moves, with what the record knows about them. `tone`: the tone of the
 * outcome the beat leaves on, 'plain' for none. `more` (optional: the reader, the beats, a draft): see
 * `CaptionMore`; give the reader wherever the tone is shown, so that it is the tone of the plate and of the card.
 *
 * A sentence that Story writes names each shape as it is worn at the beat (`ScenarioStep.looks`: with the beats
 * as the stage wears it, without them by the steps of the story up to the last that the beat tells). A caption
 * that is typed is said to the letter.
 */
export function captionFor(
  doc: ArchDocument,
  graph: FactoryGraph,
  run: FactoryRun,
  scenario: Scenario,
  beat: Beat,
  more?: CaptionMore,
): { title?: string; text: string; tone: Tone } {
  const reading = readStep(run, graph, beat, more?.reader)
  const tone: Tone = reading.outcome === '' ? 'plain' : outcomeTone(reading.outcome)
  const draft = more?.draft ?? null

  let title = ''
  let text: string
  const steps = stepsOf(scenario, beat)
  if (steps.length > 0) {
    const first = steps[0]
    const mine = draft !== null && draft.step === first.id ? draft : null
    const say = (mine?.say ?? first.say ?? '').trim()
    title = (mine?.title ?? first.title ?? '').trim()
    if (say !== '') text = say
    else {
      // Written from the step's own moves, also when others are told with it. A step that did not happen is
      // still told from the drawing: its caption is shown, nothing moves.
      const own = beatOfStep(run, graph, beat, first.id)
      const read = own === beat ? reading : readStep(run, graph, own, more?.reader)
      const worn = namesAtBeat(scenario, beat, more?.beats)
      text = describeStep(doc, graph, hopsIn(first), contextOf(run, graph, scenario, own, read, more, worn), worn)
    }
  } else {
    const worn = namesAtBeat(scenario, beat, more?.beats)
    const written = describeStep(
      doc,
      graph,
      reading.hops.map((hop) => hopAlong(hop.link, hop.back)),
      contextOf(run, graph, scenario, beat, reading, more, worn),
      worn,
    )
    if (beat.step !== undefined) {
      // Told, but the document no longer holds the step: the words the run was made with.
      const said = (beat.say ?? '').trim()
      text = said || written
      const own = (beat.title ?? '').trim()
      if (own !== '' && own !== firstWords(said)) title = own
    } else text = written
  }

  return title === '' ? { text, tone } : { title, text, tone }
}

/**
 * The sentence of 9.6 for one step of a told scenario, whether it has a beat of its own or is told in the beat
 * of the step before it (4.6): written from the step's hops as drawn, with what the record knows about the
 * moves that step made (what moves and as what, the first hop, a way back, a call passed on, the first step
 * inside a shape). A step that did not happen, and one the run does not tell, is written from the drawing,
 * as the kind of work the lead is when the story gets there. Each shape is named as it is worn at the beat that
 * tells the step, and for a step that no beat tells as the steps of the story up to and with it leave it. '' for
 * a step the scenario does not have, for a caption with nothing moving, and for a step none of whose connectors
 * is still there to travel.
 *
 * It is what `captionFor` shows for a step with no caption that has a beat of its own; `story.fold`, the tab
 * and the recording write it back as the step's caption.
 */
export function sentenceFor(doc: ArchDocument, graph: FactoryGraph, run: FactoryRun, reader: RunReader, scenario: Scenario, stepId: ID): string {
  const step = stepsIn(scenario).find((one) => one.id === stepId)
  if (!step || hopsIn(step).length === 0) return ''
  const beats = reader.beats()
  const told = beats.find((beat) => toldIn(beat).includes(stepId))
  const beat: Beat = told
    ? beatOfStep(run, graph, told, stepId)
    : { index: beats.length, step: stepId, steps: [stepId], title: '', say: '', start: run.ended, end: run.ended, scope: '', nodes: [], edges: [], moves: [] }
  const reading = readStep(run, graph, beat, reader)
  const worn = namesAtBeat(scenario, beat, beats)
  return describeStep(doc, graph, hopsIn(step), contextOf(run, graph, scenario, beat, reading, { reader }, worn), worn)
}

/**
 * How many stops the stage has before the first, and the key that goes to it: "12 steps. Press ' to begin." for
 * a story; for a scenario with no steps of its own, which is stepped through along the work's own path
 * (`stopWords`), "52 stops. Press ' to begin.": no longer than a story's, because the plate under the drawing
 * is as wide as its words and stands on the drawing in a narrow window. In a capture the first sentence alone;
 * with nothing to step through, that there are no steps yet.
 */
function countAtStart(scenario: Scenario, beats: number, capture: boolean): string {
  if (beats < 1) return 'No steps yet.'
  const stop = stopWords(scenario)
  const count = `${beats} ${beats === 1 ? stop.one : stop.many}`
  return capture ? `${count}.` : `${count}. Press ' to begin.`
}

/**
 * The caption before step 1: the scenario's name, and its `about` or how many stops there are (`countAtStart`).
 * `capture`: a picture, a slide or a clip of the title is being made, where nobody can press a key: a story
 * with no `about` then says "12 steps." alone. The board and the clip hold the title for as long as these
 * words take to read, so whoever works out a clip's length asks with `capture` too.
 */
export function startCaption(scenario: Scenario, beats: number, capture = false): { title: string; text: string } {
  const about = (scenario.about ?? '').trim()
  return { title: (scenario.name ?? '').trim() || 'Scenario', text: about !== '' ? about : countAtStart(scenario, beats, capture) }
}
