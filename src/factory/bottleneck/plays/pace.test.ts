import { describe, expect, it } from 'vitest'
import { simulate } from '../../engine'
import { waitForMachine } from '../../engine/testcases'
import { THRESHOLDS } from '../../findings'
import { PLAYS } from '../plays'
import type { Offer, Play, PlayContext } from '../types'
import { agentLine, batchAfter, budgetStream, contextOf, KEEPS_UP, makerFeeds, overWeekend, roomAfter, sharedMachine, timerAfter, twoInARow } from './grounds'
import { PUT_IN_THE_CHAT } from './most'
import { PACE } from './pace'
import { allLead, ALREADY_IN_SCENARIO, ALREADY_IN_WHAT_IF } from './reads'

/**
 * "3 Make everything else keep its pace" (ai-factory-toc.md, T5.3, rows 14 to 20): for each thing to try a test
 * that it fits on a record the engine makes, with its why, its watch, its button and what it makes, and a test
 * that it does not fit and says why.
 */

const play = (id: string): Play => PACE.find((one) => one.id === id) as Play
const offer = (id: string, ctx: PlayContext): Offer => {
  const answer = play(id).offer(ctx)
  if ('not' in answer) throw new Error(`${id} does not fit: ${answer.not}`)
  return answer
}
const not = (id: string, ctx: PlayContext): string | null => {
  const answer = play(id).offer(ctx)
  return 'not' in answer ? answer.not : null
}

describe('the things to try under "3 Make everything else keep its pace"', () => {
  it('are the seven of T5.3, rows 14 to 20, in its order, by the names of its table', () => {
    expect(PACE.map((one) => [one.id, one.name])).toEqual([
      ['startLess', 'Start no more than it finishes'],
      ['takeIn', 'Take in what it can finish'],
      ['passOn', 'Pass finished work on at once'],
      ['spendLess', 'Spend less where there is room'],
      ['gauge', 'Read its line as a gauge'],
      ['machinesFirst', 'Machines for it first'],
      ['oldestFirst', 'Oldest first, or rework first'],
    ])
    expect(Object.isFrozen(PACE)).toBe(true)
  })

  it('each stands under the third of the five, has an id of its own, a name of six words at most, and is in the playbook', () => {
    for (const one of PACE) {
      expect(one.of, one.id).toBe(3)
      expect(PLAYS, one.id).toContain(one)
      expect(one.name.split(/\s+/).length, one.name).toBeLessThanOrEqual(6)
    }
    expect(new Set(PACE.map((one) => one.id)).size).toBe(PACE.length)
  })
})

describe('14 Start no more than it finishes', () => {
  it('fits where the bottleneck limits what gets done and the maker is busy over 85% with more than one at once', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers' })
    // 119 reach the reviewer in two hours and 46 leave: three at once times 46 over 119, rounded up, is two.
    expect([ctx.run.stations.reviewers.arrived, ctx.run.stations.reviewers.finished]).toEqual([119, 46])
    expect(offer('startLess', ctx)).toEqual({
      why: 'Coding agents sends Reviewers 59 an hour; 23 an hour leave. Fewer at once saves cost and rework. It gets no more done: the line moves.',
      watch: 'The line moves to in front of Coding agents, where nothing has been spent on the work yet. If less gets done, the cut went too far.',
      usual: false,
      at: { node: 'agents' },
      makes: 'whatIf',
      button: 'Try: 2 at once at Coding agents',
      changes: [{ target: { node: 'agents' }, set: { workers: 2 } }],
    })
  })

  it('does not fit where the maker has one at once, where the run keeps up, and where its change is in force already', () => {
    expect(not('startLess', contextOf(twoInARow(), { at: 'second', second: 'first' }))).toBe('Coding agent is not busy over 85% of the time with more than one at once.')
    expect(not('startLess', contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' }))).toBe('This run keeps up: nothing limits what gets done.')
    expect(not('startLess', contextOf(agentLine(), { at: 'desk' }))).toBe('No shape with a limit feeds Desk.')
    const two = { id: 'w', name: 'Two agents at once', changes: [{ target: { node: 'agents' }, set: { workers: 2 } }] }
    expect(not('startLess', contextOf(makerFeeds(), { at: 'reviewers' }, { whatIf: two }))).toBe(ALREADY_IN_WHAT_IF)
    expect(not('startLess', contextOf(makerFeeds(), { at: 'reviewers' }, { changes: two.changes }))).toBe(ALREADY_IN_SCENARIO)
  })

  it('is not asked of a rule that fails the work, nor where no bottleneck is named', () => {
    expect(not('startLess', contextOf(budgetStream(), { at: 'purse', seenAt: 'agent', kind: 'budget', rule: true }))).toBe(
      'This run does not fall behind: sending the bottleneck less would change nothing.',
    )
    expect(not('startLess', contextOf(makerFeeds(), { none: 'unknown', at: null, kind: null, limits: 'leadTime' }))).toBe('No bottleneck is named for this run.')
  })
})

describe('15 Take in what it can finish', () => {
  it('fits where the bottleneck limits what gets done and a source sends: the source’s "Every" at its pace', () => {
    const ctx = contextOf(twoInARow(), { at: 'second', second: 'first' })
    // 72 reach the reviewer and 47 leave: a ticket every 60 s times 72 over 47 is one every 92 s.
    expect(offer('takeIn', ctx)).toEqual({
      why: '36 an hour arrive and 24 an hour leave. What is not taken in waits outside the drawing.',
      watch: 'A choice of what to take in, not a fix: the work left outside is not in this run.',
      usual: false,
      at: { node: 'src' },
      makes: 'whatIf',
      button: 'Try: Tickets sends every 1.5 min',
      changes: [{ target: { node: 'src' }, set: { every: 92 } }],
    })
  })

  it('does not fit where the scenario only lists its work, in Simulate’s words, and where the run keeps up', () => {
    const listed = contextOf({ ...twoInARow(), scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 40 }], clock: { lasts: 3600 } } }, { at: 'second' })
    expect(listed.verdict.kind).toBe('timeUp')
    expect(not('takeIn', listed)).toBe('This scenario lists its work. Change how many under Load.')
    expect(not('takeIn', contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' }))).toBe('This run keeps up: nothing limits what gets done.')
  })
})

