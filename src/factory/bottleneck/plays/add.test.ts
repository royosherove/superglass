import { describe, expect, it } from 'vitest'
import { machineStarts, waitForMachine, waitForParts } from '../../engine/testcases'
import { tryOneMore } from '../../simulate'
import { PLAYS } from '../plays'
import type { Offer, Play, PlayContext } from '../types'
import { ADD } from './add'
import { agentLine, budgetStream, checkLine, contextOf, KEEPS_UP, modelLine, overWeekend, timerAfter, twoInARow, twoKinds } from './grounds'
import { PUT_IN_THE_CHAT } from './most'

/**
 * "4 Add to it" (ai-factory-toc.md, T5.3, rows 21 to 28): for each thing to try a test that it fits on a record
 * the engine makes, with its why, its watch, its button and what it makes, and a test that it does not fit and
 * says why.
 */

const play = (id: string): Play => ADD.find((one) => one.id === id) as Play
const offer = (id: string, ctx: PlayContext): Offer => {
  const answer = play(id).offer(ctx)
  if ('not' in answer) throw new Error(`${id} does not fit: ${answer.not}`)
  return answer
}
const not = (id: string, ctx: PlayContext): string | null => {
  const answer = play(id).offer(ctx)
  return 'not' in answer ? answer.not : null
}

describe('the things to try under "4 Add to it"', () => {
  it('are the eight of T5.3, rows 21 to 28, in its order, by the names of its table', () => {
    expect(ADD.map((one) => [one.id, one.name])).toEqual([
      ['oneMore', 'One more at once'],
      ['slowestPart', 'Speed up the slowest part'],
      ['machines', 'More machines, or warm ones'],
      ['modelLimit', 'A higher limit at the model'],
      ['buyTime', 'Buy time with money'],
      ['budget', 'A bigger budget, or a cheaper way'],
      ['takeOut', 'Take the step out'],
      ['fastLane', 'A fast lane for small work'],
    ])
    expect(Object.isFrozen(ADD)).toBe(true)
  })

  it('each stands under the fourth of the five, has an id of its own, a name of seven words at most, and is in the playbook', () => {
    for (const one of ADD) {
      expect(one.of, one.id).toBe(4)
      expect(PLAYS, one.id).toContain(one)
      // T5.2 asks for six words at most; T5.3 itself names row 26 "A bigger budget, or a cheaper way", which is seven.
      expect(one.name.split(/\s+/).length, one.name).toBeLessThanOrEqual(one.id === 'budget' ? 7 : 6)
    }
    expect(new Set(ADD.map((one) => one.id)).size).toBe(ADD.length)
  })
})

