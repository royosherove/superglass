import { gained, holdsExactly, THE_FIVE } from '../../../../factory/bottleneck'
import type { Offer, Play, PlayContext, Tried } from '../../../../factory/bottleneck'
import { MEASURES } from '../../../../factory/engine'
import type { FactoryGraph } from '../../../../factory/engine'
import type { RunFinding } from '../../../../factory/findings'
import { describeChange, numbersNobodySet, whatIfLines, whatIfsOf } from '../../../../factory/simulate'
import { cannotSay, sayKind } from '../../../../factory/waits'
import type { Constraint } from '../../../../factory/waits'
import { formatCount, formatMeasure } from '../../../../factory/words'
import type { FactoryRun, ID, RunTotals, ScenarioChange, StationId, WhatIf } from '../../../../model/types'
import { whyNoFigure } from '../../besideOnStage'

/**
 * The side tab "Bottleneck" as data (ai-factory-toc.md, T3.4): what stands in it top to bottom, made from the
 * playbook's own answers (the rows of `playsFor` and what is in hand, as the view's session reads them once for
 * the card, the tab and the commands), the one rule of a gain (`gained`), the trail of what was tried and the
 * scenario. Pure: no React, no store. The components of this folder draw what this file answers and decide
 * nothing, so a test on a record of the product's engine holds every row of the tab.
 *
 * On screen an entry of the playbook is "a thing to try", never "a play" (the chapter's table of words); "play"
 * is the name in code only.
 */

/** One of the five things the theory does in order (T5.1). Their names and questions are the pure half's one table, `THE_FIVE`. */
export type Of = 1 | 2 | 3 | 4 | 5

export const FIVE: readonly Of[] = [1, 2, 3, 4, 5]

/** The heading over the five (T3.4): the one place beside the view's tooltip where the theory is named. */
export const PLAYBOOK_TITLE = 'The playbook: the theory of constraints'

/** What "4 Add to it" says beside its name (T3.4, T5.1). */
export const COSTS_MONEY = 'costs money'

/** The mark of a what-if the agent made (T3.4, T8.2). */
export const BY_AGENT = 'agent'

/** The picker's last row and the "+" of "Other what-ifs" (T7.2, T3.4): a what-if with no change, its name ready to type. */
export const EMPTY_WHAT_IF = 'An empty what-if'

/** A result that did not gain or lose: no triangle. */
export type Gain = 'more' | 'same' | 'less'

/** Which way a number went beside the run it is compared with. */
export type Went = 'up' | 'down'

/** What a thing to try did, once it was tried: "308 done, was 108", whether that is better or worse, and which way the triangle points. */
export interface Result {
  say: string
  /** Better, worse or the same by the one rule of a gain: the triangle's tone, and whether there is one. */
  gain: Gain | null
  /**
   * Which way the number the result says went: the triangle points that way, as the mark beside "was" on the
   * card does (10.3: "2.9 days slow was 3.2 d ▼"), so that one fact reads one way on one screen. A lead time
   * that fell is better and points down. Null: nothing to compare with, or the same number.
   */
  went: Went | null
}

/** A thing to try as a row of the playbook. */
export interface PlayRow {
  /** The play's id (`allHours`); for a what-if the agent made under a play, the play's id too. */
  play: string
  /** Unique in the tab: the play's id, or the what-if's for a row of the agent's. */
  key: string
  of: Of
  name: string
  /** Why, in this run's numbers; for a what-if the agent made, its `about`. Empty: nothing to say. */
  why: string
  /** "Read from usual numbers." stands under the why. */
  usual: boolean
  /** What its button makes, and what the button says ("Try: works all hours"). Null: no button (a result stands in its place, or the row is a what-if alone). */
  makes: Offer['makes'] | null
  button: string | null
  /** The same in a word, for a row that is not in hand ("Try"). */
  short: string | null
  /** The idea's question, for the agent's box. */
  ask: string | null
  /** What it did, once it was tried and its run is in the trail. */
  result: Result | null
  /** What to watch beside the result (T5.3): said under a result. */
  watch: string | null
  /** The what-if of the file that is this row's; null: none yet. */
  whatIf: ID | null
  /** That what-if's own name, where it is another than the row's (an example's own stands in a thing's place: "Six reviewers"); null: the same, or none. */
  called: string | null
  /** The radio: that what-if is on the stage. */
  staged: boolean
  /** Marked "agent": the what-if was made through the server. */
  agent: boolean
  /** The list's cursor is on this row. */
  hand: boolean
  /** Put aside with "Not now" (T5.4): the row stays, muted, and the cursor passes it. */
  aside: boolean
  /** Whether "Add this to the what-if that is shown" has something to add. */
  joins: boolean
  /** The number "Change the number this sets" puts the cursor on; null: this row sets no number. */
  number: PlayNumber | null
}

