import { describe, expect, it } from 'vitest'
import { applyOps } from '../../../../api/ops'
import { readFactory } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { formatRate, formatRates, formatShare, rateUnit as sharedRateUnit } from '../../../../factory/words'
import { createDocument } from '../../../../model/defaults'
import type { ScenarioChange } from '../../../../model/types'
import { skipSet } from './whatIf'
import { describeChange, describeChangeHere, fieldWords, isComputer, isSkipped, linkOf, numberWord, ordinal, rate, ratePair, rateUnit, stationsOf, timesWords, whatIfLines, whatIfName, workWords } from './words'

type Shape = ShapeSpec & { concept?: string }

function graphOf(shapes: readonly Shape[], connectors: readonly ConnectorSpec[]): FactoryGraph {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...rest }) => rest),
    connectors,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  return readFactory(doc)
}

/** The shapes of the design's own examples (4.1, rule 7), each with the numbers the examples quote as drawn. */
const graph = graphOf(
  [
    { id: 'chat', label: 'Chat message', role: 'source', every: 1800, varies: 1 },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600, cost: 0.9 },
    { id: 'bedrock', label: 'Bedrock', by: 'system', workers: 8, takes: 6, cost: 0.03 },
    { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 600, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'second', label: 'Second reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
    { id: 'main', label: 'Main branch' },
    { id: 'explain', label: 'Explain the exceptions', by: 'agent', workers: 1, takes: 120 },
    { id: 'inbox', label: 'Inbox', role: 'wait' },
    { id: 'batch', label: 'Batch', role: 'wait', gathers: 10, patience: 1800 },
  ],
  [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'ci' },
    { id: 'e3', from: 'ci', to: 'reviewer' },
    { id: 'e4', from: 'reviewer', to: 'main' },
    { id: 'c1', from: 'agent', to: 'bedrock', role: 'call', times: 4 },
    { id: 'c2', from: 'explain', to: 'inbox', role: 'call' },
    { id: 'e5', from: 'inbox', to: 'second' },
  ],
)

const on = (node: string, set: ScenarioChange['set']): ScenarioChange => ({ target: { node }, set })

