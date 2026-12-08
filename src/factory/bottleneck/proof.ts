import type { FactoryRun, NodeRef, RunTotals, Scenario, ScenarioChange, StationId, WhatIf } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import type { FactoryGraph, Station } from '../engine'
import { THRESHOLDS } from '../findings'
import { inForce, whatIfName } from '../simulate'
import type { Constraint } from '../waits'
import { after, feeding, linkRefOf, refOf } from './plays/reads'
import type { Tried } from './types'
import { FREE_ITS_PLACE } from '../words/callWaits'

/*
 * "Prove it" (ai-factory-toc.md, T5.5 and T9.2): the only test of a bottleneck is a trial: more at it gets more
 * done, more anywhere else does not. `proofAsks` lists the trials, each on top of the number in force; `shownBy`
 * reads from what was tried what the trials have shown, for the card's sentence. It says "tried", never
 * "proved": every result is a model's. Pure: no React, no store.
 */

/** At most this many trials (T5.5). */
const MOST_TRIALS = 8
/** After the bottleneck's own lever, itself and the second line: up to this many other shapes with a limit. */
const MOST_OTHERS = 5
/** From this many at once a trial adds a tenth, not one: one more of a hundred machines shows nothing. */
const A_TENTH_FROM = 20
const HOUR = 3600

/**
 * What the things to try whose what-if a lever's trial is are called (T5.3). Written here as well as on the entry
 * of the playbook, because this file may import neither `plays.ts` nor one of its five lists ("Prove it", in the
 * first list, reads `proofAsks`); the test beside `plays.ts` holds the two to one name.
 */
export const LEVER_NAMES: Readonly<Record<'allHours' | 'letGo' | 'sooner' | 'oneMore', string>> = {
  allHours: 'Open when work is waiting',
  letGo: FREE_ITS_PLACE,
  sooner: 'Ask for it sooner',
  oneMore: 'One more at once',
}

type Ask = { name: string; at: StationId; changes: ScenarioChange[]; play: string | null }

/** A trial that is taken out again is named by what it changes: "Trial: Reviewers 3 at once". */
function trialName(changes: readonly ScenarioChange[], graph: FactoryGraph): string {
  return `Trial: ${whatIfName(changes, graph).replace(': ', ' ')}`
}

/**
 * The trials, at most eight, each on top of the number in force, in this order: 1 the bottleneck's own lever
 * (works all hours for its hours; lets go for a call that keeps its place; the timer at an hour; else one more at
 * once, a tenth more from twenty up); 2 one more at once at the bottleneck itself, whenever its own lever is
 * another, so that "its hours, or too few?" is tried and not claimed; 3 one more at once at the second line; then
 * up to five other shapes with a limit. `play`: set on the trial of the own lever, which is that thing to try's
 * what-if and is named after it; null: a trial that is taken out again, named "Trial: …". None at all where the
 * bottleneck has neither a lever of its own nor a number of its own to raise.
 *
 * Where two waits of about one size are named (`Constraint.also`, row 6 of T4.1: a run that keeps up), the second
 * is tried as the first is, after it and before any other shape: its own lever, where that is another thing to
 * try than the bottleneck's (on "Month-end close" works all hours at Reviewer after the timer at an hour at Wait
 * for documents: the trial T5.5's last sentence quotes), then one more at once there.
 *
 * `stations`: what the run came to at each shape (`run.stations`). With it the other shapes
 * come the busiest first, as T5.5 has it. Without it they come in the order work reaches them: those that feed
 * the bottleneck first, then those after it, and the shapes the rule found room at (`Constraint.room`) last.
 */
