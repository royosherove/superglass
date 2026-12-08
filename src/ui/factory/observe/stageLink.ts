import { lensReading, stageScope, useRun } from '../../../factory'
import type { Callout, RunState } from '../../../factory'
import { recordEnd } from '../../../factory/engine/measures'
import type { FactoryGraph } from '../../../factory/engine/types'
import type { LensReading } from '../../../factory/lenses'
import { LOOKS } from '../../../factory/observe/looks'
import type { Look, LookCallout, LookContext } from '../../../factory/observe/looks'
import { JOINED, sayRow } from '../../../factory/observe/say'
import type { SayContext } from '../../../factory/observe/say'
import { rowAt } from '../../../factory/observe/trace'
import type { Trace, TraceRow } from '../../../factory/observe/trace'
import { formatClock, formatMoney, formatSpan, formatTokens, kindName, outcomeWords } from '../../../factory/words'
import { outcomeTone } from '../../../model/factory'
import type { Tone } from '../../../model/factory'
import type { ArchDocument, FactoryRun, ID, LinkId, RunItem, Seconds, StationId } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { caseInHand, lookContext, pickedRow, reading, traceInHand, traceOfCase } from './reading'
import { useObserve } from './store'

/**
 * What the Observe view asks the stage to show (docs/design/ai-factory-spec.md, 11.6; the view's own design,
 * docs/design/ai-factory-observe.md, 3.7 and 3.8): what is lit, the plates and the caption. The view never draws
 * on the stage itself: it says what it wants through `useRun` (`setSpotlight`, `setCallouts('observe', …)`,
 * `setCaption`) and the core draws it, in the scene, so an exported picture or video has it.
 *
 * What is lit, first match wins: a lens that steps shapes back lights its groups (2.7: Memory and context,
 * People, What leaves a record), and the view then lights nothing of its own and sets no plate of a look; else a
 * look other than Everything lights what it says and calls its shapes out; else the piece of work in hand
 * lights its path; else nothing is singled out. A lens that lights everything (Who does the work, What runs by
 * itself, Numbers) draws its rings on the path and on the rest alike, and the path stays singled out: only a
 * lens that steps shapes back comes before it. Any lens steps shapes back once the legend has lit one of its
 * groups alone, until all of them are lit again; and a lens that finds nothing in this drawing steps nothing
 * back, so under it the look or the path stays lit (`lensSinglesOut`). A picked row has its plate whatever is
 * lit, and never narrows the light.
 *
 * `startStageLink()` is the one place that does so. It looks again whenever what is in hand, picked or looked at
 * changes, when the view is given another lens or the legend lights other groups of it, when another diagram
 * comes onto the stage and, ten times a second while a run plays, when the playhead is published: the plates of
 * a look count up and the caption says what happens. Nothing here moves the camera.
 *
 * The rest of the file is pure and tested: `litFor`, `lensSinglesOut`, `rowCallout`, `calloutsFor`, `lastEnded`,
 * `captionFor`.
 */

/** The owner of this view's callouts in `useRun`. */
const OWNER = 'observe'
/** Never more callouts than this at once (3.7). */
export const CALLOUTS_MOST = 9
/**
 * What stands between the lines of a callout: the stage draws a callout's words as one text, and a line break
 * in it starts a new line (`wrapText` in src/scene/factory/plateLayout.ts). It draws two lines under the title
 * and cuts what is left with an ellipsis, so each line is kept short enough to stand on one.
 */
const BETWEEN_LINES = '\n'

/* -------------------------------------------------- the diagram that is on the stage */

/**
 * Where a shape or a connector of a run is in the diagram on the stage. `scope` is that diagram as a run names
 * it: '' the main one, else the shapes that were opened to reach it, joined by '/'. A shape of that diagram is
 * itself; a shape inside a shape of it that is closed is that shape (`inside`); anything else is not on the
 * stage (null).
 */
export function placeOnStage(id: StationId | LinkId, scope: StationId): { id: ID; inside: boolean } | null {
  const lead = scope === '' ? '' : `${scope}/`
  if (!id.startsWith(lead)) return null
  const rest = id.slice(lead.length)
  if (rest === '') return null
  const cut = rest.indexOf('/')
  return cut < 0 ? { id: rest, inside: false } : { id: rest.slice(0, cut), inside: true }
}

