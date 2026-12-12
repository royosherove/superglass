import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { hasLoad, scenariosOf } from '../../model/factory'
import type { ArchDocument, Scenario } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { isSingle, readFactory, simulate } from '../engine'
import type { FactoryGraph } from '../engine'
import { whatChanged } from '../simulate'
import { summaryOf } from './one'
import { lucksText, namerOf, sayLucks, sayMet, sayMixed, sayMixedOnCard, sayPair, saySpread, sayStanding } from './say'
import { bestOf, luckOf, pairOf, tallyDigest, tallyOf, typicalOf, worstOf } from './tally'
import { LUCKS } from './types'
import type { LuckTally } from './types'

/**
 * What forty runs say on the examples as they ship (the owner's feature "lucks"): every sentence of the
 * feature's brief on the shipped example named beside it, with its true count, runs 1 to 40, one load a test.
 * THIS IS THE ONE FILE THAT PINS COUNTS OF SHIPPED EXAMPLES.
 *
 * THE TABLE BELOW (`SHIPPED`, and the lines of `AT_OLD_BOUNDS`, `SPREADS`, `PAIRS` and `PAIR_SAID`) is what it pins. A count is pinned
 * to the engine's rules, the example's numbers and the forty seeds. **Whoever moves an example or a rule of the
 * engine on purpose may re-pin that table (those lines and no other) from this file's own printed counts** (a
 * test that differs says what the engine gives now, as the line to paste), and says so
 * where the change is described. Nothing else here is to be changed to make a test pass: the sentences'
 * forms are held on fixtures in `say.test.ts`.
 *
 * | Example | Load | The card says after the verdict |
 * |---|---|---|
 * | agent-platform-2027 | Month-end close | it takes 3.1 to 7.1 days; 4.1 days is typical |
 * | agent-platform-2027 | Every email, then in batches | keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20) |
 * | agent-platform-2027 | A thousand agents on a hundred computers | it takes 2.3 to 3.1 h; 2.6 h is typical |
 * | agent-platform-2027 | A working day | keeps up on 31, falls behind on 9 (most often at Inbox, 6 of 9) |
 * | agent-platform-2027 | A budget runs out | most of the work fails on 39, keeps up on 1 (run 17) |
 * | agent-platform-2027 | A kill switch stops the swarm | it takes 51 min to 1.9 h; 1.2 h is typical |
 * | emails-filtered | Every email, filtered, answered | keeps up on all 40 |
 * | ai-software-factory | A chat message becomes a release | keeps up on all 40 |
 * | review-bottleneck | One pull request in a busy week | falls behind at Reviewers on all 40 |
 * | review-bottleneck | the same with "Six reviewers" | falls behind on all 40 (most often at Coding agents, 37 of 40) |
 * | ticket-to-pull-request | A ticket becomes a merged pull request | keeps up on 37, falls behind at Reviewer on 3 (runs 10, 22, 24) |
 * | factory-pack | A working day | falls behind at Ephemeral agent on 22, keeps up with little to spare on 18 |
 * | line-to-finish | A working day | keeps up on 23, falls behind on 16 (most often at Reviewer, 14 of 16), most of the work fails on 1 (run 37) |
 */

interface Pin {
  sample: string
  scenario: string
  whatIf?: string
  /** The sentence after the verdict, with the scenario's own luck on the stage. */
  say: string
  /** Under each expectation, in the scenario's order. */
  met: string[]
  /** The small line on the card; null where there is none. */
  mixed: string | null
  /** The worst luck, the typical one, the best. */
  order: [worst: number, typical: number, best: number]
  /** Where the scenario's own luck stands. */
  standing: string
  /** `tallyDigest`: what `data-lucks-digest` reads on the card. */
  digest: string
}

