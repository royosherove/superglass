import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gained, THE_FIVE } from '../../../../factory/bottleneck'
import type { Offer, Play, PlayContext, Tried } from '../../../../factory/bottleneck'
import { PUSH_NAME } from '../../../../factory/bottleneck/plays/find'
import { PUT_IN_THE_CHAT } from '../../../../factory/bottleneck/plays/most'
import { ALREADY_IN_WHAT_IF } from '../../../../factory/bottleneck/plays/reads'
import { AT_REVIEWER } from '../../../../factory/bottleneck/testkit'
import { findingsOf } from '../../../../factory/findings'
import type { RunFinding } from '../../../../factory/findings'
import { numbersNobodySet, verdict } from '../../../../factory/simulate'
import { cannotSay, sayKind } from '../../../../factory/waits'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import type { RunTotals, ScenarioChange, WhatIf } from '../../../../model/types'
import {
  baseOf,
  COSTS_MONEY,
  FIVE,
  foundWords,
  kindWords,
  markOf,
  NOT_A_PLAN,
  numberOf,
  ownWhatIf,
  pickerRows,
  PLAYBOOK_TITLE,
  resultOf,
  rowInHand,
  rowKeyOf,
  seenWith,
  shortButton,
  stepNumber,
  tabOf,
  tryButton,
} from './model'
import type { PlaysRow, TabState } from './model'

/*
 * The side tab "Bottleneck" as data (ai-factory-toc.md, T3.4), on a record of the product's engine in which a
 * line grows in front of one reviewer. The rows of the playbook and what is in hand are handed in, as the view's
 * session hands them to the tab; the one rule of a gain (`gained`) and the two sentences of the bottleneck's kind
 * and of what a run cannot say are the pure half's, written by other seats: here they are stood in for by
 * answers of the documented shape, so that this file holds what the TAB makes of them and nothing of theirs.
 */

vi.mock('../../../../factory/bottleneck', async (original) => ({
  ...(await original<typeof import('../../../../factory/bottleneck')>()),
  gained: vi.fn(() => 'same'),
}))
vi.mock('../../../../factory/waits', async (original) => ({
  ...(await original<typeof import('../../../../factory/waits')>()),
  sayKind: vi.fn(() => ''),
  cannotSay: vi.fn(() => []),
}))

const AT = { node: 'reviewer' }
const TWO_AT_ONCE: ScenarioChange = { target: AT, set: { workers: 2 } }
const ALL_HOURS: ScenarioChange = { target: AT, set: { hours: 'always' } }

function play(id: string, of: Play['of'], name: string): Play {
  return { id, of, name, offer: () => ({ not: '' }) }
}

function offer(over: Partial<Offer> = {}): Offer {
  return { why: 'Why, in this run’s numbers.', watch: 'What to watch beside it.', usual: false, at: AT, makes: 'whatIf', button: 'Try: one more at once', changes: [TWO_AT_ONCE], ...over }
}

const PROVE = play('prove', 1, 'Prove it')
const ALL = play('allHours', 2, 'Open when work is waiting')
const LESS = play('sendLess', 2, 'Send it only what needs it')
const LET_GO = play('letGo', 2, 'Free its place while it waits')
const START = play('startLess', 3, 'Start no more than it finishes')
const MORE = play('oneMore', 4, 'One more at once')
const GUARD = play('guard', 5, 'Guard the gain')

type Row = PlaysRow
const fits = (p: Play, over: Partial<Offer> = {}, tried: Tried | null = null): Row => ({ play: p, offer: offer(over), not: null, tried })
const misfit = (p: Play, not: string, tried: Tried | null = null): Row => ({ play: p, offer: null, not, tried })

function triedRow(over: Partial<Tried>): Tried {
  return { whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false, ...over }
}

/** Nothing in hand but "1 Find it", nothing put aside, nothing folded by hand. */
const NOTHING_SAID: TabState = { of: 1, hand: null, aside: [], folds: {} }
const inHand = (of: TabState['of'], hand: string | null, over: Partial<TabState> = {}): TabState => ({ ...NOTHING_SAID, of, hand, ...over })

/**
 * What the tab is asked with: the engine's record of a line in front of one reviewer, Simulate's verdict of it,
 * its findings, a bottleneck named at the reviewer (written out by hand: the rule is another seat's), and what a
 * test adds.
 */
function context(over: Partial<PlayContext> = {}): PlayContext {
  const fixture = lineAtReviewer()
  const { run, graph, reader } = fixture
  return { ...fixture, whatIf: null, verdict: verdict(run, graph, reader), constraint: AT_REVIEWER, findings: findingsOf(run, graph, reader), tried: [], kept: [], adopted: null, ...over }
}

function withDone(totals: RunTotals, done: number): RunTotals {
  return { ...totals, done }
}

beforeEach(() => {
  // The one rule of a gain as T5.4 words it, where a bottleneck limits what gets done: by Done.
  vi.mocked(gained).mockReset().mockImplementation((now, was) => (now.done > was.done ? 'more' : now.done < was.done ? 'less' : 'same'))
  vi.mocked(sayKind).mockReset().mockReturnValue('')
  vi.mocked(cannotSay).mockReset().mockReturnValue([])
})

describe('the five, and the words of the tab', () => {
  it('are named and asked as T5.1 has them, word for word, in order: the pure half’s one table, which the tab reads', () => {
    expect(FIVE.map((of) => `${of} ${THE_FIVE[of].name}: ${THE_FIVE[of].asks}`)).toEqual([
      '1 Find it: What holds the factory back?',
      '2 Get the most out of it: What does it do that it need not?',
      '3 Make everything else keep its pace: What does the rest do that only makes the line longer?',
      '4 Add to it: What would more of it get done?',
      '5 Look again: Has it moved? Where is it now?',
    ])
    expect(PLAYBOOK_TITLE).toBe('The playbook: the theory of constraints')
    expect(COSTS_MONEY).toBe('costs money')
  })

  it('never say "play", "step" or the theory’s words for a thing a person reads', () => {
    const words = [PLAYBOOK_TITLE, COSTS_MONEY, NOT_A_PLAN, ...FIVE.flatMap((of) => [THE_FIVE[of].name, THE_FIVE[of].asks])].join(' ')
    expect(words).not.toMatch(/\bplay\b|\bstep\b|throughput|utilisation|\bidle\b|\bstation\b|\bqueue\b/i)
    // "constraints" stands in the theory's name alone.
    expect(words.match(/constraint/gi)).toEqual(['constraint'])
  })
})