/** The one number a thing to try sets: its name as the field has it, its value, and the change it is of. */
export interface PlayNumber {
  label: string
  value: number
  change: ScenarioChange
  field: string
}

/** One of the five as a part of the tab. */
export interface Heading {
  of: Of
  name: string
  asks: string
  /** A tick stands before it. */
  settled: boolean
  /** Under a settled heading: "Reviewers · its hours". */
  answer: string | null
  /** After the name of a folded heading: "3 to try", "costs money". */
  note: string | null
  /** The note stands after the name of the open heading too: "costs money" (T3.4). */
  noteStays: boolean
  /** Unfolded when the person has not said otherwise. */
  open: boolean
  rows: readonly PlayRow[]
  /** "4 that do not fit here": each with its reason. */
  misfits: ReadonlyArray<{ play: string; name: string; not: string }>
}

/** A what-if of the scenario that is no play's (T3.4, "Other what-ifs"). */
export interface OtherRow {
  whatIf: ID
  name: string
  /** What it holds, a line a change, in the words of their one writer (`whatIfLines`): one that holds none says "Nothing in it yet." */
  lines: readonly string[]
  /** It holds no change: "An empty what-if" made it, and there is nothing to write into the drawing or the scenario. */
  empty: boolean
  staged: boolean
  agent: boolean
  result: Result | null
}

/** A finding of the run (T3.4, "Worth a look"), with the thing to try it names. */
export interface LookRow {
  id: string
  code: string
  level: RunFinding['level']
  say: string
  at: StationId | null
  /** The thing to try it names, when that one fits: its row's button stands on the finding too. */
  play: PlayRow | null
  /** The finding brings a fix of the drawing (`RunFinding.advice`). */
  advice: RunFinding['advice'] | null
}

export interface Tab {
  /** "On top of:": the scenario's own changes, each with its index for the ×. */
  onTopOf: ReadonlyArray<{ index: number; say: string }>
  headings: readonly Heading[]
  /** The play the cursor is on; null: nothing fits. */
  hand: string | null
  /** Which of the five is in hand. */
  of: Of
  /**
   * No thing to try fits anywhere: 'keepsUp' where the run keeps up with room to spare, 'here' elsewhere. The
   * words are the session's (T5.3), said once in the view.
   */
  nothing: 'here' | 'keepsUp' | null
  others: readonly OtherRow[]
  look: readonly LookRow[]
  /** "What these numbers cannot tell you" (T6.4). */
  cannot: readonly string[]
}

/** The sentence under "On top of:" for a kept "works all hours" (T5.6): what it is, said beside the change. */
export const NOT_A_PLAN = 'what the closed hours cost, not a plan for a person'

/** A row of the playbook as the pure half gives it (`playsFor`). */
export interface PlaysRow {
  play: Play
  offer: Offer | null
  not: string | null
  tried: Tried | null
}

/**
 * What is in hand and what the person said of the tab: which of the five and which thing to try are in hand (the
 * session's one answer, so the card and the tab have one cursor), what was put aside for this scenario, and
 * which headings were folded or unfolded by hand.
 */
export interface TabState {
  of: Of
  hand: string | null
  aside: readonly string[]
  folds: Partial<Record<Of, boolean>>
  /**
   * What each thing to try last offered in this scenario, by its id. A thing whose own what-if is on the stage
   * is not offered ("This what-if already has this."), and its row still says why it was tried and what to watch
   * beside the result: from here. Absent: nothing was seen; such a row then says the playbook's reason.
   */
  seen?: Readonly<Record<string, SeenOffer>>
  /**
   * What the button of an idea says now (T5.2): the session's one answer, "Put this question in the chat", or "Copy the question"
   * with nobody signed in. Absent: what the offer says.
   */
  ask?: string
}

