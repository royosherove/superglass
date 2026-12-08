import { gained, pushFactor, sayAfter, saySure, saySureNamed, shownBy, THE_FIVE } from '../../../../factory/bottleneck'
import type { Offer, Play, Tried } from '../../../../factory/bottleneck'
import { MEASURES } from '../../../../factory/engine'
import type { FactoryGraph, RunReader } from '../../../../factory/engine'
import { THRESHOLDS } from '../../../../factory/findings'
import { pushSentence, shapeName } from '../../../../factory/simulate'
import type { Scorecard, ScoreRow } from '../../../../factory/simulate'
import { constraintOf, heldLongest, sayConstraint, sayHeld } from '../../../../factory/waits'
import type { Constraint } from '../../../../factory/waits'
import { formatCount, formatDelta, formatMeasure, formatShare } from '../../../../factory/words'
import type { FactoryRun, MeasureId, RunTotals, Scenario, StationId, WhatIf } from '../../../../model/types'
import { markOf, tryButton } from '../panel/model'
import type { Mark } from '../panel/model'
import type { Heading } from '../store'

/**
 * The Bottleneck view's stage card as data (ai-factory-toc.md, T3.3): what stands under Simulate's first four
 * parts. The card draws exactly this and works nothing out. Pure: no React, no store.
 *
 * Parts 1 to 4 and 9 are Simulate's own card as data (`scorecard` of Simulate's face): the scenario, the load,
 * the what-if, the verdict word for word with what changed, and the luck. This file makes parts 5 to 8: the
 * bottleneck in the sentences of their one writers (`sayConstraint`, `sayAfter`, `saySure`), the five as a line
 * of five numbers, the thing to try in hand, and the rows in the theory's order. Each row that Simulate's card
 * has is Simulate's own row; the two it has not (Failed, Still open) take their name from `MEASURES` and their
 * value from `formatMeasure`. Whether something tried is a gain is the one rule's to say (`gained`): the mark
 * for better stands on Done only for a gain.
 *
 * One what-if has a sentence of its own in part 5: while the what-if of "Send more work until it no longer keeps up" is on the
 * stage, what the push came to is said in Simulate's own words (`pushSentence` of Simulate's face),
 * with the factor read from that what-if's own change of the load.
 */

/** The five, in their order: the numbers of the card's part 6. Their names and questions are the pure half's one table (`THE_FIVE`, T5.1). */
export const HEADINGS: readonly Heading[] = Object.freeze([1, 2, 3, 4, 5] as const)

export interface CardRow {
  id: 'done' | 'failed' | 'leadTime' | 'open' | 'cost' | 'escaped'
  label: string
  value: string
  detail?: string
  /** A line of its own under the row: "150 taken in, was 704". */
  under?: string
  /** With a run to compare with: that run's number in the row's own words, without the word "was". */
  was?: string
  /** The mark beside "was": true for better, false for worse, null for none. Absent when nothing is compared. */
  better?: boolean | null
  /**
   * Which of the row's two numbers "was" is the other run's: `value`, the first (absent says the same); `detail`,
   * the second: Lead time's slow time where that is the pair a person can tell apart ("1.5 days typical, 2.9 days
   * slow was 2.8 days slow"). The card draws "was" right after the number it belongs to.
   */
  wasOf?: 'value' | 'detail'
}

export interface CardInput {
  /** Simulate's card as data, for the run on the stage. */
  score: Scorecard
  /** The record on the stage when it is whole; null while there is none to read. */
  run: FactoryRun | null
  graph: FactoryGraph
  reader: RunReader | null
  scenario: Scenario
  /** The bottleneck of the record on the stage, as the runtime read it; null while it has not. */
  constraint: Constraint | null
  /** The run it is compared with: "No what-if" on the same ground, from the runtime's trail. Null with nothing to compare. */
  was: { totals: RunTotals; constraint: Constraint | null } | null
  /** The what-if on the stage. */
  whatIf: WhatIf | null
  /** What was tried: the rows of the dock. */
  tried: readonly Tried[]
  /** What is in hand. */
  hand: { of: Heading; play: Play | null; offer: Offer | null }
  /**
   * The what-if a press of the button of the thing in hand puts on the stage as it is, where the scenario has one
   * of that thing's (the session's `whatIfOfPlay`: an example's own stands in the thing's place, T5.4). Where it
   * holds another change than the thing offers now, the button names it, as the tab's does (`tryButton` of the
   * tab's model). Absent or null: the offer's own words.
   */
  own?: Pick<WhatIf, 'name' | 'changes'> | null
  /**
   * With a what-if on the stage and both records held: the pieces of work in line, at the end of each run, at the
   * shape work waited at for longest in the run on the stage. `sayAfter` says them where
   * the line moved: ": 548 in line, was 188." Absent or null: the sentence names the shape alone.
   */
  lines?: { now: number; was: number } | null
  /**
   * With the what-if of "Send more work until it no longer keeps up" on the stage: what the push came to (`pushWords`). It
   * stands where `sayAfter`'s sentence would. Absent, null or empty: `sayAfter`, as for any what-if.
   */
  push?: string | null
}