describe('a change in words (4.1, rule 7)', () => {
  it('says the examples of the design to the letter', () => {
    expect(describeChange(on('reviewer', { workers: 2 }), graph)).toBe('Reviewer: 2 at once (drawn: 1)')
    expect(describeChange(on('bedrock', { takes: 18 }), graph)).toBe('Bedrock: takes 18 s (drawn: 6 s)')
    expect(describeChange({ target: { edge: 'c2' }, set: { parks: true } }, graph)).toBe('Explain the exceptions frees its place while it asks Inbox')
    expect(describeChange(on('reviewer', skipSet(stationsOf(graph, { node: 'reviewer' })[0])), graph)).toBe('Reviewer is skipped')
    expect(describeChange(on('ci', { outcomes: { passed: 0.6, failed: 0.4 } }), graph)).toBe('CI pipeline: passed 60%, failed 40% (drawn: 80%, 20%)')
  })

  it('says a source like any shape (8.4): "Mail stream: starts work every minute (drawn: every 10 min)", "Mail stream: starts work only when asked"', () => {
    expect(describeChange(on('chat', { every: 900 }), graph)).toBe('Chat message: starts work every 15 min (drawn: every 30 min)')
    expect(describeChange(on('chat', { every: 3600 }), graph)).toBe('Chat message: starts work every hour (drawn: every 30 min)')
    expect(describeChange(on('chat', { every: 0 }), graph)).toBe('Chat message: starts work only when asked (drawn: every 30 min)')
  })

  it('says several numbers of one shape in one line, each with what is drawn', () => {
    expect(describeChange(on('agent', { cost: 0.45, takes: 1200 }), graph)).toBe('Coding agent: costs $0.45 a visit, takes 20 min (drawn: $0.90 a visit, 10 min)')
    expect(describeChange(on('reviewer', { hours: 'always' }), graph)).toBe('Reviewer: works all hours (drawn: office hours)')
    expect(describeChange(on('agent', { workers: 0 }), graph)).toBe('Coding agent: no limit (drawn: 1)')
    expect(describeChange(on('agent', { laps: 2 }), graph)).toBe('Coding agent: gives up after 2 laps (drawn: never)')
    expect(describeChange(on('agent', { fails: 0.1 }), graph)).toBe('Coding agent: crashes in 10% of visits (drawn: 0%)')
    expect(describeChange(on('agent', { resumes: true }), graph)).toBe('Coding agent: carries on where it was after a crash (drawn: starts again)')
    expect(describeChange(on('inbox', { patience: DAY }), graph)).toBe('Inbox: waits at most 1 day (drawn: for ever)')
    expect(describeChange(on('inbox', { holds: 20 }), graph)).toBe('Inbox: holds at most 20 (drawn: no limit)')
    expect(describeChange(on('batch', { gathers: 20, patience: HOUR }), graph)).toBe('Batch: passes on in batches of 20, or after 1 h (drawn: 10, 30 min)')
  })

  it('says how long a batch waits right after its size, whichever of the two the change stored first', () => {
    const asThePlaybookStoresIt = describeChange(on('inbox', { gathers: 20, patience: HOUR }), graph)
    expect(asThePlaybookStoresIt).toBe('Inbox: passes on in batches of 20, or after 1 h (drawn: one by one, for ever)')
    // The same change with its two fields stored the other way round (an operation that reads the line back does).
    expect(describeChange(on('inbox', { patience: HOUR, gathers: 20 }), graph)).toBe(asThePlaybookStoresIt)
    expect(describeChangeHere(on('inbox', { patience: HOUR, gathers: 20 }), graph)).toBe('passes on in batches of 20, or after 1 h (drawn: one by one, for ever)')
    expect(whatIfName([on('inbox', { patience: HOUR, gathers: 20 })], graph)).toBe(whatIfName([on('inbox', { gathers: 20, patience: HOUR })], graph))
    // With another number between or before them the two still stand together, and nothing else moves.
    expect(describeChange(on('batch', { patience: HOUR, holds: 50, gathers: 20 }), graph)).toBe('Batch: holds at most 50, passes on in batches of 20, or after 1 h (drawn: no limit, 10, 30 min)')
    expect(describeChange(on('batch', { gathers: 20, holds: 50, patience: HOUR }), graph)).toBe('Batch: passes on in batches of 20, or after 1 h, holds at most 50 (drawn: 10, 30 min, no limit)')
    // A change that sets one of the two, or neither, is said in the order it is stored, as it always was.
    expect(describeChange(on('agent', { takes: 600, workers: 2 }), graph)).toBe(`Coding agent: ${fieldWords('takes', 600)}, ${fieldWords('workers', 2)} (drawn: ${describeChange(on('agent', { takes: 600 }), graph).split('(drawn: ')[1].slice(0, -1)}, ${describeChange(on('agent', { workers: 2 }), graph).split('(drawn: ')[1].slice(0, -1)})`)
  })

  it('names the outcomes that are drawn when they are not the ones set', () => {
    expect(describeChange(on('ci', { outcomes: { passed: 1 } }), graph)).toBe('CI pipeline: passed 100% (drawn: passed 80%, failed 20%)')
  })

  it('says a shape that is closed, as a fault of the scenario is listed, in the word of the Design tab', () => {
    expect(describeChange(on('bedrock', { hours: 'closed' }), graph)).toBe('Bedrock is closed')
  })

  it('says a connector by the shapes at its ends', () => {
    expect(describeChange({ target: { edge: 'c1' }, set: { times: 8 } }, graph)).toBe('Coding agent to Bedrock: 8 in one visit (drawn: 4)')
    // How often a call is made, in the words of the row "How often" (8.4).
    expect(describeChange({ target: { edge: 'c2' }, set: { share: 0.1 } }, graph)).toBe('Explain the exceptions to Inbox: in 10% of visits (drawn: 100%)')
    expect(describeChangeHere({ target: { edge: 'c2' }, set: { share: 0.1, times: 3 } }, graph)).toBe('in 10% of visits, 3 in one visit (drawn: 100%, 1)')
    expect(describeChange({ target: { edge: 'c2' }, set: { parks: false } }, graph)).toBe('Explain the exceptions keeps its place while it asks Inbox')
  })

  it('says a hand-off’s share as the share of the work it takes: its weight among the ways on for the same outcome', () => {
    const split = graphOf(
      [
        { id: 'src', label: 'Tickets', role: 'source', every: 600 },
        { id: 'router', label: 'Risk router', by: 'code', outcomes: { risky: 0.4, routine: 0.6 } },
        { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 600 },
        { id: 'agents', label: 'Reviewer agents', by: 'agent', workers: 3, takes: 60 },
        { id: 'main', label: 'Main branch' },
      ],
      [
        { id: 'e1', from: 'src', to: 'router' },
        { id: 'people', from: 'router', to: 'reviewer', on: 'risky', share: 30 },
        { id: 'agents', from: 'router', to: 'agents', on: 'risky', share: 70 },
        { id: 'straight', from: 'router', to: 'main', on: 'routine' },
      ],
    )
    // A weight is any number from 0 to 100: 70 beside 70 is half of the risky work, not "7,000%".
    expect(describeChange({ target: { edge: 'people' }, set: { share: 70 } }, split)).toBe('Risk router to Reviewer: share 50% (drawn: 30%)')
    expect(describeChange({ target: { edge: 'people' }, set: { share: 0 } }, split)).toBe('Risk router to Reviewer: share 0% (drawn: 30%)')
    expect(whatIfName([{ target: { edge: 'agents' }, set: { share: 30 } }], split)).toBe('Risk router to Reviewer agents: share 50%')
    // The only way on for its outcome takes all of it, whatever it weighs.
    expect(describeChange({ target: { edge: 'straight' }, set: { share: 0.5 } }, split)).toBe('Risk router to Main branch: share 100% (drawn: 100%)')
    expect(describeChange({ target: { edge: 'e3' }, set: { share: 0.5 } }, graph)).toBe('CI pipeline to Reviewer: share 100% (drawn: 100%)')
    // The outcome a hand-off asks for, in the words of the row "When" (8.4).
    expect(describeChange({ target: { edge: 'straight' }, set: { on: 'risky' } }, split)).toBe('Risk router to Main branch: when it ends as risky (drawn: it ends as routine)')
    expect(describeChange({ target: { edge: 'straight' }, set: { on: '' } }, split)).toBe('Risk router to Main branch: for any way that has no connector of its own (drawn: it ends as routine)')
    expect(describeChange({ target: { edge: 'e1' }, set: { on: 'changed' } }, split)).toBe('Tickets to Risk router: when it ends as sent back with changes (drawn: any way that has no connector of its own)')
  })

  it('says a change on a concept of every shape of it, and "mixed" where they are drawn differently', () => {
    expect(describeChange({ target: { concept: 'reviewer' }, set: { workers: 2 } }, graph)).toBe('Every Reviewer: 2 at once (drawn: 1)')
    expect(describeChange({ target: { concept: 'reviewer' }, set: { outcomes: { approved: 1 } } }, graph)).toBe('Every Reviewer: approved 100% (drawn: mixed)')
  })

  it('says a change whose shape is gone of "(a shape that is gone)", with nothing drawn (rule 11 until the model does it)', () => {
    expect(describeChange(on('nobody', { workers: 2 }), graph)).toBe('(a shape that is gone): 2 at once')
    expect(describeChange({ target: { edge: 'nothing' }, set: { parks: true } }, graph)).toBe('(a connector that is gone): frees its place while it waits')
    expect(describeChange({ target: { node: 'reviewer', diagram: 'elsewhere' }, set: { workers: 2 } }, graph)).toBe('(a shape that is gone): 2 at once')
  })
})