export function proofAsks(c: Constraint, graph: FactoryGraph, scenario: Scenario, whatIf: WhatIf | null, stations?: FactoryRun['stations']): Ask[] {
  const at = c.at === null ? undefined : graph.stations.get(c.at)
  if (!at) return []
  const atOnce = (station: Station): number => {
    const value = inForce(graph, scenario, whatIf, refOf(station), 'workers')?.value
    return typeof value === 'number' && Number.isFinite(value) ? value : station.workers
  }
  /** One more at once on top of the number in force; a tenth more from twenty up. Null for a shape with no limit. */
  const more = (station: Station): ScenarioChange[] | null => {
    const now = atOnce(station)
    if (!(now > 0)) return null
    const added = now >= A_TENTH_FROM ? Math.max(1, Math.round(now / 10)) : 1
    return [{ target: refOf(station), set: { workers: Math.min(FACTORY_LIMITS.workers, now + added) } }]
  }
  const asks: Ask[] = []
  const tried = new Set<StationId>()
  const trial = (station: Station | undefined): void => {
    if (!station || tried.has(station.id) || asks.length >= MOST_TRIALS) return
    const changes = more(station)
    if (!changes) return
    tried.add(station.id)
    asks.push({ name: trialName(changes, graph), at: station.id, changes, play: null })
  }

  // 1 Its own lever.
  const lever = leverOf(c.kind, at, graph, scenario, whatIf)
  if (lever) asks.push({ name: LEVER_NAMES[lever.play], at: at.id, changes: lever.changes, play: lever.play })
  else {
    const changes = more(at)
    // Neither a lever of its own nor a number of its own to raise (a budget; a shape with no limit on how many at once):
    // more anywhere else tests nothing of this bottleneck, so no trial is asked, and "Prove it" says that it has nothing
    // to try.
    if (!changes) return []
    tried.add(at.id)
    asks.push({ name: LEVER_NAMES.oneMore, at: at.id, changes, play: 'oneMore' })
  }
  // 2 One more at once at the bottleneck itself, whenever its own lever is another.
  trial(at)
  // The second of two waits of about one size (a run that keeps up; it has no second line): its own lever, where that
  // is another thing to try than the bottleneck's, then one more at once there.
  const also = c.also === null ? undefined : graph.stations.get(c.also.at)
  if (c.also !== null && also && also.id !== at.id) {
    const second = leverOf(c.also.kind, also, graph, scenario, whatIf)
    if (second && second.play !== asks[0].play) asks.push({ name: LEVER_NAMES[second.play], at: also.id, changes: second.changes, play: second.play })
    trial(also)
  }
  // 3 One more at once at the second line.
  trial(c.second === null ? undefined : graph.stations.get(c.second))
  // Then up to five other shapes with a limit.
  const room = new Set<StationId>(c.room)
  const seen = c.seenAt ?? at.id
  const feeds = [...feeding(graph, at.id), ...feeding(graph, seen)]
  const rest = [...feeds, ...after(graph, at.id), ...graph.stations.keys()]
  let others = [...rest.filter((id) => !room.has(id)), ...rest.filter((id) => room.has(id))]
  if (stations) {
    // The busiest first; of two as busy, and for a shape the run has no number for, the order above.
    const place = new Map<StationId, number>()
    others.forEach((id, index) => {
      if (!place.has(id)) place.set(id, index)
    })
    const busy = (id: StationId): number => stations[id]?.busy ?? -1
    others = [...place.keys()].sort((a, b) => busy(b) - busy(a) || (place.get(a) ?? 0) - (place.get(b) ?? 0))
  }
  const most = asks.length + MOST_OTHERS
  for (const id of others) {
    if (asks.length >= most) break
    const station = graph.stations.get(id)
    if (station && station.role !== 'none' && station.role !== 'source') trial(station)
  }
  return asks.slice(0, MOST_TRIALS)
}

