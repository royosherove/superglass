import { describe, expect, it } from 'vitest'
import type { MeasureId, ScenarioCheck } from '../../model/types'
import { measure, MEASURES, simulate } from '../engine'
import { doorway, lineWithReviewer } from '../engine/testcases'
import { DAY, factory, HOUR, scenario } from '../engine/testkit'
import { formatCount, formatMeasure, formatMoney, formatSpan } from '../words'
import {
  countOf,
  endedWords,
  expectedWords,
  listWords,
  measureAt,
  noWayOnWords,
  placesWords,
  placeWords,
  ruleWords,
  sayAnswer,
  sayEndedBadly,
  sayEscaped,
  sayExpectation,
  sayHeldMachine,
  sayNotMet,
  sayStalled,
  sayStillOpen,
  sayTooBig,
  sayWaitedMost,
  sayWaitsMost,
  sayWentRound,
  shapeName,
  sharedKey,
  stationsOfRef,
  stuckWords,
  timesWords,
  unitWords,
  workWords,
  worstCopy,
} from './sentences'

/**
 * The sentences of the findings about a run (docs/design/ai-factory-spec.md, 10.5): each is a function of its
 * numbers and names, so each is held here to the letter of the table with the table's own numbers. What a run
 * makes them say is tested in findings.test.ts, on records the engine makes.
 */

const line = () => {
  const spec = lineWithReviewer()
  return factory(spec.shapes, spec.connectors)
}
const doors = () => {
  const spec = doorway()
  return factory(spec.shapes, spec.connectors, spec.inner)
}
const week = scenario({ load: 'stream', clock: { lasts: 5 * DAY } })

