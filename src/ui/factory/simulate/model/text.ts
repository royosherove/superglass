import type { FactoryGraph, RunReader } from '../../../../factory/engine'
import { findingsOf } from '../../../../factory/findings'
import { betweenText } from '../../../../factory/teams/run/text'
import type { Constraint } from '../../../../factory/waits'
import { formatCount, formatSpan, SIMULATED } from '../../../../factory/words'
import { hasLoad, scenariosOf } from '../../../../model/factory'
import type { ArchDocument, FactoryRun } from '../../../../model/types'
import { expectations } from './expect'
import { numbersNobodySet } from './numbers'
import { scorecard } from './score'
import type { Scorecard, ScoreRow } from './score'
import { FEW_NOTE, shapeName, verdictText } from './verdict'
import type { RunFacts } from './verdict'
import type { WhatIf } from './whatIf'
import { describeChange } from './words'

/**
 * The results of a run as words (docs/design/ai-factory-spec.md, 10.9 and 13): the caption every capture from
 * the Simulate view carries, and the results as text, which "Copy the results as text" copies, the export
 * dialog saves and `describeRun` uses. Pure: no React, no store. Nothing is worked out here: every number is
 * the card's, the findings' or the run's own.
 */

/** The first words a what-if's name may begin with when it is said after "with": "A second reviewer" reads "with a second reviewer". */
const SAID_SMALL = new Set(['a', 'an', 'the', 'no', 'twice', 'half', 'both', 'one', 'two', 'three', 'more', 'fewer', 'less', 'every', 'all'])

/** Words that make a name a sentence ("The reviewer is away"), which cannot follow "with". */
const VERBS = new Set(
  'is are was were be has have had does do did can cannot will would must should may might gets goes lets takes makes sends skips asks crashes slows keeps gives arrives comes stays gathers carries'.split(' '),
)
/** Words that are a verb after a noun ("The source stops") and a noun after a small word ("Twice the calls"). */
const VERBS_OR_NOUNS = new Set('stops starts works waits fails runs calls tries drops holds breaks leaves reads writes turns costs answers'.split(' '))