/** The own lever of a wait of this kind at this shape, when it is another than one more at once: which thing to try it is, and its change. */
function leverOf(kind: Constraint['kind'], at: Station, graph: FactoryGraph, scenario: Scenario, whatIf: WhatIf | null): { play: 'allHours' | 'letGo' | 'sooner'; changes: ScenarioChange[] } | null {
  const now = (target: NodeRef | ReturnType<typeof linkRefOf>, field: string): unknown => inForce(graph, scenario, whatIf, target, field)?.value
  if (kind === 'hours') {
    // Works all hours, for its hours.
    return now(refOf(at), 'hours') === 'always' ? null : { play: 'allHours', changes: [{ target: refOf(at), set: { hours: 'always' } }] }
  }
  if (kind === 'keepsPlace') {
    // Lets go, for a call that keeps its place: the first of its calls that ends at a waiting place or at a person.
    for (const id of at.calls) {
      const link = graph.links.get(id)
      const asked = link ? graph.stations.get(link.to) : undefined
      if (!link || !asked || !(asked.role === 'wait' || asked.by === 'person')) continue
      const parks = now(linkRefOf(link), 'parks')
      if (typeof parks === 'boolean' ? parks : link.parks) continue
      return { play: 'letGo', changes: [{ target: linkRefOf(link), set: { parks: true } }] }
    }
    return null
  }
  if (kind === 'onPurpose' && at.role === 'wait') {
    // The timer at an hour, where it keeps work longer than that.
    const takes = now(refOf(at), 'takes')
    return typeof takes === 'number' && takes > HOUR ? { play: 'sooner', changes: [{ target: refOf(at), set: { takes: HOUR } }] } : null
  }
  return null
}

/* ------------------------------------------------------------------------------ a gain */

/** Two numbers differ when they are further apart than `THRESHOLDS.differs` of the larger, as everywhere a card compares two runs. */
function differs(a: number, b: number): boolean {
  return a !== b && Math.abs(a - b) > THRESHOLDS.differs * Math.max(Math.abs(a), Math.abs(b))
}

/** Of the work that entered, the share that was done: all of it where nothing entered. */
function finishedShare(totals: RunTotals): number {
  return totals.started > 0 ? totals.done / totals.started : 1
}

/**
 * T5.4: the one rule of what counts as a gain. Where a bottleneck limits what gets done (`'done'`): more when
 * Done rose by more than `THRESHOLDS.differs`, less when it fell by more than that, else the same. Where the run
 * keeps up (`'leadTime'`): more when the typical lead time fell by more than that, less when it rose by more;
 * Done is never the test there. A bottleneck or a line that moved is not a gain.
 *
 * And a worse verdict is never a gain, whatever the counts say. `constraint` is the
 * tried run's own bottleneck (`Tried.constraint`), handed in by whoever has it. With it: where the ground kept up
 * and the tried run has a bottleneck that limits what gets done (it falls behind, stops moving, most of it fails,
 * or nothing finishes), it is less; and a run that stopped moving (`kind: 'never'`) is never more, on any ground.
 * The counts cannot say that a run falls behind: a filter that drops less leaves a larger share done and a longer
 * line. With the counts alone, where the ground kept up, a run that finishes a smaller share of its work is less,
 * whatever the lead time of the work that did finish.
 *
 * Written in this file, which imports none of the lists of the playbook, so that a thing to try may ask it
 * ("Cover the closed hours": `allHours` was tried and gained); `plays.ts` passes it on as T9.2 has it.
 */
export function gained(now: RunTotals, was: RunTotals, limits: Constraint['limits'], constraint?: Pick<Constraint, 'limits' | 'kind'> | null): 'more' | 'same' | 'less' {
  // The ground kept up, and this run does not: it has a bottleneck that limits what gets done.
  if (constraint && limits === 'leadTime' && constraint.limits === 'done') return 'less'
  const counts = byCounts(now, was, limits)
  // A run that stopped moving has not gained, however much it finished before it stopped.
  return counts === 'more' && constraint?.kind === 'never' ? 'same' : counts
}