/* ---------------------------------------------------------------------- what is lit */

export interface Lit {
  nodes: ID[]
  edges: ID[]
}

/**
 * What the view lights while no lens that steps shapes back lights the stage (11.6), first match wins: a look other than
 * Everything lights what it says; else the piece of work in hand lights its path, every connector it travelled,
 * the shapes at their ends and the shapes of its other spans; else nothing is singled out (null). Always in
 * the diagram that is on the stage: a shape or a connector inside a closed shape lights that shape.
 */
export function litFor(look: Look, ctx: LookContext | null, caseId: number | null, scope: StationId): Lit | null {
  if (!ctx) return null
  const stations = new Set<StationId>()
  const links = new Set<LinkId>()
  const asked = look === 'all' ? null : LOOKS[look].lights(ctx)
  if (asked) {
    for (const id of asked.stations) stations.add(id)
    for (const id of asked.links) links.add(id)
  } else if (caseId !== null) {
    for (const span of ctx.reader.caseOf(caseId).spans) {
      if (span.kind !== 'move') {
        stations.add(span.at)
        continue
      }
      links.add(span.at)
      const link = ctx.graph.links.get(span.at)
      if (link) {
        stations.add(link.from)
        stations.add(link.to)
      }
    }
  } else {
    return null
  }
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (const id of stations) {
    const at = placeOnStage(id, scope)
    if (at) nodes.add(at.id)
  }
  for (const id of links) {
    const at = placeOnStage(id, scope)
    if (!at) continue
    if (at.inside) nodes.add(at.id)
    else edges.add(at.id)
  }
  return { nodes: [...nodes], edges: [...edges] }
}

function sameIds(a: readonly ID[], b: readonly ID[]): boolean {
  if (a.length !== b.length) return false
  const known = new Set(a)
  for (const id of b) if (!known.has(id)) return false
  return true
}

/** True when two answers of `litFor`, or what the stage has lit, light the same things. */
export function sameLit(a: Readonly<Lit> | RunState['spotlight'], b: Readonly<Lit> | RunState['spotlight']): boolean {
  if (a === null || b === null) return a === b
  return sameIds(a.nodes, b.nodes) && sameIds(a.edges, b.edges)
}

/**
 * True while the lens of the open view singles shapes out on the stage (2.7), told as the stage itself tells it
 * (`litByLens` in src/factory/playback.ts): the lens has found a shape or a connector in this drawing, and it
 * either steps back what is outside its groups (`focus`) or has one of its groups lit alone (`alone`: what the
 * legend set with `useRun.setLensGroups`; groups of another lens light nothing of this one). A lens that finds
 * nothing here leaves the drawing lit, and so does one that lights everything while all of its groups are lit.
 */
export function lensSinglesOut(reading: LensReading | null, alone: readonly string[] | null): boolean {
  if (!reading || !reading.groups.some((group) => group.nodes.length > 0 || group.edges.length > 0)) return false
  return reading.focus || (alone !== null && reading.groups.some((group) => alone.includes(group.id)))
}

/* ------------------------------------------------------------------------ callouts */

const TONE_RANK: Record<Tone, number> = { good: 0, plain: 1, warn: 2, bad: 3 }

function article(noun: string): 'a' | 'an' {
  return /^[aeiou]/i.test(noun.trim()) ? 'an' : 'a'
}

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/** How many rows a row has under it, all the way down. */
function rowsUnder(row: TraceRow, trace: Trace): number {
  let count = 0
  const todo = [...row.children]
  while (todo.length > 0 && count <= trace.rows.size) {
    const child = trace.rows.get(todo.pop() as string)
    if (!child) continue
    count++
    for (const id of child.children) todo.push(id)
  }
  return count
}

/** The visit the same work went on to after a row: the next row under the same row that is not a call. */
function nextVisit(row: TraceRow, trace: Trace): TraceRow | null {
  const parent = row.parent === null ? undefined : trace.rows.get(row.parent)
  if (!parent) return null
  const at = parent.children.indexOf(row.id)
  for (let k = at + 1; at >= 0 && k < parent.children.length; k++) {
    const next = trace.rows.get(parent.children[k])
    if (next && !next.call && next.type !== 'uses' && next.station !== null && next.start >= row.end) return next
  }
  return null
}

