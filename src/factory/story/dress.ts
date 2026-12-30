import { factoryOf, isTour, outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { ArchDocument, FactoryRun, ID, NodeRef, RunItem, RunSpan, Scenario, ScenarioStep, Seconds, StationId } from '../../model/types'
import type { Beat, FactoryGraph, RunReader, Station } from '../engine/types'
import type { Callout } from '../runStore'
import { kindName, outcomeWords } from '../words'
import { workOf } from './beatLights'
import { beatOfStep, capital, captionFor, caseView, itemOf, kindAt, leadOf, readStep, spanOf, startCaption, withArticle } from './captions'
import type { BeatHop, StepReading } from './captions'
import { endLine, factsOf, journeyOf, restingAt, tellsWait, waitInWords, waitsForAnswer } from './facts'
import type { StepFacts } from './facts'
import { stepsOf, workName } from './path'

/**
 * What the stage wears at a step of a story (docs/design/ai-factory-spec.md, 9.5): the caption, the name tag
 * and at most one more plate, and what is lit. Used by the live telling and, through it, by every export, so a
 * picture, a video and the screen agree. Pure.
 *
 * Which shapes are on the stage while a story builds the factory up is not said here: that is the playback's,
 * from `ScenarioStep.shows` (6.6, `shownAt`).
 */

export interface DressOptions {
  /** The beats of the run, in order. */
  beats: readonly Beat[]
  /** The diagram on the stage: '' the main one, else the station whose diagram it is. */
  scope: StationId
  /** The name tag travels with the work. */
  nameTag: boolean
  /**
   * Light the whole route so far, when a person asked for it ("Show the route so far"). Off when left out: what
   * is lit is then the step's, at the last step as at any other (9.5).
   */
  route?: boolean
  /** A caption or a title being typed for a step: shown in place of what the document holds. */
  draft?: { step: ID; say?: string; title?: string } | null
  /** The opening words being typed for the scenario: shown before the first step in place of what the document holds. Null or left out: the document's. */
  opening?: string | null
  /**
   * "Dim what the step does not touch" (the core's `lightBeats`); on when left out. With it off nothing steps
   * back for a step, so Story lights nothing either: the spotlight is then null but for the route.
   */
  dim?: boolean
  /**
   * False while the step on the stage still glides: something of it has not arrived yet (the playhead's
   * progress is under 1). The end plate comes with the last step "once it has arrived" (9.5): until then the
   * last step wears what any other step would. True when left out: a stop at rest, as a slide shows it.
   */
  arrived?: boolean
  /**
   * A capture is being made (a picture, a slide, a clip): the title of a story with no `about` says how many
   * steps there are and not which key begins it. Off when left out.
   */
  capture?: boolean
  /**
   * False for a film that leaves its captions out (a movie's `captions: false`): no end plate. The words of the
   * title and of a caption stay, since a rest is as long as they take to read: whoever draws the caption leaves
   * it out (`filmShowsCaptions`). On when left out.
   */
  captions?: boolean
  /**
   * False for a picture that says only what the drawing says: no end plate, no plate of a wait, and a name tag
   * only where the drawing names the work or its kind (../runNumbers.ts). On when left out.
   */
  numbers?: boolean
}

export interface Dress {
  caption: { title?: string; text: string; tone?: Tone } | null
  /** At most two: the name tag and one plate. The caller sets them with the owner 'story'. None in a tour. */
  callouts: Callout[]
  /** Null: the core lights the beat by itself. */
  spotlight: { nodes: ID[]; edges: ID[] } | null
}

/** The ids of the two plates: the same from step to step, so the stage moves a plate and does not make a new one. */
const NAME_TAG = 'story-name'
const PLATE = 'story-plate'

/** How an ending is said on its plate, and in which tone. */
const ENDINGS: Record<RunItem['fate'], { title: string; tone: Tone }> = {
  done: { title: 'Done', tone: 'good' },
  failed: { title: 'Failed here', tone: 'bad' },
  dropped: { title: 'Dropped here', tone: 'plain' },
  merged: { title: 'Gathered with other work here', tone: 'plain' },
  open: { title: 'Still here when the run stopped', tone: 'plain' },
}

/** The diagram a shape is in, as a beat names it: '' the main one. */
function scopeOf(station: Station): StationId {
  return station.parent ?? ''
}

/** The piece of work the beats follow: the case of their first move, else the scenario's lead. */
function caseOfBeats(run: FactoryRun, reader: RunReader, beats: readonly Beat[]): number {
  for (const beat of beats) {
    for (const id of beat.moves) {
      const span = spanOf(run, id)
      if (span) return span.case
    }
  }
  return leadOf(run, reader)
}

/**
 * What a piece of work is called on its tag: the name the story gives its lead (read from the scenario, so
 * that what is typed shows at once), and for any other piece that is followed its own label in the record. ''
 * for work with no name: it is then called by its kind.
 */
function nameOf(run: FactoryRun, reader: RunReader, scenario: Scenario, work: RunItem): string {
  return (work.case === leadOf(run, reader) ? workName(scenario) : (work.label ?? '')).trim()
}

/** The last hop of a beat that moves the work itself (alone, or with its parts: a split, a join). */
function ownHop(reading: StepReading, work: RunItem): BeatHop | undefined {
  let mine: BeatHop | undefined
  for (const one of reading.hops) if (one.item.id === work.id) mine = one
  return mine
}

/** When the last thing that moves in a beat sets out: what has come back by then is back. The beat's start when nothing moves. */
function lastMoveAt(run: FactoryRun, beat: Beat): Seconds {
  let time = beat.start
  for (const id of beat.moves) {
    const span = spanOf(run, id)
    if (span && span.start > time) time = span.start
  }
  return time
}

/**
 * The name tag: the work's name, what it is and has been, its lap, and that it waits: ", waiting for an
 * answer" where what it waits for is an answer, as the facts say it (a call of its own that stands in line
 * where a person answers; a visit that asks and is held for the answer), and where the work is held for the
 * answer to a call that is still out when the step has played; else ", waiting": a call of its own that stands
 * in line at a tool or a model waits in line, as the plate there says.
 */
function nameTag(doc: ArchDocument, run: FactoryRun, reader: RunReader, graph: FactoryGraph, scenario: Scenario, beat: Beat, work: RunItem, reading: StepReading, facts: StepFacts): Callout {
  const last = reading.last
  // The step moves the work itself; or it ends on a call of its own, which it waits for; or it is about
  // something else and the work rests.
  const mine = ownHop(reading, work)
  const asks = last !== null && last.item.call && last.item.case === work.case
  const resting = mine ? undefined : restingAt(run, reader, work.id, beat.start)
  // The visit the work's own hop leads to: the beat's, unless the beat goes on with another step after it (4.6).
  const arrived = !mine || mine === last || mine.span.step === undefined ? facts : factsOf(run, reader, graph, beatOfStep(run, graph, beat, mine.span.step))
  // The work has let go and is held until its call is answered, and the answer is not back when the step has
  // played: a person who is free at once still takes their time (9.2: "task, waiting for an answer").
  const held = (asks || !mine) && waitsForAnswer(run, reader, work.id, lastMoveAt(run, beat))
  const first = work.kinds[0]?.[1] ?? 'task'
  // What the record says it is at the moment of the step: the kind the stage draws its tile as.
  const now = kindAt(work, mine ? mine.span.start : beat.start)
  const lap = mine ? arrived.lap : (resting?.lap ?? 1)
  const waiting = held || (asks ? tellsWait(facts) : mine ? tellsWait(arrived) : (resting?.waiting ?? false))
  const forAnswer = held || (asks ? facts.waitedFor : mine ? arrived.waitedFor : resting?.waitedFor) === 'answer'
  const kinds = kindName(doc, first) + (now === first ? '' : `, now ${withArticle(kindName(doc, now))}`)
  const more = (lap > 1 ? `, lap ${lap}` : '') + (waiting ? (forAnswer ? ', waiting for an answer' : ', waiting') : '')
  const name = nameOf(run, reader, scenario, work)
  if (name !== '') return { id: NAME_TAG, at: { item: work.id }, title: name, text: kinds + more }
  // Work with no name is called by its kind: the tag does not then say the same word twice.
  const title = kindName(doc, now)
  return { id: NAME_TAG, at: { item: work.id }, title, text: kinds === title ? more.replace(/^, /, '') : kinds + more }
}

/** The name tag with what the drawing itself says of the work: its name, and its kind where the kind is the document's own. Null where it says neither. */
function ownNameTag(doc: ArchDocument, run: FactoryRun, reader: RunReader, scenario: Scenario, work: RunItem): Callout | null {
  const name = nameOf(run, reader, scenario, work)
  const first = work.kinds[0]?.[1]
  const kind = factoryOf(doc).kinds.find(({ id }) => id === first)?.name.trim() ?? ''
  if (name === '' && kind === '') return null
  return { id: NAME_TAG, at: { item: work.id }, title: name || kind, text: name === '' ? '' : kind }
}

/** The plate of the last step: how the journey ended, on the shape it ended at, with one line of totals. Null when that shape is not on the stage. */
function endPlate(run: FactoryRun, reader: RunReader, graph: FactoryGraph, work: RunItem, scope: StationId): Callout | null {
  const view = caseView(run, reader, work.case)
  const spans = view.byItem.get(work.id) ?? []
  let last: RunSpan | undefined
  for (const span of spans) if (span.kind !== 'move' && span.via === undefined) last = span
  const station = last ? graph.stations.get(last.at) : undefined
  if (!station || scopeOf(station) !== scope) return null
  const ending = ENDINGS[work.fate]
  const journey = journeyOf(run, reader, work.case)
  return { id: PLATE, at: { node: station.nodeId }, title: ending.title, text: endLine(journey.totals, journey.fate, journey.people), tone: ending.tone }
}

/**
 * The one plate of a step that is not the name tag: the ending, else a wait where the work arrives, else the
 * outcome on the shape it leaves. The ending is the last step's once it has arrived (9.5): while something of
 * that step is still on its way (`arrived: false`), it wears what any other step would.
 */
function plateFor(run: FactoryRun, reader: RunReader, graph: FactoryGraph, beat: Beat, work: RunItem | undefined, reading: StepReading, facts: StepFacts, opts: DressOptions): Callout | null {
  // Node ids are unique within one diagram only: a plate on a shape is for the diagram the beat is in.
  if (beat.scope !== opts.scope) return null
  const onItsWay = opts.arrived === false && beat.moves.length > 0
  if (work && beat.index === opts.beats.length - 1 && !onItsWay && opts.captions !== false && opts.numbers !== false) {
    const end = endPlate(run, reader, graph, work, opts.scope)
    if (end) return end
  }
  // Where the beat ends: the visit its last hop leads to.
  const hop = reading.last
  if (opts.numbers !== false && hop !== null && tellsWait(facts) && scopeOf(hop.to) === opts.scope) {
    // A waiting place is its own reason, whether work stands in line there or is held by it on purpose;
    // anywhere else, and for anything else (an answer, above all), the plate says what the work waits for.
    return { id: PLATE, at: { node: hop.to.nodeId }, text: `Waits ${waitInWords(facts, hop.to)}`, tone: 'plain' }
  }
  if (reading.outcome !== '' && reading.outcomeAt !== null && scopeOf(reading.outcomeAt) === opts.scope) {
    return { id: PLATE, at: { node: reading.outcomeAt.nodeId }, text: capital(outcomeWords(reading.outcome)), tone: outcomeTone(reading.outcome) }
  }
  return null
}

/** Every shape and connector of the beats up to one, in the diagram on the stage; null when none of them is there. */
function routeTo(beats: readonly Beat[], upTo: number, scope: StationId): Dress['spotlight'] {
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (let i = 0; i <= upTo && i < beats.length; i++) {
    if (beats[i].scope !== scope) continue
    for (const id of beats[i].nodes) nodes.add(id)
    for (const id of beats[i].edges) edges.add(id)
  }
  return nodes.size + edges.size > 0 ? { nodes: [...nodes], edges: [...edges] } : null
}

/**
 * What is lit when the route is not: nothing of Story's, since the core lights what a beat touches by itself.
 * A caption that points at nothing touches nothing, and the core would let the whole diagram step back for
 * it: there the shape the work rests at is lit (3.8: "the shape the step points at, else where the work is"),
 * with what the step lights beside the work.
 * Only while steps dim what they do not touch (`dim`): a spotlight dims the rest whatever that switch says.
 */
function restingLight(run: FactoryRun, reader: RunReader, graph: FactoryGraph, beat: Beat, work: RunItem | undefined, scope: StationId): Dress['spotlight'] {
  const touched = workOf(beat)
  if (!work || touched.nodes.length > 0 || touched.edges.length > 0 || beat.scope !== scope) return null
  const resting = restingAt(run, reader, work.id, beat.start)
  const station = resting ? graph.stations.get(resting.at) : undefined
  return station && scopeOf(station) === scope ? { nodes: [...new Set([station.nodeId, ...beat.nodes])], edges: [...beat.edges] } : null
}

/**
 * What steps of a tour light (9.5, 2.3): of each, the shape its caption points at and the parts it brought in
 * (`shows`), those of the diagram on the stage, each zone among them with what stands in it; and the connectors
 * between all of them. Then what the steps light beside them (`lights`), as their beats hold it. One step: what
 * is lit at its stop (the core lights only the shape a caption points at and the lights).
 * The steps so far: the route of a tour. A step that points at nothing, brings nothing in and lights nothing is
 * about the whole drawing: everything on the stage stays lit, where the core would let all of it step back. Null
 * when the steps name shapes and none of them is in the diagram on the stage.
 */
function tourLight(graph: FactoryGraph, scenario: Scenario, told: readonly Beat[], scope: StationId): Dress['spotlight'] {
  const prefix = scope === '' ? '' : `${scope}/`
  const lit = new Set<StationId>()
  const add = (id: StationId): void => {
    if (lit.has(id) || !graph.stations.has(id)) return
    lit.add(id)
    for (const member of graph.zones.get(id) ?? []) add(member)
  }
  /** What the steps light beside the parts: no zone brings what stands in it, and no connector is lit for standing between two of them. */
  const beside = { nodes: new Set<ID>(), edges: new Set<ID>() }
  for (const beat of told) {
    const step: ScenarioStep | undefined = stepsOf(scenario, beat)[0]
    const named: NodeRef[] = [...(step?.at ? [step.at] : []), ...(Array.isArray(step?.shows) ? step.shows : [])]
    for (const id of beat.lights?.nodes ?? []) beside.nodes.add(id)
    for (const id of beat.lights?.edges ?? []) beside.edges.add(id)
    for (const ref of named) {
      const station = graph.stations.get(prefix + ref.node)
      // Node ids are unique within one diagram only: a shape named in another diagram is not this one.
      if (station && (station.diagram ?? undefined) === ref.diagram) add(station.id)
    }
    if (named.length === 0 && !beat.lights) for (const station of graph.stations.values()) if (scopeOf(station) === scope) lit.add(station.id)
  }
  if (lit.size + beside.nodes.size + beside.edges.size === 0) return null
  const edges: ID[] = []
  for (const link of graph.links.values()) if (lit.has(link.from) && lit.has(link.to)) edges.push(link.edgeId)
  const nodes = [...lit].map((id) => (graph.stations.get(id) as Station).nodeId)
  return { nodes: [...new Set([...nodes, ...beside.nodes])], edges: [...new Set([...edges, ...beside.edges])] }
}

/**
 * What the stage wears at a beat; `beat` null is the start, before step 1 (the name and what the story shows,
 * else how many steps it has; in a capture without "Press ' to begin."). The caption (a draft of the step on
 * the stage in place of the document's words; of a beat that tells several steps, its first step's); the name
 * tag pinned to the work and at most one plate on a shape of the diagram on the stage (the end plate at the
 * last step, once it has arrived); the route so far as a spotlight, when asked (without it null, the core
 * lighting the beat by itself, but for a caption that points at nothing: there, where the work is, unless
 * `dim` is off).
 *
 * A tour (2.3) has no work to show: no name tag and no plate, whatever the run holds; the caption is the
 * step's, and while `dim` is on the shape it points at and the parts it brought in are lit; its route is the
 * parts of every step so far.
 */
export function dressFor(
  doc: ArchDocument,
  graph: FactoryGraph,
  run: FactoryRun,
  reader: RunReader,
  scenario: Scenario,
  beat: Beat | null,
  opts: DressOptions,
): Dress {
  const { beats, scope } = opts
  if (beat === null) return { caption: startCaption(opts.opening == null ? scenario : { ...scenario, about: opts.opening }, beats.length, opts.capture === true), callouts: [], spotlight: null }
  const words = captionFor(doc, graph, run, scenario, beat, { reader, beats, draft: opts.draft })
  const caption = words.text === '' && words.title === undefined ? null : words

  if (isTour(scenario)) {
    // The route of a tour is every part its steps have pointed at and brought in so far, this step's with them:
    // asking for it never puts out what the step itself lights.
    const told = opts.route === true ? beats.slice(0, beat.index + 1).filter((one) => one.scope === scope) : opts.dim === false || beat.scope !== scope ? [] : [beat]
    const spotlight = told.length > 0 ? tourLight(graph, scenario, told, scope) : null
    return { caption, callouts: [], spotlight }
  }
  const route = opts.route === true ? routeTo(beats, beat.index, scope) : null

  const reading = readStep(run, graph, beat, reader)
  const facts = factsOf(run, reader, graph, beat)
  const work = itemOf(run, caseOfBeats(run, reader, beats))

  const callouts: Callout[] = []
  if (opts.nameTag && work) {
    const tag = opts.numbers === false ? ownNameTag(doc, run, reader, scenario, work) : nameTag(doc, run, reader, graph, scenario, beat, work, reading, facts)
    if (tag) callouts.push(tag)
  }
  const plate = plateFor(run, reader, graph, beat, work, reading, facts, opts)
  if (plate) callouts.push(plate)

  return {
    caption,
    callouts,
    spotlight: opts.route === true ? route : opts.dim === false ? null : restingLight(run, reader, graph, beat, work, scope),
  }
}