const SHIPPED: Pin[] = [
  { sample: 'agent-platform-2027', scenario: 'Month-end close', say: 'Over 40 runs: it takes 3.1 to 7.1 days; 4.1 days is typical.', met: ['Met on 38 of 40 runs (not on 19, 32).', 'Met on all 40 runs.', 'Met on all 40 runs.'], mixed: 'One expectation is met on 38 of 40 runs.', order: [19, 40, 18], standing: 'Run 1: better than 30 of the 40 runs, by how long the run takes (3.3 days).', digest: 'c82e5b6b14c68785' },
  { sample: 'agent-platform-2027', scenario: 'Every email, then in batches', say: 'Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20).', met: ['Met on all 40 runs.', 'Met on 39 of 40 runs (not on 20).'], mixed: 'One expectation is met on 39 of 40 runs.', order: [20, 24, 32], standing: 'Run 1: better than 26 of the 40 runs, by the slow lead time (1.3 h).', digest: '54f6e3737531cf65' },
  { sample: 'agent-platform-2027', scenario: 'A thousand agents on a hundred computers', say: 'Over 40 runs: it takes 2.3 to 3.1 h; 2.6 h is typical.', met: ['Met on all 40 runs.'], mixed: null, order: [32, 14, 9], standing: 'Run 1: better than 33 of the 40 runs, by how long the run takes (2.4 h).', digest: '2ff5c0025772b580' },
  { sample: 'agent-platform-2027', scenario: 'A working day', say: 'Over 40 runs: keeps up on 31, falls behind on 9 (most often at Inbox, 6 of 9).', met: [], mixed: null, order: [20, 37, 9], standing: 'Run 1: better than 23 of the 40 runs, by the slow lead time (1.7 h).', digest: 'c1db3fa666689358' },
  { sample: 'agent-platform-2027', scenario: 'A budget runs out', say: 'Over 40 runs: most of the work fails on 39, keeps up on 1 (run 17).', met: [], mixed: null, order: [40, 23, 17], standing: 'Run 1: better than 36 of the 40 runs, by how much gets done (6 of 51 done).', digest: '32929b99d06dab1b' },
  { sample: 'agent-platform-2027', scenario: 'A kill switch stops the swarm', say: 'Over 40 runs: it takes 51 min to 1.9 h; 1.2 h is typical.', met: [], mixed: null, order: [13, 3, 31], standing: 'Run 1: better than 15 of the 40 runs, by how long the run takes (1.3 h).', digest: 'a546394cdf3ceb4e' },
  { sample: 'emails-filtered', scenario: 'Every email, filtered, answered', say: 'Over 40 runs: keeps up on all 40.', met: ['Met on none of 40 runs.', 'Met on 39 of 40 runs (not on 3).'], mixed: 'One expectation is met on 39 of 40 runs.', order: [3, 31, 37], standing: 'Run 1: better than 4 of the 40 runs, by the slow lead time (34 min).', digest: 'd683a97bead85ded' },
  { sample: 'ai-software-factory', scenario: 'A chat message becomes a release', say: 'Over 40 runs: keeps up on all 40.', met: ['Met on all 40 runs.'], mixed: null, order: [8, 21, 5], standing: 'Run 1: better than 23 of the 40 runs, by the slow lead time (1.4 h).', digest: '8e94729753d7394d' },
  { sample: 'review-bottleneck', scenario: 'One pull request in a busy week', say: 'Over 40 runs: falls behind at Reviewers on all 40.', met: ['Met on none of 40 runs.', 'Met on none of 40 runs.', 'Met on all 40 runs.'], mixed: null, order: [12, 30, 18], standing: 'Run 1: better than 8 of the 40 runs, by how much gets done (108 of 704 done).', digest: 'c2997302e804f27c' },
  { sample: 'review-bottleneck', scenario: 'One pull request in a busy week', whatIf: 'Six reviewers', say: 'Over 40 runs: falls behind on all 40 (most often at Coding agents, 37 of 40).', met: ['Met on all 40 runs.', 'Met on all 40 runs.', 'Met on all 40 runs.'], mixed: null, order: [20, 22, 7], standing: 'Run 1: better than 21 of the 40 runs, by how much gets done (318 of 704 done).', digest: '6639f9c65e6e5a98' },
  { sample: 'ticket-to-pull-request', scenario: 'A ticket becomes a merged pull request', say: 'Over 40 runs: keeps up on 37, falls behind at Reviewer on 3 (runs 10, 22, 24).', met: ['Met on all 40 runs.', 'Met on all 40 runs.', 'Met on all 40 runs.', 'Met on all 40 runs.'], mixed: null, order: [22, 6, 33], standing: 'Run 1: better than 20 of the 40 runs, by the slow lead time (19 h).', digest: '4846e78b8973ee65' },
  { sample: 'factory-pack', scenario: 'A working day', say: 'Over 40 runs: falls behind at Ephemeral agent on 22, keeps up with little to spare on 18.', met: [], mixed: null, order: [11, 7, 32], standing: 'Run 1: better than 15 of the 40 runs, by how much gets done (39 of 49 done).', digest: 'cb195bf609cfb08c' },
  { sample: 'line-to-finish', scenario: 'A working day', say: 'Over 40 runs: keeps up on 23, falls behind on 16 (most often at Reviewer, 14 of 16), most of the work fails on 1 (run 37).', met: [], mixed: null, order: [37, 21, 2], standing: 'Run 1: better than 17 of the 40 runs, by the slow lead time (4.2 h).', digest: '4680eb0c4c91c9ba' },
]