/** Two moments that are one: the end of a visit and the end of the visit it is inside. */
const SAME_MOMENT = 1e-6
/** The outcome of a visit or a call that says nothing but that it is over. */
const DONE = 'done'

/**
 * Where the work went on to after a visit that ended badly, or why it did not (3.7). A visit inside a shape that
 * ended with it left that shape the same way, so what counts is where the work went from there: "Back to Coding
 * agent", "On to Reviewer". When it went nowhere: "Nothing takes failed work on" where no connector leaves the
 * shape for that outcome (what the tab says as "nothing leaves CI pipeline for failed"); else the work ended
 * here, for a reason of its own (its laps ran out, it was dropped).
 */
function wentOnWords(row: TraceRow, trace: Trace, graph: FactoryGraph | null): string {
  let from = row
  for (let depth = 0; depth <= trace.rows.size; depth++) {
    const next = nextVisit(from, trace)
    if (next) return `${next.lap > 1 ? 'Back to' : 'On to'} ${next.title}`
    const door = from.parent === null ? undefined : trace.rows.get(from.parent)
    if (!door || door.type !== 'inside' || door.station === null || Math.abs(door.end - from.end) > SAME_MOMENT) break
    // The shape it is inside ended some other way: all that can be said here is that the work left it.
    if (door.outcome !== from.outcome) return `Out of ${door.title}`
    from = door
  }
  const station = from.station === null ? undefined : graph?.stations.get(from.station)
  const outcome = from.outcome
  if (station && graph && outcome !== undefined) {
    const bad = outcomeTone(outcome) === 'bad'
    const taken = station.flows.some((id) => {
      const link = graph.links.get(id)
      return link !== undefined && (link.on === outcome || (!bad && link.on === ''))
    })
    if (!taken) return `Nothing takes ${outcomeWords(outcome)} work on`
  }
  return 'The work ended here'
}

/**
 * As many characters as safely stand on one line of a callout: the stage draws 232 px of 12.5 px Barlow Semi
 * Condensed (about 4.8 px a character, so 48 of them on average), two lines under the title, and cuts what is
 * left with an ellipsis (src/scene/factory/platePaint.ts).
 */
export const LINE_FITS = 42

/** Facts joined into one line, the most telling first: those that would make it longer than a line are left out. */
function oneLine(facts: readonly string[]): string {
  let line = ''
  for (const fact of facts) {
    const joined = line === '' ? fact : `${line}, ${fact}`
    if (line !== '' && joined.length > LINE_FITS) break
    line = joined
  }
  return line
}

/** What a row cost with everything under it: money, tokens ("16k tokens", as the tab and the dock count them). What is nothing is left out. */
function spentWords(row: TraceRow): string[] {
  const said: string[] = []
  const money = row.costAll > 0 ? formatMoney(row.costAll) : '$0'
  if (money !== '$0') said.push(money)
  if (row.tokensAll >= 0.5) said.push(`${formatTokens(row.tokensAll, { short: true })} ${Math.round(row.tokensAll) === 1 ? 'token' : 'tokens'}`)
  return said
}

/** The worst tone among the ways the calls of a fold ended; the tone of a row's own outcome otherwise. */
function toneOf(row: TraceRow): Tone {
  let tone: Tone = row.outcome === undefined ? 'plain' : outcomeTone(row.outcome)
  if (row.outcomes) {
    tone = 'good'
    for (const name of Object.keys(row.outcomes)) {
      if (!(row.outcomes[name] > 0)) continue
      const one = outcomeTone(name)
      if (TONE_RANK[one] > TONE_RANK[tone]) tone = one
    }
  }
  return tone
}

/** An item of a record by its id: ids are positions in every record the engine makes. */
function itemOf(run: FactoryRun, id: number): RunItem | undefined {
  const at = run.items[id]
  return at !== undefined && at.id === id ? at : run.items.find((one) => one.id === id)
}