describe('16 Pass finished work on at once', () => {
  it('fits where a batch after the bottleneck holds a tenth of the lead time: it passes on one by one', () => {
    const ctx = contextOf(batchAfter(), { ...KEEPS_UP, at: 'desk' })
    expect(ctx.run.stations.train.held).toBe(720)
    expect(offer('passOn', ctx)).toEqual({
      why: 'Work Desk has finished is held 1.5 min at Release train.',
      watch: 'A batch after it may be there to save a costly run: compare Cost.',
      usual: false,
      at: { node: 'train' },
      makes: 'whatIf',
      button: 'Try: passes on one by one',
      changes: [{ target: { node: 'train' }, set: { gathers: 0, patience: 0 } }],
    })
  })

  it('leaves no time to gather behind, and tried with the engine the change loses no work', () => {
    // The same train, slower than the desk (100 s for each), passing on after half a minute at the latest.
    const ground = batchAfter()
    const slow = { ...ground, shapes: ground.shapes.map((shape) => (shape.id === 'train' ? { ...shape, takes: 100, patience: 30 } : shape)) }
    const ctx = contextOf(slow, { ...KEEPS_UP, at: 'desk' })
    // With nothing gathered, a time to gather left on the shape is read as the longest a piece of work may wait there
    // (toc-plays-a's test of "One by one at it" shows work lost by it at a shape that is closed by night): both go.
    const whatIf = { id: 'w', name: 'One by one', changes: [{ target: { node: 'train' }, set: { gathers: 0, patience: 0 } }] }
    const tried = simulate(ctx.graph, { ...ctx.scenario, whatIfs: [whatIf] }, { whatIf: whatIf.id })
    expect([tried.totals.done, tried.totals.failed, tried.stations.train.held]).toEqual([8, 0, 0])
  })

  it('halves a timer after the bottleneck', () => {
    const made = offer('passOn', contextOf(timerAfter(), { ...KEEPS_UP, at: 'desk' }))
    expect(made.why).toBe('Work Desk has finished is held 10 min at Cooling off.')
    expect(made.button).toBe('Try: half the timer')
    expect(made.changes).toEqual([{ target: { node: 'pause' }, set: { takes: 300 } }])
  })

  it('does not fit where nothing after it holds work, and where the batch is taken out already', () => {
    expect(not('passOn', contextOf(twoInARow(), { at: 'second' }))).toBe('No batch and no timer after Reviewer holds work for 10% of the lead time.')
    // A batch before the bottleneck is another thing to try's ("One by one at it").
    expect(not('passOn', contextOf(batchAfter(), { ...KEEPS_UP, at: 'train' }))).toBe('No batch and no timer after Release train holds work for 10% of the lead time.')
  })

  it('does not fit where the batch after it holds work for under a tenth of the lead time: the bar is `THRESHOLDS.lineShare`', () => {
    // Sixteen orders for the same desk, and a train that passes on two as one: the first of each pair is held a minute
    // for the second, while the sixteenth stood sixteen minutes in the desk's line.
    const ground = batchAfter()
    const pairs = {
      ...ground,
      shapes: ground.shapes.map((shape) => (shape.id === 'train' ? { ...shape, gathers: 2 } : shape)),
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 16 }] },
    }
    const ctx = contextOf(pairs, { ...KEEPS_UP, at: 'desk' })
    const held = ctx.run.stations.train.held
    expect(held).toBe(480)
    expect(THRESHOLDS.lineShare).toBe(0.1)
    expect(held).toBeLessThan(THRESHOLDS.lineShare * allLead(ctx))
    expect(not('passOn', ctx)).toBe('No batch and no timer after Desk holds work for 10% of the lead time.')
    // The same train with eight orders holds over a tenth, and is offered (the test above): the bar, not the batch, decides.
    expect(contextOf(batchAfter(), { ...KEEPS_UP, at: 'desk' }).run.stations.train.held).toBeGreaterThanOrEqual(THRESHOLDS.lineShare * allLead(contextOf(batchAfter(), { ...KEEPS_UP, at: 'desk' })))
  })
})