/** What a thing to try said when it was last offered: why, and what to watch. */
export interface SeenOffer {
  why: string
  watch: string
}

function nameOf(run: Pick<FactoryRun, 'names'>, graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  if (station) return station.label.trim() || station.concept || station.nodeId
  return run.names?.[id]?.trim() || 'a shape that is no longer in the drawing'
}

/**
 * The plate's three words as the heading's answer: "Its hours first." is "its hours" beside the shape's name.
 * One writer (`sayKind`), so the heading cannot name another kind than the plate and the card.
 */
export function kindWords(c: Constraint, run: FactoryRun, graph: FactoryGraph): string {
  const short = sayKind(c, run, graph, 'short').trim()
  if (short === '') return ''
  const bare = short.replace(/\.$/, '').replace(/ first$/, '')
  return bare.charAt(0).toLowerCase() + bare.slice(1)
}

/** What "1 Find it" has found: "Reviewers · its hours"; where the run keeps up, "No bottleneck"; null while none is named. */
export function foundWords(c: Constraint, run: FactoryRun, graph: FactoryGraph): string | null {
  if (c.none === 'keepsUp') return 'No bottleneck'
  if (c.none !== null || c.at === null) return null
  const kind = kindWords(c, run, graph)
  return kind === '' ? nameOf(run, graph, c.at) : `${nameOf(run, graph, c.at)} · ${kind}`
}

/** The run a row is compared with: "No what-if" on the ground of now. */
export function baseOf(tried: readonly Tried[]): Tried | null {
  return tried.find((row) => row.whatIf === null && !row.trial && row.before === null && row.totals !== null) ?? null
}

/** Of the work that entered a run, the share that was done: all of it where nothing entered (as the one rule of a gain reads it). */
function shareDone(totals: RunTotals): number {
  return totals.started > 0 ? totals.done / totals.started : 1
}

/** A run beside the one it is compared with, as one mark: better or worse, the number that says so, and which way that number went. */
export interface Mark {
  /** By the one rule of a gain (`gained`). */
  gain: Gain
  /** The number the triangle stands beside: the one that went that way. */
  on: 'done' | 'leadTime' | 'open'
  /** Which way that number went; null when it is the same, or one of the two runs has none. */
  went: Went | null
}

/** The tried run's own bottleneck, as the one rule of a gain reads it: what it limits, and its kind. */
export type Own = Pick<Constraint, 'limits' | 'kind'> | null | undefined

/**
 * Where the triangle of a run stands, for the tab's result and the dock's row (T3.4, T3.5, T5.4): the gain is the
 * one rule's (`gained`, handed the tried run's own bottleneck), and the mark stands beside the number that went
 * that way, as the mark beside "was" on the card does (10.3). Where a bottleneck limits what gets done that
 * number is Done. Where the run keeps up it is the lead time, with two cases apart, in which a mark for worse
 * would stand beside a lead time that fell or stayed:
 *
 * - the run finishes a smaller share of its work, whatever the lead time of the work that did finish:
 *   the share decided, and the mark stands beside Done;
 * - the run falls behind where the ground kept up, though it finishes as large a share as soon:
 *   its line says so, and the mark stands beside what is still open.
 */
export function markOf(now: RunTotals, was: RunTotals, limits: Constraint['limits'], own?: Own): Mark {
  const gain = gained(now, was, limits, own)
  if (limits !== 'leadTime') return { gain, on: 'done', went: wentOf(now.done, was.done) }
  const lead = now.leadTime?.typical ?? null
  const leadWas = was.leadTime?.typical ?? null
  const rose = lead !== null && leadWas !== null && lead > leadWas
  if (gain !== 'less' || rose) return { gain, on: 'leadTime', went: lead === null || leadWas === null ? null : wentOf(lead, leadWas) }
  // Less, and the lead time did not rise. A smaller share of what entered was done (the count may even have
  // risen where more entered): the mark points the way the share went. Nothing done at all is said beside Done too.
  const smaller = shareDone(now) < shareDone(was)
  if (smaller || lead === null) return { gain, on: 'done', went: smaller ? 'down' : wentOf(now.done, was.done) }
  return { gain, on: 'open', went: wentOf(now.open, was.open) }
}

