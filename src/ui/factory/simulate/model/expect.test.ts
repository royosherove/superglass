import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../../../../factory/engine'
import { HOUR } from '../../../../factory/engine/testkit'
import { sayAnswer, sayExpectation } from '../../../../factory/findings'
import { formatCount, formatMoney, formatSpan } from '../../../../factory/words'
import { factoryOf } from '../../../../model/factory'
import type { ScenarioCheck } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { expectations } from './expect'
import { lineWithReviewer, runOf } from './fixtures'

/**
 * The expectations of a scenario with the run's answers (10.4 "What this scenario should reach", 10.9), on runs the engine made: what the
 * tab lists and what the results as text say. Every answer is read off the run, but in the last test, which
 * writes the answers down to the figure (14.2, the second pass).
 */

const line = lineWithReviewer()

describe('expectations: what the scenario expects, and what the run answered', () => {
  it('a scenario with no expectations has none', () => {
    const week = runOf(line)
    expect(week.run.checks).toEqual([])
    expect(expectations(week.run, week.graph)).toEqual([])
  })

  it('one row for each expectation, in the scenario\'s order: met, not met, each with the value in the words module\'s form', () => {
    const expects: ScenarioCheck[] = [
      // A week of this line falls behind at its reviewer: the slow ones take days, and each one done costs under $100.
      { measure: 'leadTimeSlow', is: 'under', value: HOUR },
      { measure: 'costPerDone', is: 'under', value: 100 },
      { measure: 'done', is: 'over', value: 1 },
    ]
    const week = runOf(line, { expects })
    const rows = expectations(week.run, week.graph)
    const { totals } = week.run
    expect(rows).toHaveLength(3)
    expect(rows.map((one) => one.met)).toEqual([false, true, true])
    expect(rows.map((one) => one.met)).toEqual(week.run.checks.map((one) => one.passed))
    // The rule itself where the scenario wrote no sentence: the measure's name, its side and its limit.
    expect(rows.map((one) => one.say)).toEqual(['Lead time of the slow ones under 1 h', 'Cost for each one done under $100', 'Done over 1'])
    expect(rows[0].answer).toBe(formatSpan(totals.leadTime?.slow ?? 0))
    expect(rows[1].answer).toBe(formatMoney(totals.costPerDone ?? 0))
    expect(rows[2].answer).toBe(formatCount(totals.done))
  })

  it('says each in the words of the findings: one sentence for the tab, the text and the finding', () => {
    const expects: ScenarioCheck[] = [
      { measure: 'waiting', at: { node: 'reviewer' }, is: 'under', value: 24 * HOUR, say: 'nobody waits for review longer than a day.' },
      { measure: 'peopleTime', is: 'under', value: HOUR },
    ]
    const week = runOf(line, { expects })
    const rows = expectations(week.run, week.graph)
    week.run.checks.forEach((entry, i) => {
      const said = sayExpectation(entry.check, week.graph)
      // A row begins with a capital, also where the scenario's own sentence does not.
      expect(rows[i].say).toBe(said.charAt(0).toUpperCase() + said.slice(1))
      expect(rows[i].answer).toBe(sayAnswer(entry, week.run, week.graph))
    })
    // The scenario's own sentence, its full stop taken off.
    expect(rows[0].say).toBe('Nobody waits for review longer than a day')
    expect(rows[0].met).toBe(false)
    expect(rows[1].say).toBe("People's time under 1 h")
  })

  it('a dash, and why, where the run cannot say: nothing finished', () => {
    const expects: ScenarioCheck[] = [
      { measure: 'leadTime', is: 'under', value: HOUR },
      { measure: 'costPerDone', is: 'under', value: 2 },
      { measure: 'done', is: 'over', value: 1 },
    ]
    // The agent takes ten hours and the run lasts eight: nothing finishes.
    const slow = runOf(line, { expects, clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    expect(slow.run.totals.done).toBe(0)
    const rows = expectations(slow.run, slow.graph)
    expect(rows[0]).toEqual({ met: null, say: 'Lead time under 1 h', answer: 'cannot be said: nothing finished' })
    expect(rows[1]).toEqual({ met: null, say: 'Cost for each one done under $2', answer: 'cannot be said: nothing finished' })
    // What can be counted is answered all the same.
    expect(rows[2]).toEqual({ met: false, say: 'Done over 1', answer: '0' })
  })

  it('on the examples as they ship: every expectation of every scenario has a sentence, an answer and the run\'s own mark', () => {
    let rows = 0
    let notMet = 0
    for (const id of ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night']) {
      const sample = loadSample(id)
      if (!sample) throw new Error(`the sample ${id} is gone`)
      const graph = readFactory(sample)
      for (const scenario of factoryOf(sample).scenarios) {
        const run = simulate(graph, scenario)
        const said = expectations(run, graph)
        expect(said, `${id}, ${scenario.name}`).toHaveLength(scenario.expects.length)
        said.forEach((one, i) => {
          const where = `${id}, ${scenario.name}, expectation ${i + 1}`
          rows++
          if (one.met === false) notMet++
          expect(one.met, where).toBe(run.checks[i].passed)
          expect(one.say, where).toMatch(/^[A-Z0-9"'].*[^.\s]$/)
          expect(one.answer, where).not.toMatch(/undefined|NaN|null|Infinity|\[object/)
          // A dash says why; a tick or a cross says the value.
          if (one.met === null) expect(one.answer, where).toMatch(/^cannot be said/)
          else expect(one.answer, where).not.toMatch(/^cannot be said/)
        })
      }
    }
    expect(rows).toBeGreaterThan(0)
    // The examples ship with expectations that are missed as drawn (7.4): a cross is seen on what ships.
    expect(notMet).toBeGreaterThan(0)
  })

  it('the answers to the figure, pinned (14.2, the second pass): a week of the line with a reviewer, and a day in which nothing finishes', () => {
    // The fixture spells every run property out on the shape (a working week with run 1): a figure here moves
    // only when a rule of the engine does. When one changes on purpose, read the difference and pin again
    // (`npx vitest run src/ui/factory/simulate/model/expect.test.ts -u`).
    const expects: ScenarioCheck[] = [
      { measure: 'leadTimeSlow', is: 'under', value: HOUR },
      { measure: 'costPerDone', is: 'under', value: 100 },
      { measure: 'done', is: 'over', value: 1 },
      { measure: 'waiting', at: { node: 'reviewer' }, is: 'under', value: 24 * HOUR, say: 'nobody waits for review longer than a day.' },
      { measure: 'peopleTime', is: 'under', value: HOUR },
      { measure: 'escaped', is: 'under', value: 1 },
    ]
    const said = (ran: ReturnType<typeof runOf>): string[] => expectations(ran.run, ran.graph).map((one) => `${one.met === null ? 'cannot be said' : one.met ? 'met' : 'not met'} | ${one.say} | ${one.answer}`)
    expect({
      'a week': said(runOf(line, { expects })),
      'an agent that takes ten hours, a day of eight': said(runOf(line, { expects, clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })),
    }).toMatchInlineSnapshot(`
      {
        "a week": [
          "not met | Lead time of the slow ones under 1 h | 2.8 days",
          "met | Cost for each one done under $100 | $3.40",
          "met | Done over 1 | 113",
          "not met | Nobody waits for review longer than a day | 3.5 days",
          "not met | People's time under 1 h | 1.7 days",
          "met | Escaped under 1 | 0",
        ],
        "an agent that takes ten hours, a day of eight": [
          "cannot be said | Lead time of the slow ones under 1 h | cannot be said: nothing finished",
          "cannot be said | Cost for each one done under $100 | cannot be said: nothing finished",
          "not met | Done over 1 | 0",
          "met | Nobody waits for review longer than a day | 0 s",
          "met | People's time under 1 h | 0 s",
          "met | Escaped under 1 | 0",
        ],
      }
    `)
  })
})