describe('the table of 10.5, to the letter', () => {
  it('endedBadly', () => {
    expect(sayEndedBadly({ who: '7 pull requests', count: 7, outcome: 'failed', where: 'CI pipeline', stops: ['CI pipeline'] })).toBe(
      '7 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there.',
    )
    // The second sentence only when it is so.
    expect(sayEndedBadly({ who: '7 pull requests', count: 7, outcome: 'failed', where: 'CI pipeline' })).toBe('7 pull requests ended at CI pipeline, failed.')
    expect(sayEndedBadly({ who: '7 pull requests', count: 7, outcome: 'failed', where: 'CI pipeline', stops: [] })).toBe('7 pull requests ended at CI pipeline, failed.')
  })

  it('notMet', () => {
    expect(sayNotMet({ expected: 'a computer is not held while people decide', measure: 'Cost at Cloud computers', id: 'cost', value: 31.52, is: 'under', limit: 1 })).toBe(
      // A sum of money is said by the words module: a whole sum has no cents.
      'Expected: a computer is not held while people decide. Cost at Cloud computers was $31.52, over $1.',
    )
    expect(sayNotMet({ expected: 'Done over 300', measure: 'Done', id: 'done', value: 108, is: 'over', limit: 300 })).toBe('Expected: Done over 300. Done was 108, under 300.')
    // On the limit itself it is neither over nor under it.
    expect(sayNotMet({ expected: 'Done over 300', measure: 'Done', id: 'done', value: 300, is: 'over', limit: 300 })).toBe('Expected: Done over 300. Done was 300, not over 300.')
    expect(sayNotMet({ expected: 'Lead time under 1 h', measure: 'Lead time', id: 'leadTime', value: 3600, is: 'under', limit: 3600 })).toBe('Expected: Lead time under 1 h. Lead time was 1 h, not under 1 h.')
    // Words that close on a mark inside a quote have their mark: no second one.
    expect(sayNotMet({ expected: 'Reviewer says "fine."', measure: 'Done', id: 'done', value: 0, is: 'over', limit: 1 })).toBe('Expected: Reviewer says "fine." Done was 0, under 1.')
    expect(sayNotMet({ expected: 'it ends (at last)', measure: 'Done', id: 'done', value: 0, is: 'over', limit: 1 })).toBe('Expected: it ends (at last). Done was 0, under 1.')
    // A mark inside a bracket is the bracket's own: the stop follows the bracket.
    expect(sayNotMet({ expected: 'Ends soon (e.g.)', measure: 'Done', id: 'done', value: 0, is: 'over', limit: 1 })).toBe('Expected: Ends soon (e.g.). Done was 0, under 1.')
    expect(sayNotMet({ expected: 'it ends [see 4.2.]', measure: 'Done', id: 'done', value: 0, is: 'over', limit: 1 })).toBe('Expected: it ends [see 4.2.]. Done was 0, under 1.')
  })

  it('stopped', () => {
    expect(sayStalled({ count: 3, reason: 'parts', where: 'Join' })).toBe('The run stopped because nothing could move any more. 3 pieces of work are held at Join for parts that never came.')
    expect(sayStalled({ count: 1, reason: 'line', where: 'Desk' })).toBe('The run stopped because nothing could move any more. 1 piece of work is in line at Desk, where nothing takes it.')
    expect(sayStalled()).toBe('The run stopped because nothing could move any more.')
    expect(sayTooBig({ round: { name: 'Pull request 3', where: 'Coding agent', times: 12 } })).toBe('The run stopped because it grew too big to work out whole. Pull request 3 came to Coding agent 12 times.')
    expect(sayTooBig({ open: 40 })).toBe('The run stopped because it grew too big to work out whole. 40 pieces of work were still inside.')
    expect(sayTooBig({ open: 1 })).toBe('The run stopped because it grew too big to work out whole. 1 piece of work was still inside.')
    expect(sayTooBig()).toBe('The run stopped because it grew too big to work out whole.')
  })

  it('waitsMost, and at a waiting place who the line is for', () => {
    expect(sayWaitsMost({ where: 'Reviewer', longest: 3.5 * DAY, most: 339, share: 0.57 })).toBe(
      'Work stood in line at Reviewer for 3.5 days at the longest, with up to 339 waiting. 57% of all the waiting in this run was here.',
    )
    expect(sayWaitsMost({ where: 'Inbox', servedFor: 'Reviewer', longest: 3.5 * DAY, most: 339, share: 0.57 })).toBe(
      'Work waited in Inbox for Reviewer for 3.5 days at the longest, with up to 339 waiting. 57% of all the waiting in this run was here.',
    )
    expect(sayWaitedMost({ name: 'Pull request 27', where: 'Reviewer', waited: 2.1 * DAY, lead: 2.4 * DAY })).toBe('Pull request 27 stood in line at Reviewer for 2.1 days, 88% of its 2.4 days.')
    expect(sayWaitedMost({ name: 'Refund for Acme', where: 'Inbox', servedFor: 'Reviewer', waited: 2.6 * DAY, lead: 2.6 * DAY })).toBe('Refund for Acme waited in Inbox for Reviewer for 2.6 days, 100% of its 2.6 days.')
  })

  it('stillOpen', () => {
    expect(sayStillOpen({ count: 579, there: 339, where: 'Reviewer' })).toBe('579 pieces of work were still in the factory when the run stopped, 339 of them at Reviewer.')
    expect(sayStillOpen({ count: 11, there: 11, where: 'Reviewer' })).toBe('11 pieces of work were still in the factory when the run stopped, all of them at Reviewer.')
    expect(sayStillOpen({ count: 1, there: 1, where: 'Reviewer' })).toBe('1 piece of work was still in the factory when the run stopped, at Reviewer.')
    expect(sayStillOpen({ count: 2 })).toBe('2 pieces of work were still in the factory when the run stopped.')
  })

  it('heldMachine', () => {
    expect(sayHeldMachine({ who: 'Lead agent', unit: 'Cloud computers', longest: 2.6 * DAY, cost: 31.52 })).toBe(
      'Lead agent kept a Cloud computer for 2.6 days while it waited for an answer: $31.52. If the ask frees its place, the computer goes back.',
    )
    // One of what the shape is called, and "an" before a vowel; what costs nothing has no sum.
    expect(sayHeldMachine({ who: 'Builder', unit: 'Sandboxes', longest: 2 * HOUR, cost: 0 })).toBe('Builder kept a Sandbox for 2 h while it waited for an answer. If the ask frees its place, the sandbox goes back.')
    expect(sayHeldMachine({ who: 'Tester', unit: 'Emulators', longest: HOUR, cost: 0.5 })).toBe('Tester kept an Emulator for 1 h while it waited for an answer: $0.50. If the ask frees its place, the emulator goes back.')
    // A name in capitals stays as it is written.
    expect(sayHeldMachine({ who: 'Trainer', unit: 'GPUs', longest: HOUR, cost: 4 })).toBe('Trainer kept a GPU for 1 h while it waited for an answer: $4. If the ask frees its place, the GPU goes back.')
    // A shape that is gone begins the sentence with a capital.
    expect(sayHeldMachine({ who: 'a shape that is no longer in the drawing', unit: 'Cloud computers', longest: HOUR, cost: 1 })).toBe(
      'A shape that is no longer in the drawing kept a Cloud computer for 1 h while it waited for an answer: $1. If the ask frees its place, the computer goes back.',
    )
  })

  it('heldMachine, for any name a shape can have: one of a plain name, else the name whole', () => {
    const said = (unit: string): string => sayHeldMachine({ who: 'Lead agent', unit, longest: HOUR, cost: 0 })
    const one = (kept: string, short: string): string => `Lead agent kept ${kept} for 1 h while it waited for an answer. If the ask frees its place, the ${short} goes back.`
    const whole = (name: string): string => `Lead agent kept one of ${name} for 1 h while it waited for an answer. If the ask frees its place, it goes back.`
    // One or many of a thing, in plain words: one of them, and its last word for short.
    expect(said('Cloud computer')).toBe(one('a Cloud computer', 'computer'))
    expect(said('CI runners')).toBe(one('a CI runner', 'runner'))
    expect(said('Test devices')).toBe(one('a Test device', 'device'))
    expect(said('Licences')).toBe(one('a Licence', 'licence'))
    expect(said('Proxies')).toBe(one('a Proxy', 'proxy'))
    expect(said('E2E boxes')).toBe(one('an E2E box', 'box'))
    expect(said('Test benches')).toBe(one('a Test bench', 'bench'))
    expect(said('Classes')).toBe(one('a Class', 'class'))
    expect(said('VMs')).toBe(one('a VM', 'VM'))
    expect(said('iPhones')).toBe(one('an iPhone', 'iPhone'))
    expect(said('  Cloud   computers ')).toBe(one('a Cloud computer', 'computer'))
    // "a" or "an" by how the first word is said.
    expect(said('LLM slots')).toBe(one('an LLM slot', 'slot'))
    expect(said('USB hubs')).toBe(one('a USB hub', 'hub'))
    expect(said('User seats')).toBe(one('a User seat', 'seat'))
    expect(said('RAID arrays')).toBe(one('a RAID array', 'array'))
    expect(said('M4 boxes')).toBe(one('an M4 box', 'box'))
    expect(said('Unit test runners')).toBe(one('a Unit test runner', 'runner'))
    expect(said('Unused runners')).toBe(one('an Unused runner', 'runner'))
    expect(said('Hourly runners')).toBe(one('an Hourly runner', 'runner'))
    // A name that is not plain words, or that begins as a phrase does: said whole, as a use is.
    expect(said('Runners (macOS)')).toBe(whole('Runners (macOS)'))
    expect(said('Test devices 2')).toBe(whole('Test devices 2'))
    expect(said('An office')).toBe(whole('An office'))
    expect(said('the GPUs')).toBe(whole('the GPUs'))
    expect(said('10 runners')).toBe(whole('10 runners'))
    expect(said('Phones & tablets')).toBe(whole('Phones & tablets'))
    expect(said('k8s')).toBe(whole('k8s'))
    expect(said('Übungsrechner')).toBe(whole('Übungsrechner'))
    // One thing whose name ends in "s", many things under one name, and a plural whose singular would be a guess.
    expect(said('Kubernetes')).toBe(whole('Kubernetes'))
    expect(said('Atlas')).toBe(whole('Atlas'))
    expect(said('macOS')).toBe(whole('macOS'))
    expect(said('Warm pool')).toBe(whole('Warm pool'))
    expect(said('GPU cluster')).toBe(whole('GPU cluster'))
    expect(said('Buses')).toBe(whole('Buses'))
    expect(said('Caches')).toBe(whole('Caches'))
    expect(said('Mac minis')).toBe(whole('Mac minis'))
    expect(said('Drives')).toBe(whole('Drives'))
    // No sentence of any of them says "a" before a plural or a bracket, or ends on a word that is no word.
    for (const unit of ['Runners (macOS)', 'Test devices 2', 'Buses', 'An office', 'Kubernetes', 'Sandboxes (EU)', 'A pool of runners', 'S', '2', '(x)', 'Runners 2']) {
      expect(said(unit), unit).toBe(whole(unit))
    }
    // A shape that is gone, and no name at all.
    expect(said('a shape that is no longer in the drawing')).toBe('Lead agent kept a machine of a shape that is no longer in the drawing for 1 h while it waited for an answer. If the ask frees its place, it goes back.')
    expect(said(' ')).toBe('Lead agent kept a machine for 1 h while it waited for an answer. If the ask frees its place, it goes back.')
  })

  it('heldMachine, for a name with a capital inside it, a product\'s name and a word in "ie" (the second check)', () => {
    const said = (unit: string): string => sayHeldMachine({ who: 'Lead agent', unit, longest: HOUR, cost: 0 })
    const one = (kept: string, short: string): string => `Lead agent kept ${kept} for 1 h while it waited for an answer. If the ask frees its place, the ${short} goes back.`
    const whole = (name: string): string => `Lead agent kept one of ${name} for 1 h while it waited for an answer. If the ask frees its place, it goes back.`
    // A word with a capital after its first letter is said as it is written, never "the macBook".
    expect(said('MacBooks')).toBe(one('a MacBook', 'MacBook'))
    expect(said('DevBox')).toBe(one('a DevBox', 'DevBox'))
    expect(said('GitHub runners')).toBe(one('a GitHub runner', 'runner'))
    // A product, a service or a place work is put is one thing: its name is said whole.
    for (const name of ['GitHub', 'Docker', 'Chrome', 'Firefox', 'Staging', 'Production', 'Headless Chrome', 'Databricks']) expect(said(name), name).toBe(whole(name))
    // A product's name keeps its capital for short.
    expect(said('Macs')).toBe(one('a Mac', 'Mac'))
    // One of many in "ies": "y" for most, and the word itself where it ends in "ie".
    expect(said('Movies')).toBe(one('a Movie', 'movie'))
    expect(said('Cookies')).toBe(one('a Cookie', 'cookie'))
    expect(said('Test zombies')).toBe(one('a Test zombie', 'zombie'))
    expect(said('Batteries')).toBe(one('a Battery', 'battery'))
    expect(said('Registries')).toBe(one('a Registry', 'registry'))
    // No sentence writes a word another way than the shape does ("gitHub", "Movy").
    for (const name of ['GitHub', 'MacBooks', 'DevBox', 'Movies', 'Cookies', 'iPhones', 'OpenAI', 'BigQuery', 'PostgreSQL', 'CloudWatch']) {
      expect(said(name), name).not.toMatch(/\b(gitHub|macBook|devBox|openAI|bigQuery|postgreSQL|cloudWatch|[Mm]ovy|[Cc]ooky)\b/)
    }
  })

  it('unitWords: one unit of what a shape lends, as heldMachine says it after "kept"', () => {
    expect(unitWords('Cloud computers')).toBe('a Cloud computer')
    expect(unitWords('  Cloud   computers ')).toBe('a Cloud computer')
    expect(unitWords('E2E boxes')).toBe('an E2E box')
    expect(unitWords('Runners (macOS)')).toBe('one of Runners (macOS)')
    expect(unitWords('Docker')).toBe('one of Docker')
    expect(unitWords('')).toBe('a machine')
    expect(unitWords('a shape that is no longer in the drawing')).toBe('a machine of a shape that is no longer in the drawing')
    // The words of the sentence, for any name: what stands between "kept" and "for".
    for (const name of ['Cloud computers', 'Sandbox', 'GPUs', 'Warm pool', 'An office', 'Kubernetes', 'Movies', 'GitHub', 'Two\nlines', '']) {
      expect(sayHeldMachine({ who: 'It', unit: name, longest: 0, cost: 0 }).startsWith(`It kept ${unitWords(name)} for 0 s while it waited for an answer.`), name).toBe(true)
      expect(unitWords(name), name).not.toMatch(/\s\s|\n/)
    }
  })

  it('wentRound', () => {
    expect(sayWentRound({ count: 175, from: 'CI pipeline', back: 'Coding agent', ways: 3, most: 3 })).toBe(
      '175 pieces of work went round again, most of them from CI pipeline back to Coding agent. The most laps were 3.',
    )
    // "Most of them" where over half took the way that is named; where fewer did, how many.
    expect(sayWentRound({ count: 175, from: 'CI pipeline', back: 'Coding agent', ways: 2, taken: 160, most: 3 })).toBe(
      '175 pieces of work went round again, most of them from CI pipeline back to Coding agent. The most laps were 3.',
    )
    expect(sayWentRound({ count: 281, from: 'Check A', back: 'Worker A', ways: 3, taken: 102, most: 6 })).toBe('281 pieces of work went round again, 102 of them from Check A back to Worker A. The most laps were 6.')
    expect(sayWentRound({ count: 10, from: 'Check A', back: 'Worker A', ways: 2, taken: 5, most: 2 })).toBe('10 pieces of work went round again, 5 of them from Check A back to Worker A. The most laps were 2.')
    expect(sayWentRound({ count: 10, from: 'Check A', back: 'Worker A', ways: 2, taken: 6, most: 2 })).toBe('10 pieces of work went round again, most of them from Check A back to Worker A. The most laps were 2.')
    expect(sayWentRound({ count: 1250, from: 'Check A', back: 'Worker A', ways: 4, taken: 1, most: 2 })).toBe('1,250 pieces of work went round again, 1 of them from Check A back to Worker A. The most laps were 2.')
    // One way back that all of them took says neither; one that not all of them are known to have taken says how many.
    expect(sayWentRound({ count: 175, from: 'CI pipeline', back: 'Coding agent', ways: 1, taken: 175, most: 3 })).toBe('175 pieces of work went round again, from CI pipeline back to Coding agent. The most laps were 3.')
    expect(sayWentRound({ count: 175, from: 'CI pipeline', back: 'Coding agent', ways: 1, taken: 40, most: 3 })).toBe('175 pieces of work went round again, 40 of them from CI pipeline back to Coding agent. The most laps were 3.')
    // One way back: all of them went it.
    expect(sayWentRound({ count: 175, from: 'CI pipeline', back: 'Coding agent', ways: 1, most: 3 })).toBe('175 pieces of work went round again, from CI pipeline back to Coding agent. The most laps were 3.')
    expect(sayWentRound({ count: 1, from: 'CI pipeline', back: 'Coding agent', ways: 2, most: 2, name: 'Pull request 1' })).toBe('Pull request 1 went round again, from CI pipeline back to Coding agent. The most laps were 2.')
    expect(sayWentRound({ count: 1, from: 'CI pipeline', back: 'Coding agent', most: 1 })).toBe('1 piece of work went round again, from CI pipeline back to Coding agent.')
    expect(sayWentRound({ count: 4, most: 2 })).toBe('4 pieces of work went round again. The most laps were 2.')
  })

  it('escaped', () => {
    expect(sayEscaped({ count: 9, caughtBy: 'Reviewer', caught: 21 })).toBe('9 flawed pieces of work ended as done. Reviewer caught 21 others.')
    expect(sayEscaped({ count: 9 })).toBe('9 flawed pieces of work ended as done. Nothing on their way could catch them.')
    expect(sayEscaped({ count: 9, caughtBy: 'Reviewer', caught: 0 })).toBe('9 flawed pieces of work ended as done. Nothing on their way could catch them.')
    expect(sayEscaped({ count: 1 })).toBe('1 flawed piece of work ended as done. Nothing on its way could catch it.')
    expect(sayEscaped({ count: 1, caughtBy: 'Reviewer', caught: 1 })).toBe('1 flawed piece of work ended as done. Reviewer caught 1 other.')
    expect(sayEscaped({ count: 2, caughtBy: 'a shape that is no longer in the drawing', caught: 3 })).toBe('2 flawed pieces of work ended as done. A shape that is no longer in the drawing caught 3 others.')
  })
})