describe('21 One more at once', () => {
  it('fits where the bottleneck has a limit and is busy over 85%: Simulate’s own rule, change and button', () => {
    const ctx = contextOf(twoInARow(), { at: 'second', second: 'first' })
    const made = offer('oneMore', ctx)
    expect(made).toEqual({
      why: 'More at the bottleneck is the only more that gets more done.',
      watch: "The bottleneck may move. People's time rises; cost does not, unless Costs an hour is set.",
      usual: false,
      at: { node: 'second' },
      makes: 'whatIf',
      button: 'Try: one more at once',
      changes: [{ target: { node: 'second' }, set: { workers: 2 } }],
    })
    // One writer: what Simulate's rule answers for that shape is what the thing to try makes.
    const rule = tryOneMore('second', 'second', ctx.run, ctx.graph, { scenario: ctx.scenario, whatIf: null })
    expect([made.button, made.changes]).toEqual([rule?.label, rule?.changes])
  })

  it('is one more on top of the number in force', () => {
    const three = { id: 'w', name: 'Three reviewers', changes: [{ target: { node: 'second' }, set: { workers: 3 } }] }
    const ground = twoInARow()
    const slow = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'second' ? { ...one, takes: 600 } : one)) }
    expect(offer('oneMore', contextOf(slow, { at: 'second' }, { whatIf: three })).changes).toEqual([{ target: { node: 'second' }, set: { workers: 4 } }])
  })

  it('says that its hours come first where most of its waiting is closed hours, and never "the bottleneck" where the run keeps up', () => {
    const made = offer('oneMore', contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' }))
    expect(made.why).toBe('See what one more at once at Reviewer takes off the lead time. Its hours come first: 2, Get the most out of it.')
    expect(made.why).not.toMatch(/bottleneck/i)
    expect(made.watch).toBe("The waiting may move to another shape. People's time rises; cost does not, unless Costs an hour is set.")
    const ground = overWeekend()
    const stream = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'src' ? { ...one, every: 300 } : one)), scenario: { load: 'stream' as const, clock: { day: 4, hour: 16, lasts: 8 * 3600 } } }
    expect(offer('oneMore', contextOf(stream, { at: 'reviewer', seenAt: 'inbox', kind: 'hours' })).why).toBe('More at the bottleneck is the only more that gets more done. Its hours come first: 2, Get the most out of it.')
  })

  it('fits at the bottleneck whenever its kind is too few at once, whatever the totals say of how busy it was', () => {
    // A desk that is busy 28% of its run: by the totals alone one more at once is not offered there.
    const totals = contextOf(timerAfter(), { ...KEEPS_UP, at: 'desk', kind: 'burst' })
    expect(totals.run.stations.desk.busy).toBeLessThan(0.85)
    expect(not('oneMore', totals)).toBe('Desk is not busy over 85% of the time.')
    expect(offer('oneMore', contextOf(timerAfter(), { at: 'desk', kind: 'tooFew' })).changes).toEqual([{ target: { node: 'desk' }, set: { workers: 2 } }])
  })

  it('does not fit where it has no limit, where it is not busy over 85%, and where no bottleneck is named', () => {
    expect(not('oneMore', contextOf(waitForParts(), { ...KEEPS_UP, at: 'join', kind: 'onPurpose', rule: true }))).toBe('There is no limit here on how many at once.')
    expect(not('oneMore', contextOf(machineStarts(), { ...KEEPS_UP, at: 'computer', seenAt: 'agent', kind: 'burst' }))).toBe('Computer is not busy over 85% of the time.')
    expect(not('oneMore', contextOf(twoInARow(), { none: 'unknown', at: null, kind: null, limits: 'leadTime' }))).toBe('No bottleneck is named for this run.')
  })
})

describe('22 Speed up the slowest part', () => {
  const expected = {
    why: 'Join waits for the part from Security review. Speed in the other parts buys nothing.',
    watch: 'Which part is slowest changes after the fix.',
    usual: false,
    at: { node: 'security' },
    makes: 'whatIf',
    button: 'Try: one more at once at Security review',
    changes: [{ target: { node: 'security' }, set: { workers: 2 } }],
  }

  it('fits where the bottleneck is a join: one more at once at the shape where the slowest part stands', () => {
    expect(offer('slowestPart', contextOf(waitForParts(), { ...KEEPS_UP, at: 'join', kind: 'onPurpose', rule: true }))).toEqual(expected)
  })

  it('fits where the bottleneck is the shape where the slowest part of a join stands', () => {
    expect(offer('slowestPart', contextOf(waitForParts(), { ...KEEPS_UP, at: 'security' }))).toEqual(expected)
  })

  it('does not fit for a part that is not the slowest, nor where nothing waits for parts', () => {
    expect(not('slowestPart', contextOf(waitForParts(), { ...KEEPS_UP, at: 'tests' }))).toBe('Tests waits for no parts, and no join waits for a part from it.')
    expect(not('slowestPart', contextOf(twoInARow(), { at: 'second' }))).toBe('Reviewer waits for no parts, and no join waits for a part from it.')
  })
})