describe('the playbook of the tab', () => {
  it('lists what fits under its heading, in the playbook’s order, with its why and its button', () => {
    const rows = [fits(PROVE, { button: 'Prove it' }), fits(ALL, { button: 'Try: works all hours', why: 'Its hours first: 72% of the waiting for Reviewer fell outside them.' }), fits(LESS), fits(START), fits(MORE), fits(GUARD, { makes: 'expectation', button: 'Expect it' })]
    const tab = tabOf(context(), rows, inHand(2, 'allHours'))

    expect(tab.headings.map((heading) => [heading.of, heading.name, heading.rows.map((row) => row.play)])).toEqual([
      [1, 'Find it', ['prove']],
      [2, 'Get the most out of it', ['allHours', 'sendLess']],
      [3, 'Make everything else keep its pace', ['startLess']],
      [4, 'Add to it', ['oneMore']],
      [5, 'Look again', ['guard']],
    ])
    expect(tab.headings[4].rows[0]).toMatchObject({ makes: 'expectation', button: 'Expect it', short: 'Expect it' })
    const row = tab.headings[1].rows[0]
    expect(row).toMatchObject({ name: 'Open when work is waiting', why: 'Its hours first: 72% of the waiting for Reviewer fell outside them.', button: 'Try: works all hours', short: 'Try', makes: 'whatIf', result: null, watch: null, whatIf: null, staged: false, agent: false })
    expect(tab.nothing).toBeNull()
  })

  it('has one cursor, the session’s: the row in hand is lit, and its heading is the open one', () => {
    const rows = [fits(PROVE), fits(ALL), fits(LESS), fits(START), fits(MORE)]
    const tab = tabOf(context(), rows, inHand(2, 'allHours'))
    expect(tab.hand).toBe('allHours')
    expect(tab.of).toBe(2)
    expect(tab.headings.flatMap((heading) => heading.rows).filter((row) => row.hand).map((row) => row.play)).toEqual(['allHours'])
    expect(tab.headings.map((heading) => heading.open)).toEqual([false, true, false, false, false])
    expect(rowInHand(tab)?.play).toBe('allHours')

    // The cursor on a row under 3: that heading is the open one.
    const moved = tabOf(context(), rows, inHand(3, 'startLess'))
    expect(moved.headings.flatMap((heading) => heading.rows).filter((row) => row.hand).map((row) => row.play)).toEqual(['startLess'])
    expect(moved.headings.map((heading) => heading.open)).toEqual([false, false, true, false, false])

    // Nothing in hand but one of the five: no row is lit, the heading is open all the same.
    const none = tabOf(context(), rows, inHand(5, null))
    expect(none.hand).toBeNull()
    expect(rowInHand(none)).toBeNull()
    expect(none.headings.map((heading) => heading.open)).toEqual([false, false, false, false, true])
    // A thing in hand that has no row (it does not fit and was never tried) lights nothing.
    expect(tabOf(context(), [misfit(LET_GO, 'No.'), fits(ALL)], inHand(2, 'letGo')).hand).toBeNull()
    // What the person folded or unfolded by hand stays so.
    expect(tabOf(context(), rows, inHand(2, 'allHours', { folds: { 2: false, 5: true } })).headings.map((heading) => heading.open)).toEqual([false, false, false, false, true])
  })

  it('says after a heading how many are left to try, and "costs money" after 4, which stays folded until 2 and 3 are dealt with', () => {
    const rows = [fits(ALL), fits(LESS), fits(START), fits(MORE)]
    const tab = tabOf(context(), rows, inHand(2, 'allHours'))
    expect(tab.headings.map((heading) => heading.note)).toEqual([null, '2 to try', '1 to try', 'costs money', null])
    // 4 does not open by itself while 2 and 3 have something left: not as one of the five in hand with no row of it in hand.
    expect(tab.headings[3].open).toBe(false)
    expect(tabOf(context(), rows, inHand(4, null)).headings[3].open).toBe(false)
    // None is locked: the person's own press opens it.
    expect(tabOf(context(), rows, inHand(2, 'allHours', { folds: { 4: true } })).headings[3].open).toBe(true)
    expect(tabOf(context(), rows, inHand(4, null, { folds: { 4: true } })).headings[3].open).toBe(true)

    // Everything under 2 and 3 tried or put aside: 4 opens when it is the one in hand.
    const totals = context().run.totals
    const base = triedRow({ totals })
    const tried = triedRow({ whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', totals: withDone(totals, totals.done + 20) })
    const dealt = tabOf(context({ tried: [base, tried] }), [fits(ALL, {}, tried), fits(LESS), fits(START), fits(MORE)], inHand(4, 'oneMore', { aside: ['sendLess', 'startLess'] }))
    expect(dealt.headings[3].open).toBe(true)
    expect(dealt.headings[1]).toMatchObject({ settled: true, answer: '1 tried · 1 not now', note: null })
    expect(dealt.headings[2]).toMatchObject({ settled: true, answer: '1 not now' })
  })

  it('opens "4 Add to it" for the row in hand under it, though 2 and 3 have something left: the cursor is a lit row, and none of the five is locked (T3.4, T3.3 part 6)', () => {
    // Shift+9 five times on the worked example: the cursor is on "One more at once", and nothing under 2 or 3 was tried.
    const rows = [fits(PROVE), fits(ALL), fits(LESS), fits(START), fits(MORE)]
    const tab = tabOf(context(), rows, inHand(4, 'oneMore'))
    expect(tab.hand).toBe('oneMore')
    expect(tab.headings.map((heading) => heading.open)).toEqual([false, false, false, true, false])
    expect(tab.headings[3].rows.filter((row) => row.hand).map((row) => row.play)).toEqual(['oneMore'])
    expect(rowInHand(tab)?.play).toBe('oneMore')
    // Open, it still says what it costs (T3.4, T5.1): its note alone stays beside an open heading.
    expect(tab.headings[3]).toMatchObject({ note: 'costs money', noteStays: true })
    expect(tab.headings.filter((heading) => heading.of !== 4).map((heading) => heading.noteStays)).toEqual([false, false, false, false])
    // What the person folded by hand stays folded.
    expect(tabOf(context(), rows, inHand(4, 'oneMore', { folds: { 4: false } })).headings[3].open).toBe(false)
    // The cursor elsewhere: 4 is folded again, and still says what it costs.
    const back = tabOf(context(), rows, inHand(3, 'startLess'))
    expect(back.headings[3]).toMatchObject({ open: false, note: 'costs money' })
  })

  it('shows what a tried row did in place of its button, what to watch under it, and the radio of what is on the stage', () => {
    const ctx = context()
    const base = triedRow({ totals: ctx.run.totals })
    const whatIf: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [ALL_HOURS] }
    const tried = triedRow({ whatIf: 'w1', name: whatIf.name, play: 'allHours', totals: withDone(ctx.run.totals, ctx.run.totals.done + 20) })
    const rows = [fits(ALL, { watch: 'People’s time and what it costs.' }, tried), fits(LESS)]
    const scenario = { ...ctx.scenario, whatIfs: [whatIf] }

    const off = tabOf({ ...ctx, scenario, tried: [base, tried] }, rows, inHand(2, 'sendLess')).headings[1].rows[0]
    expect(off.button).toBeNull()
    expect(off.result).toEqual({ say: `${ctx.run.totals.done + 20} done, was ${ctx.run.totals.done}`, gain: 'more', went: 'up' })
    expect(off.watch).toBe('People’s time and what it costs.')
    expect(off).toMatchObject({ whatIf: 'w1', staged: false, called: null })
    // An example's own what-if that stands in the thing's place is said by its own name beside the thing's, and
    // on the button: a press puts that what-if on the stage, six at once and not the two the thing would set.
    const six: WhatIf = { id: 'w6', name: 'Six reviewers', play: 'oneMore', changes: [{ target: AT, set: { workers: 6 } }] }
    const named = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [six] } }, [fits(MORE)], inHand(4, 'oneMore', { folds: { 4: true } })).headings[3].rows[0]
    expect(named).toMatchObject({ play: 'oneMore', whatIf: 'w6', called: 'Six reviewers', button: 'Try: Six reviewers', short: 'Try' })
    expect(named.number).toMatchObject({ label: 'At once', value: 6 })

    const staged = tabOf({ ...ctx, scenario, whatIf, tried: [base, tried] }, rows, inHand(2, 'sendLess')).headings[1].rows
    expect(staged[0].staged).toBe(true)
    // The row that was not tried keeps its button and has no radio to show.
    expect(staged[1]).toMatchObject({ button: 'Try: one more at once', result: null, whatIf: null, staged: false })
  })

  it('keeps a row that was tried though its change is in force now, and lists what does not fit with its reason', () => {
    const ctx = context()
    const whatIf: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [ALL_HOURS] }
    const tried = triedRow({ whatIf: 'w1', name: whatIf.name, play: 'allHours', totals: withDone(ctx.run.totals, 30) })
    const rows = [misfit(ALL, ALREADY_IN_WHAT_IF, tried), fits(LESS), misfit(LET_GO, 'Nothing here asks a person and keeps its place.')]
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [tried] }, rows, inHand(2, 'allHours'))
    expect(tab.headings[1].rows.map((row) => [row.play, row.staged, row.hand, row.result?.say])).toEqual([
      ['allHours', true, true, '30 done'],
      ['sendLess', false, false, undefined],
    ])
    expect(tab.headings[1].misfits).toEqual([{ play: 'letGo', name: 'Free its place while it waits', not: 'Nothing here asks a person and keeps its place.' }])
  })

  it('keeps a what-if under the thing to try that made it before the trail has its run, and while that thing does not fit', () => {
    const ctx = context()
    // As a Try leaves it: the what-if is in the file with its `play`, it is on the stage, its run is not whole yet,
    // and asked on that ground the thing says its change is in force already.
    const whatIf: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [ALL_HOURS] }
    const rows = [misfit(ALL, ALREADY_IN_WHAT_IF), fits(LESS)]
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf }, rows, inHand(2, 'sendLess'))
    expect(tab.headings[1].rows.map((row) => [row.key, row.whatIf, row.staged, row.button, row.result])).toEqual([
      ['allHours', 'w1', true, null, null],
      ['sendLess', null, false, 'Try: one more at once', null],
    ])
    expect(tab.headings[1].misfits).toEqual([])
    expect(tab.others).toEqual([])
    // Once the trail has its run the row says what it did, though `playsFor` named no row for it.
    const totals = ctx.run.totals
    const tried = [triedRow({ totals }), triedRow({ whatIf: 'w1', name: whatIf.name, play: 'allHours', totals: withDone(totals, totals.done + 7) })]
    const ran = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried }, rows, inHand(2, 'sendLess'))
    expect(ran.headings[1].rows[0].result).toEqual({ say: `${totals.done + 7} done, was ${totals.done}`, gain: 'more', went: 'up' })
  })

  it('says of a tried row, while its own what-if is in force, why it was tried and what to watch: what it last offered', () => {
    const ctx = context()
    const whatIf: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [TWO_AT_ONCE] }
    const totals = ctx.run.totals
    const tried = triedRow({ whatIf: 'w2', name: whatIf.name, play: 'startLess', totals: withDone(totals, totals.done - 11) })
    const staged = { ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [triedRow({ totals }), tried] }
    // Offered, before the Try: this is what the tab remembers of it.
    const offered = [fits(START, { why: 'Coding agents sends Reviewer 4.6 an hour; 1.2 an hour leave.', watch: 'If less gets done, the cut went too far.' })]
    const seen = seenWith({}, offered)
    expect(seen).toEqual({ startLess: { why: 'Coding agents sends Reviewer 4.6 an hour; 1.2 an hour leave.', watch: 'If less gets done, the cut went too far.' } })
    // On the stage the playbook no longer offers it; the row keeps its why and says what to watch under the result.
    const now = [misfit(START, ALREADY_IN_WHAT_IF, tried)]
    expect(seenWith(seen, now)).toBe(seen)
    const row = tabOf(staged, now, inHand(3, 'startLess', { seen })).headings[2].rows[0]
    expect(row).toMatchObject({ why: 'Coding agents sends Reviewer 4.6 an hour; 1.2 an hour leave.', watch: 'If less gets done, the cut went too far.', button: null, staged: true })
    expect(row.result).toEqual({ say: `${totals.done - 11} done, was ${totals.done}`, gain: 'less', went: 'down' })
    // With nothing seen of it (the page opened with the what-if on the stage) the row says the playbook's reason, and no watch.
    expect(tabOf(staged, now, inHand(3, 'startLess')).headings[2].rows[0]).toMatchObject({ why: ALREADY_IN_WHAT_IF, watch: null })
    // What a thing offers anew takes the place of what was seen.
    const anew = seenWith(seen, [fits(START, { why: 'Another why.', watch: 'Another watch.' })])
    expect(anew).not.toBe(seen)
    expect(anew.startLess).toEqual({ why: 'Another why.', watch: 'Another watch.' })
  })

  it('keeps for a tried row, while its own what-if is on the stage, the why and the watch it was tried with, though it is offered anew on that run', () => {
    const ctx = context()
    const whatIf: WhatIf = { id: 'w3', name: 'One visit for many', play: 'oneForMany', changes: [TWO_AT_ONCE] }
    const MANY = play('oneForMany', 2, 'One visit for many')
    const totals = ctx.run.totals
    const tried = triedRow({ whatIf: 'w3', name: whatIf.name, play: 'oneForMany', totals: withDone(totals, totals.done - 5) })
    // Offered with "No what-if" on the stage: what the tab remembers.
    const seen = seenWith({}, [fits(MANY, { why: 'One visit of Reviewer for twenty.', watch: 'Each piece waits for the batch.' })], null)
    // Its what-if is on the stage; the bottleneck moved, and on that run the thing fits another shape.
    const onStage = [fits(MANY, { why: 'One visit of Email agent for twenty.', watch: 'Another watch.' }, tried)]
    const staged = { ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [triedRow({ totals }), tried] }
    // What it says on that run is not taken for what it was tried with.
    expect(seenWith(seen, onStage, 'w3')).toBe(seen)
    const row = tabOf(staged, onStage, inHand(2, 'oneForMany', { seen })).headings[1].rows[0]
    expect(row).toMatchObject({ why: 'One visit of Reviewer for twenty.', watch: 'Each piece waits for the batch.', staged: true })
    // With "No what-if" back on the stage the row says what the thing offers there, and that is remembered.
    const back = tabOf({ ...staged, whatIf: null }, onStage, inHand(2, 'oneForMany', { seen })).headings[1].rows[0]
    expect(back).toMatchObject({ why: 'One visit of Email agent for twenty.', staged: false })
    expect(seenWith(seen, onStage, null).oneForMany).toEqual({ why: 'One visit of Email agent for twenty.', watch: 'Another watch.' })
  })

  it('judges what a tried row did on the ground it is compared with: a run that kept up there is judged by its lead time, though the run on the stage falls behind', () => {
    const ctx = context()
    const PUSH = play('push', 1, PUSH_NAME)
    const whatIf: WhatIf = { id: 'w4', name: 'Twice the tickets', play: 'push', changes: [TWO_AT_ONCE] }
    const was: RunTotals = { ...ctx.run.totals, done: 83, leadTime: { typical: 2.1 * 3600, slow: 3 * 3600 } }
    const now: RunTotals = { ...was, done: 128, leadTime: { typical: 86_400, slow: 2 * 86_400 } }
    // "No what-if" kept up: nothing limited what got done there. The run on the stage falls behind (`ctx.constraint` limits Done).
    const ground = triedRow({ totals: was, constraint: { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' } })
    const tried = triedRow({ whatIf: 'w4', name: whatIf.name, play: 'push', totals: now, constraint: AT_REVIEWER })
    vi.mocked(gained).mockImplementation((a, b, limits) => (limits === 'leadTime' ? ((a.leadTime?.typical ?? 0) > (b.leadTime?.typical ?? 0) ? 'less' : 'more') : a.done > b.done ? 'more' : 'less'))
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [ground, tried] }, [misfit(PUSH, ALREADY_IN_WHAT_IF, tried)], inHand(5, null))
    // A lead time that rose is worse, and its triangle points up: the way the number went, as on the card.
    expect(tab.headings[0].rows[0].result).toEqual({ say: 'Lead time 1 day, was 2.1 h', gain: 'less', went: 'up' })
    // The one rule is handed the tried run's own bottleneck with its numbers.
    expect(vi.mocked(gained)).toHaveBeenLastCalledWith(now, was, 'leadTime', AT_REVIEWER)
    // Where the ground's bottleneck was not read yet, the run on the stage says which way to judge.
    const unread = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [{ ...ground, constraint: null }, tried] }, [misfit(PUSH, ALREADY_IN_WHAT_IF, tried)], inHand(5, null))
    expect(unread.headings[0].rows[0].result).toEqual({ say: '128 done, was 83', gain: 'more', went: 'up' })
  })

  it('keeps the heading open whose row’s what-if is on the stage, though the rule has moved on to another', () => {
    const ctx = context()
    // Check 9 of T12: "Start no more than it finishes" was tried; the rule then names a thing under 2 again.
    const whatIf: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [TWO_AT_ONCE] }
    const totals = ctx.run.totals
    const tried = triedRow({ whatIf: 'w2', name: whatIf.name, play: 'startLess', totals: withDone(totals, totals.done - 11) })
    const rows = [fits(ALL), fits(START, { watch: 'If less gets done, the cut went too far.' }, tried), fits(MORE)]
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf, tried: [triedRow({ totals }), tried] }, rows, inHand(2, 'allHours'))
    expect(tab.headings.map((heading) => heading.open)).toEqual([false, true, true, false, false])
    expect(tab.headings[2].rows[0]).toMatchObject({ staged: true, result: { say: `${totals.done - 11} done, was ${totals.done}`, gain: 'less' }, watch: 'If less gets done, the cut went too far.' })
    // Off the stage again, only the one in hand is open.
    const off = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, tried: [triedRow({ totals }), tried] }, rows, inHand(2, 'allHours'))
    expect(off.headings.map((heading) => heading.open)).toEqual([false, true, false, false, false])
  })

  it('says a triangle for worse where less gets done, and none where the line only moved', () => {
    const was = context().run.totals
    expect(resultOf(withDone(was, was.done - 3), was, 'done')).toEqual({ say: `${was.done - 3} done, was ${was.done}`, gain: 'less', went: 'down' })
    expect(resultOf(was, was, 'done')).toEqual({ say: `${was.done} done, was ${was.done}`, gain: 'same', went: null })
    expect(resultOf(was, null, 'done')).toEqual({ say: `${was.done} done`, gain: null, went: null })
  })

  it('judges a run that keeps up by its lead time, in the words the product has for it', () => {
    const was: RunTotals = { ...context().run.totals, leadTime: { typical: 2.2 * 86_400, slow: 3 * 86_400 } }
    const now: RunTotals = { ...was, leadTime: { typical: 1.2 * 86_400, slow: 2 * 86_400 } }
    vi.mocked(gained).mockReturnValue('more')
    // A lead time that fell is better, and its triangle points down: the way the number went (10.3: "2.9 days slow was 3.2 d ▼").
    expect(resultOf(now, was, 'leadTime')).toEqual({ say: 'Lead time 1.2 days, was 2.2 days', gain: 'more', went: 'down' })
    expect(vi.mocked(gained)).toHaveBeenCalledWith(now, was, 'leadTime', undefined)
    expect(resultOf({ ...now, leadTime: null }, null, 'leadTime')).toEqual({ say: 'Nothing was done', gain: null, went: null })
  })

  it('puts the mark for worse beside what got worse: where the run keeps up and a smaller share is done while the lead time fell, beside Done (T3.5, T5.4)', async () => {
    // The one rule itself, as its seat wrote it: what is held here is where the mark stands for each of its answers.
    const real = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(gained).mockImplementation(real.gained)
    // "A ticket becomes a merged pull request", the trial "Coding agent 2 at once": one piece fewer done, and faster.
    const was: RunTotals = { ...context().run.totals, started: 90, done: 83, failed: 0, open: 7, leadTime: { typical: 2.1 * 3600, slow: 19 * 3600 } }
    const now: RunTotals = { ...was, done: 82, open: 8, leadTime: { typical: 1.4 * 3600, slow: 13 * 3600 } }
    expect(markOf(now, was, 'leadTime')).toEqual({ gain: 'less', on: 'done', went: 'down' })
    expect(resultOf(now, was, 'leadTime')).toEqual({ say: '82 of 90 done, was 83', gain: 'less', went: 'down' })
    // More entered and a smaller share of it was done: the count rose, and the mark for worse points the way the share went.
    const pushed: RunTotals = { ...was, started: 180, done: 128, open: 52, leadTime: { typical: 2 * 3600, slow: 19 * 3600 } }
    expect(markOf(pushed, was, 'leadTime')).toEqual({ gain: 'less', on: 'done', went: 'down' })
    expect(resultOf(pushed, was, 'leadTime')).toEqual({ say: '128 of 180 done, was 83 of 90', gain: 'less', went: 'down' })
    // A lead time that rose is what got worse: the mark stays beside it, pointing up.
    const slower: RunTotals = { ...pushed, leadTime: { typical: 86_400, slow: 2 * 86_400 } }
    expect(markOf(slower, was, 'leadTime')).toEqual({ gain: 'less', on: 'leadTime', went: 'up' })
    expect(resultOf(slower, was, 'leadTime')).toEqual({ say: 'Lead time 1 day, was 2.1 h', gain: 'less', went: 'up' })
    // As much of the work done, and sooner: better, beside the lead time, pointing down.
    const faster: RunTotals = { ...was, leadTime: { typical: 1.3 * 3600, slow: 9 * 3600 } }
    expect(markOf(faster, was, 'leadTime')).toEqual({ gain: 'more', on: 'leadTime', went: 'down' })
    expect(resultOf(faster, was, 'leadTime')).toEqual({ say: 'Lead time 1.3 h, was 2.1 h', gain: 'more', went: 'down' })
    // Where a bottleneck limits what gets done the mark is Done's, whatever the lead time did.
    expect(markOf({ ...now, done: 97 }, was, 'done')).toEqual({ gain: 'more', on: 'done', went: 'up' })
    expect(markOf(now, was, 'done')).toMatchObject({ on: 'done', went: 'down' })

    // The tried run's own bottleneck is handed to the rule: a run that falls behind where the
    // ground kept up is worse though it finishes a larger share, sooner. Its line says so: the mark stands beside
    // what is still open, which rose, and beside neither number that got better.
    const behind: RunTotals = { ...was, started: 180, done: 170, failed: 0, open: 10, leadTime: { typical: 1.9 * 3600, slow: 9 * 3600 } }
    const fallsBehind = { limits: 'done' as const, kind: 'tooFew' as const }
    expect(markOf(behind, was, 'leadTime')).toEqual({ gain: 'more', on: 'leadTime', went: 'down' })
    expect(markOf(behind, was, 'leadTime', fallsBehind)).toEqual({ gain: 'less', on: 'open', went: 'up' })
    expect(resultOf(behind, was, 'leadTime', fallsBehind)).toEqual({ say: 'Still open 10, was 7', gain: 'less', went: 'up' })
    // And a run that stopped moving has not gained on a ground that fell behind, however much it finished: no triangle.
    expect(resultOf({ ...was, done: 97 }, was, 'done', { limits: 'done', kind: 'never' })).toEqual({ say: '97 done, was 83', gain: 'same', went: 'up' })
  })

  it('hands the one rule the tried run’s own bottleneck, for a thing’s row, an agent’s row and "Other what-ifs" alike', () => {
    const ctx = context()
    const totals = ctx.run.totals
    const moved = { ...AT_REVIEWER, at: 'tickets' }
    const own: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [ALL_HOURS] }
    const other: WhatIf = { id: 'w7', name: 'A slower model', changes: [TWO_AT_ONCE] }
    const tried = triedRow({ whatIf: 'w1', name: own.name, play: 'allHours', totals: withDone(totals, totals.done + 20), constraint: moved })
    const slower = triedRow({ whatIf: 'w7', name: other.name, totals: withDone(totals, totals.done - 5), constraint: AT_REVIEWER })
    const base = triedRow({ totals, constraint: AT_REVIEWER })
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [own, other] }, tried: [base, tried, slower] }, [fits(ALL, {}, tried)], inHand(2, 'allHours'))
    expect(tab.headings[1].rows[0].result?.gain).toBe('more')
    expect(tab.others[0].result?.gain).toBe('less')
    expect(vi.mocked(gained).mock.calls.map((call) => call[3])).toEqual([moved, AT_REVIEWER])
  })

  it('sets no figure and no triangle beside a run that ended too big, the tried one or the ground: the row says why', () => {
    const ctx = context()
    const totals = ctx.run.totals
    const other: WhatIf = { id: 'w7', name: 'A slower model', changes: [TWO_AT_ONCE] }
    const scenario = { ...ctx.scenario, whatIfs: [other] }
    const whole = triedRow({ whatIf: 'w7', name: other.name, totals: withDone(totals, totals.done - 5), constraint: AT_REVIEWER })
    const base = triedRow({ totals, constraint: AT_REVIEWER })
    const stopped = 'stopped at its limit of 125,000 pieces of work and calls under way at once.'
    const cut = tabOf({ ...ctx, scenario, tried: [base, { ...whole, outgrew: 'alive' }] }, [], inHand(2, null))
    expect(cut.others[0].result).toEqual({ say: `This run ${stopped}`, gain: null, went: null })
    const onCutGround = tabOf({ ...ctx, scenario, tried: [{ ...base, outgrew: 'alive' }, whole] }, [], inHand(2, null))
    expect(onCutGround.others[0].result).toEqual({ say: `The run it would be set beside ${stopped}`, gain: null, went: null })
  })

  it('says on a row’s button what a press puts on the stage: an example’s own what-if by its name where it holds another change than the thing offers (T5.2, T5.4)', () => {
    const ctx = context()
    const three: ScenarioChange = { target: AT, set: { workers: 3 } }
    // "Review becomes the bottleneck": "Six reviewers" stands in the place of "One more at once", which would set three.
    const six: WhatIf = { id: 'w6', name: 'Six reviewers', play: 'oneMore', changes: [{ target: AT, set: { workers: 6 } }] }
    const row = (whatIfs: WhatIf[]) => tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs } }, [fits(MORE, { changes: [three] })], inHand(4, 'oneMore')).headings[3].rows[0]
    expect(row([six])).toMatchObject({ called: 'Six reviewers', button: 'Try: Six reviewers', short: 'Try', makes: 'whatIf' })
    // One that holds exactly what the thing offers is used as it is, and the button keeps the offer's words
    // (the example's "Two agents at once" under "Start no more than it finishes": "Try: 2 at once at Coding agents").
    expect(row([{ ...six, name: 'Three reviewers', changes: [{ set: { workers: 3 }, target: { node: 'reviewer' } }] }])).toMatchObject({ called: 'Three reviewers', button: 'Try: one more at once' })
    // None in the file: a press makes the thing's own what-if, and the button says the change.
    expect(row([])).toMatchObject({ called: null, whatIf: null, button: 'Try: one more at once' })
    // A fix, an expectation and an idea keep their words whatever the file holds; a what-if with no name is said by the thing's.
    expect(tryButton(MORE, offer({ makes: 'expectation', button: 'Expect it' }), six)).toBe('Expect it')
    expect(tryButton(MORE, offer({ makes: 'idea', button: PUT_IN_THE_CHAT, changes: undefined }), six)).toBe(PUT_IN_THE_CHAT)
    expect(tryButton(MORE, offer({ changes: [three] }), { ...six, name: '  ' })).toBe('Try: One more at once')
    expect(tryButton(MORE, offer({ changes: [three] }), null)).toBe('Try: one more at once')
  })

  it('opens the heading of a row that gained while "5 Look again" is in hand and "No what-if" is on the stage: after "Prove it" the result is in the tab with no press (T12, check 10)', () => {
    const ctx = context()
    const totals = ctx.run.totals
    const whatIf: WhatIf = { id: 'w1', name: 'Open when work is waiting', play: 'allHours', changes: [ALL_HOURS] }
    const two: WhatIf = { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [TWO_AT_ONCE] }
    const won = triedRow({ whatIf: 'w1', name: whatIf.name, play: 'allHours', totals: withDone(totals, totals.done + 200) })
    const lost = triedRow({ whatIf: 'w2', name: two.name, play: 'startLess', totals: withDone(totals, totals.done - 11) })
    const scenario = { ...ctx.scenario, whatIfs: [whatIf, two] }
    const tried = [triedRow({ totals }), won, lost]
    const rows = [fits(PROVE), fits(ALL, {}, won), fits(LESS), fits(START, {}, lost), fits(MORE)]
    // "No what-if" is on the stage and nothing is in hand under 2 to 4: 5 is the one in hand.
    const tab = tabOf({ ...ctx, scenario, tried }, rows, inHand(5, null))
    // 2 holds the row that gained; 3 holds one that got less done, and stays folded.
    expect(tab.headings.map((heading) => heading.open)).toEqual([false, true, false, false, true])
    expect(tab.headings[1].rows[0]).toMatchObject({ play: 'allHours', staged: false, whatIf: 'w1', result: { gain: 'more' }, watch: 'What to watch beside it.' })
    // While another of the five is in hand a row that gained opens nothing by itself.
    expect(tabOf({ ...ctx, scenario, tried }, rows, inHand(3, 'startLess')).headings.map((heading) => heading.open)).toEqual([false, false, true, false, false])
    // With a what-if on the stage the rule is the one before: the heading of the row on the stage, and the one in hand.
    expect(tabOf({ ...ctx, scenario, whatIf: two, tried }, rows, inHand(5, null)).headings.map((heading) => heading.open)).toEqual([false, false, true, false, true])
    // What the person folded by hand stays folded.
    expect(tabOf({ ...ctx, scenario, tried }, rows, inHand(5, null, { folds: { 2: false } })).headings[1].open).toBe(false)
  })

  it('puts a what-if the agent made under its thing to try, marked "agent", with its `about` as the why', () => {
    const ctx = context()
    const agents: WhatIf = { id: 'a1', name: 'Reviewers at night', about: 'An on-call reviewer covers the closed hours.', play: 'allHours', by: 'agent', changes: [ALL_HOURS] }
    const own: WhatIf = { id: 'p1', name: 'Six reviewers', changes: [{ target: AT, set: { workers: 6 } }] }
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [own, agents] } }, [fits(ALL), fits(LESS)], inHand(2, 'allHours'))
    expect(tab.headings[1].rows.map((row) => [row.key, row.name, row.agent, row.why])).toEqual([
      ['allHours', 'Open when work is waiting', false, 'Why, in this run’s numbers.'],
      ['a1', 'Reviewers at night', true, 'An on-call reviewer covers the closed hours.'],
      ['sendLess', 'Send it only what needs it', false, 'Why, in this run’s numbers.'],
    ])
    // The tab holds every what-if of the scenario once: the rest stand under "Other what-ifs".
    expect(tab.others.map((row) => [row.whatIf, row.name, row.lines])).toEqual([['p1', 'Six reviewers', ['Reviewer: 6 at once (drawn: 1)']]])
    const everywhere = [...tab.headings.flatMap((heading) => heading.rows.map((row) => row.whatIf)), ...tab.others.map((row) => row.whatIf)].filter((id) => id !== null)
    expect(everywhere.sort()).toEqual(['a1', 'p1'])
  })

  it('says of an empty what-if that nothing is in it yet, in the words of the one writer of a what-if’s lines', () => {
    const ctx = context()
    const empty: WhatIf = { id: 'e1', name: 'New what-if', changes: [] }
    const own: WhatIf = { id: 'p1', name: 'Six reviewers', changes: [{ target: AT, set: { workers: 6 } }] }
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [own, empty] }, whatIf: empty }, [fits(ALL)], inHand(2, 'allHours'))
    expect(tab.others.map((row) => [row.whatIf, row.empty, row.staged, row.lines])).toEqual([
      ['p1', false, false, ['Reviewer: 6 at once (drawn: 1)']],
      ['e1', true, true, ['Nothing in it yet.']],
    ])
  })

  it('says on an idea’s button what a press does now, as the session hands it in: a thing that makes a what-if keeps its own words', () => {
    const COVER = play('coverHours', 2, 'Cover the closed hours')
    const rows = [fits(COVER, { makes: 'idea', button: PUT_IN_THE_CHAT, changes: undefined, ask: 'Draw an on-call reviewer, and try it' }), fits(LESS, { button: 'Try: one in ten' })]
    const buttons = (state: TabState) => tabOf(context(), rows, state).headings[1].rows.map((row) => [row.play, row.makes, row.button, row.short, row.ask])
    // Nothing handed in: what the offer says.
    expect(buttons(inHand(2, 'coverHours'))).toEqual([
      ['coverHours', 'idea', PUT_IN_THE_CHAT, PUT_IN_THE_CHAT, 'Draw an on-call reviewer, and try it'],
      ['sendLess', 'whatIf', 'Try: one in ten', 'Try', null],
    ])
    // With nobody signed in (T5.2).
    expect(buttons(inHand(2, 'coverHours', { ask: 'Copy the question' }))).toEqual([
      ['coverHours', 'idea', 'Copy the question', 'Copy the question', 'Draw an on-call reviewer, and try it'],
      ['sendLess', 'whatIf', 'Try: one in ten', 'Try', null],
    ])
  })

  it('answers which words stand for "nothing fits": here, or a run that keeps up with room to spare', () => {
    const rows = [misfit(ALL, 'Reviewer works all hours already.')]
    expect(tabOf(context(), rows, NOTHING_SAID).nothing).toBe('here')
    expect(tabOf(context({ verdict: { kind: 'keepsUp', tone: 'good', say: 'Keeps up.' } }), rows, NOTHING_SAID).nothing).toBe('keepsUp')
    expect(tabOf(context(), [], NOTHING_SAID).nothing).toBe('here')
    expect(tabOf(context(), [fits(ALL)], NOTHING_SAID).nothing).toBeNull()
  })
})