/** The rule on what the two runs came to alone. */
function byCounts(now: RunTotals, was: RunTotals, limits: Constraint['limits']): 'more' | 'same' | 'less' {
  if (limits === 'done') {
    if (!differs(now.done, was.done)) return 'same'
    return now.done > was.done ? 'more' : 'less'
  }
  // Where the ground kept up, a run that finishes a smaller share of its work is a worse run, whatever the lead time of
  // what did finish says: it stopped moving, fell behind or failed more of it (T4.3: what gets less done is never shown
  // as a gain). The lead time is asked only of a run that finishes as much of its work.
  const share = finishedShare(now)
  const shareWas = finishedShare(was)
  if (share < shareWas && differs(share, shareWas)) return 'less'
  const lead = now.leadTime?.typical ?? null
  const leadWas = was.leadTime?.typical ?? null
  // A lead time is of the work that was done: a run in which nothing was done has none to compare.
  if (lead === null || leadWas === null) return lead === leadWas ? 'same' : lead === null ? 'less' : 'more'
  if (!differs(lead, leadWas)) return 'same'
  return lead < leadWas ? 'more' : 'less'
}

/* ----------------------------------------------------------------- what the trials have shown */

/** The kinds whose sentence may say "a rule, not a shortage" only once a trial has shown it (T4.1): the measure cannot tell them from a shortage. */
const NEEDS_TRIAL: ReadonlySet<string> = new Set(['hours', 'keepsPlace'])

/**
 * What the trials have shown, for `sayConstraint`. `rule`: one more at once at the bottleneck was tried and
 * gained nothing, so "a rule, not a shortage" may be said of its hours or of a call that keeps its place.
 * `both`: one more at once gained at the bottleneck and at the second line too: work goes two ways through the
 * drawing, and each way has its own.
 *
 * Read from the rows of this ground that have the numbers of a run, against the row with no what-if. One more at
 * once at the bottleneck is the row of the thing to try `oneMore` (unless it says it changed another shape), else
 * the trial whose `at` is the bottleneck;
 * the trial at the second line is the one whose `at` is that shape (`Tried.at`). Rows
 * that do not say which shape they changed are read in the order `proofAsks` lists them, as long as no trial row
 * says it: where the bottleneck's own lever is another, the first trial row is the bottleneck's and the next the
 * second line's; where the own lever is one more at once, the first is the second line's.
 */
export function shownBy(c: Constraint, tried: readonly Tried[]): { rule?: boolean; both?: StationId } {
  if (c.at === null) return {}
  const rows = tried.filter((row) => row.before === null && row.totals !== null)
  const ground = rows.find((row) => row.whatIf === null && !row.trial)
  if (!ground?.totals) return {}
  const was = ground.totals
  const result = (row: Tried | undefined): 'more' | 'same' | 'less' | null => (row?.totals ? gained(row.totals, was, c.limits, row.constraint) : null)
  const trials = rows.filter((row) => row.trial)
  const leverIsOther = c.kind !== null && NEEDS_TRIAL.has(c.kind)
  const says = trials.some((row) => row.at !== undefined)
  const trialAt = (at: StationId, place: number): Tried | undefined => (says ? trials.find((row) => row.at === at) : trials[place])
  // The what-if of "One more at once" is that trial unless it says another shape: one that was made for another shape
  // (an example's own, a what-if of an earlier round) is no trial of this bottleneck.
  const own = rows.find((row) => !row.trial && row.play === 'oneMore' && (row.at === undefined || row.at === c.at))
  const here = result(own) ?? (says || leverIsOther ? result(trialAt(c.at, 0)) : null)
  const second = c.second === null ? null : result(trialAt(c.second, leverIsOther ? 1 : 0))
  const shown: { rule?: boolean; both?: StationId } = {}
  if (leverIsOther && here !== null && here !== 'more') shown.rule = true
  if (c.second !== null && here === 'more' && second === 'more') shown.both = c.second
  return shown
}