/**
 * Two counts at bounds the examples no longer have (both were loosened since), for the
 * record: what the rows would read had the bounds stayed.
 */
const AT_OLD_BOUNDS = {
  mailCostUnderHalfADollar: 'Met on 37 of 40 runs (not on 15, 20, 32).',
  sixReviewersDoneOver300: 'Met on 31 of 40 runs; with no what-if on none.',
}

/** The spread of a row's number over the forty, with its middle; null where it is not worth saying. */
const SPREADS = {
  ticketDone: '60 to 100 done across 40 runs; 79 in the middle',
  closeLeadTime: '1.7 to 3.2 days typical across 40 runs; 2.2 days in the middle',
  mailCost: '$0.40 to $1.21 each across 40 runs; $0.41 in the middle',
  workingDayWaitsMost: 'At Inbox on 28 of 40 runs, at Lead agent on 12.',
  swarmLeadTime: null,
  swarmCost: null,
}

/** With a what-if on the stage and the count of "No what-if" in: the second half of the line under an expectation. */
const PAIRS = {
  closeWithASecondReviewer: 'Met on all 40 runs; with no what-if on 38.',
  busyWeekWithSixReviewers: 'Met on all 40 runs; with no what-if on none.',
}

/**
 * A what-if beside "No what-if" over the same forty runs: the one sentence of the pair, for every what-if the
 * examples ship, a load a line. The six forms: what "No what-if" came to where the what-if sends more work or
 * the most common verdict's count is another; "The same…"; more of what gets done is flawed; how much gets
 * done where the run with no what-if falls behind; the cost for each one done; else the lead time.
 */