/** What a run got done of what entered it, beside the run it is compared with: "82 of 90 done, was 83"; "128 of 180 done, was 83 of 90" where what entered differs. */
function shareWords(now: RunTotals, was: RunTotals): string {
  const before = was.started === now.started ? formatCount(was.done) : `${formatCount(was.done)} of ${formatCount(was.started)}`
  return `${formatCount(now.done)} of ${formatCount(now.started)} done, was ${before}`
}

/**
 * What a run did beside the one it is compared with (T3.4, T5.4): "308 done, was 108" where a bottleneck limits
 * what gets done, "Lead time 1.2 days, was 2.2 days" where the run keeps up; and which way the triangle points,
 * by the one rule of a gain (`gained`; `own` is the tried run's own bottleneck, which that rule reads). The
 * sentence says the number the mark stands beside (`markOf`): where the run keeps up and is worse for the share
 * it finished, that is what was done ("82 of 90 done, was 83"), not a lead time that fell; where it is worse
 * because it falls behind, what is still open ("Still open 52, was 7"). With nothing to compare with: the number
 * alone, no triangle.
 */
export function resultOf(now: RunTotals, was: RunTotals | null, limits: Constraint['limits'], own?: Own): Result {
  if (limits === 'leadTime') {
    if (now.leadTime === null) return { say: 'Nothing was done', gain: was === null ? null : gained(now, was, limits, own), went: null }
    const time = formatMeasure('leadTime', now.leadTime.typical)
    if (was === null || was.leadTime === null) return { say: `Lead time ${time}`, gain: null, went: null }
    const mark = markOf(now, was, limits, own)
    if (mark.on === 'done') return { say: shareWords(now, was), gain: mark.gain, went: mark.went }
    if (mark.on === 'open') return { say: `${MEASURES.open.name} ${formatMeasure('open', now.open)}, was ${formatMeasure('open', was.open)}`, gain: mark.gain, went: mark.went }
    return { say: `Lead time ${time}, was ${formatMeasure('leadTime', was.leadTime.typical)}`, gain: mark.gain, went: mark.went }
  }
  const done = formatCount(now.done)
  if (was === null) return { say: `${done} done`, gain: null, went: null }
  return { say: `${done} done, was ${formatCount(was.done)}`, gain: gained(now, was, limits, own), went: wentOf(now.done, was.done) }
}

/** Which way a number went from what it was; null when it is the same. */
export function wentOf(now: number, was: number): Went | null {
  return now > was ? 'up' : now < was ? 'down' : null
}

/** A button's label in a word, for a row that is not in hand: "Try: works all hours" is "Try". */
export function shortButton(button: string): string {
  const colon = button.indexOf(':')
  return colon > 0 ? button.slice(0, colon) : button
}

/**
 * What the button of a thing to try says (T5.2: "one button that says what it makes"). A Try puts the thing's
 * own what-if on the stage as it is where the file has one (T5.4; an example's own stands in the thing's place).
 * Where that one holds another change than the thing offers now (the example's
 * "Reviewer agents take the routine ones" sends four in ten to people where the thing would send one in ten; a
 * what-if whose number was changed after it was made), the button names the what-if a press puts on the stage,
 * never a change the press does not make. Else it is the offer's own.
 */
export function tryButton(play: Pick<Play, 'name'>, offer: Pick<Offer, 'makes' | 'button' | 'changes'>, own: Pick<WhatIf, 'name' | 'changes'> | null): string {
  const changes = offer.changes ?? []
  if (own === null || offer.makes !== 'whatIf' || changes.length === 0 || holdsExactly(own.changes, changes)) return offer.button
  return `Try: ${own.name.trim() || play.name}`
}