/**
 * True when a row was still under way where the record ends, as `sayRow` tells it: the item it is of is still
 * in the factory, and its last span, which has no outcome, goes on to the end of the record. A visit that is
 * over says how it ended, by its outcome or by `joined` (`traceOf`): an ask that stood at a waiting place ended
 * as the answer it got, and a visit whose work became part of other work joined the others. With no record to
 * ask, a row that says neither counts as open.
 */
function underWay(row: TraceRow, run: FactoryRun | null): boolean {
  if (row.outcome !== undefined || row.joined === true) return false
  if (!run) return true
  const last = row.spans[row.spans.length - 1]
  const span = last === undefined ? undefined : run.spans[last]
  if (!span || span.id !== last) return true
  const item = itemOf(run, span.item)
  return item !== undefined && item.ended === null && span.outcome === undefined && span.end >= recordEnd(run)
}

/**
 * What the callout of a picked row says (11.6): the title is the row's name; the first line is "took, how it
 * ended" (for a call that was simply done, what it was and who made it, which says more; a call that ended as
 * an answer, "approved" for an ask that stood in an inbox, says the answer first like any visit); the second is
 * the most telling other fact: where the work went on to after a visit that ended badly or why it did not
 * (`graph` says which connectors leave the shape), the lap, what it cost, how many rows are under it. Each is
 * one line on the stage: a fact that would not fit on it is left to the tab. The tone is the outcome's. A row
 * that says neither an outcome nor that it joined other work is said as not ended only when it was under way
 * where the record ends (`run` says so). Null for a row that no shape stands for.
 */
export function rowCallout(
  row: TraceRow,
  trace: Trace,
  doc: ArchDocument,
  graph: FactoryGraph | null = null,
  run: FactoryRun | null = null,
): LookCallout | null {
  if (row.station === null) return null
  const took = formatSpan(Math.max(0, row.end - row.start))
  const tone = toneOf(row)
  const troubled = tone === 'bad' || tone === 'warn'
  const caller = row.parent === null ? undefined : trace.rows.get(row.parent)
  const kind = kindName(doc, row.kind)
  const madeBy = caller && caller.station !== null ? ` by ${caller.title}` : ''
  const under = rowsUnder(row, trace)

  let title = row.title
  let first: string
  const second: string[] = []
  /** The first line with who made the call, or without it and the maker first on the second line when that is too long for one. */
  const withMaker = (said: string): string => {
    if (madeBy === '' || `${said}${madeBy}`.length <= LINE_FITS) return `${said}${madeBy}`
    second.push(capitalized(madeBy.trim()))
    return said
  }

  if (row.type === 'fold') {
    if (row.count !== undefined && row.count > 1) title = `${row.title} ×${row.count}`
    const ended = Object.entries(row.outcomes ?? {})
      .filter(([, count]) => count > 0)
      .map(([name, count]) => `${count} ${outcomeWords(name)}`)
    first = [`${took} in all`, ...ended].join(', ')
    second.push(...spentWords(row))
  } else if (row.type === 'uses') {
    first = withMaker(`In use for ${took}`)
    second.push(...spentWords(row))
  } else if (underWay(row, run)) {
    first = `${took}, not ended when the run stopped`
    second.push(...spentWords(row))
  } else if (row.call && !troubled && (row.outcome === undefined || row.outcome === DONE)) {
    first = withMaker(`${took}, ${article(kind)} ${kind}`)
    second.push(...spentWords(row))
  } else if (row.outcome === undefined) {
    // A visit that ended with no outcome of its own: how long it took and, where its work became part of other
    // work there (a batch, the other parts of a split), that it did, in the words of the row's own sentence.
    first = row.joined === true ? `${took}, ${JOINED}` : took
    if (row.lap > 1) second.push(`Lap ${row.lap}`)
    second.push(...spentWords(row))
  } else {
    first = `${took}, ${outcomeWords(row.outcome)}`
    if (row.call) {
      second.push(`${capitalized(article(kind))} ${kind}${madeBy}`)
    } else if (troubled) {
      second.push(wentOnWords(row, trace, graph))
    } else {
      if (row.lap > 1) second.push(`Lap ${row.lap}`)
      second.push(...spentWords(row))
    }
  }
  if (!troubled && row.type !== 'fold' && under > 0) {
    second.push(row.type === 'inside' ? `${under} ${under === 1 ? 'row' : 'rows'} inside` : `${under} ${under === 1 ? 'row' : 'rows'} under it`)
  }
  return { station: row.station, title, lines: second.length > 0 ? [first, oneLine(second)] : [first], tone }
}