const PAIR_SAID: Array<{ sample: string; scenario: string; pairs: Record<string, string | null> }> = [
  { sample: 'agent-platform-2027', scenario: 'Month-end close', pairs: { 'A second reviewer': 'Shorter lead time than with no what-if on all 40 runs.', 'Clients upload within the hour': 'Shorter lead time than with no what-if on all 40 runs.', 'Half the computers': 'The same as with no what-if on all 40 runs.', 'No human review': 'More of what gets done is flawed than with no what-if on 30 of 40 runs, the same on 10.' } },
  { sample: 'agent-platform-2027', scenario: 'Every email, then in batches', pairs: { 'In batches of twenty': 'With no what-if it keeps up on 37 of 40 runs.', 'The filter keeps half': 'With no what-if it keeps up on 37 of 40 runs.', 'Ten times the mail': 'With no what-if it keeps up on 37 of 40 runs.' } },
  { sample: 'agent-platform-2027', scenario: 'A thousand agents on a hundred computers', pairs: { 'A computer for each agent': 'Shorter lead time than with no what-if on all 40 runs.', 'Sixteen agents': 'Longer lead time than with no what-if on all 40 runs.' } },
  { sample: 'ticket-to-pull-request', scenario: 'A ticket becomes a merged pull request', pairs: { 'Twice the tickets': 'With no what-if it keeps up on 37 of 40 runs.', 'A second reviewer': 'With no what-if it keeps up on 37 of 40 runs.', 'No human review': 'With no what-if it keeps up on 37 of 40 runs.', 'A slower model': 'With no what-if it keeps up on 37 of 40 runs.' } },
  { sample: 'review-bottleneck', scenario: 'One pull request in a busy week', pairs: { 'Six reviewers': 'More gets done than with no what-if on all 40 runs.', 'Reviewer agents take the routine ones': 'More gets done than with no what-if on all 40 runs.', 'Two agents at once': 'Less gets done than with no what-if on 37 of 40 runs, more on 2, the same on 1.', 'Nothing goes to people first': 'More gets done than with no what-if on all 40 runs.' } },
  { sample: 'emails-filtered', scenario: 'Every email, filtered, answered', pairs: { 'In batches of twenty': 'Longer lead time than with no what-if on all 40 runs.', 'The filter keeps half': 'Longer lead time than with no what-if on 36 of 40 runs, shorter on 3, the same on 1.', 'Free its place while it waits': 'Cheaper for each one done than with no what-if on all 40 runs.' } },
  { sample: 'alarm-at-night', scenario: 'An alarm at 2 a.m.', pairs: { 'Nobody is on call at night': 'Longer lead time than with no what-if on all 40 runs.', 'Keeps its sandbox while it waits': 'Longer lead time than with no what-if on all 40 runs.' } },
  { sample: 'ai-software-factory', scenario: 'A chat message becomes a release', pairs: { 'Twice the work': 'With no what-if it keeps up on all 40 runs.', 'A slower model': 'With no what-if it keeps up on all 40 runs.' } },
]

interface Counted {
  graph: FactoryGraph
  scenario: Scenario
  tally: LuckTally
  name: (id: string) => string
}

/** The count of each load as shipped (no bound moved): several cases ask for the same forty runs. */
const shippedCounts = new Map<string, Counted>()

/** The forty runs of a shipped load: the scenario's own and the 39 after it. `bound`: the scenario with one expectation's number moved. */
function count(sample: string, scenarioName: string, whatIfName?: string, bound?: (scenario: Scenario) => Scenario): Counted {
  const load = JSON.stringify([sample, scenarioName, whatIfName])
  const kept = bound ? undefined : shippedCounts.get(load)
  if (kept) return kept
  const doc = loadSample(sample, CLASSIC_THEME) as ArchDocument
  const found = scenariosOf(doc).find((one) => one.name === scenarioName)
  if (!found) throw new Error(`${sample} has no scenario "${scenarioName}": ${scenariosOf(doc).map((one) => one.name).join(', ')}`)
  const scenario = bound ? bound(found) : found
  const whatIf = whatIfName === undefined ? undefined : (scenario.whatIfs ?? []).find((one) => one.name === whatIfName)
  if (whatIfName !== undefined && !whatIf) throw new Error(`"${scenarioName}" has no what-if "${whatIfName}"`)
  const graph = readFactory(doc)
  const first = scenario.clock.seed
  const summaries = Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, scenario, whatIf ? { seed: first + index, whatIf: whatIf.id } : { seed: first + index }))
  // Frozen: a case that writes into a count that another case reads fails at its own line.
  const counted = Object.freeze({ graph, scenario, tally: Object.freeze(tallyOf(summaries, scenario)), name: namerOf(graph) })
  if (!bound) shippedCounts.set(load, counted)
  return counted
}