/**
 * The number "Change the number this sets" finds (T5.4): how many at once, the chapter's own "At once [ 3 ]". The
 * other numbers a thing to try may set (a time, a sum of money) are changed under Load and What if in Simulate.
 */
const AT_ONCE = { field: 'workers', label: 'At once' } as const

/**
 * The number of how many at once among a what-if's changes; null when it sets none. A change that takes the limit
 * away sets none (`workers: 0` is "no limit": a step that is taken out): there is nothing there to count up or
 * down, and a step from it would write another what-if than the one the row names.
 */
export function numberOf(changes: readonly ScenarioChange[]): PlayNumber | null {
  for (const change of changes) {
    const value = (change.set as Record<string, unknown>)[AT_ONCE.field]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 1) return { label: AT_ONCE.label, value, change, field: AT_ONCE.field }
  }
  return null
}

/** The same change with its number one more or one fewer: never under one. Null: it cannot go that way. */
export function stepNumber(number: PlayNumber, by: 1 | -1): ScenarioChange | null {
  const next = Math.round(number.value) + by
  if (next < 1) return null
  return { ...number.change, set: { ...number.change.set, [number.field]: next } }
}

/**
 * The what-if of the file that is a thing to try's own (T5.4), the one its row of the tab holds: the one its row
 * of the trail names; else the first one the file marks with its id that a person made (one the agent made
 * stands under it as a row of its own). Null: the file has none.
 */
export function ownWhatIf(row: Pick<PlaysRow, 'play' | 'tried'>, whatIfs: readonly WhatIf[]): WhatIf | null {
  const named = row.tried?.whatIf != null ? whatIfs.find((whatIf) => whatIf.id === row.tried?.whatIf) : undefined
  return named ?? whatIfs.find((whatIf) => whatIf.play === row.play.id && whatIf.by !== 'agent') ?? null
}

/**
 * The row of the tab a what-if of the file stands in (its `PlayRow.key`), when it stands under this thing to
 * try: the thing's own row, or a row of its own under it for one the file marks with the thing's id beside the
 * thing's own (the agent's). Null: it stands under "Other what-ifs", or under another thing.
 */
export function rowKeyOf(row: Pick<PlaysRow, 'play' | 'tried'>, whatIfs: readonly WhatIf[], whatIf: ID): string | null {
  if (ownWhatIf(row, whatIfs)?.id === whatIf) return row.play.id
  return whatIfs.some((one) => one.id === whatIf && one.play === row.play.id) ? whatIf : null
}

/** Whether a thing to try counts as dealt with (T5.4): it was tried in this session, or put aside. */
function dealtWith(row: { tried: Tried | null; play: { id: string } }, aside: readonly string[]): boolean {
  return (row.tried !== null && row.tried.totals !== null) || aside.includes(row.play.id)
}

/**
 * The tab, top to bottom (T3.4). `rows` is the playbook as it answers for this context; `state` what is in hand
 * and what the person said of the tab. A thing to try that fits is a row under its heading, in the playbook's
 * order; one that was tried stays a row though its change is in force now; the rest stand under "do not fit
 * here" with the reason. Every what-if of the scenario stands in the tab once: under the thing to try it is of,
 * or under "Other what-ifs".
 */