/**
 * The callouts on the stage (3.7), nine at most: the picked row's on its shape, the one of a finding in force,
 * then those of the look in use, eight at most. Each stands on its shape in the diagram on the stage; on a
 * shape inside a closed shape it stands on that shape and begins "Inside:"; one whose shape is not in that
 * diagram at all is left out.
 */
export function calloutsFor(input: {
  /** The diagram on the stage, as a run names it (`placeOnStage`). */
  scope: StationId
  picked: LookCallout | null
  finding: LookCallout | null
  look: readonly LookCallout[]
}): Callout[] {
  const out: Callout[] = []
  const ids = new Set<string>()
  const add = (key: string, said: LookCallout | null): void => {
    if (!said || out.length >= CALLOUTS_MOST) return
    const at = placeOnStage(said.station, input.scope)
    if (!at) return
    let id = `${OWNER}:${key}`
    for (let n = 2; ids.has(id); n++) id = `${OWNER}:${key}:${n}`
    ids.add(id)
    const lines = said.lines.map((line) => line.trim().replace(/[.\s]+$/, '')).filter((line) => line !== '')
    out.push({
      id,
      at: { node: at.id },
      title: at.inside ? `Inside: ${said.title}` : said.title,
      text: lines.join(BETWEEN_LINES),
      tone: said.tone,
    })
  }
  add('row', input.picked)
  add('finding', input.finding)
  input.look.slice(0, CALLOUTS_MOST - 1).forEach((said) => add(`look:${said.station}`, said))
  return out
}

function calloutsKey(callouts: readonly Callout[]): string {
  return callouts.map((one) => `${one.id}\u0001${'node' in one.at ? one.at.node : ''}\u0001${one.title ?? ''}\u0001${one.text}\u0001${one.tone ?? ''}`).join('\u0002')
}

/* ------------------------------------------------------------------------ the caption */

/** A visit on the main line that ended, at a shape of the diagram on the stage: when, whose, where and how. */
export interface EndedVisit {
  time: Seconds
  case: number
  station: StationId
  outcome: string
}

const endsOfRun = new WeakMap<FactoryRun, { spans: number; items: number; scope: StationId; ends: EndedVisit[] }>()

/**
 * Every visit of a piece of work itself (not of its calls) that ended at a shape of the diagram on the stage,
 * in order of ending. A stay in a shape with a diagram inside is one visit, to that shape: what happened inside
 * it is said when its diagram is the one on the stage, and never under the name of a shape that cannot be seen.
 * One pass, remembered for the run and the diagram.
 */
function visitEnds(run: FactoryRun, scope: StationId): EndedVisit[] {
  const known = endsOfRun.get(run)
  if (known && known.spans === run.spans.length && known.items === run.items.length && known.scope === scope) return known.ends
  const calls = new Set<number>()
  for (const item of run.items) if (item.call) calls.add(item.id)
  const ends: EndedVisit[] = []
  for (const span of run.spans) {
    if (span.kind !== 'work' || span.outcome === undefined || span.via !== undefined || calls.has(span.item)) continue
    const at = placeOnStage(span.at, scope)
    if (!at || at.inside) continue
    ends.push({ time: Math.max(span.end, span.start), case: span.case, station: span.at, outcome: span.outcome })
  }
  ends.sort((a, b) => a.time - b.time)
  endsOfRun.set(run, { spans: run.spans.length, items: run.items.length, scope, ends })
  return ends
}

/**
 * The last visit that had ended by a moment, of all work, at a shape of the diagram on the stage (`scope`, as
 * `placeOnStage` takes it: '' for the main one); null when none had.
 */