describe('a label that names several takes the plural', () => {
  const many = graphOf(
    [
      { id: 'tickets', label: 'New webhooks', concept: 'webhook', role: 'source', every: 600 },
      { id: 'agents', label: 'Coding agents', concept: 'ephemeral-agent', by: 'agent', workers: 4, takes: 600 },
      { id: 'reviewers', label: 'Reviewers', concept: 'reviewer', by: 'person', workers: 2, takes: 1200, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
      { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
      { id: 'ledgers', label: 'Fetch ledgers', concept: 'code-step', by: 'code', takes: 5 },
      { id: 'tests', label: 'Unit tests', concept: 'unit-tests', by: 'code', workers: 4, takes: 180 },
      { id: 'plain', label: 'Tickets', by: 'agent', workers: 1, takes: 60 },
      { id: 'inbox', label: 'Inbox', role: 'wait' },
    ],
    [
      { id: 'e1', from: 'tickets', to: 'agents' },
      { id: 'e2', from: 'agents', to: 'reviewers' },
      { id: 'e3', from: 'reviewers', to: 'reviewer' },
      { id: 'e4', from: 'reviewer', to: 'ledgers' },
      { id: 'e5', from: 'ledgers', to: 'tests' },
      { id: 'e6', from: 'tests', to: 'plain' },
      { id: 'ask', from: 'agents', to: 'inbox', role: 'call' },
      { id: 'ask2', from: 'plain', to: 'inbox', role: 'call' },
    ],
  )
  const skip = (node: string): ScenarioChange => ({ target: { node }, set: skipSet(stationsOf(many, { node })[0]) })

  it('when its last word is the plural of what the shape is: "Reviewers are skipped"', () => {
    expect(describeChange(skip('reviewers'), many)).toBe('Reviewers are skipped')
    expect(describeChange(skip('agents'), many)).toBe('Coding agents are skipped')
    expect(describeChange({ target: { node: 'reviewers' }, set: { hours: 'closed' } }, many)).toBe('Reviewers are closed')
    expect(describeChange({ target: { node: 'tickets' }, set: { every: 300 } }, many)).toBe('New webhooks: starts work every 5 min (drawn: every 10 min)')
    expect(describeChange({ target: { node: 'tickets' }, set: { every: 0 } }, many)).toBe('New webhooks: starts work only when asked (drawn: every 10 min)')
    expect(describeChange({ target: { edge: 'ask' }, set: { parks: true } }, many)).toBe('Coding agents free their place while they ask Inbox')
    expect(describeChange({ target: { edge: 'ask' }, set: { parks: false } }, many)).toBe('Coding agents keep their place while they ask Inbox')
    expect(whatIfName([skip('reviewers'), skip('agents')], many)).toBe('Reviewers are skipped and 1 more')
    expect(describeChangeHere(skip('reviewers'), many)).toBe('skipped')
    expect(describeChangeHere({ target: { node: 'tickets' }, set: { every: 300 } }, many)).toBe('starts work every 5 min (drawn: every 10 min)')
    // A list of numbers has no verb to agree.
    expect(describeChange({ target: { node: 'reviewers' }, set: { workers: 3 } }, many)).toBe('Reviewers: 3 at once (drawn: 2)')
  })

  it('and not otherwise: one shape, a step named by what it does, a label with no concept to tell by', () => {
    expect(describeChange(skip('reviewer'), many)).toBe('Reviewer is skipped')
    // "Fetch ledgers" is one step, as "Explain the exceptions" is in rule 7's own example.
    expect(describeChange(skip('ledgers'), many)).toBe('Fetch ledgers is skipped')
    // The concept's own name ends in an "s": nothing certain.
    expect(describeChange(skip('tests'), many)).toBe('Unit tests is skipped')
    expect(describeChange(skip('plain'), many)).toBe('Tickets is skipped')
    expect(describeChange({ target: { edge: 'ask2' }, set: { parks: true } }, many)).toBe('Tickets frees its place while it asks Inbox')
    // A change on a concept with several shapes is said of every one: singular.
    expect(describeChange({ target: { concept: 'reviewer' }, set: skipSet(stationsOf(many, { node: 'reviewer' })[0]) }, many)).toBe('Every Reviewer is skipped')
  })
})

describe('the name a what-if gets by itself (4.1, rule 6)', () => {
  it('is its first change in words, without what is drawn', () => {
    expect(whatIfName([on('reviewer', { workers: 2 })], graph)).toBe('Reviewer: 2 at once')
    expect(whatIfName([on('chat', { every: 900 })], graph)).toBe('Chat message: starts work every 15 min')
    expect(whatIfName([{ target: { edge: 'c2' }, set: { parks: true } }], graph)).toBe('Explain the exceptions frees its place while it asks Inbox')
  })

  it('says how many more there are', () => {
    const changes = [on('reviewer', { workers: 2 }), on('bedrock', { takes: 18 }), on('ci', { takes: 60 })]
    expect(whatIfName(changes.slice(0, 2), graph)).toBe('Reviewer: 2 at once and 1 more')
    expect(whatIfName(changes, graph)).toBe('Reviewer: 2 at once and 2 more')
  })

  it('is never longer than a file keeps', () => {
    const long = graphOf([{ id: 'a', label: 'The reviewer who reads every change of the payments team twice', by: 'person', workers: 1 }], [])
    const name = whatIfName([on('a', { workers: 2 }), on('a', { takes: 5 })], long)
    expect(name.length).toBeLessThanOrEqual(60)
    expect(name.endsWith('… and 1 more')).toBe(true)
  })

  it('has a name for a what-if with nothing in it, and the line it says then', () => {
    expect(whatIfName([], graph)).toBe('New what-if')
    expect(whatIfLines({ changes: [] }, graph)).toEqual(['Nothing in it yet.'])
    expect(whatIfLines({ changes: [on('reviewer', { workers: 2 }), on('bedrock', { takes: 18 })] }, graph)).toEqual(['Reviewer: 2 at once (drawn: 1)', 'Bedrock: takes 18 s (drawn: 6 s)'])
  })
})

describe('a number in words', () => {
  it('says the three of the brief', () => {
    expect(fieldWords('workers', 2)).toBe('2 at once')
    expect(fieldWords('takes', 18)).toBe('takes 18 s')
    expect(fieldWords('every', 900)).toBe('starts work every 15 min')
  })

  it('says every property a change can set', () => {
    expect(fieldWords('workers', 0)).toBe('no limit')
    expect(fieldWords('workers', 1250)).toBe('1,250 at once')
    expect(fieldWords('every', 86_400)).toBe('starts work every day')
    expect(fieldWords('every', 0)).toBe('starts work only when asked')
    // After "drawn:" what happens has been said: how often alone.
    expect([fieldWords('every', 900, true), fieldWords('every', 0, true)]).toEqual(['every 15 min', 'only when asked'])
    expect(fieldWords('hours', 'always')).toBe('works all hours')
    expect(fieldWords('hours', 'office')).toBe('works office hours')
    expect(fieldWords('hours', 'closed')).toBe('is closed')
    expect(fieldWords('varies', 0.3)).toBe('varies a little')
    expect(fieldWords('holds', 20)).toBe('holds at most 20')
    expect(fieldWords('patience', 86_400)).toBe('waits at most 1 day')
    expect(fieldWords('patience', 0)).toBe('waits for ever')
    expect(fieldWords('gathers', 20)).toBe('passes on in batches of 20')
    expect(fieldWords('gathers', 0)).toBe('passes on one by one')
    expect(fieldWords('joins', true)).toBe('waits for every part')
    expect(fieldWords('outcomes', { passed: 0.67, failed: 0.33 })).toBe('passed 67%, failed 33%')
    expect(fieldWords('outcomes', { timedOut: 1 })).toBe('timed out 100%')
    expect(fieldWords('outcomes', {})).toBe('always done')
    expect(fieldWords('sends', 'all')).toBe('sends to every way on')
    expect(fieldWords('laps', 5)).toBe('gives up after 5 laps')
    expect(fieldWords('laps', 3)).toBe('gives up after 3 laps')
    expect(fieldWords('laps', 1)).toBe('gives up after 1 lap')
    expect(fieldWords('laps', 0)).toBe('never gives up')
    expect(fieldWords('flaws', 0.1)).toBe('makes 10% of visits flawed')
    expect(fieldWords('flaws', 0)).toBe('makes no visit flawed')
    expect(fieldWords('catches', 0.5)).toBe('catches 50% of flawed work')
    expect(fieldWords('catches', 0)).toBe('catches no flawed work')
    expect(fieldWords('only', '')).toBe('takes any kind of work')
    expect(fieldWords('fails', 0.02)).toBe('crashes in 2% of visits')
    expect(fieldWords('makes', 'pull-request')).toBe('turns work into pull requests')
    expect(fieldWords('cost', 1.8)).toBe('costs $1.80 a visit')
    expect(fieldWords('costPerHour', 0.5)).toBe('costs $0.50 an hour')
    expect(fieldWords('tokens', 30_000)).toBe('uses 30,000 tokens')
    expect(fieldWords('budget', 250)).toBe('may spend $250 in a run')
    expect(fieldWords('by', 'person')).toBe('done by a person')
    expect(fieldWords('role', 'wait')).toBe('holds work')
    expect(fieldWords('share', 0.1)).toBe('share 10%')
    expect(fieldWords('times', 8)).toBe('8 in one visit')
    expect(fieldWords('parks', true)).toBe('frees its place while it waits')
  })
})

describe('a rate (7.7)', () => {
  it('is said by the hour when the run lasts two days or less, or when it is over 100 a day', () => {
    expect(rateUnit(8 * HOUR, 60)).toBe('hour')
    expect(rateUnit(2 * DAY, 10)).toBe('hour')
    expect(rateUnit(5 * DAY, 54)).toBe('day')
    expect(rateUnit(5 * DAY, 100)).toBe('day')
    expect(rateUnit(5 * DAY, 139)).toBe('hour')
  })

  it('says the two of the design', () => {
    expect(rate(270, 5 * DAY, 'day')).toBe('54 a day')
    expect(rate(696, 5 * DAY, 'hour')).toBe('5.8 an hour')
  })

  it('keeps two figures that say something, and whole numbers from ten up', () => {
    expect(rate(20, 8 * HOUR, 'hour')).toBe('2.5 an hour')
    expect(rate(62, 5 * DAY, 'day')).toBe('12 a day')
    expect(rate(64, 5 * DAY, 'day')).toBe('13 a day')
    expect(rate(40, 8 * HOUR, 'hour')).toBe('5 an hour')
    expect(rate(1, 2 * DAY, 'day')).toBe('0.5 a day')
    expect(rate(1, 30 * DAY, 'day')).toBe('0.033 a day')
    expect(rate(60_000, DAY, 'day')).toBe('60,000 a day')
    expect(rate(0, DAY, 'day')).toBe('0 a day')
    expect(rate(5, 0, 'hour')).toBe('0 an hour')
  })

  it('says the two rates of one sentence in the unit of the larger (walks 1 and 2)', () => {
    // Walk 1: "5.8 an hour arrive there, 4.9 leave". A week, and 139 a day is over 100.
    expect(ratePair(696, 588, 5 * DAY)).toEqual(['5.8 an hour', '4.9 an hour'])
    // Walk 2: "54 a day arrive there, 12 a day leave".
    expect(ratePair(270, 60, 5 * DAY)).toEqual(['54 a day', '12 a day'])
    expect(ratePair(60, 270, 5 * DAY)).toEqual(['12 a day', '54 a day'])
    // The smaller one alone would be said by the day: it takes the larger one's unit.
    expect(ratePair(696, 60, 5 * DAY)).toEqual(['5.8 an hour', '0.5 an hour'])
    expect(ratePair(20, 12, 8 * HOUR)).toEqual(['2.5 an hour', '1.5 an hour'])
  })
})

describe('small words', () => {
  it('says how many times as much', () => {
    expect(timesWords(2)).toBe('Twice')
    expect(timesWords(4)).toBe('4 times')
    expect(timesWords(64)).toBe('64 times')
    expect(timesWords(0.5)).toBe('Half')
    // A whole factor is a count and is written as one; one that is not whole keeps its decimals.
    expect(timesWords(1250)).toBe('1,250 times')
    expect(timesWords(1.5)).toBe('1.5 times')
    expect(timesWords(1.333333)).toBe('1.33 times')
    expect(timesWords(0)).toBe('0 times')
  })

  it('says which one, and how many, in letters up to twelve', () => {
    expect(ordinal(3)).toBe('third')
    expect(ordinal(4)).toBe('fourth')
    expect(ordinal(12)).toBe('twelfth')
    expect(ordinal(13)).toBe('13th')
    expect(ordinal(21)).toBe('21st')
    expect(ordinal(22)).toBe('22nd')
    expect(numberWord(2)).toBe('two')
    expect(numberWord(12)).toBe('twelve')
    expect(numberWord(13)).toBe('13')
    expect(numberWord(1250)).toBe('1,250')
  })
})

describe('what a change names', () => {
  it('finds shapes as the engine matches them: by shape, by concept, in the diagram named', () => {
    expect(stationsOf(graph, { node: 'reviewer' }).map((station) => station.id)).toEqual(['reviewer'])
    expect(stationsOf(graph, { concept: 'reviewer' }).map((station) => station.id)).toEqual(['reviewer', 'second'])
    expect(stationsOf(graph, { node: 'reviewer', diagram: 'elsewhere' })).toEqual([])
    expect(stationsOf(graph, { edge: 'e1' })).toEqual([])
    expect(linkOf(graph, { edge: 'c2' })?.id).toBe('c2')
    expect(linkOf(graph, { edge: 'nothing' })).toBeNull()
  })

  it('finds a shape of a diagram inside another shape under every shape that opens it', () => {
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'one', inside: 'inner' },
        { id: 'two', inside: 'inner' },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
      ],
      { inner: { shapes: [{ id: 'in', role: 'source' }, { id: 'step', takes: 5 }], connectors: [{ id: 'ie', from: 'in', to: 'step' }] } },
    )
    const nested = readFactory(doc)
    expect(stationsOf(nested, { node: 'step', diagram: 'inner' }).map((station) => station.id)).toEqual(['one/step', 'two/step'])
    expect(stationsOf(nested, { node: 'step' })).toEqual([])
    expect(linkOf(nested, { edge: 'ie', diagram: 'inner' })?.id).toBe('one/ie')
  })

  it('says where a shape of a diagram inside another shape is', () => {
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'one', label: 'Always-on agent', inside: 'inner' },
        { id: 'two', label: 'Chief of staff', inside: 'inner' },
        { id: 'solo', label: 'Coding agent', inside: 'own' },
        { id: 'bedrock', label: 'Bedrock', workers: 8, takes: 6 },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
        { id: 'e3', from: 'two', to: 'solo' },
        { id: 'e4', from: 'solo', to: 'bedrock' },
      ],
      {
        inner: {
          shapes: [{ id: 'in', role: 'source' }, { id: 'loop', label: 'Agent loop', by: 'agent', takes: 30 }, { id: 'bedrock', label: 'Bedrock', workers: 8, takes: 6 }],
          connectors: [{ id: 'ie', from: 'in', to: 'loop' }, { id: 'ic', from: 'loop', to: 'bedrock', role: 'call' }],
        },
        own: { shapes: [{ id: 'in', role: 'source' }, { id: 'plan', label: 'Planning', takes: 30 }], connectors: [{ id: 'oe', from: 'in', to: 'plan' }] },
      },
    )
    const nested = readFactory(doc)
    // The same name twice in one what-if: the one inside says so, and how many shapes open its diagram.
    expect(describeChange({ target: { node: 'bedrock' }, set: { takes: 18 } }, nested)).toBe('Bedrock: takes 18 s (drawn: 6 s)')
    expect(describeChange({ target: { node: 'bedrock', diagram: 'inner' }, set: { takes: 18 } }, nested)).toBe('Bedrock inside Always-on agent and 1 more: takes 18 s (drawn: 6 s)')
    expect(describeChange({ target: { node: 'plan', diagram: 'own' }, set: { takes: 60 } }, nested)).toBe('Planning inside Coding agent: takes 1 min (drawn: 30 s)')
    expect(describeChange({ target: { edge: 'ic', diagram: 'inner' }, set: { parks: true } }, nested)).toBe('Agent loop inside Always-on agent and 1 more frees its place while it asks Bedrock')
    expect(describeChange({ target: { edge: 'ic', diagram: 'inner' }, set: { times: 3 } }, nested)).toBe('Agent loop to Bedrock inside Always-on agent and 1 more: 3 in one visit (drawn: 1)')
    expect(whatIfName([{ target: { node: 'plan', diagram: 'own' }, set: { takes: 60 } }], nested)).toBe('Planning inside Coding agent: takes 1 min')
  })

  it('knows "Skip it" from any other set of numbers', () => {
    const skip = skipSet(stationsOf(graph, { node: 'reviewer' })[0])
    expect(isSkipped(skip)).toBe(true)
    expect(isSkipped({ ...skip, workers: 2 })).toBe(false)
    expect(isSkipped({ workers: 0, takes: 0 })).toBe(false)
    expect(isSkipped({ parks: true })).toBe(false)
  })
})