export interface CardData {
  /** Part 5: the sentences about the bottleneck, in order. None while it has not been read, and where nothing is said of it. */
  bottleneck: string[]
  /**
   * Part 5 in the card's short form: the same, with how sure at its first sentence
   * alone, as its writer says it (`firstSentence`). What follows that sentence (the own lever of the second of
   * two waits, which to do first, one more at once at another shape, "Read from usual numbers: …") is behind "More".
   */
  bottleneckShort: string[]
  /** Part 6: which of the five is in hand, its name and its question. */
  five: { of: Heading; name: string; asks: string }
  /** Part 7: the thing to try in hand; null when nothing is. `button`: what its one button says; null for an idea, which only the agent is asked about. */
  hand: { play: string; name: string; button: string | null; ask: string | null } | null
  /**
   * Part 8: the rows, in the theory's order. Compared with another run where nothing limits what gets done, the
   * row a gain is judged by there, Lead time, comes first (T5.4: "Done first, Lead time first where the run keeps up").
   */
  rows: CardRow[]
  /**
   * The row something tried is judged by: Lead time where nothing limits what gets done, else Done. It is the row
   * the short form keeps. Where the ground kept up and the run is worse by another number than a lead time that
   * rose (it finished a smaller share of its work, or it falls behind), it is that number's row, Done or Still
   * open: the row that carries the mark and says why nothing is kept.
   */
  judged: CardRow['id']
  /** With no load in the scenario: what held the lead, the longest first, three at most. */
  held: string[]
  /**
   * With no load in the scenario: what one piece of work can say of a bottleneck, from that sentence's one writer
   * (`sayConstraint` of the lead's own reading, T6.1's last row). It follows `SENDS_ONE_PIECE` on the card. ''
   * while no record of the lead is there to ask about.
   */
  lead: string
}

/** The card's own first sentence of a scenario that sends one piece of work (T3.3); the one that follows it is `CardData.lead`. */
export const SENDS_ONE_PIECE = 'This scenario sends one piece of work.'

/** What held the lead is said of this many waits at the most (T3.3). */
const MOST_HELD = 3

/** The mark beside "was" for a measure this card says itself: there where the two numbers differ and read differently. */
function betterThan(id: MeasureId, now: number, was: number): boolean | null {
  const apart = Math.abs(now - was) > THRESHOLDS.differs * Math.max(Math.abs(now), Math.abs(was))
  return apart && formatMeasure(id, now) !== formatMeasure(id, was) ? formatDelta(id, was, now).better : null
}

/** A row of Simulate's card by its id. */
function rowOf(score: Scorecard, id: ScoreRow['id']): ScoreRow | undefined {
  return score.rows.find((row) => row.id === id)
}

/** A measure this card says itself, with "was" when a run is compared. */
function ownRow(id: 'failed' | 'open', totals: RunTotals, was: RunTotals | null): CardRow {
  const row: CardRow = { id, label: MEASURES[id].name, value: formatMeasure(id, totals[id]) }
  if (was) {
    row.was = formatMeasure(id, was[id])
    row.better = betterThan(id, totals[id], was[id])
  }
  return row
}

/** What the bottleneck limited on the ground the what-if is compared with (with none compared: in this run): the test of a gain is that ground's. */
function limitsOf(input: CardInput): Constraint['limits'] {
  return input.was?.constraint?.limits ?? input.constraint?.limits ?? 'done'
}

/**
 * Where the mark of the run on the stage stands beside the run it is compared with, and what it says: the one
 * rule's answer (`gained`, handed the bottleneck of the run on the stage), beside the
 * number that went that way, as the tab's result and the dock's row have it (`markOf` of the tab's model). Where
 * the ground kept up and the run is worse with a lead time that did not rise, that number is Done (it finished a
 * smaller share of its work) or Still open (it falls behind): a mark for worse never stands beside a lead time
 * that fell. Null with nothing compared.
 */
function markNow(input: CardInput): Mark | null {
  const { run, was } = input
  return run && was ? markOf(run.totals, was.totals, limitsOf(input), input.constraint) : null
}