describe('"1 Find it", once it is found', () => {
  it('has its tick and the answer: the shape and the plate’s three words, from the one writer of the kind', () => {
    const ctx = context()
    vi.mocked(sayKind).mockReturnValue('Its hours first.')
    expect(kindWords(AT_REVIEWER, ctx.run, ctx.graph)).toBe('its hours')
    expect(vi.mocked(sayKind)).toHaveBeenCalledWith(AT_REVIEWER, ctx.run, ctx.graph, 'short')
    expect(foundWords(AT_REVIEWER, ctx.run, ctx.graph)).toBe('Reviewer · its hours')
    vi.mocked(sayKind).mockReturnValue('Too few at once.')
    expect(foundWords(AT_REVIEWER, ctx.run, ctx.graph)).toBe('Reviewer · too few at once')
    expect(tabOf(ctx, [], NOTHING_SAID).headings[0]).toMatchObject({ settled: true, answer: 'Reviewer · too few at once' })
    // Until the kind has its words the shape stands alone.
    vi.mocked(sayKind).mockReturnValue('')
    expect(foundWords(AT_REVIEWER, ctx.run, ctx.graph)).toBe('Reviewer')
  })

  it('says "No bottleneck" where the run keeps up, and nothing while none is named', () => {
    const ctx = context()
    expect(foundWords({ ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' }, ctx.run, ctx.graph)).toBe('No bottleneck')
    for (const none of ['lead', 'nothing', 'unknown'] as const) expect(foundWords({ ...AT_REVIEWER, none, at: null, limits: 'leadTime' }, ctx.run, ctx.graph), none).toBeNull()
    expect(tabOf(context({ constraint: { ...AT_REVIEWER, none: 'unknown', at: null, limits: 'leadTime' } }), [], NOTHING_SAID).headings[0]).toMatchObject({ settled: false, answer: null })
  })
})

describe('"On top of:", "Worth a look" and the foot', () => {
  it('lists the scenario’s own changes in `describeChange`’s words, each with its place for the ×', () => {
    const ctx = context()
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, changes: [TWO_AT_ONCE, ALL_HOURS] } }, [], NOTHING_SAID)
    expect(tab.onTopOf.map((line) => line.index)).toEqual([0, 1])
    expect(tab.onTopOf[0].say).toBe('Reviewer: 2 at once (drawn: 1)')
    expect(tabOf(ctx, [], NOTHING_SAID).onTopOf).toEqual([])
  })

  it('says of a kept "works all hours" what it is: no plan for a person (T5.6), from the change itself', () => {
    const ctx = context()
    const lineOf = (changes: ScenarioChange[], kept: PlayContext['kept'] = []): string => tabOf({ ...ctx, scenario: { ...ctx.scenario, changes }, kept }, [], NOTHING_SAID).onTopOf[0].say
    // A person works at Reviewer: the change that opens it at all hours carries the words.
    const said = lineOf([ALL_HOURS], [{ play: 'allHours', for: 'reviewer', ground: '' }])
    expect(said).toMatch(/^Reviewer: works all hours.*: what the closed hours cost, not a plan for a person$/)
    // The same line with nothing noted in the view's store: after the × and an undo the change is the scenario's
    // own again and the note is gone, and in a file opened in another browser there never was one.
    expect(lineOf([ALL_HOURS])).toBe(said)
    // Only a change that opens a person's shape at all hours carries them.
    expect(lineOf([{ target: AT, set: { hours: 'office' } }])).not.toContain(NOT_A_PLAN)
    expect(lineOf([TWO_AT_ONCE])).not.toContain(NOT_A_PLAN)
    // A source is no person's: its hours are not a person's hours.
    expect(lineOf([{ target: { node: 'tickets' }, set: { hours: 'always' } }])).not.toContain(NOT_A_PLAN)
    // A step that is taken out is worked by code at all hours: the change says so itself.
    expect(lineOf([{ target: AT, set: { by: 'code', workers: 0, takes: 0, hours: 'always' } }])).not.toContain(NOT_A_PLAN)
    // A connector has no hours.
    expect(lineOf([{ target: { edge: 'to-review' }, set: { takes: 60 } }])).not.toContain(NOT_A_PLAN)
  })

  it('carries on a finding the row of the thing to try it names, when that one fits', () => {
    const ctx = context()
    const second: RunFinding = { id: 'f1', code: 'secondLine', level: 'hint', say: 'A second line grows at Coding agents: 188 in line at the end.', at: 'reviewer', play: 'startLess' }
    const room: RunFinding = { id: 'f2', code: 'hasRoom', level: 'hint', say: 'Merge queue has room: busy 13% of the time.', play: 'spendLess' }
    const tab = tabOf({ ...ctx, findings: [...ctx.findings, second, room] }, [fits(START, { button: 'Try: 2 at once' })], NOTHING_SAID)
    expect(tab.look.slice(0, ctx.findings.length).map((row) => row.say)).toEqual(ctx.findings.map((finding) => finding.say))
    const [first, other] = tab.look.slice(-2)
    expect(first).toMatchObject({ code: 'secondLine', say: second.say, at: 'reviewer' })
    expect(first.play).toMatchObject({ play: 'startLess', button: 'Try: 2 at once' })
    // "Spend less where there is room" does not fit here: the finding stands without a button.
    expect(other.play).toBeNull()
  })

  it('hands on what the run cannot say, as its one writer says it', () => {
    vi.mocked(cannotSay).mockReturnValue(['One run. Different chances change this: run it again.'])
    const ctx = context()
    expect(tabOf(ctx, [], NOTHING_SAID).cannot).toEqual(['One run. Different chances change this: run it again.'])
    expect(vi.mocked(cannotSay)).toHaveBeenCalledWith(ctx.run, ctx.graph)
  })

  it('leaves the verdict’s own sentence out of the foot where the run is too short to tell: the card says it on the same screen (T6)', () => {
    vi.mocked(cannotSay).mockReturnValue(['One run. Different chances change this: run it again.'])
    const short = { kind: 'tooShort' as const, tone: 'plain' as const, say: 'Too short to tell', more: 'work takes about 7 h here and the run lasts 8 h. Change "Runs for" under Load.' }
    expect(tabOf(context({ verdict: short }), [], NOTHING_SAID).cannot).toEqual(['One run. Different chances change this: run it again.'])
  })

  it('says first how many shapes run on usual numbers, where any does, in the words of its one writer', () => {
    vi.mocked(cannotSay).mockReturnValue(['One run. Different chances change this: run it again.'])
    const ctx = context()
    // In the fixture every shape has a number somebody set: the sentence does not hold and is not said.
    expect(numbersNobodySet(ctx.doc, ctx.graph).unset).toBe(0)
    expect(tabOf(ctx, [], NOTHING_SAID).cannot).toEqual(['One run. Different chances change this: run it again.'])
    // The reviewer's numbers taken out of the document: that shape runs on its concept's own.
    const doc = structuredClone(ctx.doc)
    delete doc.nodes.reviewer.factory
    const numbers = numbersNobodySet(doc, ctx.graph)
    expect(numbers).toMatchObject({ taking: 2, unset: 1, say: '1 of 2 shapes runs on usual numbers.' })
    expect(tabOf({ ...ctx, doc }, [], NOTHING_SAID).cannot).toEqual(['1 of 2 shapes runs on usual numbers.', 'One run. Different chances change this: run it again.'])
  })
})