/** How many shapes the results as text list under "Waited most". */
const MOST_SHAPES = 5

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/** True for a name that can be said after "with" as it is: it begins like "a second reviewer" and says nothing with a verb. */
function isNounPhrase(name: string): boolean {
  const words = name.toLowerCase().split(/\s+/).map((word) => word.replace(/[^a-z']/g, ''))
  if (!SAID_SMALL.has(words[0] ?? '')) return false
  return !words.some((word, i) => i > 0 && (VERBS.has(word) || (VERBS_OR_NOUNS.has(word) && !SAID_SMALL.has(words[i - 1]))))
}

/**
 * ", with a second reviewer". A name that starts with a shape's name or a number, and a name that is a sentence
 * of its own ("The reviewer is away"), is kept as it is, in quotes.
 */
function withWhatIf(name: string): string {
  const said = name.trim()
  return isNounPhrase(said) ? `with ${lowerFirst(said)}` : `with "${said}"`
}

/**
 * The caption on the stage in every capture from this view (10.9, 13): the scenario, the what-if after "with",
 * then the headline the strip shows for the run (`card.headline`, 2.5), ending "Simulated.": "Month-end close,
 * with a second reviewer: 40 of 40 done in 3 days, $0.88 each. Simulated." It says "Simulated." whenever a run
 * stands behind it; a card with no result says only what the card says.
 */
export function headline(card: Scorecard): string {
  const { verdict } = card
  const name = card.whatIf === null ? card.scenario : `${card.scenario}, ${withWhatIf(card.whatIf)}`
  if (verdict.kind === 'workingOut') return `${name}: ${lowerFirst(verdict.say)}`
  if (card.state === 'empty' || card.state === 'nothingTakesPart' || card.state === 'tour' || card.headline === '') return verdictText(verdict)
  return `${name}: ${closed(lowerFirst(card.headline))} Simulated.`
}

/**
 * One row as a line: "Done: 202 of 389, 40 a day (was 113)"; a "none" with its reason: "People: none (nobody is
 * asked)", and with the other run's number in the same brackets: "People: none (nobody is asked; was 1.7 days)".
 */
function rowLine(row: ScoreRow): string {
  const none = row.value.startsWith('none') || row.value === 'nothing waits'
  const was = row.was === undefined ? '' : `was ${row.was}`
  if (none && row.detail !== undefined) return `${row.label}: ${row.value} (${[row.detail, was].filter(Boolean).join('; ')})`
  const said = row.detail === undefined ? row.value : `${row.value}, ${row.detail}`
  return `${row.label}: ${said}${was ? ` (${was})` : ''}`
}

/** The verdict and, when two runs of a load are compared, what changed (the card of one piece of work has no such line): one line. */
function verdictLine(card: Scorecard): string {
  const { verdict } = card
  const said = verdict.kind === 'workingOut' ? verdict.say : verdictText(verdict)
  return card.changed ? `${said} ${card.changed}` : said
}

/** Every row of the card as a line, then what was dropped. What failed is the findings' to say. */
function rowLines(card: Scorecard): string[] {
  const rows = card.rows.map(rowLine)
  if (card.dropped) rows.push(card.dropped)
  return rows
}

/** A sentence of the strip, closed with a full stop where it has no end of its own. */
function closed(sentence: string): string {
  return /[.…!?]$/.test(sentence) ? sentence : `${sentence}.`
}

/**
 * True for a run of the lead alone of a scenario that sends more. The record of such a run holds the scenario
 * narrowed to its lead (4.3), so what the scenario sends is read from the document, by the scenario's id.
 */
function leadOfMore(run: FactoryRun, doc: ArchDocument): boolean {
  if (run.part !== 'lead') return false
  const whole = scenariosOf(doc).find((one) => one.id === run.scenario.id)
  return whole !== undefined && hasLoad(whole)
}

/** The run a text is compared with: its record, or what is kept of a record that was let go. */
type Compared = RunFacts & Pick<FactoryRun, 'whatIf' | 'asDrawn'>

/** What the run is compared with, as far as the two runs say it. */
function comparedWith(run: FactoryRun, was: Compared, whatIf: WhatIf | null): string {
  if (was.whatIf) return `Compared with the what-if "${was.whatIf.name}".`
  if (was.asDrawn && !run.asDrawn) return 'Compared with the factory as drawn.'
  if (whatIf !== null || run.whatIf) return 'Compared with no what-if.'
  return 'Compared with another run of this scenario.'
}

/**
 * The what-if a run was made with, as its record says it (4.3, R16): the one of the record's own scenario with
 * the id the record names. Null for a run made with none, and for a record whose scenario no longer holds it.
 */
function whatIfOf(run: FactoryRun): WhatIf | null {
  const named = run.whatIf
  return named ? ((run.scenario.whatIfs ?? []).find((one) => one.id === named.id) ?? null) : null
}

/** "- Inbox: 12 days waited in all, the longest line 17, the longest wait 16 h", for the shapes with most waiting. */
function waitedMost(run: FactoryRun, graph: FactoryGraph): string[] {
  return Object.entries(run.stations)
    .filter(([, row]) => row.waited > 0)
    .sort((a, b) => b[1].waited - a[1].waited)
    .slice(0, MOST_SHAPES)
    .map(([id, row]) => `- ${shapeName(graph, id)}: ${formatSpan(row.waited)} waited in all, the longest line ${formatCount(row.longestLine)}, the longest wait ${formatSpan(row.longestWait)}`)
}

/**
 * The block of the results as text that lists the shapes with most waiting, as `resultsText` writes it: the
 * heading "Waited most:" and a line a shape, five at most, or the one line "No work waited at any shape." Its
 * one writer, exported so that a text that wants this block alone (what is said of a lead, 12.2) can ask for
 * it and need not find it in the whole text by its heading.
 */
export function waitedMostText(run: FactoryRun, graph: FactoryGraph): string {
  const waited = waitedMost(run, graph)
  return waited.length > 0 ? ['Waited most:', ...waited].join('\n') : 'No work waited at any shape.'
}

/**
 * The results as text (10.9), in this order: the scenario and, with `doc`, its load; the what-if and each of its
 * changes in words, and what the run is compared with; the verdict and what changed; every row of the card with
 * "was"; the notes; the findings; the expectations with their answers; the five shapes that waited most; and
 * last "Simulated in Superglass, run 1." and, with `doc` and when any does, how many shapes run on usual
 * numbers. `was` is the run it is compared with, `whatIf` the what-if on the stage: left out, it is the one the
 * record says the run was made with (null says there is none, whatever the record says). Blocks are parted by an
 * empty line and lists are written with a dash, so the text is Markdown as it stands. A card with no result ends
 * after its expectations. Of a run of the lead alone of a scenario that sends more (the document tells), the
 * first line says "its lead alone" where the load would stand, and the strip's sentence stands for the verdict.
 *
 * `constraint` is the bottleneck of the load the run is of (`useRun.constraint`, or the one rule asked of this
 * record). With it the findings about the bottleneck stand under "Worth a look" after the others, as in the
 * trace, a run's text and the bottleneck's own text (ai-factory-toc.md, T6.2: the one call of `findingsOf`;
 * nothing is joined here). Without it, or with null, the list is as it always was.
 */
export function resultsText(
  run: FactoryRun,
  graph: FactoryGraph,
  reader: RunReader,
  opts: { was?: Compared | null; whatIf?: WhatIf | null; doc?: ArchDocument; constraint?: Constraint | null; lucks?: string } = {},
): string {
  const whatIf = opts.whatIf !== undefined ? opts.whatIf : whatIfOf(run)
  // A record may name a what-if its scenario no longer holds: then its name is all there is to say of it.
  const named = opts.whatIf === undefined && whatIf === null ? (run.whatIf?.name ?? null) : null
  const was = opts.was ?? null
  const scenario = run.scenario
  const card = scorecard({ run, graph, scenario, whatIf, compared: was ? { ...was, name: 'the run it is compared with' } : null, problems: graph.problems, reader, ...(opts.doc ? { doc: opts.doc } : {}) })
  const blocks: string[] = []

  // A run of the lead alone, of a scenario that sends more, did not carry the load the scenario's words name.
  const alone = opts.doc !== undefined && leadOfMore(run, opts.doc)
  const load = alone ? 'its lead alone' : (card.load ?? null)
  const head = [load === null ? `Scenario: ${scenario.name}` : `Scenario: ${scenario.name}, ${load}`]
  if (whatIf !== null) {
    head.push(`What if: ${whatIf.name}`)
    if (whatIf.changes.length === 0) head.push('- Nothing in it yet.')
    for (const change of whatIf.changes) head.push(`- ${describeChange(change, graph)}`)
  } else head.push(named === null ? 'No what-if' : `What if: ${named}`)
  if (was) head.push(comparedWith(run, was, whatIf))
  blocks.push(head.join('\n'))

  // Of the lead alone of a scenario that sends more, "This scenario sends one piece of work" is not so: the
  // strip's own sentence for the lead stands in its place.
  const said = alone && card.headline !== '' ? closed(card.headline) : verdictLine(card)
  blocks.push(card.problems ? `${card.problems}\n${said}` : said)

  // What failed is said once, by its finding. With the bottleneck handed in, the findings about it follow (T6.2);
  // with none the call is made exactly as it always was.
  const findings = findingsOf(run, graph, reader, opts.constraint ? { constraint: opts.constraint } : undefined)
  const rows = rowLines(card)
  if (rows.length > 0) blocks.push(rows.join('\n'))
  // With the count over forty runs handed in (`opts.lucks`), the note about few pieces of work gives way to it.
  const notes = opts.lucks === undefined ? card.notes : card.notes.filter((note) => note !== FEW_NOTE)
  if (notes.length > 0) blocks.push(notes.join(' '))
  if (findings.length > 0) blocks.push(['Worth a look:', ...findings.map((finding) => `- ${finding.say}`)].join('\n'))

  const expected = expectations(run, graph)
  if (expected.length > 0) {
    blocks.push(['Expected:', ...expected.map((one) => `- ${one.say}: ${one.answer}${one.met === null ? '' : one.met ? ' (met)' : ' (not met)'}`)].join('\n'))
  }

  // A card with no result (a tour, a drawing nothing takes part in) lists no shapes and claims no simulation.
  if (card.rows.length === 0) return blocks.join('\n\n')
  blocks.push(waitedMostText(run, graph))
  blocks.push(...betweenText(run, graph, opts.constraint ?? null))

  // The count over forty runs, where it was handed in: before the last line (the owner's feature "lucks").
  if (opts.lucks !== undefined) blocks.push(opts.lucks)
  const numbers = opts.doc ? numbersNobodySet(opts.doc, graph) : null
  blocks.push(numbers && numbers.unset > 0 ? `${SIMULATED}, run ${run.seed}. ${numbers.say}` : `${SIMULATED}, run ${run.seed}.`)
  return blocks.join('\n\n')
}