/** What the engine gives now, in the table's own form. */
function pinOf(pin: Pin, { tally, scenario, name }: Counted): Pin {
  const first = scenario.clock.seed
  return {
    sample: pin.sample,
    scenario: pin.scenario,
    ...(pin.whatIf === undefined ? {} : { whatIf: pin.whatIf }),
    say: sayLucks(tally, name, first) ?? '',
    met: scenario.expects.map((_, index) => sayMet(tally, index) ?? ''),
    mixed: sayMixed(tally),
    order: [worstOf(tally) ?? 0, typicalOf(tally) ?? 0, bestOf(tally) ?? 0],
    standing: sayStanding(tally, first),
    digest: tallyDigest(tally),
  }
}

describe('forty runs of the shipped examples', () => {
  it.each(SHIPPED)('$sample, "$scenario" $whatIf', (pin) => {
    const counted = count(pin.sample, pin.scenario, pin.whatIf)
    const now = pinOf(pin, counted)
    // Said when it differs: the line to paste into the table, by whoever moved the example or the rule on purpose.
    expect(now, `shipped.test.ts, the engine gives now:\n  ${JSON.stringify(now)},\n`).toEqual(pin)
    const { tally } = counted
    expect(tally.of).toBe(40)
    expect([tally.first, tally.last]).toEqual([1, 40])
    // No shipped load is free of chance; a count is a count with its noun in the head.
    expect(tally.same).toBe(false)
    expect(now.say).not.toMatch(/%|\d\/\d|40 of 40|always|never/)
    // Where the sentence says how long it takes: its least and its most are the lengths of the best and of the worst luck.
    if (now.say.includes('it takes')) {
      expect(tally.ranges.ended?.least).toBe(luckOf(tally, bestOf(tally) as number)?.ended)
      expect(tally.ranges.ended?.most).toBe(luckOf(tally, worstOf(tally) as number)?.ended)
    }
    // Every summary is ids and numbers: under 2 KB.
    for (const summary of tally.summaries) expect(JSON.stringify(summary).length).toBeLessThan(2048)
  })

  it('the reference\'s mail day, as text: the block a run\'s text carries', () => {
    const { tally, scenario, graph, name } = count('agent-platform-2027', 'Every email, then in batches')
    expect(name('n_inbox')).toBe('Inbox')
    expect(lucksText({ tally, scenario, graph, stage: 1 }).split('\n')).toEqual([
      'Over 40 runs (1 to 40):',
      '- Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).',
      '- Expected: Times a person was needed under 20: met on all 40.',
      '- Expected: Cost for each one done under $0.60: met on 39 (not on run 20).',
      '- Lead time 13 min to 4.9 h typical; cost $0.40 to $1.21 each.',
      '- Run 1, the one above: better than 26 of the 40, by the slow lead time (1.3 h). The worst is run 20, the typical one run 24, the best run 32.',
    ])
    // On one of the three the verdict turns, the count stays, and the luck has its place.
    expect(sayLucks(tally, name, 4)).toBe('Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20).')
    expect(sayStanding(tally, 4)).toBe('Run 4: better than 2 of the 40 runs, by how much gets done (10 of 30 done).')
    expect(sayLucks(tally, name, 41)).toBe('Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20); run 41 is not one of them.')
    // On the SHORT card the small line stands under "Keeps up" (run 1) and gives way under the two lines of
    // "Falls behind at Inbox" (run 4), where the legend beside the card would be left its title alone;
    // unfolded it stands on both.
    const small = 'One expectation is met on 39 of 40 runs.'
    expect([luckOf(tally, 1)?.verdict.more, luckOf(tally, 4)?.verdict.more]).toEqual([undefined, true])
    expect([sayMixedOnCard(tally, true, 1), sayMixedOnCard(tally, true, 4)]).toEqual([small, null])
    expect([sayMixedOnCard(tally, false, 1), sayMixedOnCard(tally, false, 4)]).toEqual([small, small])
    // Five of the forty have a verdict of two sentences: the three that fall behind, and two that keep up with little to spare.
    expect(tally.summaries.filter((summary) => summary.verdict.more).map((summary) => `${summary.seed} ${summary.verdict.kind}`)).toEqual(['4 fallsBehind', '15 fallsBehind', '19 littleToSpare', '20 fallsBehind', '22 littleToSpare'])
  })

  it('the short card at each load\'s own luck: the small line stands on every shipped load that has one', () => {
    // The small line leaves the short card only under a verdict of two sentences. As the examples
    // ship, every load whose count has a small line opens on a verdict of one sentence: nothing a person sees
    // at first is taken away.
    const now = SHIPPED.filter((pin) => pin.mixed !== null && pin.whatIf === undefined).map((pin) => {
      const { tally, scenario } = count(pin.sample, pin.scenario)
      return { load: `${pin.sample}: ${pin.scenario}`, short: sayMixedOnCard(tally, true, scenario.clock.seed) }
    })
    expect(now).toEqual([
      { load: 'agent-platform-2027: Month-end close', short: 'One expectation is met on 38 of 40 runs.' },
      { load: 'agent-platform-2027: Every email, then in batches', short: 'One expectation is met on 39 of 40 runs.' },
      { load: 'emails-filtered: Every email, filtered, answered', short: 'One expectation is met on 39 of 40 runs.' },
    ])
  })

  it('the reference\'s working day with run 6 on the stage: the luck is named among its group', () => {
    const { tally, name } = count('agent-platform-2027', 'A working day')
    expect(sayLucks(tally, name, 6)).toBe('Over 40 runs: keeps up on 31, falls behind on 9 (most often at Inbox, 6 of 9; run 6 among them).')
  })

  it('the mail day at the bound it had ($0.50): what the row would read', () => {
    const { tally } = count('agent-platform-2027', 'Every email, then in batches', undefined, (scenario) => ({ ...scenario, expects: scenario.expects.map((check) => (check.measure === 'costPerDone' ? { ...check, value: 0.5 } : check)) }))
    expect(sayMet(tally, 1)).toBe(AT_OLD_BOUNDS.mailCostUnderHalfADollar)
  })

  it('the busy week with "Six reviewers": beside the count with no what-if, and at the bound it had (Done over 300)', () => {
    const without = count('review-bottleneck', 'One pull request in a busy week')
    const done = without.scenario.expects.findIndex((check) => check.measure === 'done')
    expect(sayMet(count('review-bottleneck', 'One pull request in a busy week', 'Six reviewers').tally, done, without.tally)).toBe(PAIRS.busyWeekWithSixReviewers)
    const old = (scenario: Scenario): Scenario => ({ ...scenario, expects: scenario.expects.map((check) => (check.measure === 'done' ? { ...check, value: 300 } : check)) })
    const withoutOld = count('review-bottleneck', 'One pull request in a busy week', undefined, old)
    expect(sayMet(count('review-bottleneck', 'One pull request in a busy week', 'Six reviewers', old).tally, done, withoutOld.tally)).toBe(AT_OLD_BOUNDS.sixReviewersDoneOver300)
  })

  it('the close with "A second reviewer": beside the count with no what-if', () => {
    const without = count('agent-platform-2027', 'Month-end close')
    const withIt = count('agent-platform-2027', 'Month-end close', 'A second reviewer')
    expect(sayMet(withIt.tally, 0, without.tally)).toBe(PAIRS.closeWithASecondReviewer)
    expect(sayLucks(withIt.tally, withIt.name, 1)).toBe('Over 40 runs: it takes 2.1 to 4.3 days; 3.1 days is typical.')
  })

  it('the spread of a row over the forty, said only where it matters', () => {
    const ticket = count('ticket-to-pull-request', 'A ticket becomes a merged pull request')
    const close = count('agent-platform-2027', 'Month-end close')
    const mail = count('agent-platform-2027', 'Every email, then in batches')
    const day = count('agent-platform-2027', 'A working day')
    const swarm = count('agent-platform-2027', 'A thousand agents on a hundred computers')
    const now = {
      ticketDone: saySpread(ticket.tally, 'done', ticket.name),
      closeLeadTime: saySpread(close.tally, 'leadTime', close.name),
      mailCost: saySpread(mail.tally, 'cost', mail.name),
      workingDayWaitsMost: saySpread(day.tally, 'waitsMost', day.name),
      // The swarm's ends are not a tenth apart: "1 h to 1.1 h" and "$1.03 to $1.04" are not said.
      swarmLeadTime: saySpread(swarm.tally, 'leadTime', swarm.name),
      swarmCost: saySpread(swarm.tally, 'cost', swarm.name),
    }
    expect(now, `shipped.test.ts, the engine gives now:\n  ${JSON.stringify(now)},\n`).toEqual(SPREADS)
  })

  it('the table of pairs names every load the examples ship with a what-if', () => {
    const shipped: string[] = []
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id, CLASSIC_THEME) as ArchDocument | null
      if (!doc) continue
      for (const scenario of scenariosOf(doc)) if (hasLoad(scenario) && !isSingle(scenario, {}) && (scenario.whatIfs ?? []).length > 0) shipped.push(`${sample.id}: ${scenario.name}`)
    }
    expect(PAIR_SAID.map((load) => `${load.sample}: ${load.scenario}`).sort()).toEqual(shipped.sort())
  })

  // One load a test: its forty with no what-if, the forty of each of its what-ifs, and the scenario's own luck twice.
  it.each(PAIR_SAID)('a what-if beside "No what-if": $sample, "$scenario"', (load) => {
    const without = count(load.sample, load.scenario)
    const { graph, scenario } = without
    const first = scenario.clock.seed
    const was = simulate(graph, scenario, { seed: first })
    const now: Record<string, string | null> = {}
    for (const whatIf of scenario.whatIfs ?? []) {
      const withIt = count(load.sample, load.scenario, whatIf.name)
      const pair = pairOf(withIt.tally, without.tally)
      expect(pair?.of).toBe(40)
      const said = pair ? sayPair(pair, without.tally, without.name) : null
      now[whatIf.name] = said
      // One named number, counted luck by luck: never "better", never a share.
      expect(said ?? '').not.toMatch(/better|worse|%|\d\/\d/)
      // The pair is the forty runs' form of the sentence above it: where that one says "Same lead time" of the
      // scenario's own luck, the pair says neither "shorter" nor "longer".
      const changed = whatChanged(simulate(graph, scenario, { seed: first, whatIf: whatIf.id }), was, graph, { scenario, whatIf })
      if ((changed ?? '').startsWith('Same lead time')) expect(said ?? '', `"${whatIf.name}": the card says "${changed}"`).not.toMatch(/shorter|longer/i)
    }
    expect(now, `shipped.test.ts, the engine gives now:\n  { sample: ${JSON.stringify(load.sample)}, scenario: ${JSON.stringify(load.scenario)}, pairs: ${JSON.stringify(now)} },\n`).toEqual(load.pairs)
  }, 240_000)

  it('an approval that waits over a weekend: one piece of work, so chance plays no part and nothing is counted', () => {
    const doc = loadSample('agent-platform-2027', CLASSIC_THEME) as ArchDocument
    const scenario = scenariosOf(doc).find((one) => one.name === 'An approval that waits over a weekend')
    expect(scenario).toBeDefined()
    expect(hasLoad(scenario as Scenario)).toBe(false)
    expect(isSingle(scenario as Scenario, {})).toBe(true)
  })
})
