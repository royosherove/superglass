import type { FactoryRun, RunTotals, Scenario, ScenarioChange, StationId, WhatIf } from '../../model/types'
import type { FactoryGraph, RunReader } from '../engine'
import { placeWords, shapeName } from '../findings/sentences'
import { inForce, nothingMoreWords, pushSentence } from '../simulate'
import { KIND_WORDS, sayConstraint } from '../waits'
import type { Constraint, ConstraintKind } from '../waits'
import { formatCount, formatMoney, formatSpan } from '../words'
import { KINDS_OWN } from './plays'
import { holdsExactly } from './plays/most'
import { gained, LEVER_NAMES, proofAsks, shownBy } from './proof'
import type { Tried } from './types'
import { callWaitsWords, FREEING_FIRST } from '../words/callWaits'

/*
 * The view's own sentences (ai-factory-toc.md, T5.4, T5.5, T6.1, T3.6 and T9.2): how sure the bottleneck is
 * (`saySure`), where it is once a what-if is on the stage (`sayAfter`), and the titles of the view's plates. What
 * counts as more, the same or less is never decided here: it is the one rule, `gained`. Every count, sum and
 * time is written by `src/factory/words`; "Nothing more gets done: …" is Simulate's own sentence, taken from its
 * face; and what a bottleneck is, in words ("too few at once"), is the one table of `src/factory/waits`
 * (`KIND_WORDS`).
 */

/* ----------------------------------------------------------------- the levers */

const ONE_MORE = 'one more at once'

/**
 * The bottleneck's own lever (T5.5): the thing to try whose what-if is the first trial of "Prove it", in the words
 * its button has after "Try:", and what is said when it gains more than one more at once there.
 */
interface Lever {
  play: keyof typeof LEVER_NAMES
  words: string
  first: string
}

function leverOf(kind: ConstraintKind | null): Lever {
  if (kind === 'hours') return { play: 'allHours', words: 'works all hours', first: 'The hours first.' }
  if (kind === 'keepsPlace') return { play: 'letGo', words: callWaitsWords(true), first: FREEING_FIRST }
  if (kind === 'onPurpose') return { play: 'sooner', words: 'the timer at an hour', first: 'The timer first.' }
  return { play: 'oneMore', words: ONE_MORE, first: '' }
}

/**
 * True for a what-if that is named after its thing to try, as a Try, "Prove it" and the line an agent copies name
 * it: only of that one are the thing's own words ("works all hours", "one more at once") sure to be true. Another
 * what-if that stands under the thing to try (an example's own "Six reviewers" under "One more at once") may
 * change more than the thing does.
 */
function named(row: Tried): boolean {
  return row.play !== null && Object.hasOwn(LEVER_NAMES, row.play) && row.name === LEVER_NAMES[row.play as keyof typeof LEVER_NAMES]
}

/**
 * How many more at once the trial of one more at once adds at a shape (T5.5: one, "a tenth more from twenty up"),
 * on top of the number in force on the scenario's own ground, which is the ground the trials are made on.
 * It is read from the one writer of the trials: what `proofAsks` asks of a bottleneck at
 * that shape whose own lever is one more at once. 1 with no scenario in hand, and where it cannot be read.
 */
function moreAt(c: Constraint, graph: FactoryGraph, scenario: Scenario | undefined, at: StationId): number {
  const station = graph.stations.get(at)
  if (!scenario || !station) return 1
  const to = (oneMoreAsk(c, graph, scenario, at)?.[0]?.set as { workers?: unknown } | undefined)?.workers
  const now = inForce(graph, scenario, null, station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }, 'workers')?.value
  return typeof to === 'number' && typeof now === 'number' && to - now > 1 ? Math.round(to - now) : 1
}

/**
 * The change the trial of one more at once makes at a shape, on the scenario's own ground: what the one writer
 * of the trials (`proofAsks`) asks of a bottleneck at that shape whose own lever is one more at once. Null where
 * it asks none there: a shape with no limit on how many at once.
 */
function oneMoreAsk(c: Constraint, graph: FactoryGraph, scenario: Scenario, at: StationId): ScenarioChange[] | null {
  const ask = proofAsks({ ...c, none: null, at, seenAt: null, kind: 'tooFew', limits: 'done', also: null, second: null, room: [] }, graph, scenario, null)[0]
  return ask !== undefined && ask.at === at ? ask.changes : null
}

/**
 * What a what-if of the trail raises one number to at a shape, when that is all it changes and it is more than the
 * number in force on the scenario's own ground. Null for any other what-if, and for one the scenario no longer
 * has. A `from` or an `until` on its change is not looked at: a what-if's changes hold for the whole run, and the
 * engine does not read them there (its R16; `WhatIf.changes` of the model), so the run was made with that number
 * from its first second to its last whatever the change says.
 */
function raisedTo(row: Tried, at: StationId, graph: FactoryGraph, scenario: Scenario, field: 'workers' | 'budget'): number | null {
  const station = graph.stations.get(at)
  const whatIf = row.whatIf === null ? undefined : (scenario.whatIfs ?? []).find((one) => one.id === row.whatIf)
  if (!station || !whatIf || whatIf.changes.length !== 1) return null
  const { target, set } = whatIf.changes[0]
  if (!set || Object.keys(set).length !== 1 || !('node' in target) || target.node !== station.nodeId || (target.diagram ?? null) !== (station.diagram ?? null)) return null
  const to = (set as Partial<Record<typeof field, unknown>>)[field]
  const now = inForce(graph, scenario, null, station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }, field)?.value
  return typeof to === 'number' && typeof now === 'number' && to > now ? to : null
}