export function tabOf(ctx: PlayContext, rows: readonly PlaysRow[], state: TabState): Tab {
  const { run, graph, scenario, constraint } = ctx
  const all = rows
  const whatIfs = whatIfsOf(scenario)
  const staged = ctx.whatIf?.id ?? null
  const ground = baseOf(ctx.tried)
  const base = ground?.totals ?? null
  // What counts as a gain is judged on the ground everything is compared with, "No what-if": a run that kept up
  // there is judged by its lead time though the what-if on the stage falls behind (T5.4; as the dock and the card).
  const limits = ground?.constraint?.limits ?? constraint.limits

  // The tried run's own bottleneck goes to the one rule with its numbers: a run that
  // falls behind where the ground kept up is worse whatever its counts say. A run that ended too big, the tried
  // one or the ground, is no figure: the row says why, with no number and no triangle.
  const resultFor = (tried: Tried | null): Result | null => {
    if (!tried || !tried.totals) return null
    const apart = whyNoFigure(tried.outgrew, 'this') ?? whyNoFigure(ground?.outgrew, 'beside')
    return apart === null ? resultOf(tried.totals, base, limits, tried.constraint) : { say: apart, gain: null, went: null }
  }
  const triedOf = (id: ID): Tried | null => ctx.tried.find((row) => row.whatIf === id && row.before === null) ?? null

  // The what-if of the file that is a thing to try's own (`ownWhatIf`): the command that changes its number reads the same.
  const ownOf = (row: PlaysRow): WhatIf | null => ownWhatIf(row, whatIfs)
  // Which rows there are: what fits, what was tried, and what has a what-if in the file (it keeps its row while
  // its own what-if is in force and before that what-if was run in this session).
  const shown = all.filter((row) => row.offer !== null || row.tried !== null || whatIfs.some((whatIf) => whatIf.play === row.play.id))
  const handAt = state.hand !== null && shown.some((row) => row.play.id === state.hand) ? state.hand : null
  const of: Of = state.of

  const under = new Set<ID>()
  const rowsOf = (heading: Of): PlayRow[] => {
    const out: PlayRow[] = []
    for (const row of shown) {
      if (row.play.of !== heading) continue
      const { play, offer } = row
      const own = ownOf(row)
      if (own) under.add(own.id)
      const tried = row.tried ?? (own ? triedOf(own.id) : null)
      const result = resultFor(tried)
      const changes = own?.changes ?? offer?.changes ?? []
      const agent = own?.by === 'agent' || tried?.by === 'agent'
      // While its own what-if is on the stage a thing says why it was tried and what to watch as it last offered
      // them on another stage: on this run it may fit another shape, or not at all.
      const then = own !== null && own.id === staged ? state.seen?.[play.id] : undefined
      // An idea's button says what a press does now: with nobody signed in the question is copied (T5.2). A Try's
      // says what the press puts on the stage: the row's own what-if by its name where that holds another change.
      const button = offer ? (offer.makes === 'idea' && state.ask ? state.ask : tryButton(play, offer, own)) : null
      out.push({
        play: play.id,
        key: play.id,
        of: heading,
        name: play.name,
        why: agent && own?.about ? own.about : (then?.why ?? offer?.why ?? state.seen?.[play.id]?.why ?? row.not ?? ''),
        usual: offer?.usual ?? false,
        makes: result === null && offer ? offer.makes : null,
        button: result === null ? button : null,
        short: result === null && button !== null ? shortButton(button) : null,
        ask: offer?.ask ?? null,
        result,
        watch: result !== null ? then?.watch || offer?.watch || state.seen?.[play.id]?.watch || null : null,
        whatIf: own?.id ?? null,
        called: own !== null && own.name.trim() !== '' && own.name !== play.name ? own.name : null,
        staged: own !== null && own.id === staged,
        agent,
        hand: play.id === handAt,
        aside: state.aside.includes(play.id) && result === null,
        joins: staged !== null && own?.id !== staged && (offer?.changes?.length ?? 0) > 0,
        number: numberOf(changes),
      })
      // A what-if of the file made for this play by another hand (the agent's, T8.2) stands under it, as a row of its own.
      for (const whatIf of whatIfs) {
        if (whatIf.play !== play.id || whatIf.id === own?.id) continue
        under.add(whatIf.id)
        const run = triedOf(whatIf.id)
        out.push({
          play: play.id,
          key: whatIf.id,
          of: heading,
          name: whatIf.name,
          why: whatIf.about ?? '',
          usual: false,
          makes: null,
          button: null,
          short: null,
          ask: null,
          result: resultFor(run),
          watch: run?.totals ? offer?.watch || state.seen?.[play.id]?.watch || null : null,
          whatIf: whatIf.id,
          called: null,
          staged: whatIf.id === staged,
          agent: whatIf.by === 'agent',
          hand: false,
          aside: false,
          joins: false,
          number: numberOf(whatIf.changes),
        })
      }
    }
    return out
  }

  const allDealt = (heading: Of): boolean => all.filter((row) => row.play.of === heading && row.offer !== null).every((row) => dealtWith(row, state.aside))
  const found = foundWords(constraint, run, graph)

  const headings: Heading[] = FIVE.map((heading) => {
    const rows = rowsOf(heading)
    const offered = all.filter((row) => row.play.of === heading && row.offer !== null)
    const left = offered.filter((row) => !dealtWith(row, state.aside)).length
    const settled = heading === 1 ? found !== null : offered.length > 0 && left === 0
    const tried = offered.filter((row) => row.tried !== null && row.tried.totals !== null).length
    const put = offered.filter((row) => state.aside.includes(row.play.id) && !(row.tried !== null && row.tried.totals !== null)).length
    const answer = heading === 1 ? found : settled ? [tried > 0 ? `${formatCount(tried)} tried` : '', put > 0 ? `${formatCount(put)} not now` : ''].filter((part) => part !== '').join(' · ') : null
    // "4 Add to it" stays folded until everything that fits under 2 and 3 was tried or put aside (T3.4): the rule
    // names nothing under it before that. A person may still put the cursor there (none of the five is locked:
    // Shift+9, the picker, the card's numbers), and the row in hand is a lit row, so its heading is open.
    const held = heading === 4 && !(allDealt(2) && allDealt(3)) && !rows.some((row) => row.hand)
    // Open by itself: the one in hand; and the one whose row's what-if is on the stage, so that what a Try did
    // and what to watch beside it are in sight when the rule moves on to the next thing. And while "5 Look again"
    // is in hand with "No what-if" on the stage (after "Prove it"; after a press of "No what-if"), the heading of
    // a row that gained: what is looked at again is that result, and its radio puts it back on the stage, where
    // "Keep this change and look for the next bottleneck" stands (T5.3; T12, check 10: the result is in the tab with no press).
    const gainedHere = of === 5 && staged === null && rows.some((row) => row.result?.gain === 'more')
    const byRule = (heading === of && !held) || rows.some((row) => row.staged) || gainedHere
    return {
      of: heading,
      name: THE_FIVE[heading].name,
      asks: THE_FIVE[heading].asks,
      settled,
      answer: answer === '' ? null : answer,
      note: heading === 4 ? COSTS_MONEY : left > 0 ? `${formatCount(left)} to try` : null,
      // "4 Add to it" says "costs money" open or folded (T3.4, T5.1): it is why it comes after 2 and 3.
      noteStays: heading === 4,
      open: state.folds[heading] ?? byRule,
      rows,
      misfits: all.filter((row) => row.play.of === heading && row.offer === null && row.not !== null && !shown.includes(row)).map((row) => ({ play: row.play.id, name: row.play.name, not: row.not ?? '' })),
    }
  })

  const rowOf = (id: string): PlayRow | null => headings.flatMap((heading) => heading.rows).find((row) => row.key === id) ?? null
  const others: OtherRow[] = whatIfs
    .filter((whatIf) => !under.has(whatIf.id))
    .map((whatIf) => ({
      whatIf: whatIf.id,
      name: whatIf.name,
      lines: whatIfLines(whatIf, graph),
      empty: (whatIf.changes ?? []).length === 0,
      staged: whatIf.id === staged,
      agent: whatIf.by === 'agent',
      result: resultFor(triedOf(whatIf.id)),
    }))

  return {
    onTopOf: onTopOf(scenario.changes ?? [], graph),
    headings,
    hand: handAt,
    of,
    nothing: all.some((row) => row.offer !== null) ? null : ctx.verdict.kind === 'keepsUp' ? 'keepsUp' : 'here',
    others,
    look: ctx.findings.map((finding) => ({
      id: finding.id,
      code: finding.code,
      level: finding.level,
      say: finding.say,
      at: finding.at ?? null,
      play: finding.play ? rowOf(finding.play) : null,
      advice: finding.advice ?? null,
    })),
    cannot: cannotOf(ctx),
  }
}

