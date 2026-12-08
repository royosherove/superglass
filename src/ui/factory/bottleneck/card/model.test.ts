import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gained, proofAsks, sayAfter, saySure, saySureNamed, shownBy, THE_FIVE } from '../../../../factory/bottleneck'
import type { Offer, Play, Tried } from '../../../../factory/bottleneck'
import { PUT_IN_THE_CHAT } from '../../../../factory/bottleneck/plays/most'
import { AT_REVIEWER } from '../../../../factory/bottleneck/testkit'
import { THRESHOLDS } from '../../../../factory/findings'
import { scorecard } from '../../../../factory/simulate'
import { heldLongest, sayConstraint, sayHeld } from '../../../../factory/waits'
import type { Constraint, Wait } from '../../../../factory/waits'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import { scenario as scenarioOf } from '../../../../factory/engine/testkit'
import type { RunTotals, Scenario, ScenarioChange } from '../../../../model/types'
import { cardOf, firstSentence, HEADINGS, SENDS_ONE_PIECE } from './model'
import type { CardInput } from './model'

/*
 * The Bottleneck view's stage card as data (ai-factory-toc.md, T3.3, parts 5 to 8), on a record the product's
 * engine makes: a line that grows in front of one reviewer. The sentences are their writers' (the tests of those
 * writers hold the words); here they are watched, so that which writer is asked, with what, and in which order
 * is what is held. Whether something is a gain is the one rule's to say (`gained`), and is watched too.
 */

vi.mock('../../../../factory/bottleneck', async (original) => {
  const actual = await original<typeof import('../../../../factory/bottleneck')>()
  return { ...actual, gained: vi.fn(actual.gained), sayAfter: vi.fn(actual.sayAfter), saySure: vi.fn(actual.saySure), saySureNamed: vi.fn(actual.saySureNamed), shownBy: vi.fn(actual.shownBy) }
})
vi.mock('../../../../factory/waits', async (original) => {
  const actual = await original<typeof import('../../../../factory/waits')>()
  return { ...actual, sayConstraint: vi.fn(actual.sayConstraint), heldLongest: vi.fn(actual.heldLongest), sayHeld: vi.fn(actual.sayHeld) }
})