describe('a change read on its shape or connector, without its name (for a plate)', () => {
  const plated = graphOf(
    [
      { id: 'chat', label: 'Chat message', role: 'source', every: 1800 },
      { id: 'agent', label: 'Explain the exceptions', by: 'agent', workers: 1, takes: 600 },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
      { id: 'bedrock', label: 'Bedrock', by: 'system', workers: 8, takes: 6 },
      { id: 'inbox', label: 'Inbox', role: 'wait' },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'reviewer' },
      { id: 'c1', from: 'agent', to: 'bedrock', role: 'call', times: 3 },
      { id: 'ask', from: 'agent', to: 'inbox', role: 'call' },
    ],
  )
  const skip = { by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', outcomes: {}, cost: 0, costPerHour: 0, tokens: 0, fails: 0 } as const
  const forms: ReadonlyArray<[ScenarioChange, string, string]> = [
    [{ target: { node: 'reviewer' }, set: { workers: 2 } }, 'Reviewer: 2 at once (drawn: 1)', '2 at once (drawn: 1)'],
    [{ target: { node: 'bedrock' }, set: { takes: 18 } }, 'Bedrock: takes 18 s (drawn: 6 s)', 'takes 18 s (drawn: 6 s)'],
    [{ target: { node: 'reviewer' }, set: skip }, 'Reviewer is skipped', 'skipped'],
    [{ target: { node: 'reviewer' }, set: { hours: 'closed' } }, 'Reviewer is closed', 'closed'],
    [{ target: { node: 'chat' }, set: { every: 900 } }, 'Chat message: starts work every 15 min (drawn: every 30 min)', 'starts work every 15 min (drawn: every 30 min)'],
    [{ target: { node: 'chat' }, set: { every: 0 } }, 'Chat message: starts work only when asked (drawn: every 30 min)', 'starts work only when asked (drawn: every 30 min)'],
    [{ target: { edge: 'c1' }, set: { times: 5 } }, 'Explain the exceptions to Bedrock: 5 in one visit (drawn: 3)', '5 in one visit (drawn: 3)'],
    [{ target: { edge: 'ask' }, set: { parks: true } }, 'Explain the exceptions frees its place while it asks Inbox', 'frees its place while it asks Inbox'],
    [{ target: { node: 'nobody' }, set: { workers: 2 } }, '(a shape that is gone): 2 at once', '2 at once'],
  ]

  it.each(forms)('%j', (change, whole, here) => {
    expect(describeChange(change, plated)).toBe(whole)
    expect(describeChangeHere(change, plated)).toBe(here)
  })
})