function rowsOf(input: CardInput): CardRow[] {
  const { score, run, scenario, was } = input
  if (!run || score.rows.length === 0) return []
  const { totals } = run
  const before = was?.totals ?? null
  const limits = limitsOf(input)
  const stands = markNow(input)
  const gain = stands?.gain ?? null
  const mark = gain === null ? undefined : gain === 'more' ? true : gain === 'less' ? false : null
  // Worse where the ground kept up, by another number than a lead time that rose: the mark is that number's row's.
  const elsewhere = stands !== null && limits === 'leadTime' && stands.on !== 'leadTime' ? stands : null
  const rows: CardRow[] = []

  const done = rowOf(score, 'done')
  if (done) {
    const row: CardRow = { id: 'done', label: done.label, value: done.value, detail: done.detail, was: done.was, better: done.better }
    const expects = scenario.expects?.find((check) => check.measure === 'done' && check.at === undefined)
    if (expects) row.detail = [row.detail, `expected ${expects.is} ${formatMeasure('done', expects.value)}`].filter(Boolean).join(', ')
    if (before) {
      // Where the two runs took in another load, what was taken in has its own line, and "was" is the count alone.
      if (formatCount(totals.started) !== formatCount(before.started)) {
        row.was = formatCount(before.done)
        row.under = `${formatCount(totals.started)} taken in, was ${formatCount(before.started)}`
      }
      // Done is the test only where a bottleneck limits what gets done; where the run keeps up it has no mark,
      // but for a run that is worse there because it finished a smaller share of its work.
      row.better = limits === 'done' ? (mark ?? null) : elsewhere?.on === 'done' && elsewhere.went === 'down' ? false : null
    }
    rows.push(row)
  }
  if (totals.failed > 0 || (before?.failed ?? 0) > 0) rows.push(ownRow('failed', totals, before))
  const lead = rowOf(score, 'leadTime')
  if (lead && limits === 'leadTime') {
    const row: CardRow = { id: 'leadTime', label: lead.label, value: lead.value, detail: lead.detail, was: lead.was, better: lead.better }
    // Simulate's row says where its one "was" is the other run's slow time (`ScoreRow.wasIsSlow`, 10.3).
    if (lead.wasIsSlow) row.wasOf = 'detail'
    if (before) row.better = elsewhere ? null : (mark ?? null)
    rows.push(row)
  }
  const open = ownRow('open', totals, before)
  // Worse because it falls behind where the ground kept up: what is still open says so, however little it rose.
  if (elsewhere?.on === 'open' && elsewhere.went === 'up') open.better = false
  rows.push(open)
  const cost = rowOf(score, 'cost')
  if (cost) rows.push({ id: 'cost', label: cost.label, value: cost.value, detail: cost.detail, was: cost.was, better: cost.better })
  const escaped = rowOf(score, 'escaped')
  if (escaped) {
    // As a count and as a share of what was done.
    const share = totals.done > 0 ? formatShare(totals.escaped / totals.done) : undefined
    rows.push({ id: 'escaped', label: escaped.label, value: escaped.value, detail: share, was: escaped.was, better: escaped.better })
  }
  // Compared, where the run keeps up: the row a gain is judged by comes first, and the rest keep their order.
  if (before && limits === 'leadTime') rows.sort((a, b) => Number(b.id === 'leadTime') - Number(a.id === 'leadTime'))
  return rows
}

/* -------------------------------------------------- "Send more work until it no longer keeps up" */

/** The id of "Send more work until it no longer keeps up" in the playbook: what its what-if carries as `play`. */
export const PUSH = 'push'

/*
 * How many times the work a what-if sends, read from its own change of the load: the
 * reading has one home, beside `cardSentence`, and the card's copy is gone. It is passed on here
 * under the name the card's tests and the API's hold it by.
 */
export { pushFactor }

/**
 * What pushing the load came to, for part 5 of the card while the what-if of "Send more work until it no longer keeps up" is on
 * the stage (which what-if that is, is the session's to say: the one that thing made, or one of the scenario that
 * holds exactly its changes, T5.4): Simulate's own sentence ("Twice the work is absorbed: the busiest shape is Reviewers, busy 91% of
 * the time."), never written again. Where the pushed run no longer keeps up, that sentence begins with the
 * verdict, which the card has just said in part 4 (`verdict`: the words there): it is said once, and what follows
 * it stands alone. What follows speaks of the verdict's shape as "It" ("It is the first shape to fill up."), and
 * on the card another sentence stands between the two (what changed most: "Lead time 1 day, was 2.1 h."), so the
 * shape is named in the pronoun's place, in the verdict's own word for it (`at`: the shape the verdict above is
 * about; `shapeName` of Simulate's face): "Reviewer is the first shape to fill up." '' where no factor can be
 * read, and where the sentence says nothing the verdict has not said: `sayAfter` then, as for any what-if.
 */