/**
 * "What these numbers cannot tell you" (T6.4): first how many shapes run on usual numbers, where any
 * does, in the words of its one writer (Simulate's `numbersNobodySet`, which reads the document); then the
 * sentences of `cannotSay` that hold for this run. Nothing of the verdict: the card says it.
 */
function cannotOf(ctx: PlayContext): string[] {
  const list = cannotSay(ctx.run, ctx.graph)
  let usual: string | null = null
  try {
    const numbers = numbersNobodySet(ctx.doc, ctx.graph)
    usual = numbers.taking > 0 && numbers.unset > 0 ? numbers.say : null
  } catch {
    // Not counted: the sentence is left out, and the rest of the list stands.
    usual = null
  }
  // Where the run is too short to tell, the card's verdict says so on the same screen ("Too short to tell: …"):
  // the foot leaves that sentence out (one sentence once on one screen, T6).
  return [...(usual === null ? [] : [usual]), ...list]
}

/**
 * True for a change that makes a shape a person works work at all hours: what "Open when work is waiting" tries
 * (T5.3, row 3), read from the change itself and the drawing. A change that says who works there says it for
 * itself (a step that is taken out is worked by code at all hours, and is no person's hours).
 */
function personAtAllHours(change: ScenarioChange, graph: FactoryGraph): boolean {
  const set = change.set as Partial<Record<'hours' | 'by', unknown>>
  if (set.hours !== 'always') return false
  if (set.by !== undefined) return set.by === 'person'
  const { target } = change
  if ('edge' in target) return false
  for (const station of graph.stations.values()) {
    const here = 'concept' in target ? station.concept === target.concept : station.nodeId === target.node && (station.diagram ?? null) === (target.diagram ?? null)
    if (here && station.by === 'person') return true
  }
  return false
}