describe('23 More machines, or warm ones', () => {
  it('fits where the bottleneck lends machines and every one is out: twice the machines', () => {
    expect(offer('machines', contextOf(waitForMachine(), { ...KEEPS_UP, at: 'computer', seenAt: 'agent' }))).toEqual({
      why: 'Work is held 1.7 min of its 3.3 min for Computer.',
      watch: 'What the machines cost by the hour. The line may move to the model.',
      usual: false,
      at: { node: 'computer' },
      makes: 'whatIf',
      button: 'Try: twice the machines',
      changes: [{ target: { node: 'computer' }, set: { workers: 2 } }],
    })
  })

  it('fits where the bottleneck itself is held for them', () => {
    const made = offer('machines', contextOf(waitForMachine(), { ...KEEPS_UP, at: 'agent', kind: 'burst' }))
    expect([made.at, made.button]).toEqual([{ node: 'computer' }, 'Try: twice the machines'])
  })

  it('halves the time to get one where no hold was longer than a machine takes to start', () => {
    // Three computers for three tasks, forty seconds to start each: every hold is the start, and none waits for a machine.
    const ground = machineStarts()
    const plenty = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'computer' ? { ...one, workers: 3 } : one)) }
    const made = offer('machines', contextOf(plenty, { ...KEEPS_UP, at: 'computer', seenAt: 'agent' }))
    expect(made.why).toBe('Work is held 40 s of its 2.3 min for Computer.')
    expect([made.button, made.changes]).toEqual(['Try: half the time to get one', [{ target: { node: 'computer' }, set: { takes: 20 } }]])
    // One computer for the three: two of them wait for it to come free, so more of them comes first.
    const short = offer('machines', contextOf(machineStarts(), { ...KEEPS_UP, at: 'computer', seenAt: 'agent' }))
    expect(short.why).toBe('Work is held 3 min of its 4.7 min for Computer.')
    expect([short.button, short.changes]).toEqual(['Try: twice the machines', [{ target: { node: 'computer' }, set: { workers: 2 } }]])
  })

  it('does not fit where the bottleneck lends no machines and was never held for one', () => {
    expect(not('machines', contextOf(twoInARow(), { at: 'second' }))).toBe('Reviewer lends no machines and was never held for one.')
  })
})

describe('24 A higher limit at the model', () => {
  it('fits where the bottleneck is a model with a limit: twice the calls at once', () => {
    expect(offer('modelLimit', contextOf(modelLine(), { at: 'model' }, { concepts: { model: 'model' } }))).toEqual({
      why: 'Every agent behind Bedrock shares its 2 calls at once. Look at the busy hour, not the average.',
      watch: 'Cost.',
      usual: false,
      at: { node: 'model' },
      makes: 'whatIf',
      button: 'Try: twice the calls at once',
      changes: [{ target: { node: 'model' }, set: { workers: 4 } }],
    })
  })

  it('does not fit where the bottleneck is no model, nor for a model with no limit', () => {
    expect(not('modelLimit', contextOf(agentLine(), { at: 'desk' }))).toBe('Desk is no model.')
    const ground = modelLine()
    const free = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'model' ? { ...one, workers: 0 } : one)) }
    expect(not('modelLimit', contextOf(free, { ...KEEPS_UP, at: 'model' }, { concepts: { model: 'model' } }))).toBe('There is no limit here on how many at once.')
  })
})

describe('25 Buy time with money', () => {
  it('fits where the bottleneck is worked by an agent and is too few at once: twice the price, half the time', () => {
    expect(offer('buyTime', contextOf(agentLine(), { at: 'desk', kind: 'tooFew' }))).toEqual({
      why: 'At the bottleneck, time is worth what the whole factory gets done in it.',
      watch: 'The same at any other shape only adds cost.',
      usual: false,
      at: { node: 'desk' },
      makes: 'whatIf',
      button: 'Try: twice the price, half the time',
      changes: [{ target: { node: 'desk' }, set: { cost: 4, takes: 75 } }],
    })
  })

  it('does not fit for a person, for another kind of bottleneck, nor where the run keeps up', () => {
    expect(not('buyTime', contextOf(twoInARow(), { at: 'second' }))).toBe('Reviewer is not worked by an agent.')
    expect(not('buyTime', contextOf(agentLine(), { at: 'desk', kind: 'burst' }))).toBe('Desk is not too few at once.')
    expect(not('buyTime', contextOf(agentLine(), { ...KEEPS_UP, at: 'desk' }))).toBe('This run keeps up: nothing limits what gets done.')
  })
})