describe('17 Spend less where there is room', () => {
  it('fits for a shape that costs by the hour and has room, and neither is the bottleneck nor feeds it: half the machines', () => {
    const ctx = contextOf(roomAfter(), { at: 'second', second: 'first', room: ['publish'] })
    expect(ctx.run.stations.boxes.busy).toBeLessThan(1 / 3)
    expect(offer('spendLess', ctx)).toEqual({
      why: 'Boxes is busy 0% of the time. Half as many: see whether anything changes.',
      watch: 'Leave room: under 85% busy after the change. A shape that is not the bottleneck needs room to catch up after a bad hour.',
      usual: false,
      at: { node: 'boxes' },
      makes: 'whatIf',
      button: 'Try: half the machines',
      changes: [{ target: { node: 'boxes' }, set: { workers: 5 } }],
    })
  })

  it('does not fit where nothing with room costs by the hour, where the room is at what feeds the bottleneck, and with no load read', () => {
    expect(not('spendLess', contextOf(twoInARow(), { at: 'second' }))).toBe('No shape that costs by the hour has room here.')
    // The same boxes, used by a shape that feeds the bottleneck: they are not where to spend less.
    const ground = roomAfter()
    const feeding = { ...ground, connectors: ground.connectors.map((one) => (one.id === 'u' ? { ...one, from: 'first' } : one)) }
    expect(not('spendLess', contextOf(feeding, { at: 'second', second: 'first' }))).toBe('No shape that costs by the hour has room here.')
    expect(not('spendLess', contextOf(roomAfter(), { none: 'lead', at: null, kind: null, limits: 'leadTime' }))).toBe('No bottleneck is named for this run.')
  })

  it('does not fit for a shape that is busy a third of the time or more: that is no room', () => {
    // One box for a publisher that takes 100 s for each of the 47 it gets in two hours: busy about two thirds of the time.
    const ground = roomAfter()
    const tight = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'boxes' ? { ...one, workers: 1 } : one.id === 'publish' ? { ...one, takes: 100 } : one)) }
    const ctx = contextOf(tight, { at: 'second', second: 'first' })
    expect(ctx.run.stations.boxes.busy).toBeGreaterThan(1 / 3)
    expect(ctx.run.stations.boxes.busy).toBeLessThan(0.85)
    expect(not('spendLess', ctx)).toBe('No shape that costs by the hour has room here.')
  })
})