describe('a worker that a blueprint’s stage holds is said as the agent it is', () => {
  const blueprint = readFactory(
    applyOps(createDocument('A blueprint'), [
      { op: 'addShape', id: 'build', concept: 'open-factory-stage', label: 'Build' },
      { op: 'addShape', id: 'coder', concept: 'open-factory-worker', label: 'Coder' },
      { op: 'addShape', id: 'runner', concept: 'open-factory-runner', label: 'Linux runner' },
      { op: 'connect', from: 'build', to: 'coder' },
      { op: 'connect', from: 'coder', to: 'runner' },
    ]).doc,
  )

  it('says how many it does at once, and leaves out the time to get one, which no run uses', () => {
    expect(describeChange({ target: { node: 'coder' }, set: { workers: 1, takes: 600 } }, blueprint)).toBe('Coder: 1 at once (drawn: 1)')
    expect(whatIfName([{ target: { node: 'coder' }, set: { workers: 2 } }], blueprint)).toBe('Coder: 2 at once')
  })

  it('says a change of its time alone in the words of a shape that works', () => {
    expect(describeChange({ target: { node: 'coder' }, set: { takes: 300 } }, blueprint)).toBe('Coder: takes 5 min (drawn: 10 min)')
  })

  it('keeps the runner that the worker holds a machine', () => {
    expect(describeChange({ target: { node: 'runner' }, set: { workers: 5 } }, blueprint)).toMatch(/^Linux runner: 5 machines \(drawn: \d+\)$/)
  })
})