/**
 * "On top of:" (T3.4, T5.6): the scenario's own changes, one line each in `describeChange`'s words. A kept
 * "works all hours" says beside it what it is: what the closed hours cost, not a plan for a person. It is said
 * of the change itself, so that the line reads the same whenever that change is the scenario's own: after the
 * keep, after its × was undone, and in a file opened next month (the view's store knows of a keep only in this
 * browser, and undo does not put its note back).
 */
function onTopOf(changes: readonly ScenarioChange[], graph: FactoryGraph): Array<{ index: number; say: string }> {
  return changes.map((change, index) => {
    const say = describeChange(change, graph)
    return { index, say: personAtAllHours(change, graph) ? `${say}: ${NOT_A_PLAN}` : say }
  })
}

/** The row the cursor is on; null: nothing fits. */
export function rowInHand(tab: Tab): PlayRow | null {
  if (tab.hand === null) return null
  return tab.headings.flatMap((heading) => heading.rows).find((row) => row.key === tab.hand) ?? null
}

/** Every thing to try by its heading, for the picker of "Choose something to try…" (T7.2): one that does not fit carries its reason. */
export function pickerRows(tab: Tab): Array<{ of: Of; heading: string; play: string; name: string; not: string | null }> {
  const out: Array<{ of: Of; heading: string; play: string; name: string; not: string | null }> = []
  for (const heading of tab.headings) {
    for (const row of heading.rows) if (row.key === row.play) out.push({ of: heading.of, heading: heading.name, play: row.play, name: row.name, not: null })
    for (const misfit of heading.misfits) out.push({ of: heading.of, heading: heading.name, play: misfit.play, name: misfit.name, not: misfit.not })
  }
  return out
}

/**
 * What the things to try of a playbook offer now, added to what was seen of them before: for `TabState.seen`.
 * A thing whose own what-if is on the stage (`staged`) keeps what it offered before: what it says on that run is
 * of another ground. The same object when nothing new was offered, so that whoever keeps it need not draw again.
 */
export function seenWith(seen: Readonly<Record<string, SeenOffer>>, rows: readonly PlaysRow[], staged: ID | null = null): Readonly<Record<string, SeenOffer>> {
  let next: Record<string, SeenOffer> | null = null
  for (const { play, offer, tried } of rows) {
    if (offer === null) continue
    if (staged !== null && tried !== null && tried.whatIf === staged) continue
    const was = seen[play.id]
    if (was && was.why === offer.why && was.watch === offer.watch) continue
    next ??= { ...seen }
    next[play.id] = { why: offer.why, watch: offer.watch }
  }
  return next ?? seen
}