describe('the words the sentences are made of', () => {
  it('counts, lists and times, with the thousands grouped as the words module groups them', () => {
    expect(countOf(1, 'visit', 'visits')).toBe('1 visit')
    expect(countOf(1250, 'visit', 'visits')).toBe('1,250 visits')
    expect(listWords([])).toBe('')
    expect(listWords(['A'])).toBe('A')
    expect(listWords(['A', 'B'])).toBe('A and B')
    expect(listWords(['A', 'B', 'C'])).toBe('A, B and C')
    expect([1, 2, 9, 1200].map(timesWords)).toEqual(['once', 'twice', '9 times', '1,200 times'])
  })

  it('says so many of a kind of work, from the graph\'s kinds', () => {
    const graph = line()
    expect(workWords(graph, new Set(['pull-request']), 7)).toBe('7 pull requests')
    expect(workWords(graph, new Set(['pull-request']), 1)).toBe('1 pull request')
    expect(workWords(graph, new Set(['task']), 1250)).toBe('1,250 tasks')
    // Of several kinds they are pieces of work; a kind nobody knows reads as a task, as everywhere.
    expect(workWords(graph, new Set(['pull-request', 'task']), 7)).toBe('7 pieces of work')
    expect(workWords(graph, new Set(), 1)).toBe('1 piece of work')
    expect(workWords(graph, new Set(['nobody-knows-this']), 2)).toBe('2 tasks')
  })

  it('says how work ended badly, outcome by outcome', () => {
    expect(endedWords('failed', 7, 'CI pipeline')).toBe('ended at CI pipeline, failed')
    expect(endedWords('rejected', 1, 'Gate')).toBe('was rejected at Gate')
    expect(endedWords('rejected', 4, 'Gate')).toBe('were rejected at Gate')
    expect(endedWords('denied', 2, 'Policy')).toBe('were denied at Policy')
    expect(endedWords('turnedAway', 1, 'Queue')).toBe('was turned away at Queue')
    expect(endedWords('timedOut', 3, 'Inbox')).toBe('timed out at Inbox')
    expect(endedWords('gaveUp', 3, 'Coding agent')).toBe('gave up at Coding agent')
    expect(endedWords('crashed', 3, 'Workflow')).toBe('crashed at Workflow')
    expect(endedWords('overBudget', 3, 'Mail agent')).toBe('ended at Mail agent, over budget')
    expect(endedWords('needs_changes', 3, 'Review')).toBe('ended at Review, needs changes')
  })

  it('says that nothing leaves a shape for an outcome, of one shape or of several', () => {
    expect(noWayOnWords(['CI pipeline'], 'failed')).toBe('Nothing leaves CI pipeline for failed, so the work stops there.')
    expect(noWayOnWords(['Gate'], 'rejected')).toBe('Nothing leaves Gate for rejected, so the work stops there.')
    expect(noWayOnWords(['Build', 'Build again'], 'failed')).toBe('Nothing leaves Build or Build again for failed, so the work stops there.')
    expect(noWayOnWords(['A', 'B', 'C'], 'failed')).toBe('Nothing leaves A, B or C for failed, so the work stops there.')
    // The engine's own ways of ending badly are said in full.
    expect(noWayOnWords(['Coding agent'], 'gaveUp')).toBe('Nothing leaves Coding agent for work that gave up, so the work stops there.')
    expect(noWayOnWords(['Inbox'], 'timedOut')).toBe('Nothing leaves Inbox for work that timed out, so the work stops there.')
    expect(noWayOnWords(['Queue'], 'turnedAway')).toBe('Nothing leaves Queue for work that was turned away, so the work stops there.')
    expect(noWayOnWords(['Mail agent'], 'overBudget')).toBe('Nothing leaves Mail agent for work that is over budget, so the work stops there.')
    expect(noWayOnWords(['Workflow'], 'crashed')).toBe('Nothing leaves Workflow for work that crashed, so the work stops there.')
  })

  it('says why work stands where it does', () => {
    expect(stuckWords('parts', 'Join', 3)).toBe('held at Join for parts that never came')
    expect(stuckWords('batch', 'Batch', 3)).toBe('held at Batch for a batch that never filled')
    expect(stuckWords('answer', 'Agent', 3)).toBe('held at Agent for an answer that never came')
    expect(stuckWords('machine', 'Agent', 3)).toBe('held at Agent for a machine that never came free')
    expect(stuckWords('hours', 'Desk', 3)).toBe('held at Desk, which never opened again')
    expect(stuckWords('budget', 'Agent', 3)).toBe('held at Agent, where the budget ran out')
    expect(stuckWords('line', 'Desk', 3)).toBe('in line at Desk, where nothing takes them')
    expect(stuckWords('line', 'Desk', 1)).toBe('in line at Desk, where nothing takes it')
    expect(stuckWords('timer', 'Timer', 2)).toBe('still at Timer')
    expect(stuckWords(null, 'Desk', 2)).toBe('still at Desk')
  })
})