describe('a computer’s numbers have the names the card gives them', () => {
  const pool = graphOf(
    [
      { id: 'src', role: 'source', every: 600 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 600 },
      { id: 'computers', label: 'Cloud computers', concept: 'computer', by: 'system', workers: 10, takes: 10 },
      { id: 'licence', label: 'Licence', by: 'system', workers: 1, takes: 0 },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'u1', from: 'agent', to: 'computers', role: 'uses' },
      { id: 'u2', from: 'agent', to: 'licence', role: 'uses' },
    ],
  )

  it('says machines, and to get one', () => {
    expect(describeChange({ target: { node: 'computers' }, set: { workers: 5 } }, pool)).toBe('Cloud computers: 5 machines (drawn: 10)')
    expect(describeChange({ target: { node: 'computers' }, set: { takes: 120 } }, pool)).toBe('Cloud computers: 2 min to get one (drawn: 10 s)')
    expect(describeChange({ target: { node: 'computers' }, set: { workers: 1 } }, pool)).toBe('Cloud computers: 1 machine (drawn: 10)')
    // Anything a uses connector ends at is used as a computer is.
    expect(describeChange({ target: { node: 'licence' }, set: { workers: 3 } }, pool)).toBe('Licence: 3 machines (drawn: 1)')
    expect(whatIfName([{ target: { node: 'computers' }, set: { workers: 5 } }], pool)).toBe('Cloud computers: 5 machines')
    // A shape that works keeps the plain words.
    expect(describeChange({ target: { node: 'agent' }, set: { workers: 5 } }, pool)).toBe('Coding agent: 5 at once (drawn: 4)')
    expect(isComputer(pool, stationsOf(pool, { node: 'computers' })[0])).toBe(true)
    expect(isComputer(pool, stationsOf(pool, { node: 'licence' })[0])).toBe(true)
    expect(isComputer(pool, stationsOf(pool, { node: 'agent' })[0])).toBe(false)
  })
})