/**
 * How many at once a what-if of the trail sets at a shape, when that is all it changes and it is more than the
 * number in force on the scenario's own ground: such a what-if is a trial of more at once there
 * (the example's own "Six reviewers"). Null for any other what-if.
 */
function moreAtOnce(row: Tried, at: StationId, graph: FactoryGraph, scenario: Scenario): number | null {
  return raisedTo(row, at, graph, scenario, 'workers')
}

/** "one more at once"; where the trial added more, how many: "10 more at once", as the row of "Prove it" says it. */
function moreWords(more: number): string {
  return more > 1 ? `${formatCount(more)} more at once` : ONE_MORE
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * A shape's name in a sentence, with where it is when it stands inside another shape: the findings' own words, as
 * the rule's sentences have them ("Compile, inside CI pipeline"), so that the card names a shape one way whether
 * `sayConstraint` or `sayAfter` says its first sentence. A shape of the main diagram is its name alone.
 */
export function shapeWords(graph: FactoryGraph, id: StationId | null | undefined): string {
  return placeWords(null, graph, id ?? '')
}

/** "Reviewers'", "Reviewer's". */
function possessive(name: string): string {
  return name.endsWith('s') ? `${name}'` : `${name}'s`
}

/* ------------------------------------------------------------- a trial by its name */

/** How a trial of "Prove it" that is no thing to try's own is named (T5.5): "Trial: Reviewers 3 at once". */
export const TRIAL = 'Trial: '

/** True for the name of a trial of "Prove it" that is in no file. */
export function isTrial(name: string): boolean {
  return name.startsWith(TRIAL)
}

/**
 * The shape a trial was made at, read from its name (T5.5: "Trial: " and the shape's name, then what was tried
 * there): the shape whose name the rest begins with, the longest name first, so that "Reviewers" is not taken for
 * "Reviewer". Null for a name that is no trial's, and for one that names no shape of this drawing.
 */
export function trialAt(name: string, graph: FactoryGraph): StationId | null {
  if (!isTrial(name)) return null
  const rest = name.slice(TRIAL.length)
  let best: { id: StationId; length: number } | null = null
  for (const station of graph.stations.values()) {
    const label = station.label.trim()
    if (label === '' || !rest.startsWith(label)) continue
    // The name ends there, or a word follows: "Reviewer 2 at once" is not a trial at "Review".
    const next = rest.charAt(label.length)
    if (next !== '' && next !== ' ' && next !== ':' && next !== ',') continue
    if (best === null || label.length > best.length) best = { id: station.id, length: label.length }
  }
  return best ? best.id : null
}

/* ------------------------------------------------------------ the rounds before */

/**
 * The line over the rows of a round before "Keep this change and look for the next bottleneck" (T3.5): what that
 * round stood on, in words, never its fingerprint. `kept`: the names of what was kept to make that ground, in
 * the order it was kept; none and `changes` 0: the factory as drawn. A ground no keep made (changes made by hand)
 * is said by how many changes of the scenario's own it had; `changes` null: that cannot be read either.
 *
 * "Before, as drawn:" · "Before, on top of Open when work is waiting:" · "Before, on top of 2 changes of this
 * scenario:" · "Before, on other changes of this scenario:"
 */
export function sayBefore(kept: readonly string[], changes: number | null): string {
  if (kept.length > 0) return `Before, on top of ${kept.join(' · ')}:`
  if (changes === 0) return 'Before, as drawn:'
  if (changes === null) return 'Before, on other changes of this scenario:'
  return `Before, on top of ${formatCount(changes)} ${changes === 1 ? 'change' : 'changes'} of this scenario:`
}

/* ------------------------------------------------------------------- how sure */

/** A row of what was tried that has the numbers of its run. */
type Run = Tried & { totals: RunTotals }

function hasRun(row: Tried): row is Run {
  return row.before === null && row.totals !== null
}

/** "Read from usual numbers: nobody set Reviewers' at once, takes or hours." */
function usualWords(c: Constraint, graph: FactoryGraph): string {
  // The shape by its own name alone: where it is was said with the bottleneck, and "…, inside CI pipeline's" would read as the outer shape's.
  return c.usual ? `Read from usual numbers: nobody set ${possessive(shapeName(null, graph, c.at ?? ''))} at once, takes or hours.` : ''
}

/**
 * How sure the bottleneck is (T4.1, T5.5 and T6.1). It says "Tried", never "Proved": every result is a model.
 *
 * - "Not tried yet." until the trail has a run with no what-if and a trial of the bottleneck beside it: the
 *   what-if of its own lever (works all hours for its hours, lets go for a call that keeps its place, the timer at
 *   an hour, else one more at once), or one more at once at the bottleneck itself. A trial at another shape is
 *   no trial of it.
 * - **Said only of what can be tried**. Where the bottleneck has neither a lever nor a
 *   number of its own to raise, "Prove it" asks no trial at all. Its trial is then the what-if of
 *   the thing to try that is its kind's own, by the playbook's one table of them (`KINDS_OWN` of `plays.ts`: "A
 *   bigger budget, or a cheaper way" for a budget), said by its name wherever its change is made: "Not tried
 *   yet." before it, 'Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.' after it. A what-if that
 *   raises only the budget at the bottleneck is that thing to try's too, whoever made it and whatever it is
 *   called (T5.4, as the tab's row reads it): 'Tried: "Budget: may spend $12 in a run" gets 13 done, was 6.';
 *   one that stands under the thing to try comes before it. A kind with no
 *   thing of its own (work held for the rest of a batch) has nothing that can be tried: nothing is said of how
 *   sure, only what it is read from. Known with the scenario in hand; without it, "Not tried yet." as before.
 * - A what-if of the trail that changes only how many work at once at the bottleneck, to more, is a trial of more
 *   at once there (with the scenario in hand, which has its change), said with its
 *   number where no trial of one more at once here stands: "Tried: 6 at once here gets 318 done, was 108." (the
 *   example's own "Six reviewers", which stands under "One more at once"), under whichever thing to try it
 *   stands and under none; and beside the lever's what-if, where what gets done is the test: "Tried: works all
 *   hours gets 308 done, 6 at once here 318, was 108.", with no "… first.": which comes first is said of the
 *   lever against one more at once, never against another number ("A rule, not a shortage." and "Neither gets
 *   more done." stand, they rank nothing). Exactly one more keeps its words. A "from" or an "until" on the
 *   what-if's change counts for nothing: a what-if's changes hold for the whole run and the engine does not read
 *   them there (its R16), so "Eight reviewers on Tuesday" was tried as eight at once all week and is said so.
 * - The lever and one more here: "Tried: works all hours gets 308 done, one more at once here 149, was 108. The
 *   hours first."; when one more here gained nothing: "… A rule, not a shortage."
 * - With the second line: "One more at once at Coding agents gets 107 and costs $108.90 more."
 * - One more at once gets more done at another shape and not here: "Tried: one more at once gets more done at
 *   Coding agents (149, was 108) than here (108). Look there first."
 * - Both gain: "Tried: one more at once gets more done at both: Reviewers 480, Coding agents 498, was 433. Each
 *   holds back its own way through." The bottleneck first, and never ranked (T4.3).
 * - Where the run keeps up, in lead time: "Tried: works all hours at Reviewer takes 1 day off the lead time: 1.2
 *   days, was 2.2 days."; and, after trials elsewhere, when nothing else that was tried on this ground shortened
 *   it, "Tried: nothing else in the drawing shortens it." (T4.2: never from the rule alone). A what-if at another
 *   shape that shortened it stands against that sentence whether its row is marked as a trial or not: "Prove it"
 *   tries with a what-if the scenario already has where one holds exactly the trial's change (on "Month-end
 *   close" the example's own "A second reviewer", which takes as much off the lead time as the timer does).
 * - Where two waits of about one size are named (`Constraint.also`), the second's own lever is tried too,
 *   and its row is said after the first's, in the same form: "Tried: the timer at an hour at
 *   Wait for documents takes 22 h off the lead time: 1.3 days, was 2.2 days. Tried: works all hours at Reviewer
 *   takes 1 day off the lead time: 1.2 days, was 2.2 days."
 * - Last, when nobody set the numbers it is read from: "Read from usual numbers: nobody set Reviewers' at once,
 *   takes or hours."
 *
 * A trial that is in no file is known by the shape its row names (`Tried.at`), else by its name (T5.5: "Trial:
 * Reviewers 3 at once"): the shape it names is where it was made. The lever's own what-if is the one that stands
 * under its thing to try (`Tried.play`), unless its row says that it changed another shape than the bottleneck.
 * One that is named after the thing to try, as a Try and "Prove it" name it, is said in the lever's words; one
 * that is called otherwise (an example's own "Six reviewers" under "One more at once") is said by its name,
 * since it may change more than the lever does: "Tried: "Six reviewers" gets 318 done, was 108."; with the
 * scenario in hand, one that changes only how many work at once there is said by that number instead (above).
 *
 * **One more at once at the bottleneck itself is a trial of it whatever its own lever is** (T5.5, trial 2): the
 * what-if named after "One more at once" (a Try of it, the line an agent copies, and the first trial of "Prove
 * it" where the kind's own lever does not apply: hours that are open already and closed by a change, no call to
 * let go, a timer under an hour) is read as "one more at once here", beside the lever's what-if or alone.
 *
 * `scenario`: the scenario the rows were tried on. With it a trial that added more than one says how many, as
 * the trials themselves are listed (T5.5: "a tenth more from twenty up"): "Tried: 10 more at once at Cloud
 * computers takes 5.9 min off the lead time: …"; and a what-if of the scenario that holds exactly the changes of
 * a trial of this bottleneck is that trial, whoever made it and whatever it is called (T5.4: Simulate's own
 * "Try: works all hours" makes "Reviewers: works all hours" with no `play`). Without it every such trial is said
 * as one more at once, and a what-if is known by its `play` alone.
 *
 * Nothing is said where no shape is named (no bottleneck, and no wait a tenth of the lead time).
 */
export function saySure(c: Constraint, tried: readonly Tried[], graph: FactoryGraph, scenario?: Scenario): string {
  return sure(c, tried, graph, scenario, false)
}

/**
 * `saySure` for a place whose sentence before it does not name the bottleneck (T6: a sentence a person can read
 * alone): with a what-if on the stage the first sentence may name only where the line moved ("Less gets done: 97,
 * was 108. The line moved to Coding agents: 546 in line, was 185."), and "one more at once here" would then read
 * as that shape. The same sentences with the bottleneck named where `saySure` says "here": "Tried: works all
 * hours at Reviewers gets 308 done, one more at once there 149, was 108. The hours first." · "Tried: one more at
 * once at Reviewers gets 149 done, was 108." · "… than at Reviewers (108). Look there first."
 */
export function saySureNamed(c: Constraint, tried: readonly Tried[], graph: FactoryGraph, scenario?: Scenario): string {
  return sure(c, tried, graph, scenario, true)
}

/** The tried runs of one bottleneck, each in the place it has in the sentence of how sure. */
interface Trials {
  /** Every tried run that has its totals. */
  rows: readonly Run[]
  /** The run with no what-if, which every trial is set beside. */
  base: Run | undefined
  /** The thing to try that is the bottleneck's kind's own. */
  lever: Lever
  /** "Not tried yet.", or nothing where the kind has nothing that can be tried. */
  notYet: string
  /** Said in its thing to try's own words: named after it, or holding exactly its changes. */
  sure: (row: Run) => boolean
  /** The second of two waits of about one size where it has a lever of its own: its shape, that lever, and the run that tried it. */
  alsoAt: StationId | null
  alsoLever: Lever | null
  also: Run | null
  /** The trial of the lever. */
  own: Run | null
  /** The trial of more at once at the bottleneck itself, and how many at once where a what-if says a number that is not one more. */
  here: Run | null
  moreTo: number | null
  /** One more at once at another shape, by that shape. */
  elsewhere: ReadonlyMap<StationId, Run>
  /** The rows that are the bottleneck's own: a what-if of its lever, anything that changed that shape alone, a trial at it. */
  ofIt: ReadonlySet<Run>
}

/** Which tried run stands for which trial of the bottleneck (T5.4, T5.5): the rules are told above `saySure`. Nothing is said here. */
function trialsOf(c: Constraint, bottleneck: StationId, tried: readonly Tried[], graph: FactoryGraph, scenario: Scenario | undefined): Trials {
  const keepsUp = c.none === 'keepsUp'
  const rows = tried.filter(hasRun)
  const base = rows.find((row) => row.whatIf === null && !row.trial)
  const lever = leverOf(c.kind)
  // The trials "Prove it" makes, as their one writer lists them, when the scenario is in hand. Those at the
  // bottleneck itself: a what-if that holds exactly the changes of one is that trial (T5.4), and its words are sure to be true.
  const asked = scenario ? proofAsks(c, graph, scenario, null) : null
  const asks = (asked ?? []).filter((ask) => ask.at === bottleneck)
  // "Prove it" asks no trial of this bottleneck. Its trial is then the what-if of the thing
  // to try that is its kind's own, by the playbook's one table of them; a kind with none has nothing that can be
  // tried, and "Not tried yet." is said only of what can be tried.
  const noTrial = asked !== null && asked.length === 0
  const kindsOwn: readonly string[] = noTrial && c.kind !== null ? (KINDS_OWN[c.kind] ?? []) : []
  const notYet = noTrial && kindsOwn.length === 0 ? '' : 'Not tried yet.'
  const exact = new Map<Tried, 'lever' | 'oneMore'>()
  for (const row of rows) {
    const whatIf = row.trial || row.whatIf === null ? undefined : (scenario?.whatIfs ?? []).find((one) => one.id === row.whatIf)
    const ask = whatIf ? asks.find((one) => holdsExactly(whatIf.changes, one.changes)) : undefined
    if (ask) exact.set(row, ask.play === null || ask.play === 'oneMore' ? 'oneMore' : 'lever')
  }
  const sure = (row: Run): boolean => named(row) || exact.has(row)
  // The second of two waits of about one size (`Constraint.also`: a run that keeps up) has a lever of its own, which
  // "Prove it" tries after the bottleneck's where it is another thing to try: its row.
  const alsoAt = keepsUp && c.also !== null && c.also.at !== bottleneck ? c.also.at : null
  const alsoOwn = alsoAt !== null && c.also !== null ? leverOf(c.also.kind) : null
  const alsoLever = alsoOwn !== null && alsoOwn.play !== 'oneMore' && alsoOwn.play !== lever.play ? alsoOwn : null
  const alsoAsk = alsoLever === null ? undefined : (asked ?? []).find((ask) => ask.at === alsoAt && ask.play === alsoLever.play)
  let also: Run | null = null
  let own: Run | null = null
  let here: Run | null = null
  let oneMore: Run | null = null
  const elsewhere = new Map<StationId, Run>()
  const ofIt = new Set<Run>()
  /** The row in `own` stands under the kind's own thing to try: it comes before one that only makes its change, as on the tab's row. */
  let ownByPlay = false
  for (const row of rows) {
    if (row === base) continue
    if (!row.trial) {
      if (row.play !== null && kindsOwn.includes(row.play)) {
        // The what-if of the kind's own thing to try is the trial of this bottleneck wherever its change is made
        // (a cheaper way is made at the shape that spends most of a budget): the last of them among the rows.
        own = row
        ownByPlay = true
        ofIt.add(row)
        continue
      }
      if (c.kind === 'budget' && kindsOwn.length > 0 && scenario && raisedTo(row, bottleneck, graph, scenario, 'budget') !== null) {
        // A what-if that raises only the budget at the bottleneck is a trial of a bigger budget whoever made it and
        // whatever it is called (T5.4): it is the kind's own thing to try too, said
        // by its name, after one that stands under that thing to try.
        if (!ownByPlay) own = row
        ofIt.add(row)
        continue
      }
      if (row.at !== undefined && row.at !== bottleneck) {
        // A what-if whose row says it changed another shape is no trial of this bottleneck. One that holds exactly
        // the change of the trial of one more at once THERE is that trial, whoever made it and whatever it is
        // called: "Prove it" tries with a what-if the scenario already has (the reference's own "A second
        // reviewer") and marks no row of it.
        const whatIf = (scenario?.whatIfs ?? []).find((one) => one.id === row.whatIf)
        // The own lever of the second of two waits, tried at its shape: named after its thing to try, or holding exactly its change.
        if (alsoLever !== null && row.at === alsoAt && ((row.play === alsoLever.play && named(row)) || (alsoAsk !== undefined && whatIf !== undefined && holdsExactly(whatIf.changes, alsoAsk.changes)))) also = row
        const ask = scenario && whatIf ? oneMoreAsk(c, graph, scenario, row.at) : null
        if (whatIf && ask && holdsExactly(whatIf.changes, ask)) elsewhere.set(row.at, row)
        continue
      }
      const as = exact.get(row)
      const ofLever = row.play === lever.play || as === (lever.play === 'oneMore' ? 'oneMore' : 'lever')
      const ofOneMore = (row.play === 'oneMore' && named(row)) || as === 'oneMore'
      if (row.at === bottleneck || ofLever || ofOneMore) ofIt.add(row)
      // Of the lever's thing to try: the one that is sure to be it before any other, else the last of them among the rows.
      if (ofLever) {
        if (own === null || !sure(own)) own = row
      } else if (ofOneMore) oneMore = row
      continue
    }
    // The shape a trial changed: as the row says it, else as its name says it.
    const at = row.at ?? trialAt(row.name, graph)
    if (at === null) continue
    if (at === bottleneck) {
      here = row
      ofIt.add(row)
    } else elsewhere.set(at, row)
  }
  if (lever.play === 'oneMore') {
    // Where the lever is one more at once, its what-if is the trial of one more at once here; one that is called
    // otherwise gives way to the trial itself.
    here = own !== null && (sure(own) || here === null) ? own : here
    own = null
  } else here ??= oneMore // The trial of "Prove it" there before the what-if: its number was never changed afterwards.
  // A what-if of the trail that changes only how many work at once at the bottleneck, to more, is a trial of more
  // at once there, said with its number: "Tried: 6 at once here gets 318 done, was 108.";
  // exactly one more is the trial of one more at once, above. It stands where no trial of one more at once here
  // does: alone, or beside the lever's what-if where what gets done is the test ("Tried: works all hours gets 308
  // done, 6 at once here 318, was 108."); and a what-if that stands under "One more at once" by another name is
  // said by that number too, so that one change is said one way whoever marked it.
  let moreTo: number | null = null
  if (base && scenario) {
    if (here === null && (own === null || !keepsUp)) {
      for (const row of rows) {
        const to = row === base || row === own || row.trial ? null : moreAtOnce(row, bottleneck, graph, scenario)
        if (to === null) continue
        here = row
        moreTo = to
        ofIt.add(row)
      }
    } else if (here !== null && !here.trial && !sure(here)) moreTo = moreAtOnce(here, bottleneck, graph, scenario)
  }
  return { rows, base, lever, notYet, sure, alsoAt, alsoLever, also, own, here, moreTo, elsewhere, ofIt }
}

/** The one writer of how sure. `byName`: the bottleneck is said by its name where "here" would point at it. */
function sure(c: Constraint, tried: readonly Tried[], graph: FactoryGraph, scenario: Scenario | undefined, byName: boolean): string {
  const keepsUp = c.none === 'keepsUp'
  const bottleneck = c.at
  if (bottleneck === null || (c.none !== null && !keepsUp)) return ''
  const usual = usualWords(c, graph)
  const join = (...said: string[]): string => said.filter(Boolean).join(' ')

  const { rows, base, lever, notYet, sure, alsoAt, alsoLever, also, own, here, moreTo, elsewhere, ofIt } = trialsOf(c, bottleneck, tried, graph, scenario)
  if (!base || (own === null && here === null)) return join(notYet, usual)
  /** A what-if that stands for a lever under another name: said by that name, in quotation marks. */
  const called = (row: Run): string | null => (row.trial || sure(row) ? null : `"${row.name}"`)

  const was = base.totals
  const name = shapeWords(graph, bottleneck)
  const limits = keepsUp ? 'leadTime' : 'done'
  // With the tried run's own bottleneck in hand: a run that falls behind where the ground kept up has not gained.
  const more = (row: Run): boolean => gained(row.totals, was, limits, row.constraint) === 'more'
  /** "one more at once", or how many more the trial at that shape added. */
  const oneMoreAt = (at: StationId): string => moreWords(moreAt(c, graph, scenario, at))

  if (keepsUp) {
    const typical = (totals: RunTotals): number | null => totals.leadTime?.typical ?? null
    /** What a trial did to the lead time. */
    const lead = (what: string, row: Run): string => {
      const now = typical(row.totals)
      const before = typical(was)
      if (now === null || before === null) return `Tried: ${what}. Nothing was done, so no lead time can be said.`
      const change = gained(row.totals, was, limits, row.constraint)
      if (change === 'more') return `Tried: ${what} takes ${formatSpan(before - now)} off the lead time: ${formatSpan(now)}, was ${formatSpan(before)}.`
      if (change === 'less') return `Tried: ${what} adds ${formatSpan(now - before)} to the lead time: ${formatSpan(now)}, was ${formatSpan(before)}.`
      return `Tried: ${what} leaves the lead time as it was: ${formatSpan(now)}.`
    }
    const tested = own ?? here
    if (tested === null) return join(notYet, usual)
    const main = lead(moreTo !== null && tested === here ? `${formatCount(moreTo)} at once at ${name}` : (called(tested) ?? `${tested === own ? lever.words : oneMoreAt(bottleneck)} at ${name}`), tested)
    // The second of two waits, by its own lever (T5.5's last sentence): "Tried: works all hours at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days."
    const second = also !== null && alsoLever !== null && alsoAt !== null ? lead(`${alsoLever.words} at ${shapeWords(graph, alsoAt)}`, also) : ''
    // "Nothing else in the drawing shortens it" is never said from the rule alone (T4.2): only after trials
    // elsewhere, and only when everything else that was tried on this ground bears it out. A what-if at another
    // shape that took time off the lead time is such a thing, marked as a trial or not: on "Month-end close" the
    // example's own "A second reviewer" takes as much off as the timer does.
    const others = [...elsewhere.values(), ...(here !== null && here !== tested ? [here] : [])]
    const shortened = rows.some((row) => row !== base && row !== tested && (row === here || !ofIt.has(row)) && more(row))
    const nothingElse = others.length > 0 && !shortened ? 'Tried: nothing else in the drawing shortens it.' : ''
    return join(main, second, nothingElse, usual)
  }

  const done = (row: Run): string => formatCount(row.totals.done)
  const wasDone = formatCount(was.done)

  // One more at once at another shape that gets more done: the one that gets most done.
  let there: { at: StationId; row: Run } | null = null
  for (const [at, row] of elsewhere) if (more(row) && (there === null || row.totals.done > there.row.totals.done)) there = { at, row }

  // Both gain: two ways through the drawing, each with its own, never ranked (T4.3). Only there: look there first.
  // Both are said of one more at once here: not of a what-if that is called otherwise.
  const oneMoreHere = here !== null && called(here) === null ? here : null
  if (there !== null && oneMoreHere !== null) {
    // How many more was tried at each: said where it is the same at both, else "more at once".
    const each = moreAt(c, graph, scenario, bottleneck) === moreAt(c, graph, scenario, there.at) ? oneMoreAt(bottleneck) : 'more at once'
    if (more(oneMoreHere)) return join(`Tried: ${each} gets more done at both: ${name} ${done(oneMoreHere)}, ${shapeWords(graph, there.at)} ${done(there.row)}, was ${wasDone}. Each holds back its own way through.`, usual)
    return join(`Tried: ${each} gets more done at ${shapeWords(graph, there.at)} (${done(there.row)}, was ${wasDone}) than ${byName ? `at ${name}` : 'here'} (${done(oneMoreHere)}). Look there first.`, usual)
  }

  const parts: string[] = []
  if (own !== null) parts.push(`${called(own) ?? `${lever.words}${byName ? ` at ${name}` : ''}`} gets ${done(own)} done`)
  if (here !== null) {
    // By name: "there" once the lever's half has just named the shape, else the shape itself.
    const where = !byName ? 'here' : own !== null && called(own) === null ? 'there' : `at ${name}`
    const what = moreTo !== null ? `${formatCount(moreTo)} at once ${where}` : (called(here) ?? `${oneMoreAt(bottleneck)} ${where}`)
    parts.push(parts.length > 0 ? `${what} ${done(here)}` : `${what} gets ${done(here)} done`)
  }
  let closing = ''
  if (own !== null && here !== null) {
    const byLever = more(own)
    const byOneMore = more(here)
    const oneMoreFirst = `${upperFirst(oneMoreAt(bottleneck))} first.`
    // Which comes first is said of the lever against the trial's own step, one more at once: a what-if's number
    // that is not one more is never ranked against the lever (the two are not one size of step).
    if (byLever && byOneMore) closing = moreTo !== null ? '' : own.totals.done >= here.totals.done ? lever.first : oneMoreFirst
    else if (byLever) closing = 'A rule, not a shortage.'
    else if (byOneMore) closing = moreTo !== null ? '' : oneMoreFirst
    else closing = 'Neither gets more done.'
  }

  const second = c.second === null ? undefined : elsewhere.get(c.second)
  let atSecond = ''
  if (second && c.second !== null) {
    const apart = second.totals.cost - was.cost
    const sum = formatMoney(Math.abs(apart))
    const cost = sum === formatMoney(0) ? '' : ` and costs ${sum} ${apart > 0 ? 'more' : 'less'}`
    atSecond = `${upperFirst(oneMoreAt(c.second))} at ${shapeWords(graph, c.second)} gets ${done(second)}${cost}.`
  }
  return join(`Tried: ${parts.join(', ')}, was ${wasDone}.`, closing, atSecond, usual)
}

/* ------------------------------------------------ with a what-if on the stage */

/** Where the run keeps up: where most of the waiting is now, against the run it is compared with. */
function waitingAfter(now: Constraint, was: Constraint, graph: FactoryGraph): string {
  if (now.at === null) return was.at === null ? '' : 'No wait is a tenth of the lead time any more.'
  if (now.at === was.at) return `Most of the waiting is still for ${shapeWords(graph, now.at)}.`
  if (was.at === null) return `Most of the waiting is now for ${shapeWords(graph, now.at)}.`
  return `Most of the waiting is now for ${shapeWords(graph, now.at)}, was ${shapeWords(graph, was.at)}.`
}

/**
 * Where the bottleneck is now, with a what-if on the stage, against the run it is compared with (T5.4, T6.1): the
 * sentence that takes the place of `sayConstraint`'s first one on the card. `now` and `totals` are of the run on
 * the stage, `was` and `wasTotals` of the run it is compared with.
 *
 * - **More gets done** (the one rule, `gained`): "The bottleneck is still Reviewers: too few at once now." (the
 *   kind only when it is another than before) · "The bottleneck moved to Coding agents, was Reviewers." · "No
 *   bottleneck any more: it finishes what arrives."
 * - **The same**: Simulate's own "Nothing more gets done: 108, was 108.", then where the line went, "The line
 *   moved to Coding agents: 548 in line, was 188.", or "The bottleneck is still Reviewers."
 * - **Less**: "Less gets done: 97, was 108.", then the same.
 * - **Where the run kept up before**, lead time is the test and the card's row says it: "Most of the waiting is
 *   still for Reviewer." · "Most of the waiting is now for Wait for documents, was Reviewer." · "There was no
 *   bottleneck before: now Reviewer holds the factory back."
 *
 * The line has moved when the shape work waited at for longest in all (`RunTotals.bottleneck`) is another than
 * in the run it is compared with. `lines`: the pieces of work in line at THAT shape at
 * the end of each run, from whoever has both records; handed in, the sentence ends ": 548 in line, was 188.".
 *
 * Nothing is said where either run names nothing (one piece of work, nothing arrives, a verdict the rule does not
 * know). The card leaves "The bottleneck moved to …" out when its verdict has just named that shape (T6.1): it
 * knows the verdict, this does not; a run's text does the same (`text.ts`).
 *
 * A rule that fails the work (the budget, a cap on laps, a limit on a line, no way on) is never called the
 * bottleneck (T6.1: "A rule fails the work, it does not hold it"): of a run in which one does, and against such
 * a run, only what got done is said, and the rule's own sentence stands where it is said.
 */
export function sayAfter(now: Constraint, was: Constraint, totals: RunTotals, wasTotals: RunTotals, graph: FactoryGraph, lines?: { now: number; was: number }): string {
  const { head, where } = afterParts(now, was, totals, wasTotals, graph, lines)
  return [head, where].filter(Boolean).join(' ')
}

/** The kinds that are a rule which fails the work (T4.1, row 4): such a rule is never called the bottleneck (T6.1). */
const FAILS: ReadonlySet<ConstraintKind> = new Set<ConstraintKind>(['budget', 'laps', 'limit', 'noWayOn'])

/**
 * The two halves of `sayAfter`, for a line that has said the numbers itself (the text's "Tried so far"). `head`:
 * what got done against the run it is compared with, where that is not more ("Nothing more gets done: …", "Less
 * gets done: …"); `where`: where the bottleneck, the line or most of the waiting is now. `line`: the shape the
 * line moved to, where `where` says so, for a text that would name that line a second time; else null.
 */
export function afterParts(
  now: Constraint,
  was: Constraint,
  totals: RunTotals,
  wasTotals: RunTotals,
  graph: FactoryGraph,
  lines?: { now: number; was: number },
): { head: string; where: string; line: StationId | null } {
  const named = (c: Constraint): boolean => c.none === null && c.at !== null
  const keepsUp = (c: Constraint): boolean => c.none === 'keepsUp'
  const fails = (c: Constraint): boolean => c.kind !== null && FAILS.has(c.kind)
  if (!(named(now) || keepsUp(now)) || !(named(was) || keepsUp(was))) return { head: '', where: '', line: null }

  if (keepsUp(was)) {
    // A rule that fails the work now holds nothing back: its own sentence says it.
    if (named(now)) return { head: '', where: fails(now) ? '' : `There was no bottleneck before: now ${shapeWords(graph, now.at)} holds the factory back.`, line: null }
    return { head: '', where: waitingAfter(now, was, graph), line: null }
  }

  const change = gained(totals, wasTotals, 'done', now)
  const head = change === 'more' ? '' : change === 'same' ? nothingMoreWords(totals.done, wasTotals.done) : `Less gets done: ${formatCount(totals.done)}, was ${formatCount(wasTotals.done)}.`
  if (keepsUp(now)) return { head, where: fails(was) ? '' : 'No bottleneck any more: it finishes what arrives.', line: null }
  // T6.1 never calls a rule that fails the work the bottleneck: what got done is all that is said here.
  if (fails(now) || fails(was)) return { head, where: '', line: null }
  const line = totals.bottleneck
  if (change !== 'more' && line !== null && line !== wasTotals.bottleneck && graph.stations.has(line)) {
    const counts = lines ? `: ${formatCount(lines.now)} in line, was ${formatCount(lines.was)}` : ''
    return { head, where: `The line moved to ${shapeWords(graph, line)}${counts}.`, line }
  }
  if (now.at !== was.at) return { head, where: `The bottleneck moved to ${shapeWords(graph, now.at)}, was ${shapeWords(graph, was.at)}.`, line: null }
  return { head, where: `The bottleneck is still ${shapeWords(graph, now.at)}${change === 'more' && now.kind !== null && now.kind !== was.kind ? `: ${KIND_WORDS[now.kind]} now` : ''}.`, line: null }
}

/* ------------------------------------------------------- the card's first sentence */

/** The id of "Send more work until it no longer keeps up" in the playbook: what its what-if carries as `play`. */
const PUSH = 'push'

/** Two factors are one when they are this close: a time is kept to the second, so twice is not always 2 to the last digit. */
const SAME_FACTOR = 0.01

/**
 * How many times the work a what-if sends: read from its own change of the load, which
 * is what each source it changes sends "every" with no what-if over what it sends with the what-if in force, by
 * Simulate's reading of the number in force (`inForce`). Null where no factor can be read: it changes no
 * source's "every", a number is missing, the sources were pushed by different factors, or nothing is pushed.
 */
export function pushFactor(graph: FactoryGraph, scenario: Scenario, whatIf: WhatIf): number | null {
  let factor: number | null = null
  const seen = new Set<string>()
  for (const change of whatIf.changes) {
    if ((change.set as { every?: unknown } | undefined)?.every === undefined) continue
    if (!('node' in change.target)) return null
    const key = `${change.target.diagram ?? ''}/${change.target.node}`
    if (seen.has(key)) continue
    seen.add(key)
    const now = inForce(graph, scenario, whatIf, change.target, 'every')?.value
    const before = inForce(graph, scenario, null, change.target, 'every')?.value
    if (typeof now !== 'number' || typeof before !== 'number' || !(now > 0) || !(before > 0)) return null
    const one = before / now
    if (factor !== null && Math.abs(one - factor) > SAME_FACTOR * factor) return null
    factor ??= one
  }
  return factor === null || Math.abs(factor - 1) < SAME_FACTOR ? null : factor
}

/**
 * The sentence of the bottleneck of a load as the Bottleneck view's card says it first (T6.1 and T8.2;
 * its one home): what the card says, what a tab reports as `ViewState.bottleneck` and what a run
 * answers as `RunReport.bottleneck.say`. It writes no sentence itself and puts together what the one writer of
 * each says, by the card's own order:
 *
 * 1. The run was made with the what-if of "Send more work until it no longer keeps up" (`WhatIf.play` is `'push'`): what the
 *    push came to, in Simulate's sentence (`pushSentence`), with the factor
 *    read from that what-if's own change of the load (`pushFactor`). Said whole here: the card leaves out its
 *    first half where that is the verdict standing just above it.
 * 2. Made with any other what-if (or a push of which no factor can be read), with the run with no what-if on the
 *    same ground at hand: where the bottleneck is now against that run (`sayAfter`, with the two counts of a line
 *    that moved where the caller has both records).
 * 3. Else, and where 2 says nothing: `sayConstraint`'s sentence, with what the rows of what was tried have shown.
 *
 * '' where nothing is said of the run.
 */
export function cardSentence(given: {
  run: FactoryRun
  graph: FactoryGraph
  /** The reader of `run`; null where none is made yet: what a push came to is then not said. */
  reader: RunReader | null
  scenario: Scenario
  /** The what-if the run was made with; null: none. */
  whatIf: WhatIf | null
  /** The bottleneck of `run`. */
  constraint: Constraint
  /** The run with no what-if on the same ground, where it is at hand: its bottleneck and what it came to. */
  was: { constraint: Constraint | null; totals: RunTotals | null } | null
  /** The pieces of work in line at the end of the two runs, at the shape work waited at for longest in `run`. */
  lines?: { now: number; was: number }
  /** What was tried on this ground, as rows of the dock. */
  tried: readonly Tried[]
}): string {
  const { run, graph, reader, scenario, whatIf, constraint, was } = given
  if (whatIf !== null) {
    if (whatIf.play === PUSH && reader !== null) {
      const factor = pushFactor(graph, scenario, whatIf)
      const said = factor === null ? '' : pushSentence(run, graph, factor, reader).trim()
      if (said !== '') return said
    }
    if (was?.constraint && was.totals) {
      const after = sayAfter(constraint, was.constraint, run.totals, was.totals, graph, given.lines).trim()
      if (after !== '') return after
    }
  }
  return sayConstraint(constraint, run, graph, shownBy(constraint, given.tried)).trim()
}

/* ------------------------------------------------------------------- the five */

/**
 * The five things the theory does in order (T5.1): the name of each as a heading, and what the card asks under
 * it. Never "a step": a step is a story's.
 */
export const THE_FIVE: Record<1 | 2 | 3 | 4 | 5, { name: string; asks: string }> = {
  1: { name: 'Find it', asks: 'What holds the factory back?' },
  2: { name: 'Get the most out of it', asks: 'What does it do that it need not?' },
  3: { name: 'Make everything else keep its pace', asks: 'What does the rest do that only makes the line longer?' },
  4: { name: 'Add to it', asks: 'What would more of it get done?' },
  5: { name: 'Look again', asks: 'Has it moved? Where is it now?' },
}

/* ------------------------------------------------------------------ the plates */

/** The titles of the view's plates (T3.6). `inside` names the closed shape the bottleneck is in, in place of {name}. */
export const PLATE_TITLES: Record<'bottleneck' | 'inside' | 'waiting' | 'toTry' | 'was', string> = {
  bottleneck: 'The bottleneck',
  inside: 'The bottleneck, inside: {name}',
  waiting: 'Most of the waiting',
  toTry: 'To try here',
  was: 'Was the bottleneck',
}