export function pushWords(input: { run: FactoryRun; graph: FactoryGraph; reader: RunReader; scenario: Scenario; whatIf: WhatIf; verdict: string; at?: StationId }): string {
  const { run, graph, reader, scenario, whatIf } = input
  const factor = pushFactor(graph, scenario, whatIf)
  if (factor === null) return ''
  const said = pushSentence(run, graph, factor, reader).trim()
  const above = input.verdict.trim()
  // The verdict with a what-if on the stage may begin "Still …": the same sentence either way.
  const plain = above.startsWith('Still ') ? above.charAt(6).toUpperCase() + above.slice(7) : above
  for (const head of [above, plain]) {
    if (head === '' || !said.startsWith(head)) continue
    const rest = said.slice(head.length).trim()
    // Cut off from the sentence that named it, "It" has lost its subject: the shape's name stands there instead.
    return input.at !== undefined && rest.startsWith(IT) ? `${shapeName(graph, input.at)} ${rest.slice(IT.length)}` : rest
  }
  return said
}

/** How what follows the verdict in Simulate's push sentence begins: its subject is the verdict's shape. */
const IT = 'It '

/** True when a run names a shape as its bottleneck. */
const names = (c: Constraint): boolean => c.none === null && c.at !== null

/**
 * T6.1, row `sayAfter`: "The bottleneck moved to Coding agents, was Reviewers." is left out when the verdict on
 * the same card has just named that shape: `sayConstraint` alone then names it once, and says its kind. That is
 * the case where more gets done (the one rule; else `sayAfter` begins with what got done, which nothing else on
 * the card says), both runs name a shape, the two differ, and the verdict above is about the one named now. The
 * card knows the verdict; the writer of the sentence does not. The plate "Was the bottleneck" says where it was.
 */
function verdictNamedWhereItMoved(input: CardInput): boolean {
  const { run, constraint, was, score } = input
  if (!run || constraint === null || was === null || was.constraint === null) return false
  if (!names(constraint) || !names(was.constraint) || constraint.at === was.constraint.at) return false
  return score.verdict.at === constraint.at && gained(run.totals, was.totals, 'done', constraint) === 'more'
}

/**
 * The first sentence of what a writer said, as the writer said it: up to the first full stop that a space
 * follows. A number's full stop has none after it ("1.3 days", "$108.90"), and one inside a name the text may say
 * (`names`: a shape's, a what-if's: "No. 2 reviewer") ends no sentence. Text of one sentence is given back whole.
 */
export function firstSentence(text: string, names: readonly string[] = []): string {
  let plain = text
  // A name with a full stop and a space in it is covered where it stands, letter for letter: every place stays.
  for (const name of names) if (name.includes('. ')) plain = plain.split(name).join('_'.repeat(name.length))
  const end = plain.indexOf('. ')
  return end < 0 ? text : text.slice(0, end + 1)
}

/** The names a sentence of how sure may say: the shapes' (as written, and with white space as one space) and those of the rows' what-ifs. */
function namesSaid(graph: FactoryGraph, tried: readonly Tried[]): string[] {
  const names: string[] = []
  for (const station of graph.stations.values()) names.push(station.label, station.label.replace(/\s+/g, ' ').trim())
  for (const row of tried) names.push(row.name)
  return names
}

/**
 * Part 5: the bottleneck in the words of its writers; what says nothing is left out. `short`: the same for the
 * card's short form, with how sure at its first sentence alone.
 */