describe('18 Read its line as a gauge', () => {
  it('fits where the bottleneck limits what gets done and nothing is expected of the longest wait there', () => {
    expect(offer('gauge', contextOf(twoInARow(), { at: 'second', second: 'first' }))).toEqual({
      why: 'The line in front of Reviewer says whether the rest does too little or too much.',
      watch: 'An expectation is asked at the end of a run only.',
      usual: false,
      at: { node: 'second' },
      makes: 'expectation',
      button: 'Expect it',
      check: { measure: 'longestWait', at: { node: 'second' }, is: 'under', value: 86_400 },
    })
  })

  it('expects it where the line is seen, when that is a waiting place in front of the bottleneck', () => {
    const ground = overWeekend()
    const stream = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'src' ? { ...one, every: 300 } : one)), scenario: { load: 'stream' as const, clock: { day: 4, hour: 16, lasts: 8 * 3600 } } }
    const ctx = contextOf(stream, { at: 'reviewer', seenAt: 'inbox', kind: 'hours' })
    expect(ctx.verdict.kind).toBe('fallsBehind')
    expect(offer('gauge', ctx).check).toEqual({ measure: 'longestWait', at: { node: 'inbox' }, is: 'under', value: 86_400 })
  })

  it('does not fit where the scenario expects something of the longest wait there already, nor where the run keeps up', () => {
    const expects = [{ measure: 'longestWait' as const, at: { node: 'second' }, is: 'under' as const, value: 3600 }]
    expect(not('gauge', contextOf(twoInARow(), { at: 'second' }, { expects }))).toBe('This scenario already expects Longest wait at Reviewer under 1 h.')
    expect(not('gauge', contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' }))).toBe('This run keeps up: nothing limits what gets done.')
  })
})

describe('19 Machines for it first', () => {
  it('fits where the bottleneck itself is held for machines that other shapes use too: an idea for the agent', () => {
    expect(offer('machinesFirst', contextOf(sharedMachine(), { ...KEEPS_UP, at: 'agent', kind: 'burst' }))).toEqual({
      why: 'Agent is held 1.7 min of its 3.3 min for Computer, which Mail agent uses too.',
      watch: 'What the machines cost by the hour.',
      usual: false,
      at: { node: 'agent' },
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: 'Give Agent computers of its own',
    })
  })

  it('where the machines are what holds the factory back, "it" is the shape held for them where their line is seen (T5.3’s own example)', () => {
    // The rule names the shape that lends the machines and says where its line is seen: the same sentence as above.
    const lends = contextOf(sharedMachine(), { ...KEEPS_UP, at: 'computer', seenAt: 'agent', kind: 'burst' })
    expect(offer('machinesFirst', lends)).toEqual({
      why: 'Agent is held 1.7 min of its 3.3 min for Computer, which Mail agent uses too.',
      watch: 'What the machines cost by the hour.',
      usual: false,
      at: { node: 'agent' },
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: 'Give Agent computers of its own',
    })
    // Its line seen at no shape that uses them: the shape that was held for them longest.
    expect(offer('machinesFirst', contextOf(sharedMachine(), { ...KEEPS_UP, at: 'computer', kind: 'burst' })).ask).toBe('Give Agent computers of its own')
    // Seen at the other shape that uses them, which no work came to: nothing was held there.
    expect(not('machinesFirst', contextOf(sharedMachine(), { ...KEEPS_UP, at: 'computer', seenAt: 'mail', kind: 'burst' }))).toBe('Work at Mail agent was never held for a machine.')
  })

  it('does not fit where nobody else uses them, nor where it uses none and lends none', () => {
    expect(not('machinesFirst', contextOf(waitForMachine(), { ...KEEPS_UP, at: 'agent', kind: 'burst' }))).toBe('Only Agent uses Computer.')
    expect(not('machinesFirst', contextOf(waitForMachine(), { ...KEEPS_UP, at: 'computer', seenAt: 'agent', kind: 'burst' }))).toBe('Only Agent uses Computer.')
    expect(not('machinesFirst', contextOf(twoInARow(), { at: 'second' }))).toBe('Reviewer uses no machines.')
    // Machines that were never short: the publisher's ten boxes.
    expect(not('machinesFirst', contextOf(roomAfter(), { at: 'boxes', seenAt: 'publish' }))).toBe('Work at Publisher was never held for a machine.')
  })
})

describe('20 Oldest first, or rework first', () => {
  it('fits where the slow lead time is three times the typical or more: an idea, since it cannot be tried here', () => {
    const ctx = contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' })
    expect(ctx.run.totals.leadTime).toEqual({ typical: 2700, slow: 235_200 })
    expect(offer('oldestFirst', ctx)).toEqual({
      why: 'The order of a line decides which work is late. Every line here is first come, first served: this cannot be tried here.',
      watch: '',
      usual: false,
      at: { node: 'reviewer' },
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: 'Which work is late at Reviewer, and what would taking the oldest first, or rework first, change there?',
    })
  })

  it('does not fit where the slow lead time is under three times the typical one', () => {
    expect(not('oldestFirst', contextOf(twoInARow(), { at: 'second' }))).toBe('The slow lead time is under 3 times the typical one.')
  })
})