describe('the words of a number are the Design tab’s (the specification’s 8.4): the product says a number one way', () => {
  it('says flawed work, what a check catches and what a hand-off takes', () => {
    expect(describeChange(on('agent', { flaws: 0.1 }), graph)).toBe(`Coding agent: makes 10% of visits flawed (drawn: ${formatShare(stationsOf(graph, { node: 'agent' })[0].flaws)})`)
    expect(describeChange(on('reviewer', { catches: 0.5 }), graph)).toBe(`Reviewer: catches 50% of flawed work (drawn: ${formatShare(stationsOf(graph, { node: 'reviewer' })[0].catches)})`)
    expect(describeChange({ target: { edge: 'e2' }, set: { only: 'pull-request' } }, graph)).toBe('Coding agent to CI pipeline: takes only pull requests (drawn: any kind of work)')
    expect(describeChange({ target: { edge: 'e2' }, set: { only: '' } }, graph)).toBe('Coding agent to CI pipeline: takes any kind of work (drawn: any kind of work)')
    expect(describeChangeHere({ target: { edge: 'e2' }, set: { only: 'pull-request' } }, graph)).toBe('takes only pull requests (drawn: any kind of work)')
    // None of the three falls through to the property's own name and its value any more ("flaws 0.1").
    for (const [field, value] of [['flaws', 0.1], ['catches', 0.5], ['only', 'task']] as const) expect(fieldWords(field, value)).not.toBe(`${field} ${value}`)
    expect(fieldWords('only', 'task')).toBe('takes only tasks')
  })

  it('says a waiting place, a batch, laps and hours in Build’s words', () => {
    expect(describeChange(on('inbox', { patience: HOUR }), graph)).toBe('Inbox: waits at most 1 h (drawn: for ever)')
    expect(describeChange(on('batch', { patience: HOUR }), graph)).toBe('Batch: or after 1 h (drawn: 30 min)')
    expect(describeChange(on('batch', { gathers: 20 }), graph)).toBe('Batch: passes on in batches of 20 (drawn: 10)')
    expect(describeChange(on('agent', { laps: 3 }), graph)).toBe('Coding agent: gives up after 3 laps (drawn: never)')
    expect(describeChange(on('reviewer', { hours: 'always' }), graph)).toBe('Reviewer: works all hours (drawn: office hours)')
    expect(describeChange(on('bedrock', { hours: 'office' }), graph)).toBe('Bedrock: works office hours (drawn: all hours)')
    expect(describeChange(on('reviewer', { hours: 'closed' }), graph)).toBe('Reviewer is closed')
    expect(describeChange(on('reviewer', { workers: 2, hours: 'closed' }), graph)).toBe('Reviewer: 2 at once, is closed (drawn: 1, office hours)')
  })

  it('says a sum of money, tokens, a crash and a budget as the rows of "In a run" do', () => {
    expect(describeChange(on('agent', { cost: 0.9 }), graph)).toBe('Coding agent: costs $0.90 a visit (drawn: $0.90 a visit)')
    expect(describeChange(on('agent', { costPerHour: 0.5 }), graph)).toBe('Coding agent: costs $0.50 an hour (drawn: $0 an hour)')
    expect(describeChange(on('agent', { tokens: 60_000 }), graph)).toBe('Coding agent: uses 60,000 tokens (drawn: 0 tokens)')
    expect(describeChange(on('agent', { fails: 0.02 }), graph)).toBe('Coding agent: crashes in 2% of visits (drawn: 0%)')
    expect(describeChange(on('agent', { budget: 500 }), graph)).toBe('Coding agent: may spend $500 in a run (drawn: no limit)')
    expect(describeChange(on('agent', { sends: 'all' }), graph)).toBe('Coding agent: sends to every way on (drawn: one of the ways on)')
    expect(describeChange({ target: { edge: 'c1' }, set: { times: 8 } }, graph)).toBe('Coding agent to Bedrock: 8 in one visit (drawn: 4)')
    // A count is written as every count is: its thousands grouped.
    expect(describeChange(on('agent', { workers: 1250 }), graph)).toBe('Coding agent: 1,250 at once (drawn: 1)')
    expect(describeChange(on('inbox', { holds: 1250 }), graph)).toBe('Inbox: holds at most 1,250 (drawn: no limit)')
  })

  it('says how many times a call is made as the row "Times" does: "8 in one visit"', () => {
    expect(describeChange({ target: { edge: 'c1' }, set: { times: 1 } }, graph)).toBe('Coding agent to Bedrock: 1 in one visit (drawn: 4)')
    expect(describeChange({ target: { edge: 'c1' }, set: { times: 1250 } }, graph)).toBe('Coding agent to Bedrock: 1,250 in one visit (drawn: 4)')
    expect(describeChangeHere({ target: { edge: 'c1' }, set: { times: 8 } }, graph)).toBe('8 in one visit (drawn: 4)')
    expect(whatIfName([{ target: { edge: 'c1' }, set: { times: 8 } }], graph)).toBe('Coding agent to Bedrock: 8 in one visit')
    // With how often it is made, each in the words of its row: "How often", then "Times".
    expect(describeChange({ target: { edge: 'c1' }, set: { share: 0.5, times: 8 } }, graph)).toBe('Coding agent to Bedrock: in 50% of visits, 8 in one visit (drawn: 100%, 4)')
    // "8 times" is how many times as much ("4 times the work"), never how often a call is made.
    for (const times of [1, 2, 8]) expect(fieldWords('times', times)).not.toMatch(/\btimes?$/)
  })

  it('says the kind of work a shape is given as the rows "Turns it into" and "Sends" do', () => {
    // A shape that works: what it turns work into; the empty kind is the row’s "It leaves as it came".
    expect(describeChange(on('agent', { makes: 'pull-request' }), graph)).toBe('Coding agent: turns work into pull requests (drawn: as it came)')
    expect(describeChange(on('agent', { makes: '' }), graph)).toBe('Coding agent: leaves work as it came (drawn: as it came)')
    expect(describeChangeHere(on('agent', { makes: 'task' }), graph)).toBe('turns work into tasks (drawn: as it came)')
    const writer = graphOf(
      [
        { id: 'src', label: 'Mail stream', role: 'source', makes: 'message', every: 600 },
        { id: 'writer', label: 'Writer', by: 'agent', workers: 1, takes: 60, makes: 'pull-request' },
      ],
      [{ id: 'e1', from: 'src', to: 'writer' }],
    )
    expect(describeChange(on('writer', { makes: '' }), writer)).toBe('Writer: leaves work as it came (drawn: pull requests)')
    expect(describeChange(on('writer', { makes: 'task' }), writer)).toBe('Writer: turns work into tasks (drawn: pull requests)')
    // A shape that starts work: what it sends.
    expect(describeChange(on('src', { makes: 'pull-request' }), writer)).toBe('Mail stream: sends pull requests (drawn: messages)')
    expect(describeChangeHere(on('src', { makes: 'task' }), writer)).toBe('sends tasks (drawn: messages)')
    expect(whatIfName([on('src', { makes: 'pull-request' })], writer)).toBe('Mail stream: sends pull requests')
    // "makes" is the verb of flawed visits alone.
    const said = [on('agent', { makes: 'pull-request' }), on('agent', { makes: '' })].map((change) => describeChange(change, graph)).join(' | ')
    expect(said).not.toMatch(/\bmakes\b|passes work on/)
    expect(describeChange(on('agent', { flaws: 0.1 }), graph)).toMatch(/^Coding agent: makes 10% of visits flawed /)
  })

  it('says a number that is 0 the same way in the line and after "drawn:"', () => {
    // "Holds at most" and "May spend": 0 reads "no limit" (8.4), not "any number" beside "no limit".
    expect(describeChange(on('inbox', { holds: 0 }), graph)).toBe('Inbox: no limit to what it holds (drawn: no limit)')
    expect(describeChange(on('agent', { budget: 0 }), graph)).toBe('Coding agent: no limit to what it may spend (drawn: no limit)')
    expect(describeChange(on('agent', { workers: 0 }), graph)).toBe('Coding agent: no limit (drawn: 1)')
    expect(describeChange(on('inbox', { patience: 0 }), graph)).toBe('Inbox: waits for ever (drawn: for ever)')
    expect(describeChange(on('batch', { gathers: 0 }), graph)).toBe('Batch: passes on one by one (drawn: 10)')
    expect(describeChange(on('agent', { laps: 0 }), graph)).toBe('Coding agent: never gives up (drawn: never)')
    for (const [field, zero] of [['holds', 'no limit'], ['budget', 'no limit'], ['workers', 'no limit'], ['patience', 'for ever'], ['gathers', 'one by one'], ['laps', 'never']] as const) {
      expect(fieldWords(field, 0), field).toContain(zero)
    }
    expect([fieldWords('holds', 0), fieldWords('budget', 0)].join(' | ')).not.toMatch(/any number|any amount/)
  })

  it('never says "out of action", "arrives", "stops sending", "gathers" or "may try"', () => {
    const fields: Array<[string, unknown]> = [['hours', 'closed'], ['every', 600], ['every', 0], ['gathers', 20], ['laps', 3], ['patience', 3600]]
    const said = [...fields.map(([field, value]) => fieldWords(field, value)), describeChange(on('chat', { every: 60 }), graph), describeChange(on('chat', { every: 0 }), graph), describeChange(on('bedrock', { hours: 'closed' }), graph)].join(' | ')
    expect(said).not.toMatch(/out of action|arrives|stops sending|gathers|may try/)
    expect(describeChange(on('chat', { every: 60 }), graph)).toBe('Chat message: starts work every minute (drawn: every 30 min)')
  })

  it('counts pieces of work by what they are', () => {
    expect(workWords(7, 'pull-request', graph)).toBe('7 pull requests')
    expect(workWords(1, 'pull-request', graph)).toBe('1 pull request')
    expect(workWords(1250, 'task', graph)).toBe('1,250 tasks')
    expect(workWords(7, null, graph)).toBe('7 pieces of work')
    expect(workWords(1, null, graph)).toBe('1 piece of work')
    expect(workWords(3, 'a kind nobody knows', graph)).toBe('3 pieces of work')
  })
})