describe('what was put aside, the picker and the number', () => {
  it('keeps a row that was put aside, marked so, and counts it as dealt with', () => {
    const rows = [fits(ALL), fits(LESS), fits(START)]
    const tab = tabOf(context(), rows, inHand(2, 'allHours', { aside: ['sendLess'] }))
    expect(tab.headings[1].rows.map((row) => [row.play, row.aside])).toEqual([['allHours', false], ['sendLess', true]])
    expect(tab.headings[1].note).toBe('1 to try')
  })

  it('lists every thing to try by its heading for the picker, what does not fit with its reason', () => {
    const rows = [fits(ALL), misfit(LET_GO, 'Nothing here asks a person and keeps its place.'), fits(MORE)]
    expect(pickerRows(tabOf(context(), rows, NOTHING_SAID))).toEqual([
      { of: 2, heading: 'Get the most out of it', play: 'allHours', name: 'Open when work is waiting', not: null },
      { of: 2, heading: 'Get the most out of it', play: 'letGo', name: 'Free its place while it waits', not: 'Nothing here asks a person and keeps its place.' },
      { of: 4, heading: 'Add to it', play: 'oneMore', name: 'One more at once', not: null },
    ])
  })

  it('finds the number a thing to try sets, how many at once, and steps it by one, never under one', () => {
    const number = numberOf([ALL_HOURS, TWO_AT_ONCE])
    expect(number).toMatchObject({ label: 'At once', value: 2, field: 'workers' })
    expect(stepNumber(number!, 1)).toEqual({ target: AT, set: { workers: 3 } })
    expect(stepNumber(number!, -1)).toEqual({ target: AT, set: { workers: 1 } })
    expect(stepNumber({ ...number!, value: 1 }, -1)).toBeNull()
    expect(numberOf([ALL_HOURS])).toBeNull()
    const rows = tabOf(context(), [fits(ALL, { changes: [ALL_HOURS] }), fits(MORE)], NOTHING_SAID).headings.flatMap((heading) => heading.rows)
    expect(rows.map((row) => [row.play, row.number?.value ?? null])).toEqual([['allHours', null], ['oneMore', 2]])
  })

  it('finds no number in a change that takes the limit away: a step that is taken out sets none (T5.4)', () => {
    // "Skip it" as the ready-made change writes it: `workers: 0` is "no limit", not a number of how many at once.
    const skip: ScenarioChange = { target: AT, set: { by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', cost: 0 } }
    expect(numberOf([skip])).toBeNull()
    expect(numberOf([skip, TWO_AT_ONCE])).toMatchObject({ value: 2, change: TWO_AT_ONCE })
    const TAKE_OUT = play('takeOut', 4, 'Take the step out')
    const whatIf: WhatIf = { id: 'w1', name: 'No human review', play: 'takeOut', changes: [skip] }
    const ctx = context()
    const tab = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs: [whatIf] }, whatIf }, [misfit(TAKE_OUT, ALREADY_IN_WHAT_IF)], NOTHING_SAID)
    // Its row shows no "At once 0", so nothing there takes the keyboard and no arrow rewrites the what-if.
    expect(tab.headings[3].rows[0]).toMatchObject({ play: 'takeOut', whatIf: 'w1', staged: true, number: null })
  })

  it('says which what-if of the file is a thing to try’s own, and which row of the tab a what-if stands in', () => {
    const mine: WhatIf = { id: 'w1', name: 'Six reviewers', play: 'oneMore', changes: [TWO_AT_ONCE] }
    const agents: WhatIf = { id: 'w2', name: 'Eight reviewers', play: 'oneMore', by: 'agent', changes: [TWO_AT_ONCE] }
    const other: WhatIf = { id: 'w3', name: 'Reviewers: 2 at once', changes: [TWO_AT_ONCE] }
    const whatIfs = [agents, mine, other]
    // The first one the file marks with the thing's id that a person made.
    expect(ownWhatIf(fits(MORE), whatIfs)).toBe(mine)
    expect(ownWhatIf(fits(MORE), [agents])).toBeNull()
    expect(ownWhatIf(fits(ALL), whatIfs)).toBeNull()
    // The one its row of the trail names comes first: a what-if nobody marked that holds exactly its changes.
    expect(ownWhatIf(fits(MORE, {}, triedRow({ whatIf: 'w3', play: 'oneMore' })), whatIfs)).toBe(other)
    // Its own stands in the thing's row; one the agent made beside it in a row of its own; another under no row of this thing.
    expect(rowKeyOf(fits(MORE), whatIfs, 'w1')).toBe('oneMore')
    expect(rowKeyOf(fits(MORE), whatIfs, 'w2')).toBe('w2')
    expect(rowKeyOf(fits(MORE), whatIfs, 'w3')).toBeNull()
    expect(rowKeyOf(fits(ALL), whatIfs, 'w1')).toBeNull()
    // The tab's rows have those keys.
    const ctx = context()
    const keys = tabOf({ ...ctx, scenario: { ...ctx.scenario, whatIfs } }, [fits(MORE)], NOTHING_SAID).headings[3].rows.map((row) => [row.key, row.whatIf])
    expect(keys).toEqual([['oneMore', 'w1'], ['w2', 'w2']])
  })

  it('says a button in a word for a row that is not in hand, and finds the run a row is compared with', () => {
    expect(shortButton('Try: works all hours')).toBe('Try')
    expect(shortButton('Draw it: send failed work back')).toBe('Draw it')
    expect(shortButton('Expect it')).toBe('Expect it')
    const totals = context().run.totals
    const base = triedRow({ totals })
    expect(baseOf([triedRow({ whatIf: 'w1', totals }), triedRow({ before: 'Before, as drawn:', totals }), triedRow({ trial: true, totals }), triedRow({}), base])).toBe(base)
    expect(baseOf([])).toBeNull()
  })
})