const KEEPS_UP: Constraint = { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' }

function input(over: Partial<CardInput> = {}): CardInput {
  const { run, graph, reader, doc, scenario } = lineAtReviewer()
  const score = scorecard({ run, graph, scenario, whatIf: null, compared: null, problems: [], reader, doc })
  return { score, run, graph, reader, scenario, constraint: AT_REVIEWER, was: null, whatIf: null, tried: [], hand: { of: 1, play: null, offer: null }, ...over }
}

/** The same record, set beside a run that came to other totals. */
function compared(was: Partial<RunTotals>, over: Partial<CardInput> = {}): CardInput {
  const { run, graph, reader, doc, scenario } = lineAtReviewer()
  const totals: RunTotals = { ...run.totals, ...was }
  const whatIf = { id: 'w', name: 'A second reviewer', changes: [] }
  const score = scorecard({ run, graph, scenario, whatIf, compared: { totals, stations: run.stations, name: 'No what-if' }, problems: [], reader, doc })
  return { score, run, graph, reader, scenario, constraint: AT_REVIEWER, was: { totals, constraint: AT_REVIEWER }, whatIf, tried: [], hand: { of: 1, play: null, offer: null }, ...over }
}

/** A run that has a bottleneck, set beside a ground that kept up and came to other totals: lead time is what a gain is judged by there. */
function besideKeptUp(was: Partial<RunTotals>): CardInput {
  const base = compared(was)
  return { ...base, was: { totals: base.was!.totals, constraint: KEEPS_UP } }
}

beforeEach(() => {
  vi.mocked(gained).mockReset().mockImplementation(() => 'same')
  vi.mocked(sayAfter).mockReset().mockImplementation(() => '')
  vi.mocked(saySure).mockReset().mockImplementation(() => '')
  vi.mocked(saySureNamed).mockReset().mockImplementation(() => '')
  vi.mocked(shownBy).mockReset().mockImplementation(() => ({}))
  vi.mocked(sayConstraint).mockReset().mockImplementation(() => '')
  vi.mocked(heldLongest).mockReset().mockImplementation(() => [])
  vi.mocked(sayHeld).mockReset().mockImplementation(() => '')
})

describe('part 8: the rows, in the theory’s order', () => {
  it('are Done, Still open and Cost where a bottleneck limits what gets done and nothing failed or escaped', () => {
    const { rows } = cardOf(input())
    expect(rows.map((row) => [row.id, row.label])).toEqual([
      ['done', 'Done'],
      ['open', 'Still open'],
      ['cost', 'Cost'],
    ])
    // Done and Cost are Simulate's own rows, as its card has them.
    const score = input().score
    expect(rows[0]).toMatchObject({ value: score.rows.find((row) => row.id === 'done')!.value, detail: score.rows.find((row) => row.id === 'done')!.detail })
    expect(rows[2]).toMatchObject({ value: score.rows.find((row) => row.id === 'cost')!.value })
    // Still open is the measure's own name and number.
    expect(rows[1].value).toBe(String(input().run!.totals.open))
    expect(rows.every((row) => row.was === undefined && row.better === undefined)).toBe(true)
  })

  it('have Lead time whenever nothing limits what gets done, and Failed only when either run has any', () => {
    expect(cardOf(input({ constraint: KEEPS_UP })).rows.map((row) => row.id)).toEqual(['done', 'leadTime', 'open', 'cost'])
    const failed = cardOf(compared({ failed: 31 })).rows.find((row) => row.id === 'failed')
    expect(failed).toMatchObject({ label: 'Failed', value: '0', was: '31', better: true })
    expect(cardOf(compared({})).rows.some((row) => row.id === 'failed')).toBe(false)
  })

  it('carry "was", and the mark on Done follows the one rule: for better only for a gain, for worse when less gets done, none when it is the same', () => {
    const now = input().run!.totals.done
    for (const [says, mark] of [['more', true], ['same', null], ['less', false]] as const) {
      vi.mocked(gained).mockImplementation(() => says)
      const done = cardOf(compared({ done: now - 5 })).rows[0]
      expect(done.was).toBe(String(now - 5))
      expect(done.better).toBe(mark)
    }
    // The rule is asked with this run's totals, the other run's, what the bottleneck limited on that ground, and
    // the bottleneck of the run on the stage itself.
    expect(vi.mocked(gained).mock.lastCall).toEqual([input().run!.totals, { ...input().run!.totals, done: now - 5 }, 'done', AT_REVIEWER])
  })

  it('put the mark for worse beside the number that says so where the ground kept up, never beside a lead time that fell', () => {
    const now = input().run!.totals
    expect(now.leadTime).not.toBeNull()
    expect(now.open).toBeGreaterThan(0)
    const lead = now.leadTime!
    const marks = (card: ReturnType<typeof cardOf>) => Object.fromEntries(card.rows.map((row) => [row.id, row.better]))
    vi.mocked(gained).mockImplementation(() => 'less')
    // The lead time rose: the mark is Lead time's, and it is the row the short form keeps.
    const rose = cardOf(besideKeptUp({ leadTime: { ...lead, typical: lead.typical / 2 } }))
    expect(marks(rose)).toMatchObject({ leadTime: false, done: null })
    expect(rose.judged).toBe('leadTime')
    // It did not rise, and a smaller share of the work was done: the mark is Done's.
    const share = cardOf(besideKeptUp({ done: now.done + 5 }))
    expect(marks(share)).toMatchObject({ leadTime: null, done: false })
    expect(share.judged).toBe('done')
    // As large a share as soon, and the run falls behind: the mark is Still open's.
    const behind = cardOf(besideKeptUp({ open: now.open - 1 }))
    expect(marks(behind)).toMatchObject({ leadTime: null, done: null, open: false })
    expect(behind.judged).toBe('open')
    // However little it rose (less than two numbers must be apart to differ): the mark is still Still open's there.
    const little = cardOf(besideKeptUp({ open: now.open * (1 - THRESHOLDS.differs / 2) }))
    expect(marks(little)).toMatchObject({ leadTime: null, done: null, open: false })
    // Where it did not rise, no mark for worse stands beside it: none points the wrong way.
    const flat = cardOf(besideKeptUp({}))
    expect(marks(flat)).toMatchObject({ leadTime: null, done: null, open: null })
    // Lead time stays the first row: where the run keeps up it is what a gain is judged by (T5.4).
    for (const card of [rose, share, behind]) expect(card.rows[0].id).toBe('leadTime')
  })

  it('never mark a run that falls behind where the ground kept up as better, however much sooner its work was done (by the rule itself)', async () => {
    const actual = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(gained).mockImplementation(actual.gained)
    const now = input().run!.totals
    const lead = now.leadTime!
    // The ground kept up with a lead time twice as long and a shorter line; the run on the stage has a bottleneck.
    const given = besideKeptUp({ leadTime: { ...lead, typical: lead.typical * 2 }, open: now.open - 1 })
    // By the counts alone that is a gain: the rule says less only of the run's own bottleneck.
    expect(actual.gained(now, given.was!.totals, 'leadTime')).toBe('more')
    const card = cardOf(given)
    expect(card.rows.find((row) => row.id === 'leadTime')?.better).toBeNull()
    expect(card.rows.find((row) => row.id === 'open')?.better).toBe(false)
    expect(card.judged).toBe('open')
    // A run that keeps up there, with the same numbers, is the gain the counts say.
    const keeps = cardOf({ ...given, constraint: KEEPS_UP })
    expect(keeps.rows.find((row) => row.id === 'leadTime')?.better).toBe(true)
    expect(keeps.judged).toBe('leadTime')
  })

  it('judge by Lead time where the run keeps up: Done has no mark there, whatever was done', () => {
    vi.mocked(gained).mockImplementation(() => 'more')
    const { rows } = cardOf(compared({ done: 1 }, { constraint: KEEPS_UP, was: { totals: { ...input().run!.totals, done: 1 }, constraint: KEEPS_UP } }))
    expect(rows.find((row) => row.id === 'done')?.better).toBeNull()
    expect(rows.find((row) => row.id === 'leadTime')?.better).toBe(true)
    expect(vi.mocked(gained).mock.lastCall?.[2]).toBe('leadTime')
  })

  it('put the row a gain is judged by first when a run is compared: Done, and Lead time where the run keeps up (T5.4); it is the row the short form keeps', () => {
    // Where a bottleneck limits what gets done: Done first, compared or not.
    expect(cardOf(input()).judged).toBe('done')
    expect(cardOf(compared({ done: 3 })).rows[0].id).toBe('done')
    expect(cardOf(compared({ done: 3 })).judged).toBe('done')
    // Where the run keeps up and nothing is compared: the theory's order, and Lead time is what a try will be judged by.
    const alone = cardOf(input({ constraint: KEEPS_UP }))
    expect(alone.rows.map((row) => row.id)).toEqual(['done', 'leadTime', 'open', 'cost'])
    expect(alone.judged).toBe('leadTime')
    // Compared there: Lead time first, the rest in their order. The ground's reading decides, not the what-if's.
    const beside = cardOf(compared({ done: 1 }, { constraint: AT_REVIEWER, was: { totals: { ...input().run!.totals, done: 1 }, constraint: KEEPS_UP } }))
    expect(beside.rows.map((row) => row.id)).toEqual(['leadTime', 'done', 'open', 'cost'])
    expect(beside.judged).toBe('leadTime')
  })

  it('say what was taken in on a line of its own where the two runs took in another load, and what the scenario expects of Done', () => {
    const base = input()
    const started = base.run!.totals.started
    const done = cardOf(compared({ started: started + 100, done: 3 })).rows[0]
    expect(done.was).toBe('3')
    expect(done.under).toBe(`${started} taken in, was ${started + 100}`)
    const expecting = cardOf(input({ scenario: { ...base.scenario, expects: [{ measure: 'done', is: 'over', value: 300 }] } })).rows[0]
    expect(expecting.detail).toContain('expected over 300')
  })

  it('say which of a row’s two numbers "was" belongs to: the first, and for Lead time the slow one where that is the pair Simulate’s row compares', () => {
    const base = input()
    const lead = base.run!.totals.leadTime!
    const keepsUp = { totals: base.run!.totals, constraint: KEEPS_UP }
    // The typical times differ: "was" is the typical one's, the row's first number.
    const typical = cardOf(compared({ leadTime: { ...lead, typical: lead.typical * 2, slow: lead.slow * 2 } }, { constraint: KEEPS_UP, was: { ...keepsUp, totals: { ...base.run!.totals, leadTime: { ...lead, typical: lead.typical * 2, slow: lead.slow * 2 } } } })).rows.find((one) => one.id === 'leadTime')!
    expect(typical.was).not.toMatch(/ slow$/)
    expect(typical.wasOf).toBeUndefined()
    // Only the slow times differ: Simulate's row says "was … slow", and the card draws it after the slow time.
    const slow = cardOf(compared({ leadTime: { ...lead, slow: lead.slow * 2 } }, { constraint: KEEPS_UP, was: { ...keepsUp, totals: { ...base.run!.totals, leadTime: { ...lead, slow: lead.slow * 2 } } } })).rows.find((one) => one.id === 'leadTime')!
    expect(slow.detail).toMatch(/ slow$/)
    expect(slow.was).toMatch(/ slow$/)
    expect(slow.wasOf).toBe('detail')
    // No other row's "was" is its second number's.
    expect(cardOf(compared({ done: 3 })).rows.every((one) => one.wasOf === undefined)).toBe(true)
  })

  it('say what escaped as a count and as a share of what was done', () => {
    const { graph, doc } = lineAtReviewer()
    void doc
    const run = { ...input().run!, totals: { ...input().run!.totals, done: 100, escaped: 5 } }
    const reader = readRun(run, graph)
    const scenario = input().scenario
    const score = scorecard({ run, graph, scenario, whatIf: null, compared: null, problems: [], reader })
    const escaped = cardOf(input({ score, run, reader })).rows.find((row) => row.id === 'escaped')
    expect(escaped).toMatchObject({ label: 'Escaped', value: '5', detail: '5%' })
  })
})

describe('part 5: the bottleneck', () => {
  it('says nothing until the bottleneck was read, and leaves out what its writers leave empty', () => {
    expect(cardOf(input({ constraint: null })).bottleneck).toEqual([])
    expect(sayConstraint).not.toHaveBeenCalled()
    expect(cardOf(input()).bottleneck).toEqual([])
  })

  it('is the sentence of the bottleneck, asked with what the trials have shown, then how sure', () => {
    vi.mocked(shownBy).mockImplementation(() => ({ rule: true }))
    vi.mocked(sayConstraint).mockImplementation(() => 'The bottleneck is Reviewer: too few at once.')
    vi.mocked(saySure).mockImplementation(() => 'Not tried yet.')
    const asked = input()
    expect(cardOf(asked).bottleneck).toEqual(['The bottleneck is Reviewer: too few at once.', 'Not tried yet.'])
    expect(vi.mocked(sayConstraint).mock.lastCall).toEqual([AT_REVIEWER, asked.run, asked.graph, { rule: true }])
    expect(sayAfter).not.toHaveBeenCalled()
    // How sure is asked with the scenario the rows were tried on, as the run's text asks it (T6: one writer, one sentence).
    expect(vi.mocked(saySure).mock.lastCall).toEqual([AT_REVIEWER, asked.tried, asked.graph, asked.scenario])
  })

  it('says how sure of the ground the rows were tried on when a what-if is on the stage: that run’s bottleneck where it is the same shape, nothing tried where it is another, nothing where none is named', () => {
    vi.mocked(saySure).mockImplementation(() => 'Tried: works all hours gets 308 done, was 108.')
    vi.mocked(saySureNamed).mockImplementation(() => 'Tried: works all hours at Reviewer gets 308 done, was 108.')
    // On the ground the kind was its hours; with the what-if it is too few at once, and read from usual numbers.
    const ground: Constraint = { ...AT_REVIEWER, kind: 'hours' }
    const same = compared({ done: 15 }, { constraint: { ...AT_REVIEWER, usual: true } })
    same.was = { totals: same.was!.totals, constraint: ground }
    expect(same.graph.stations.get('reviewer')?.label).toBe('Reviewer')
    // The sentence above names the bottleneck: "here" points at it.
    vi.mocked(sayAfter).mockImplementation(() => 'The bottleneck is still Reviewer: too few at once now.')
    expect(cardOf(same).bottleneck).toEqual(['The bottleneck is still Reviewer: too few at once now.', 'Tried: works all hours gets 308 done, was 108.'])
    expect(vi.mocked(saySure).mock.lastCall).toEqual([{ ...ground, usual: true }, same.tried, same.graph, same.scenario])
    expect(saySureNamed).not.toHaveBeenCalled()
    // The sentence above names another shape alone, or none: the bottleneck is said by its name, by the same writer
    // asked the same way, and "here" is not said.
    for (const above of ['Less gets done: 97, was 108. The line moved to Coding agents: 546 in line, was 185.', 'No bottleneck any more: it finishes what arrives.', '']) {
      vi.mocked(saySure).mockClear()
      vi.mocked(saySureNamed).mockClear()
      vi.mocked(sayAfter).mockImplementation(() => above)
      expect(cardOf(same).bottleneck).toEqual([above, 'Tried: works all hours at Reviewer gets 308 done, was 108.'].filter(Boolean))
      expect(vi.mocked(saySureNamed).mock.lastCall).toEqual([{ ...ground, usual: true }, same.tried, same.graph, same.scenario])
      expect(saySure).not.toHaveBeenCalled()
    }
    vi.mocked(sayAfter).mockImplementation(() => '')
    vi.mocked(saySureNamed).mockClear()
    // The bottleneck is another shape with the what-if: nothing was tried of it on this ground. The writer is asked
    // with the ground that bottleneck would be tried on, the what-if's changes after the scenario's own (as the
    // run's text asks it), so that it knows what can be tried there.
    const own: ScenarioChange = { target: { node: 'tickets' }, set: { every: 600 } }
    const staged: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
    const moved = { ...same, constraint: { ...AT_REVIEWER, at: 'tickets' }, scenario: { ...same.scenario, changes: [own] }, whatIf: { ...same.whatIf!, changes: [staged] } }
    cardOf(moved)
    expect(vi.mocked(saySure).mock.lastCall).toEqual([moved.constraint, [], moved.graph, { ...moved.scenario, changes: [own, staged] }])
    // No bottleneck is named with the what-if: nothing is said of how sure.
    vi.mocked(saySure).mockClear()
    expect(cardOf({ ...same, constraint: { ...KEEPS_UP, at: null } }).bottleneck).toEqual([])
    expect(saySure).not.toHaveBeenCalled()
    // Until the bottleneck of the run it is compared with was read: of this run's, as with no what-if.
    cardOf({ ...same, was: { totals: same.was!.totals, constraint: null } })
    expect(vi.mocked(saySure).mock.lastCall).toEqual([same.constraint, same.tried, same.graph, same.scenario])
    // The named form is for a what-if on the stage alone: every other case is `saySure`'s.
    expect(saySureNamed).not.toHaveBeenCalled()
  })

  it('names the bottleneck in how sure, in the writer’s own words, where the sentence above names only where the line moved', async () => {
    const actual = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(saySure).mockImplementation(actual.saySure)
    vi.mocked(saySureNamed).mockImplementation(actual.saySureNamed)
    const base = compared({ done: 15 })
    const totals = base.run!.totals
    const ask = proofAsks(AT_REVIEWER, base.graph, base.scenario, null)[0]
    const scenario: Scenario = { ...base.scenario, whatIfs: [{ id: 'own', name: ask.name, play: 'oneMore', changes: ask.changes }] }
    const tried: Tried[] = [
      { whatIf: null, name: 'No what-if', play: null, by: null, totals: base.was!.totals, constraint: AT_REVIEWER, before: null, trial: false },
      { whatIf: 'own', name: ask.name, play: 'oneMore', by: null, totals: { ...totals, done: 24 }, constraint: AT_REVIEWER, before: null, trial: false },
    ]
    vi.mocked(sayAfter).mockImplementation(() => 'Less gets done: 12, was 15. The line moved to Tickets.')
    const moved = cardOf({ ...base, scenario, tried }).bottleneck
    expect(moved[1]).toBe(actual.saySureNamed(AT_REVIEWER, tried, base.graph, scenario))
    expect(moved[1]).toBe('Tried: one more at once at Reviewer gets 24 done, was 15.')
    vi.mocked(sayAfter).mockImplementation(() => 'The bottleneck is still Reviewer.')
    expect(cardOf({ ...base, scenario, tried }).bottleneck[1]).toBe('Tried: one more at once here gets 24 done, was 15.')
  })

  it('says "Not tried yet." of a bottleneck a what-if moved only where something can be tried of it', async () => {
    const actual = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(saySure).mockImplementation(actual.saySure)
    const after = 'Nothing more gets done: 8, was 8. The bottleneck moved to Tickets, was Reviewer.'
    vi.mocked(sayAfter).mockImplementation(() => after)
    const base = compared({})
    // The source: no limit on how many at once, no hours, no call, no timer. "Prove it" asks no trial of it.
    const atSource: Constraint = { ...AT_REVIEWER, at: 'tickets', kind: 'burst' }
    expect(proofAsks(atSource, base.graph, base.scenario, null)).toEqual([])
    const card = cardOf({ ...base, constraint: atSource })
    expect(card.bottleneck).toEqual([after])
    expect(card.bottleneckShort).toEqual([after])
    // Asked without the scenario the writer cannot know that, and says it: what the card said before.
    expect(actual.saySure(atSource, [], base.graph)).toBe('Not tried yet.')
    // The other way round, the bottleneck moved to a shape that can be tried: it has not been, on this ground.
    expect(proofAsks(AT_REVIEWER, base.graph, base.scenario, null).length).toBeGreaterThan(0)
    expect(cardOf({ ...base, was: { totals: base.was!.totals, constraint: atSource } }).bottleneck).toEqual([after, 'Not tried yet.'])
  })

  describe('the short form: how sure in its first sentence alone', () => {
    const ABOUT = 'No bottleneck: it finishes what arrives. Two waits of about one size set how long work takes: Wait for documents (held on purpose, 1.2 days of 2.2 days) and Reviewer (its hours, 1 day, seen in Inbox).'
    const TIMER = 'Tried: the timer at an hour at Wait for documents takes 22 h off the lead time: 1.3 days, was 2.2 days.'
    const HOURS = 'Tried: works all hours at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.'
    const USUAL = 'Read from usual numbers: nobody set Wait for documents\' at once, takes or hours.'

    it('is the writer’s own text up to the first full stop that ends a sentence: never one of a number', () => {
      expect(firstSentence('')).toBe('')
      expect(firstSentence('Not tried yet.')).toBe('Not tried yet.')
      expect(firstSentence(`Not tried yet. ${USUAL}`)).toBe('Not tried yet.')
      expect(firstSentence(`${TIMER} ${HOURS} ${USUAL}`)).toBe(TIMER)
      expect(firstSentence('Tried: works all hours at Reviewers gets 308 done, one more at once there 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.')).toBe('Tried: works all hours at Reviewers gets 308 done, one more at once there 149, was 108.')
      expect(firstSentence('Tried: one more at once gets more done at Coding agents (149, was 108) than here (108). Look there first.')).toBe('Tried: one more at once gets more done at Coding agents (149, was 108) than here (108).')
      expect(firstSentence('Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.')).toBe('Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.')
    })

    it('never ends inside a name the sentence says: a shape’s, a what-if’s', () => {
      const text = 'Tried: one more at once at No. 2 reviewer gets 24 done, was 15. Read from usual numbers: nobody set No. 2 reviewer\'s at once, takes or hours.'
      // Why the names are handed in: by the full stops alone the name would be cut.
      expect(firstSentence(text)).toBe('Tried: one more at once at No.')
      expect(firstSentence(text, ['Tickets', 'No. 2 reviewer'])).toBe('Tried: one more at once at No. 2 reviewer gets 24 done, was 15.')
      expect(firstSentence('Tried: "Six. Not five" gets 318 done, was 108. The hours first.', ['Six. Not five'])).toBe('Tried: "Six. Not five" gets 318 done, was 108.')
    })

    it('keeps the sentence about the bottleneck whole and how sure at its first sentence; the whole card says every sentence', () => {
      vi.mocked(sayConstraint).mockImplementation(() => ABOUT)
      vi.mocked(saySure).mockImplementation(() => `${TIMER} ${HOURS} ${USUAL}`)
      const card = cardOf(input({ constraint: KEEPS_UP }))
      expect(card.bottleneck).toEqual([ABOUT, `${TIMER} ${HOURS} ${USUAL}`])
      expect(card.bottleneckShort).toEqual([ABOUT, TIMER])
      // Before anything was tried: "Not tried yet." alone; what it is read from is behind "More".
      vi.mocked(saySure).mockImplementation(() => `Not tried yet. ${USUAL}`)
      expect(cardOf(input({ constraint: KEEPS_UP })).bottleneckShort).toEqual([ABOUT, 'Not tried yet.'])
      // One sentence is one sentence in both forms, and nothing said is nothing in both.
      vi.mocked(saySure).mockImplementation(() => 'Not tried yet.')
      expect(cardOf(input()).bottleneckShort).toEqual(cardOf(input()).bottleneck)
      vi.mocked(saySure).mockImplementation(() => '')
      expect(cardOf(input()).bottleneckShort).toEqual([ABOUT])
      // Where the writer of the first sentence says nothing, how sure is still cut as how sure.
      vi.mocked(sayConstraint).mockImplementation(() => '')
      vi.mocked(saySure).mockImplementation(() => `${TIMER} ${HOURS}`)
      expect(cardOf(input()).bottleneckShort).toEqual([TIMER])
      expect(cardOf(input({ constraint: null })).bottleneckShort).toEqual([])
    })

    it('cuts the named form the same way with a what-if on the stage, and reads the names from the drawing and the rows', () => {
      const named = 'Tried: works all hours at Reviewer gets 308 done, one more at once there 149, was 108. The hours first. One more at once at Tickets gets 107 and costs $108.90 more.'
      vi.mocked(sayAfter).mockImplementation(() => 'Less gets done: 97, was 108. The line moved to Tickets: 546 in line, was 185.')
      vi.mocked(saySureNamed).mockImplementation(() => named)
      const moved = cardOf(compared({ done: 15 }))
      expect(moved.bottleneck[1]).toBe(named)
      expect(moved.bottleneckShort).toEqual(['Less gets done: 97, was 108. The line moved to Tickets: 546 in line, was 185.', 'Tried: works all hours at Reviewer gets 308 done, one more at once there 149, was 108.'])
      // A shape whose name has a full stop and a space in it, and a what-if called so: neither ends the sentence.
      const base = input()
      const stations = new Map([...base.graph.stations].map(([id, station]) => [id, id === 'reviewer' ? { ...station, label: 'No. 2 reviewer' } : station]))
      const tried: Tried[] = [{ whatIf: 'own', name: 'Six. Not five', play: 'oneMore', by: null, totals: base.run!.totals, constraint: AT_REVIEWER, before: null, trial: false }]
      vi.mocked(sayConstraint).mockImplementation(() => ABOUT)
      vi.mocked(saySure).mockImplementation(() => 'Tried: "Six. Not five" at No. 2 reviewer gets 318 done, was 108. The hours first.')
      expect(cardOf({ ...base, graph: { ...base.graph, stations }, tried }).bottleneckShort[1]).toBe('Tried: "Six. Not five" at No. 2 reviewer gets 318 done, was 108.')
    })
  })

  describe('how sure, in the writer’s own words (T4.1, T5.4, T5.5)', () => {
    /** A row of the trail: a run with these totals, of this what-if of the scenario. */
    const row = (over: Partial<Tried>, totals: RunTotals): Tried => ({ whatIf: null, name: 'No what-if', play: null, by: null, totals, constraint: AT_REVIEWER, before: null, trial: false, ...over })

    it('says "Tried: …" of a what-if that holds exactly the lever’s changes and carries no thing to try (Simulate’s own Try), never "Not tried yet."', async () => {
      const { saySure: writer } = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
      vi.mocked(saySure).mockImplementation(writer)
      const base = input()
      const totals = base.run!.totals
      // The trial "Prove it" would make of this bottleneck, from its one writer: one more at once at the reviewer.
      const ask = proofAsks(AT_REVIEWER, base.graph, base.scenario, null)[0]
      expect(ask).toMatchObject({ at: 'reviewer', play: 'oneMore' })
      // A what-if with exactly those changes, made elsewhere under another name and with no `play`.
      const scenario: Scenario = { ...base.scenario, whatIfs: [{ id: 'own', name: 'Reviewer: 2 at once', changes: ask.changes }] }
      const tried = [row({}, totals), row({ whatIf: 'own', name: 'Reviewer: 2 at once' }, { ...totals, done: totals.done + 9 })]
      const said = cardOf(input({ scenario, tried })).bottleneck
      expect(said).toEqual([`Tried: one more at once here gets ${totals.done + 9} done, was ${totals.done}.`])
      // It is the writer's sentence with the scenario; without the scenario the writer does not know the what-if.
      expect(said[0]).toBe(writer(AT_REVIEWER, tried, base.graph, scenario))
      expect(writer(AT_REVIEWER, tried, base.graph)).toBe('Not tried yet.')
    })

    it('says how many more a trial added where it was more than one: "10 more at once", a tenth more from twenty up', async () => {
      const { saySure: writer } = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
      vi.mocked(saySure).mockImplementation(writer)
      const base = input()
      const totals = base.run!.totals
      // On this scenario's own ground a hundred work at the reviewer at once: the trial adds a tenth, ten more.
      const ground: Scenario = { ...base.scenario, changes: [{ target: { node: 'reviewer' }, set: { workers: 100 } }] }
      const ask = proofAsks(AT_REVIEWER, base.graph, ground, null)[0]
      expect(ask).toMatchObject({ at: 'reviewer', play: 'oneMore', changes: [{ target: { node: 'reviewer' }, set: { workers: 110 } }] })
      const scenario: Scenario = { ...ground, whatIfs: [{ id: 'more', name: ask.name, play: 'oneMore', changes: ask.changes }] }
      const tried = [row({}, totals), row({ whatIf: 'more', name: ask.name, play: 'oneMore' }, { ...totals, done: totals.done + 9 })]
      const said = cardOf(input({ scenario, tried })).bottleneck
      expect(said).toEqual([`Tried: 10 more at once here gets ${totals.done + 9} done, was ${totals.done}.`])
      expect(said[0]).toBe(writer(AT_REVIEWER, tried, base.graph, scenario))
      // Asked without the scenario the writer can only say "one more", which is not what was tried.
      expect(writer(AT_REVIEWER, tried, base.graph)).toBe(`Tried: one more at once here gets ${totals.done + 9} done, was ${totals.done}.`)
    })
  })

  it('begins with where the bottleneck is now when a what-if is on the stage, so the shape is named once', () => {
    vi.mocked(sayAfter).mockImplementation(() => 'The bottleneck is still Reviewer: too few at once now.')
    vi.mocked(sayConstraint).mockImplementation(() => 'The bottleneck is Reviewer: too few at once.')
    vi.mocked(saySure).mockImplementation(() => 'Tried: one more at once here gets 20 done, was 15.')
    const asked = compared({ done: 15 })
    expect(cardOf(asked).bottleneck).toEqual(['The bottleneck is still Reviewer: too few at once now.', 'Tried: one more at once here gets 20 done, was 15.'])
    expect(vi.mocked(sayAfter).mock.lastCall).toEqual([AT_REVIEWER, AT_REVIEWER, asked.run!.totals, asked.was!.totals, asked.graph, undefined])
    expect(sayConstraint).not.toHaveBeenCalled()
    // With both records held, the two counts of a line that moved are handed on.
    cardOf({ ...asked, lines: { now: 548, was: 188 } })
    expect(vi.mocked(sayAfter).mock.lastCall?.[5]).toEqual({ now: 548, was: 188 })
  })

  it('leaves "The bottleneck moved to …" out where the verdict above has just named that shape: the bottleneck’s own sentence names it once, with its kind (T6.1)', () => {
    vi.mocked(sayAfter).mockImplementation(() => 'The bottleneck moved to Reviewer, was Tickets.')
    vi.mocked(sayConstraint).mockImplementation(() => 'The bottleneck is Reviewer: too few at once.')
    vi.mocked(saySure).mockImplementation(() => 'Not tried yet.')
    vi.mocked(shownBy).mockImplementation(() => ({ rule: true }))
    const elsewhere: Constraint = { ...AT_REVIEWER, at: 'tickets' }
    const moved = compared({ done: 15 })
    moved.was = { totals: moved.was!.totals, constraint: elsewhere }
    // The verdict of this record is about the reviewer, where the bottleneck is now.
    expect(moved.score.verdict.at).toBe('reviewer')
    // More gets done, and it moved to the shape the verdict names: the moved sentence is not asked for.
    vi.mocked(gained).mockImplementation(() => 'more')
    expect(cardOf(moved).bottleneck).toEqual(['The bottleneck is Reviewer: too few at once.', 'Not tried yet.'])
    expect(sayAfter).not.toHaveBeenCalled()
    expect(vi.mocked(sayConstraint).mock.lastCall).toEqual([AT_REVIEWER, moved.run, moved.graph, { rule: true }])
    // The rule is asked of what gets done: it is the test of `sayAfter`'s own first words.
    expect(vi.mocked(gained).mock.calls.some((call) => call[0] === moved.run!.totals && call[1] === moved.was!.totals && call[2] === 'done')).toBe(true)
    // It is asked with the bottleneck of the run on the stage too, so that a run that stopped moving is never "more".
    expect(vi.mocked(gained).mock.calls.every((call) => call[3] === moved.constraint)).toBe(true)
    // Where no more gets done, `sayAfter` begins with what got done, which nothing else on the card says: it stands.
    vi.mocked(gained).mockImplementation(() => 'same')
    expect(cardOf(moved).bottleneck[0]).toBe('The bottleneck moved to Reviewer, was Tickets.')
    // Where the verdict is about another shape than the one it moved to, the sentence stands too.
    vi.mocked(gained).mockImplementation(() => 'more')
    vi.mocked(sayAfter).mockClear()
    const other = { ...moved, score: { ...moved.score, verdict: { ...moved.score.verdict, at: 'tickets' } } }
    expect(cardOf(other).bottleneck[0]).toBe('The bottleneck moved to Reviewer, was Tickets.')
    // And where it has not moved, or the run compared with named none: `sayAfter`, as before.
    vi.mocked(sayAfter).mockClear()
    cardOf(compared({ done: 15 }))
    cardOf({ ...moved, was: { totals: moved.was!.totals, constraint: { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' } } })
    expect(sayAfter).toHaveBeenCalledTimes(2)
  })
})

describe('parts 6 and 7: the five, and the thing to try in hand', () => {
  it('names the one of the five in hand and what the card asks under it, in the words of the pure half’s one table (T5.1)', () => {
    expect(HEADINGS).toEqual([1, 2, 3, 4, 5])
    expect(HEADINGS.map((of) => cardOf(input({ hand: { of, play: null, offer: null } })).five)).toEqual([
      { of: 1, name: 'Find it', asks: 'What holds the factory back?' },
      { of: 2, name: 'Get the most out of it', asks: 'What does it do that it need not?' },
      { of: 3, name: 'Make everything else keep its pace', asks: 'What does the rest do that only makes the line longer?' },
      { of: 4, name: 'Add to it', asks: 'What would more of it get done?' },
      { of: 5, name: 'Look again', asks: 'Has it moved? Where is it now?' },
    ])
    expect(HEADINGS.map((of) => cardOf(input({ hand: { of, play: null, offer: null } })).five)).toEqual(HEADINGS.map((of) => ({ of, ...THE_FIVE[of] })))
    expect(cardOf(input()).hand).toBeNull()
  })

  it('has one button that says what the thing makes; an idea has none, and its question is the agent’s', () => {
    const offer: Offer = { why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button: 'Try: works all hours', changes: [] }
    const play: Play = { id: 'allHours', of: 2, name: 'Open when work is waiting', offer: () => offer }
    expect(cardOf(input({ hand: { of: 2, play, offer } })).hand).toEqual({ play: 'allHours', name: 'Open when work is waiting', button: 'Try: works all hours', ask: null })
    const idea: Offer = { ...offer, makes: 'idea', button: PUT_IN_THE_CHAT, ask: 'Draw an on-call reviewer beside Reviewer who works all hours, and try it' }
    expect(cardOf(input({ hand: { of: 2, play, offer: idea } })).hand).toEqual({ play: 'allHours', name: 'Open when work is waiting', button: null, ask: 'Draw an on-call reviewer beside Reviewer who works all hours, and try it' })
    // One that was tried and is offered no more (its own what-if is on the stage) keeps its name and has no button.
    expect(cardOf(input({ hand: { of: 2, play, offer: null } })).hand).toEqual({ play: 'allHours', name: 'Open when work is waiting', button: null, ask: null })
  })

  it('names on its button the what-if a press puts on the stage where that holds another change than the thing offers, as the tab’s button does', () => {
    const one: Offer = { why: 'Why.', watch: 'Watch.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const play: Play = { id: 'oneMore', of: 4, name: 'One more at once', offer: () => one }
    const button = (own: CardInput['own']) => cardOf(input({ hand: { of: 4, play, offer: one }, own })).hand?.button
    // The example's own what-if stands in the thing's place and sets six at once: a press puts THAT on the stage.
    expect(button({ name: 'Six reviewers', changes: [{ target: { node: 'reviewer' }, set: { workers: 6 } }] })).toBe('Try: Six reviewers')
    // One that holds exactly the offer's change, and none at all: the offer's own words.
    expect(button({ name: 'Two reviewers', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })).toBe('Try: one more at once')
    expect(button(null)).toBe('Try: one more at once')
    expect(button(undefined)).toBe('Try: one more at once')
  })
})

describe('with no load: what held the one piece of work', () => {
  it('asks the one reader for the lead’s three longest waits and says each in its writer’s words', () => {
    const { graph, doc } = lineAtReviewer()
    const one = scenarioOf({ load: 'one' })
    const run = simulate(readFactory(doc), one)
    const reader = readRun(run, graph)
    const score = scorecard({ run, graph, scenario: one, whatIf: null, compared: null, problems: [], reader, doc })
    expect(score.state).toBe('onePiece')
    const waits = [{ at: 'reviewer' }, { at: 'tickets' }] as unknown as Wait[]
    vi.mocked(heldLongest).mockImplementation(() => waits)
    vi.mocked(sayHeld).mockImplementation((wait) => `Held at ${wait.at}.`)
    const card = cardOf(input({ score, run, reader, scenario: one, constraint: null }))
    expect(card.held).toEqual(['Held at reviewer.', 'Held at tickets.'])
    expect(vi.mocked(heldLongest).mock.lastCall?.slice(3)).toEqual([reader.cases().find((each) => each.lead)!.case, 3])
    expect(card.rows.length).toBeGreaterThan(0)
  })

  it('takes what one piece of work can say of a bottleneck from that sentence’s one writer, asked with the lead’s own reading (T6, T11)', async () => {
    const { graph, doc } = lineAtReviewer()
    const one = scenarioOf({ load: 'one' })
    // The lead's own record, as the runtime works it out for a scenario with no load.
    const run = simulate(readFactory(doc), one, { part: 'lead' })
    const reader = readRun(run, graph)
    const score = scorecard({ run, graph, scenario: one, whatIf: null, compared: null, problems: [], reader, doc })
    expect(run.part).toBe('lead')
    expect(score.state).toBe('onePiece')
    // The writer itself, word for word (T6.1's last row): the card writes that sentence nowhere.
    const { sayConstraint: writer } = await vi.importActual<typeof import('../../../../factory/waits')>('../../../../factory/waits')
    vi.mocked(sayConstraint).mockImplementation(writer)
    const card = cardOf(input({ score, run, reader, scenario: one, constraint: null }))
    expect(card.lead).toBe('One piece of work shows what holds it, not what holds the factory back.')
    expect(vi.mocked(sayConstraint).mock.lastCall?.[0]).toMatchObject({ none: 'lead', at: null })
    expect(SENDS_ONE_PIECE).toBe('This scenario sends one piece of work.')
    // Of a load nothing is said there, and nothing while no record of the lead is held.
    vi.mocked(sayConstraint).mockClear()
    expect(cardOf(input()).lead).toBe('')
    expect(cardOf(input({ score, run: null, reader, scenario: one, constraint: null })).lead).toBe('')
    expect(vi.mocked(sayConstraint).mock.calls.every((call) => call[0].none !== 'lead')).toBe(true)
  })
})