describe('shapes, and the copies of a shape several shapes share (4.7)', () => {
  it('names a shape as the drawing does, else as the run did, else says that it is gone', () => {
    const graph = line()
    expect(shapeName(null, graph, 'reviewer')).toBe('Reviewer')
    expect(shapeName({ names: { removed: 'Old gate' } }, graph, 'removed')).toBe('Old gate')
    // The drawing's name wins over the name the shape had when the run was made.
    expect(shapeName({ names: { reviewer: 'Senior reviewer' } }, graph, 'reviewer')).toBe('Reviewer')
    expect(shapeName({ names: {} }, graph, 'removed')).toBe('a shape that is no longer in the drawing')
    expect(shapeName(null, graph, 'removed')).toBe('a shape that is no longer in the drawing')
  })

  it('counts the copies of a shared shape as one shape, and says where they are', () => {
    const graph = doors()
    expect(sharedKey(graph, 'first')).toBe('first')
    expect(sharedKey(graph, 'first/test')).toBe(sharedKey(graph, 'second/test'))
    expect(sharedKey(graph, 'first/test')).not.toBe(sharedKey(graph, 'first/build'))
    expect(placeWords(null, graph, 'bad')).toBe('Someone looks')
    expect(placeWords(null, graph, 'first/test')).toBe('Test, inside Build')
    expect(placesWords(null, graph, new Map([['first/test', 5], ['second/test', 4]]))).toBe('Test, inside Build (5) and Build again (4)')
    expect(placesWords(null, graph, new Map([['first/test', 1], ['second/test', 1]]))).toBe('Test, inside Build and Build again')
    expect(placesWords(null, graph, new Map())).toBe('')
  })

  it('finds every station of the run that a shape of the document is', () => {
    const graph = doors()
    const run = simulate(graph, week)
    expect(stationsOfRef(run, graph, { node: 'test', diagram: 'in' }).sort()).toEqual(['first/test', 'second/test'])
    expect(stationsOfRef(run, graph, { node: 'bad' })).toEqual(['bad'])
    expect(stationsOfRef(run, graph, { node: 'test' })).toEqual([])
    expect(stationsOfRef(run, graph, { node: 'nothing' })).toEqual([])
  })
})

