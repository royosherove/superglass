import { hasLoad, scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, ID, StationId } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'
import type { FactoryGraph, RunReader } from '../engine/types'
import { findingsOf as sharedFindingsOf } from '../findings'
import { formatMoney, formatShare, formatSpan } from '../words'
import { blindSpotsOf, countWords, doerWords, hasRecordKeeper, labelOf, listWords, recordOf, tallyOf } from './looks'
import type { Look, LookCallout, RecordVisit, RunRecord } from './looks'
import { rowIdOf } from './trace'
import type { Trace } from './trace'
import { workOf } from './work'
import type { WorkRow } from './work'

/**
 * The limits the rules measure against. `tenth` and `loop` were the limits of rules that gave way to the shared
 * findings (see below), which measure by their own `THRESHOLDS`: no rule of this file reads those two any more.
 */
export const FINDING_LIMITS = {
  /** It was `longestLine`'s and `wentRound`'s: a tenth of all lead time, a tenth of the work. */
  tenth: 0.1,
  /** `costliest`: the dearest piece of work cost this many times the typical one or more. */
  times: 3,
  /** `costliest`: there are this many pieces of work or more, so that one of them can be called dear. */
  enough: 5,
  /** It was `stopped`'s: a run that outgrew a limit named the shape one piece of work came to this many times or more. */
  loop: 10,
  /** `whoWorked` and `notRecorded` name this many shapes, and count the rest. */
  named: 4,
} as const

/**
 * Worth a look, the view's own half (docs/design/ai-factory-observe.md, 7.2): the few sentences about a run
 * that the shared findings do not say. Pure: no React, no stores. Nothing here changes the run.
 *
 * A finding about a run is said by one module, src/factory/findings, in Simulate and in Observe alike
 * (docs/design/ai-factory-spec.md, 10.5 and 15.3). Five rules of this file said facts that module says, and
 * gave way to it once its own tests passed for each code: `endedBadly`, `stopped`, `stillOpen` and `wentRound`
 * to the codes of the same names, `longestLine` to `waitsMost`. This file says none of those facts, in any
 * wording. Five rules stay: `costliest`, `longestVisit`, `whoWorked`, `nothingWaited`, `notRecorded`. The tab
 * lists the shared findings first and these after them.
 */

/**
 * The rules by their names in the first column of 7.2. `findingsOf` says the last five. The first five gave way
 * to the shared findings and are never returned: their names stay in this type only while the view compares a
 * rule with them.
 */
export type FindingRule =
  | 'endedBadly'
  | 'stopped'
  | 'longestLine'
  | 'stillOpen'
  | 'wentRound'
  | 'costliest'
  | 'longestVisit'
  | 'whoWorked'
  | 'nothingWaited'
  | 'notRecorded'
  /** A recorded run alone: a failure with the trace's own words for it (src/ui/factory/traces/told.ts). */
  | 'failureSaid'

/**
 * What "Show" asks of the view. The rules of this file ask for a look, a row, a piece of work to follow or a
 * scenario; `select`, `narrow`, `callout` and `overlay` were asked by the rules that gave way, and the view
 * goes on carrying them out for whoever sets them.
 */
export interface FindingShow {
  /** Select this shape on the stage. */
  select?: StationId
  /** Narrow the list of work to these pieces, and say so in its header. */
  narrow?: { cases: number[]; say: string }
  /** Stand this callout on its shape. */
  callout?: LookCallout
  look?: Look
  /** What the shapes show. */
  overlay?: FactoryLens
  /** Pick this row of this piece of work. */
  pick?: { case: number; row: string }
  /** Follow this piece of work. */
  follow?: number
  /** Choose this scenario. */
  scenario?: ID
}

export interface Finding {
  id: string
  rule: FindingRule
  level: 'bad' | 'warn' | 'hint'
  say: string
  show: FindingShow | null
}