describe('26 A bigger budget, or a cheaper way', () => {
  it('fits where most of the work fails over budget: twice "May spend" at the shape that holds the budget', () => {
    const ctx = contextOf(budgetStream(), { at: 'purse', seenAt: 'agent', kind: 'budget', rule: true })
    expect(ctx.verdict.kind).toBe('mostFails')
    expect(offer('budget', ctx)).toEqual({
      why: '58 of 61 ended over the budget of Monthly budget. Say what it stopped before raising it.',
      watch: 'The budget may be doing its job: look at what it stopped.',
      usual: false,
      at: { node: 'purse' },
      makes: 'whatIf',
      button: 'Try: twice the budget',
      changes: [{ target: { node: 'purse' }, set: { budget: 10 } }],
    })
  })

  it('does not fit where the work does not fail over a budget', () => {
    expect(not('budget', contextOf(twoInARow(), { at: 'second' }))).toBe('Most of the work does not fail over a budget in this run.')
  })
})

describe('27 Take the step out', () => {
  it('fits where the bottleneck is a check that caught under a twentieth of what it finished: Simulate’s "Skip it"', () => {
    const made = offer('takeOut', contextOf(checkLine(), { at: 'second', second: 'first' }))
    expect(made.why).toBe('Reviewer caught 0 of 47. Without it: see what escapes.')
    expect(made.watch).toBe('Escaped, as a count and as a share: what Reviewer caught ends as done without it.')
    expect([made.at, made.makes, made.button]).toEqual([{ node: 'second' }, 'whatIf', 'Try: skip it'])
    expect(made.changes).toHaveLength(1)
    expect(made.changes?.[0].target).toEqual({ node: 'second' })
    expect(made.changes?.[0].set).toMatchObject({ by: 'code', takes: 0, workers: 0, catches: 0 })
  })

  it('does not fit where the bottleneck catches no flawed work', () => {
    expect(not('takeOut', contextOf(twoInARow(), { at: 'second' }))).toBe('Reviewer is no check: it catches no flawed work.')
  })

  it('does not fit for a check that catches a twentieth or more of what it finishes', () => {
    const ground = checkLine()
    const flawed = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'first' ? { ...one, flaws: 1 } : one.id === 'second' ? { ...one, catches: 1, outcomes: { approved: 0.5, changed: 0.5 } } : one)) }
    const ctx = contextOf(flawed, { at: 'second' })
    expect(ctx.run.stations.second.caught).toBeGreaterThan(0.05 * ctx.run.stations.second.finished)
    expect(not('takeOut', ctx)).toMatch(/^Reviewer caught \d+ of \d+: 5% or more\.$/)
  })
})

describe('28 A fast lane for small work', () => {
  it('fits where the bottleneck takes several kinds of work and the slow lead time is three times the typical or more: an idea', () => {
    expect(offer('fastLane', contextOf(twoKinds(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' }))).toEqual({
      why: 'Small work waits behind large work at Reviewer.',
      watch: 'Two shapes that share the same people must say so: the total at once stays what it was.',
      usual: false,
      at: { node: 'reviewer' },
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: 'Draw a second shape for tasks, reached by a hand-off that takes only that kind',
    })
  })

  it('does not fit for one kind of work, nor where the slow lead time is under three times the typical one', () => {
    expect(not('fastLane', contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' }))).toBe('Reviewer takes one kind of work.')
    const ground = twoKinds()
    const open = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'reviewer' ? { ...one, hours: 'always' as const } : one)) }
    expect(not('fastLane', contextOf(open, { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox' }))).toBe('The slow lead time is under 3 times the typical one.')
  })
})