export function lastEnded(run: FactoryRun, time: Seconds, scope: StationId = ''): EndedVisit | null {
  const ends = visitEnds(run, scope)
  let low = 0
  let high = ends.length - 1
  let last = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (ends[middle].time <= time) {
      last = middle
      low = middle + 1
    } else high = middle - 1
  }
  return last < 0 ? null : ends[last]
}

function labelOf(graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  return station ? station.label.trim() || station.concept || 'a shape with no name' : 'a shape that is no longer in the drawing'
}

/**
 * What the caption says at a moment (11.6): the clock, then one sentence. With a piece of work in hand, the row
 * the playhead is in ("Mon 14:41. CI pipeline is working on pull request 27: 2 min so far."); with all work,
 * the last visit that ended at a shape of the diagram on the stage (`scope`; the main one when absent): "Mon
 * 14:48. Pull request 27 failed at CI pipeline.", also when it failed at a shape inside CI pipeline. Null when
 * there is nothing to say yet.
 */
export function captionFor(input: { run: FactoryRun; time: Seconds; trace: Trace | null; say: SayContext; scope?: StationId }): string | null {
  const { run, time, trace, say } = input
  const clock = formatClock(run, time)
  if (trace) {
    const row = rowAt(trace, time) ?? trace.rows.get(trace.root)
    return row ? `${clock}. ${sayRow(row, { ...say, trace }, time)}` : null
  }
  const ended = lastEnded(run, time, input.scope ?? '')
  if (!ended) return null
  return `${clock}. ${say.workName(ended.case)} ${outcomeWords(ended.outcome)} at ${labelOf(say.graph, ended.station)}.`
}

/* -------------------------------------------------------------------- the one link */

let stop: (() => void) | null = null
/** True while the view itself moves the playhead: that is neither the run playing nor the person stepping through it. */
let ownMove = false

/**
 * Moves the playhead for the view itself (a run that has not been watched is read from its end): "Say what
 * happens" does not take that for the run being played or stepped, so it says nothing until the person moves it.
 */
export function movingPlayhead<T>(act: () => T): T {
  const before = ownMove
  ownMove = true
  try {
    return act()
  } finally {
    ownMove = before
  }
}

/**
 * Turns what is in hand, picked and looked at, the diagram on the stage and the playhead into what the stage
 * shows, until the function it returns is called; that function also takes this view's light, callouts and
 * caption off the stage. The view's `enter` calls it and `leave` stops it; called again while it runs, it is
 * the same one.
 */