/** What every rule reads. */
interface Scope {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  doc: ArchDocument
  record: RunRecord
  /** The pieces of work the findings are about: all of them, or the one in hand. */
  work: readonly WorkRow[]
  /** The only piece of work there is to speak of: the one in hand, or the one a run of a single piece of work has. */
  one: WorkRow | null
  /** True when the run itself has one piece of work. */
  lone: boolean
  visits: readonly RecordVisit[]
  /** What `longestVisit` said, for the rule after it: the shape, and how long the visit took. Null when it said nothing. */
  longest: { station: StationId; took: number } | null
  /** How `longestVisit` says a length: the app's own way, or the one that was handed in. */
  length: (seconds: number) => string
  /** What to call a shape that the graph lacks though the drawing has it under another phase (`labelOf`). */
  notThere?: ReadonlyMap<StationId, string>
  /** The findings so far, in the order of the table. */
  list: Finding[]
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The shape of the main diagram a shape is in: itself, or the outermost shape it is inside of. */
function outermost(id: StationId): StationId {
  const cut = id.indexOf('/')
  return cut < 0 ? id : id.slice(0, cut)
}

/* ----------------------------------------------------------------- the rules */

/**
 * `costliest`: the dearest piece of work cost three times the typical one or more. It says what it cost and no
 * more: that work went round, and how many laps the most were, is the shared finding `wentRound`'s to say, in
 * its words (10.5), and "Show" opens the trace, where every lap is a row.
 */
function costliest(scope: Scope): void {
  if (scope.work.length < FINDING_LIMITS.enough) return
  const costs = scope.work.map((work) => work.cost).sort((a, b) => a - b)
  const typical = costs[Math.min(costs.length - 1, Math.floor(costs.length / 2))]
  let dear = scope.work[0]
  for (const work of scope.work) if (work.cost > dear.cost) dear = work
  if (!(typical > 0) || dear.cost < FINDING_LIMITS.times * typical) return
  scope.list.push({
    id: 'costliest',
    rule: 'costliest',
    level: 'hint',
    say: `The costliest piece of work cost ${formatMoney(dear.cost)}, ${countWords(dear.cost / typical)} times the typical ${formatMoney(typical)}.`,
    show: { follow: dear.case },
  })
}

/**
 * `longestVisit`: one piece of work, and nothing above applies: the shared findings, which the tab lists first,
 * say nothing about that piece of work, and no rule before this one did. Then it says where the time went.
 */
function longestVisit(scope: Scope): void {
  const { one, record, graph, run } = scope
  if (!one || !(one.took > 0) || scope.list.length > 0) return
  // Asked about that piece of work alone, as the tab asks while a trace is open: also when the run has no other
  // (of a whole run the shared list counts a lap inside a shape; of one piece of work that is how the shape works).
  if (sharedFindingsOf(run, graph, scope.reader, { caseId: one.case }).length > 0) return
  let longest: RecordVisit | null = null
  let length = 0
  for (const visit of scope.visits) {
    // The main line as the dock lists it: a shape with a diagram inside is one visit.
    if (visit.call || visit.station.includes('/')) continue
    const took = Math.min(visit.end, record.end) - visit.start
    if (took > length) {
      length = took
      longest = visit
    }
  }
  if (!longest) return
  const span = run.spans[longest.span]
  const row = span ? rowIdOf(span, graph) : null
  scope.longest = { station: longest.station, took: length }
  scope.list.push({
    id: `longestVisit:${longest.station}`,
    rule: 'longestVisit',
    level: 'hint',
    say: `${labelOf(graph, longest.station, scope.notThere)} took longest: ${scope.length(length)}, ${formatShare(length / one.took)} of the ${scope.length(one.took)}.`,
    show: row === null ? null : { pick: { case: longest.case, row } },
  })
}

/**
 * `whoWorked`: one piece of work. Who did the largest share of the work, how long it took them and where. What
 * the row above has just said is not said again: where the one shape that doer worked at is the shape of the
 * longest visit, the place is left out, and the time with it when it is that visit's ("Reviewer took longest:
 * 20 min, 49% of the 41 min." is followed by "People did 49% of the work.").
 */
function whoWorked(scope: Scope): void {
  const { one, record, graph } = scope
  if (!one) return
  const tally = tallyOf(record, graph, one.case)
  const doers = (['code', 'agent', 'person', 'system'] as const).filter((by) => tally.worked[by] > 0).sort((a, b) => tally.worked[b] - tally.worked[a])
  const top = doers[0]
  if (top === undefined) return
  const all = doers.reduce((sum, by) => sum + tally.worked[by], 0)
  // Where: the shapes of the main diagram that doer worked at or inside, in the order the work came to them.
  const shapes = new Map<StationId, number>()
  for (const visit of scope.visits) {
    if (visit.doorway || (visit.by ?? graph.stations.get(visit.station)?.by ?? 'system') !== top) continue
    const own = visit.worked - visit.out
    if (!(own > 0)) continue
    const at = outermost(visit.station)
    shapes.set(at, (shapes.get(at) ?? 0) + own)
  }
  let named = [...shapes.keys()]
  let more = 0
  if (named.length > FINDING_LIMITS.named) {
    const keep = new Set([...shapes].sort((a, b) => b[1] - a[1]).slice(0, FINDING_LIMITS.named - 1).map(([id]) => id))
    more = named.length - keep.size
    named = named.filter((id) => keep.has(id))
  }
  const names = named.map((id) => labelOf(graph, id, scope.notThere))
  if (more > 0) names.push(`${countWords(more)} more shapes`)
  const share = `${upperFirst(doerWords(top))} did ${formatShare(tally.worked[top] / all)} of the work`
  const time = formatSpan(tally.worked[top])
  const said = scope.longest
  const sameShape = said !== null && shapes.size === 1 && shapes.has(said.station)
  const where = sameShape ? (time === formatSpan(said.took) ? '' : `: ${time}`) : `: ${time} at ${listWords(names)}`
  scope.list.push({ id: 'whoWorked', rule: 'whoWorked', level: 'hint', say: `${share}${where}.`, show: null })
}

/**
 * `nothingWaited`: the run has one piece of work, and it stood nowhere. The sentence says where lines are to be
 * seen, and "Show" goes there (the view takes the scenario in hand and reads everything it sends). The lead of
 * a scenario that has a load (2.3) is sent to that load, with the same scenario in hand; where the scenario
 * sends no more than that one, to the built-in working day.
 */
function nothingWaited(scope: Scope): void {
  const { one, record, graph, run, doc } = scope
  if (!one || !scope.lone) return
  if (tallyOf(record, graph, one.case).inLine > 0) return
  // The run of a lead carries its scenario narrowed to that one piece of work: the document has it whole.
  const whole = scenariosOf(doc).find((scenario) => scenario.id === run.scenario.id)
  const more = hasLoad(run.scenario) || (whole !== undefined && hasLoad(whole))
  scope.list.push({
    id: 'nothingWaited',
    rule: 'nothingWaited',
    level: 'hint',
    say: `Nothing waited. With one piece of work there are no lines: ${more ? 'show all the work' : 'run a working day'} to see them.`,
    show: { scenario: more ? run.scenario.id : 'builtin:day' },
  })
}

/** `notRecorded`: the factory has a record (2.7), and work passed shapes that leave none: those the lens "What leaves a record" gives no ring. */
function notRecorded(scope: Scope): void {
  const { graph } = scope
  if (!hasRecordKeeper(graph)) return
  const { spots } = blindSpotsOf(graph, scope.visits)
  if (spots.length === 0) return
  // Every spot is a shape of the drawing that leaves no record: the first of the shapes counted together names it.
  const places = spots.flatMap((spot) => {
    const id = spot.at.keys().next().value
    return id === undefined ? [] : [{ id, inside: id.includes('/') ? 1 : 0, visits: spot.visits }]
  })
  if (places.length === 0) return
  // The shapes of the main diagram first: they are the ones on the stage. Then the most visited.
  const names = [...new Set(places.sort((a, b) => a.inside - b.inside || b.visits - a.visits).map((place) => labelOf(graph, place.id, scope.notThere)))]
  const more = names.length > FINDING_LIMITS.named ? names.length - (FINDING_LIMITS.named - 1) : 0
  const said = more > 0 ? [...names.slice(0, FINDING_LIMITS.named - 1), `${countWords(more)} more shapes`] : names
  scope.list.push({ id: 'notRecorded', rule: 'notRecorded', level: 'hint', say: `Nothing records what happens at ${listWords(said)}.`, show: { look: 'blind' } })
}

/* -------------------------------------------------------------------- the list */

/**
 * What stands out in a run beyond what the shared findings say, in the order of the table of 7.2; every one a
 * hint. With `caseId`: about that piece of work alone. `work` is what the caller has already read; it is worked
 * out here only when it is absent. (`trace` is taken so that a caller can hand over what it has; the rules read
 * the record itself, indexed once by shape and by piece of work.)
 */
export function findingsOf(
  run: FactoryRun,
  graph: FactoryGraph,
  reader: RunReader,
  opts: { doc: ArchDocument; caseId?: number; work?: readonly WorkRow[]; trace?: Trace; length?: (seconds: number) => string; notThere?: ReadonlyMap<StationId, string> },
): Finding[] {
  const record = recordOf(run, graph)
  const everything = opts.work ?? workOf(run, graph, opts.doc)
  const caseId = opts.caseId ?? null
  const work = caseId === null ? everything : everything.filter((one) => one.case === caseId)
  if (work.length === 0) return []
  const scope: Scope = {
    run,
    graph,
    reader,
    doc: opts.doc,
    record,
    work,
    one: work.length === 1 ? work[0] : null,
    lone: everything.length === 1,
    visits: caseId === null ? record.visits : (record.byCase.get(caseId) ?? []).map((place) => record.visits[place]),
    longest: null,
    length: opts.length ?? formatSpan,
    notThere: opts.notThere,
    list: [],
  }

  // In the order of the table.
  costliest(scope)
  longestVisit(scope)
  whoWorked(scope)
  nothingWaited(scope)
  notRecorded(scope)
  return scope.list
}