function bottleneckOf(input: CardInput): { whole: string[]; short: string[] } {
  const { run, graph, scenario, constraint, was, whatIf, tried } = input
  if (!run || constraint === null) return { whole: [], short: [] }
  // With a what-if on the stage the first sentence is where the bottleneck is now, against the run it is compared with;
  // for the what-if that pushes the load, what the push came to; and where the verdict has just named the shape the
  // bottleneck moved to, the bottleneck's own sentence, as with no what-if.
  const pushed = whatIf !== null ? (input.push ?? '').trim() : ''
  const compared = whatIf !== null && was !== null && was.constraint !== null && !verdictNamedWhereItMoved(input)
  const after = pushed !== '' ? pushed : compared ? sayAfter(constraint, was.constraint!, run.totals, was.totals, graph, input.lines ?? undefined) : ''
  const first = after !== '' ? after : sayConstraint(constraint, run, graph, shownBy(constraint, tried))
  // How sure, asked with the scenario, as the run's text asks it (T6: one writer, one sentence): a what-if that
  // holds exactly the changes of a trial of this bottleneck is that trial whoever made it (T5.4), and a trial that
  // added more than one says how many (T5.5: "10 more at once"). What was tried is of the ground it was tried on:
  // with a what-if on the stage the rows are set beside the run with no what-if, so
  // they are said of that run's bottleneck where it is still the same shape; where it is another shape now,
  // nothing was tried of it on this ground; and where none is named now, nothing is said.
  const ground = whatIf !== null && was !== null ? was.constraint : null
  let sure = ''
  if (ground === null) sure = saySure(constraint, tried, graph, scenario)
  else if (ground.at !== null && ground.at === constraint.at) {
    // "Here" points at the bottleneck the sentence above names. Where that sentence names another shape alone, or
    // none ("Less gets done: 97, was 108. The line moved to Coding agents: …"; "No bottleneck any more: …"), the
    // bottleneck is said by its name in its place, so that the line reads alone (T6).
    const namesIt = first.includes(graph.stations.get(ground.at)?.label ?? '')
    sure = (namesIt ? saySure : saySureNamed)({ ...ground, usual: constraint.usual }, tried, graph, scenario)
  } else if (constraint.none === null) {
    // No row is of it. The scenario it is asked with is the ground this bottleneck would be tried on: the what-if's
    // changes after the scenario's own, as the run's text has it (`groundWith` of text.ts). With it the writer
    // knows whether anything can be tried there, and says "Not tried yet." only of what can be.
    sure = saySure(constraint, [], graph, { ...scenario, changes: [...(scenario.changes ?? []), ...(whatIf?.changes ?? [])] })
  }
  sure = sure.trim()
  const lines = (how: string): string[] => [first.trim(), how].filter((text) => text !== '')
  return { whole: lines(sure), short: lines(sure.includes('. ') ? firstSentence(sure, namesSaid(graph, tried)) : sure) }
}

/** With no load: what held the one piece of work, the longest first, each in its writer's words. */
function heldOf(input: CardInput): string[] {
  const { score, run, graph, reader } = input
  if (score.state !== 'onePiece' || !run || !reader) return []
  const lead = reader.cases().find((one) => one.lead) ?? reader.cases()[0]
  if (!lead) return []
  return heldLongest(run, graph, reader, lead.case, MOST_HELD)
    .map((wait) => sayHeld(wait, { run, graph, reader }).trim())
    .filter((text) => text !== '')
}

/**
 * With no load: the sentence of the lead alone, taken from its writer and never written again (T6, T11). The rule
 * names none for one piece of work at its first step (row 1 of T4.1), so asking it here reads nothing of the record.
 */
function leadOf(input: CardInput): string {
  const { score, run, graph, reader } = input
  if (score.state !== 'onePiece' || !run || !reader || run.part !== 'lead') return ''
  return sayConstraint(constraintOf(run, graph, reader, score.verdict), run, graph).trim()
}

/** The card for what is on the stage. */
export function cardOf(input: CardInput): CardData {
  const { hand } = input
  const { play, offer } = hand
  const rows = rowsOf(input)
  const byLeadTime = limitsOf(input) === 'leadTime'
  // Worse where the ground kept up by another number than the lead time: that number's row is the one that says why.
  const stands = byLeadTime ? markNow(input) : null
  const told = stands !== null && stands.gain === 'less' && stands.on !== 'leadTime' && rows.some((row) => row.id === stands.on) ? stands.on : null
  const said = bottleneckOf(input)
  return {
    bottleneck: said.whole,
    bottleneckShort: said.short,
    five: { of: hand.of, ...THE_FIVE[hand.of] },
    // One that was tried and is not offered again (its own what-if is on the stage) keeps its name and has no button.
    hand:
      play === null
        ? null
        : offer === null
          ? { play: play.id, name: play.name, button: null, ask: null }
          : { play: play.id, name: play.name, button: offer.makes === 'idea' ? null : tryButton(play, offer, input.own ?? null), ask: offer.makes === 'idea' ? (offer.ask ?? play.name) : null },
    rows,
    judged: told ?? (byLeadTime && rows.some((row) => row.id === 'leadTime') ? 'leadTime' : 'done'),
    held: heldOf(input),
    lead: leadOf(input),
  }
}