export function startStageLink(): () => void {
  if (stop) return stop

  /** What this link last asked the stage to light; undefined until it has asked once, so that a light someone else left is always taken off. */
  let shownLit: Lit | null | undefined
  let shownCallouts = ''
  let shownCaption: string | null = null
  /** The playhead as it was last seen, and whether it has moved (played, stepped, scrubbed) since "Show captions of what happens" came on. */
  let seenTime: Seconds | null = null
  let moved = false
  let reported = ''

  /** A listener of a store never throws into whoever changed that store: what goes wrong is reported on its own, once. */
  const attempt = (act: () => void, otherwise: () => void): void => {
    try {
      act()
    } catch (error) {
      otherwise()
      const message = error instanceof Error ? error.message : String(error)
      if (message === reported) return
      reported = message
      queueMicrotask(() => {
        throw error
      })
    }
  }

  const scopeNow = (): StationId => (useRun.getState().alone ? '' : stageScope())

  /**
   * True while the lens of the view singles shapes out (2.7; `lensSinglesOut`): the lens lights its groups and
   * prints its own line under the shapes, so the view lights nothing of its own and a look sets no plate (11.6).
   * A lens that lights everything does not count while all of its groups are lit: its rings are drawn on the
   * path and on the rest alike; nor does a lens that finds nothing in this drawing. Asked whenever the light is
   * looked at again, and remembered for the plates, which are looked at ten times a second while a run plays.
   */
  let lensLights = false

  const light = (): void => {
    const set = (lit: Lit | null): void => {
      if (shownLit !== undefined && sameLit(lit, shownLit)) return
      shownLit = lit
      useRun.getState().setSpotlight(lit)
    }
    attempt(
      () => {
        lensLights = lensSinglesOut(lensReading(), useRun.getState().lensGroups)
        set(useRun.getState().run && !lensLights ? litFor(useObserve.getState().look, lookContext(), caseInHand(), scopeNow()) : null)
      },
      () => set(null),
    )
  }

  const callOut = (): void => {
    const set = (callouts: readonly Callout[]): void => {
      const key = calloutsKey(callouts)
      if (key === shownCallouts) return
      shownCallouts = key
      useRun.getState().setCallouts(OWNER, callouts)
    }
    attempt(
      () => {
        const read = reading()
        const ctx = read ? lookContext() : null
        if (!read || !ctx) return set([])
        const { look, picked, narrowed } = useObserve.getState()
        const row = picked ? pickedRow() : null
        const trace = picked && row ? traceOfCase(picked.case) : null
        const scope = scopeNow()
        set(
          calloutsFor({
            scope,
            picked: row && trace ? rowCallout(row, trace, read.doc, read.graph, read.run) : null,
            finding: narrowed?.callout ?? null,
            // The look is asked for the diagram on the stage: its eight are the worst of the shapes that can be seen
            // there. While a lens lights its groups it says what the look would, under the shapes: no plate of a look.
            look: look === 'all' || lensLights ? [] : LOOKS[look].callouts({ ...ctx, scope }),
          }),
        )
      },
      () => set([]),
    )
  }

  const caption = (): void => {
    const set = (text: string | null): void => {
      if (text === shownCaption) return
      shownCaption = text
      useRun.getState().setCaption(text === null ? null : { text })
    }
    attempt(
      () => {
        const { run, time, playing } = useRun.getState()
        if (!useObserve.getState().captions || !run) {
          moved = false
          seenTime = null
          return set(null)
        }
        if (playing || (!ownMove && seenTime !== null && time !== seenTime)) moved = true
        seenTime = time
        const read = moved ? reading() : null
        set(read ? captionFor({ run: read.run, time, trace: traceInHand(), say: read.say, scope: scopeNow() }) : null)
      },
      () => set(null),
    )
  }

  const all = (): void => {
    light()
    callOut()
    caption()
  }

  let scope = scopeNow()
  const stops = [
    useObserve.subscribe((state, prev) => {
      if (
        state.revision === prev.revision &&
        state.look === prev.look &&
        state.picked === prev.picked &&
        state.narrowed === prev.narrowed &&
        state.captions === prev.captions &&
        state.scope === prev.scope
      ) {
        return
      }
      all()
    }),
    useRun.subscribe((state: RunState, prev: RunState) => {
      // The run of another scenario has not been played or stepped yet: there is nothing to say of it until it is.
      if (state.run !== prev.run && state.run?.scenario.id !== prev.run?.scenario.id) {
        moved = false
        seenTime = null
      }
      if (state.run !== prev.run || state.status !== prev.status || state.followCase !== prev.followCase || state.alone !== prev.alone) {
        scope = scopeNow()
        all()
      } else if (state.lensGroups !== prev.lensGroups) {
        // The legend lit a group of the lens alone, or all of them again (2.7): the lens steps shapes back while
        // one is lit alone, and the look or the piece of work in hand lights the stage again once all are.
        all()
      } else if (state.time !== prev.time || state.playing !== prev.playing) {
        // The playhead, ten times a second while a run plays: the callouts of a look count up, the caption says what happens.
        callOut()
        caption()
      }
    }),
    useDoc.subscribe((state, prev) => {
      // Moving a shape changes the document sixty times a second: only another diagram on the stage matters here.
      if (state.doc === prev.doc) return
      const now = scopeNow()
      if (now === scope) return
      scope = now
      all()
    }),
    useUI.subscribe((state, prev) => {
      // The view is given another lens (9, the legend, a look that puts its lens on): one that steps shapes back
      // lights the stage itself, and under any other the look or the piece of work in hand lights it again.
      if (state.lens.observe === prev.lens.observe) return
      light()
      callOut()
    }),
  ]
  all()

  stop = () => {
    for (const end of stops) end()
    stop = null
    const run = useRun.getState()
    if (shownLit !== null && shownLit !== undefined) run.setSpotlight(null)
    run.setCallouts(OWNER, [])
    if (shownCaption !== null) run.setCaption(null)
  }
  return stop
}