describe('an expectation in words', () => {
  const graph = line()
  const check = (over: Partial<ScenarioCheck>): ScenarioCheck => ({ measure: 'leadTimeSlow', is: 'under', value: 5 * DAY, ...over })

  it('says the rule: the measure, where, the side and the limit', () => {
    expect(sayExpectation(check({}), graph)).toBe('Lead time of the slow ones under 5 days')
    expect(sayExpectation(check({ measure: 'done', is: 'over', value: 300 }), graph)).toBe('Done over 300')
    expect(sayExpectation(check({ measure: 'costPerDone', value: 2 }), graph)).toBe('Cost for each one done under $2')
    expect(sayExpectation(check({ measure: 'tokens', value: 2_500_000 }), graph)).toBe('Tokens under 2.5M tokens')
    expect(sayExpectation(check({ measure: 'busy', at: { node: 'reviewer' }, value: 0.85 }), graph)).toBe('How busy at Reviewer under 85%')
    expect(sayExpectation(check({ measure: 'cost', at: { node: 'model' }, value: 1 }), graph)).toBe('Cost at Model under $1')
    expect(ruleWords(check({ measure: 'escaped', value: 6 }), graph)).toBe('Escaped under 6')
  })

  it('says "longest wait" of the time waiting at one shape, which is what the engine measures there', () => {
    expect(sayExpectation(check({ measure: 'waiting', at: { node: 'reviewer' }, value: DAY }), graph)).toBe('Longest wait at Reviewer under 1 day')
    expect(sayExpectation(check({ measure: 'waiting', value: DAY }), graph)).toBe('Time waiting under 1 day')
  })

  it('says the sentence the expectation was written with, when it has one', () => {
    expect(sayExpectation(check({ say: 'nobody waits for review longer than a day' }), graph)).toBe('nobody waits for review longer than a day')
    expect(sayExpectation(check({ say: '  A computer is not held while people decide.  ' }), graph)).toBe('A computer is not held while people decide')
    expect(sayExpectation(check({ say: '   ' }), graph)).toBe('Lead time of the slow ones under 5 days')
    // Whatever mark it ends on is left off, so that whoever says it ends it once.
    const ends = (say: string): string => sayNotMet({ expected: expectedWords(check({ say }), graph), measure: 'Done', id: 'done', value: 0, is: 'over', limit: 1 })
    expect(sayExpectation(check({ say: 'Is CI green?' }), graph)).toBe('Is CI green')
    expect(ends('Is CI green?')).toBe('Expected: Is CI green. Done was 0, under 1.')
    expect(ends('Nothing fails!')).toBe('Expected: nothing fails. Done was 0, under 1.')
    expect(ends('Nobody waits\u2026')).toBe('Expected: nobody waits. Done was 0, under 1.')
    expect(ends('Nobody waits...')).toBe('Expected: nobody waits. Done was 0, under 1.')
    expect(ends('Is it done?!  ')).toBe('Expected: Is it done. Done was 0, under 1.')
    expect(ends('Nothing waits;')).toBe('Expected: nothing waits. Done was 0, under 1.')
    expect(ends('Done by 5 p.m.')).toBe('Expected: Done by 5 p.m. Done was 0, under 1.')
    // On one line: a line break, a tab or several spaces in the sentence are one space.
    expect(sayExpectation(check({ say: 'Two lines.\nThe second one.' }), graph)).toBe('Two lines. The second one')
    expect(ends('Two lines.\nThe second one.')).toBe('Expected: two lines. The second one. Done was 0, under 1.')
    expect(ends('Tabs\tand   spaces \r\n inside')).toBe('Expected: Tabs and spaces inside. Done was 0, under 1.')
    // A stop inside a closing bracket is the bracket's: the sentence gets its own.
    expect(ends('Ends soon (e.g.)')).toBe('Expected: Ends soon (e.g.). Done was 0, under 1.')
    expect(ends('Ends soon (e.g.).')).toBe('Expected: Ends soon (e.g.). Done was 0, under 1.')
    for (const say of ['Is CI green?', 'Nothing fails!', 'Nobody waits\u2026', 'Reviewer says "fine".', 'Reviewer says "fine."', 'Nothing waits:', 'Nothing waits,', 'A.']) {
      expect(ends(say), say).toMatch(/^Expected: [^]*[^.!?\u2026,;:\s][.!?]?["\u201d)]? Done was 0, under 1\.$/)
      expect(ends(say), say).not.toMatch(/[.!?\u2026,;:]\s*[.!?] Done was/)
    }
    // Marks and nothing else are no sentence: the rule is said.
    expect(sayExpectation(check({ say: '?' }), graph)).toBe('Lead time of the slow ones under 5 days')
    expect(sayExpectation(check({ say: '\u2026' }), graph)).toBe('Lead time of the slow ones under 5 days')
    // The rule itself is still there for the sentence that says what the run came to.
    expect(ruleWords(check({ say: 'nobody waits for review longer than a day' }), graph)).toBe('Lead time of the slow ones under 5 days')
  })

  it('names a shape that is no longer in the drawing as that', () => {
    expect(sayExpectation(check({ measure: 'cost', at: { node: 'gone' }, value: 1 }), graph)).toBe('Cost at a shape that is no longer in the drawing under $1')
    expect(measureAt(check({ measure: 'cost', at: { node: 'gone' } }), graph, { names: { gone: 'Old computers' } })).toBe('Cost at Old computers')
  })

  it('says a value in the unit of its measure, as the words module says it (15.3)', () => {
    // One dispatch by unit, and it is the words module's: every measure there is says its limit and its value by it.
    const values: Record<string, number> = { time: 2.9 * DAY, money: 31.52, tokens: 1_800_000, share: 0.57, count: 1250 }
    for (const id of Object.keys(MEASURES) as MeasureId[]) {
      const value = values[MEASURES[id].unit]
      const said = formatMeasure(id, value)
      expect(ruleWords(check({ measure: id, value }), graph), id).toBe(`${MEASURES[id].name} under ${said}`)
      expect(sayNotMet({ expected: 'x', measure: 'It', id, value, is: 'under', limit: value }), id).toBe(`Expected: x. It was ${said}, not under ${said}.`)
    }
    expect(ruleWords(check({ measure: 'leadTime', value: 2.9 * DAY }), graph)).toBe('Lead time under 2.9 days')
    expect(ruleWords(check({ measure: 'tokens', value: 1_800_000 }), graph)).toBe('Tokens under 1.8M tokens')
    expect(ruleWords(check({ measure: 'doneShare', is: 'over', value: 0.57 }), graph)).toBe('Share that was done over 57%')
    expect(ruleWords(check({ measure: 'line', at: { node: 'reviewer' }, value: 339 }), graph)).toBe('Longest line at Reviewer under 339')
  })

  it('begins small after "Expected:", unless it begins with a name', () => {
    // The table of 10.5: the expectation of 7.4 is written "A computer is not held while people decide."
    expect(expectedWords(check({ say: 'A computer is not held while people decide.' }), graph)).toBe('a computer is not held while people decide')
    expect(expectedWords(check({ say: 'Nothing fails' }), graph)).toBe('nothing fails')
    expect(expectedWords(check({ say: 'Nobody waits for review longer than a day.' }), graph)).toBe('nobody waits for review longer than a day')
    expect(expectedWords(check({ say: 'nobody waits for review longer than a day' }), graph)).toBe('nobody waits for review longer than a day')
    // A shape of the drawing, a name and an abbreviation stay as they were written.
    expect(expectedWords(check({ say: 'Reviewer is asked fewer than 20 times.' }), graph)).toBe('Reviewer is asked fewer than 20 times')
    expect(expectedWords(check({ say: 'CI stays green' }), graph)).toBe('CI stays green')
    expect(expectedWords(check({ say: 'Acme is answered within a day' }), graph)).toBe('Acme is answered within a day')
    expect(expectedWords(check({ say: 'A/B tests end within a week' }), graph)).toBe('A/B tests end within a week')
    expect(expectedWords(check({ say: "It's done by Friday" }), graph)).toBe("It's done by Friday")
    expect(expectedWords(check({ say: 'No-one waits' }), graph)).toBe('No-one waits')
    // A word that is plain elsewhere is a name where a shape is called so.
    const named = factory(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
        { id: 'board', label: 'The board', role: 'wait', by: 'system' },
        { id: 'work', label: 'Work', by: 'agent', takes: 60 },
      ],
      [
        { id: 'e1', from: 'src', to: 'board' },
        { id: 'e2', from: 'board', to: 'work' },
      ],
    )
    expect(expectedWords(check({ say: 'The board is cleared every day.' }), named)).toBe('The board is cleared every day')
    expect(expectedWords(check({ say: 'Work never waits.' }), named)).toBe('Work never waits')
    expect(expectedWords(check({ say: 'The boardroom is told' }), named)).toBe('the boardroom is told')
    expect(expectedWords(check({ say: 'Work is done within a day.' }), graph)).toBe('work is done within a day')
    // With no sentence of its own it is the rule, which begins with the name of its measure.
    expect(expectedWords(check({}), graph)).toBe('Lead time of the slow ones under 5 days')
    expect(expectedWords(check({ say: ' . ' }), graph)).toBe('Lead time of the slow ones under 5 days')
    // What the views list is the sentence as it was written.
    expect(sayExpectation(check({ say: 'A computer is not held while people decide.' }), graph)).toBe('A computer is not held while people decide')
  })
})

describe('what a run answered to an expectation', () => {
  it('says the value, in the words module\'s form', () => {
    const graph = line()
    const run = simulate(graph, { ...week, expects: [{ measure: 'leadTimeSlow', is: 'under', value: HOUR }, { measure: 'cost', is: 'under', value: 1 }, { measure: 'done', is: 'over', value: 10 }, { measure: 'waiting', at: { node: 'reviewer' }, is: 'under', value: DAY }] })
    const [slow, cost, done, wait] = run.checks
    expect(slow.value).not.toBeNull()
    expect(sayAnswer(slow, run, graph)).toBe(formatSpan(slow.value as number))
    expect(sayAnswer(cost, run, graph)).toBe(formatMoney(cost.value as number))
    expect(sayAnswer(done, run, graph)).toBe(formatCount(done.value as number))
    // One shape answers for itself: it is not named again.
    expect(sayAnswer(wait, run, graph)).toBe(formatSpan(wait.value as number))
    // The second pass of 14.2: the four answers of this run, to the letter.
    expect(run.checks.map((entry) => sayAnswer(entry, run, graph))).toMatchInlineSnapshot(`
      [
        "2.8 days",
        "$384.15",
        "113",
        "3.5 days",
      ]
    `)
  })

  it('says why there is no answer', () => {
    const graph = line()
    // A minute of a stream: work has entered and nothing has finished.
    const short = simulate(graph, {
      ...scenario({ load: 'stream', clock: { lasts: 60 } }),
      expects: [
        { measure: 'leadTimeSlow', is: 'under', value: HOUR },
        { measure: 'costPerDone', is: 'under', value: 1 },
        { measure: 'busy', is: 'under', value: 0.5 },
        { measure: 'busy', at: { node: 'merged' }, is: 'under', value: 0.5 },
        { measure: 'cost', at: { node: 'gone' }, is: 'under', value: 1 },
        { measure: 'leadTime', at: { node: 'reviewer' }, is: 'under', value: HOUR },
      ],
    })
    expect(short.totals.started).toBeGreaterThan(0)
    expect(short.totals.done).toBe(0)
    expect(short.checks.map((entry) => sayAnswer(entry, short, graph))).toEqual([
      'cannot be said: nothing finished',
      'cannot be said: nothing finished',
      'cannot be said: it is measured at one shape',
      'cannot be said: Merged has no limit',
      'cannot be said: the shape is no longer in the drawing',
      'cannot be said: it is measured for the whole run',
    ])
    // Nothing entered at all.
    const empty = factory([], [])
    const none = simulate(empty, { ...scenario(), expects: [{ measure: 'leadTime', is: 'under', value: HOUR }] })
    expect(sayAnswer(none.checks[0], none, empty)).toBe('cannot be said: nothing started')
  })

  it('names the copy that did worst, of a shape several shapes share (4.7)', () => {
    const graph = doors()
    const failed: ScenarioCheck = { measure: 'failed', at: { node: 'test', diagram: 'in' }, is: 'under', value: 1 }
    const run = simulate(graph, { ...week, expects: [failed, { measure: 'done', at: { node: 'test', diagram: 'in' }, is: 'over', value: 100_000 }] })
    const copies = ['first/test', 'second/test']
    const doorOf = ['Build', 'Build again']
    // "Under": the worst is the copy with most. Whichever it is in this run, it is the one named.
    const values = copies.map((id) => measure(run, 'failed', id) as number)
    const most = values[1] > values[0] ? 1 : 0
    expect(values[most]).toBeGreaterThan(1)
    expect(worstCopy(failed, run, graph)).toEqual({ at: copies[most], value: values[most], copies: 2 })
    expect(run.checks[0].value).toBe(values[most])
    expect(sayAnswer(run.checks[0], run, graph)).toBe(`Failed at Test, inside ${doorOf[most]}: ${formatCount(values[most])}`)
    // "Over": the worst is the copy with least.
    const done = copies.map((id) => measure(run, 'done', id) as number)
    const least = done[1] < done[0] ? 1 : 0
    expect(sayAnswer(run.checks[1], run, graph)).toBe(`Done at Test, inside ${doorOf[least]}: ${formatCount(done[least])}`)
    // The second pass of 14.2: both answers of this run, to the letter.
    expect(run.checks.map((entry) => sayAnswer(entry, run, graph))).toMatchInlineSnapshot(`
      [
        "Failed at Test, inside Build: 105",
        "Done at Test, inside Build again: 660",
      ]
    `)
    expect(measureAt(failed, graph, run, 'second/test')).toBe('Failed at Test, inside Build again')
    // A check of the whole run has no copy.
    expect(worstCopy({ measure: 'done', is: 'over', value: 1 }, run, graph)).toBeNull()
  })
})