describe('"Skip it" with and without `catches` (10.6, rule 9)', () => {
  const station = stationsOf(graph, { node: 'reviewer' })[0]

  it('is the specification’s set to the letter, and is read as a skip', () => {
    expect(skipSet(station)).toEqual({ by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', outcomes: { approved: 1 }, cost: 0, costPerHour: 0, tokens: 0, fails: 0, catches: 0 })
    expect(isSkipped(skipSet(station))).toBe(true)
  })

  it('still reads a set kept before the revision, which has no `catches`, as a skip', () => {
    const { catches: _catches, ...before } = skipSet(station)
    expect(isSkipped(before)).toBe(true)
    expect(describeChange(on('reviewer', before), graph)).toBe('Reviewer is skipped')
  })

  it('does not read a shape that still catches flawed work as skipped', () => {
    expect(isSkipped({ ...skipSet(station), catches: 0.5 })).toBe(false)
  })
})

describe('a rate is the words folder’s (src/factory/words/rate.ts): the three names here only call it', () => {
  it('has the shared rule for the unit', () => {
    for (const length of [HOUR, 8 * HOUR, 2 * DAY, 2 * DAY + 1, 5 * DAY, 30 * DAY]) {
      for (const perDay of [0, 1, 54, 100, 100.5, 139, 5000]) expect(rateUnit(length, perDay), `${length} ${perDay}`).toBe(sharedRateUnit(length, perDay))
    }
  })

  it('says what `formatRate` and `formatRates` say, to the letter: under one of the unit, from one up, and for nothing', () => {
    for (const unit of ['hour', 'day'] as const) {
      const per = unit === 'hour' ? HOUR : DAY
      for (const value of [0, 0.001, 0.033, 0.25, 0.5, 0.994, 0.996, 1, 1.04, 1.06, 2.5, 5.8, 9.94, 9.96, 10, 12, 54, 99.6, 139, 1250, 57_567]) {
        const over = 5 * DAY
        const count = (value * over) / per
        expect(rate(count, over, unit), `${value} ${unit}`).toBe(formatRate(count, over, unit))
      }
      expect(rate(5, 0, unit)).toBe(formatRate(5, 0, unit))
      expect(rate(Number.NaN, DAY, unit)).toBe(formatRate(Number.NaN, DAY, unit))
    }
    for (const [a, b, over] of [[270, 60, 5 * DAY], [60, 270, 5 * DAY], [696, 588, 5 * DAY], [696, 60, 5 * DAY], [20, 12, 8 * HOUR], [0, 0, DAY], [1, 0, 30 * DAY]] as const) {
      expect(ratePair(a, b, over), `${a} ${b} ${over}`).toEqual(formatRates(a, b, over))
    }
  })

  it('says one arrival in a month as a rate and not as none', () => {
    expect(rate(1, 30 * DAY, 'day')).toBe('0.033 a day')
    expect(rate(1, 4 * DAY, 'day')).toBe('0.25 a day')
  })
})
