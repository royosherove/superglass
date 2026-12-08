import { describe, expect, it } from 'vitest'
import type { FactoryRun, ScenarioStep } from '../../model/types'
import { simulate } from './simulate'
import { busyLine, emails, emailsKept, lanes, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from './testcases'
import type { CaseSpec } from './testcases'
import { casesOf, DAY, factory, HOUR, recordFaults, scenario, spansOf } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/**
 * The engine's pinned numbers, in one file (docs/design/ai-factory-spec.md, 14.1, item 7, and 14.2): what a run
 * that draws by chance comes to, to the piece of work and to the cent. PINNED AGAIN on 23 November, with chance
 * belonging to the piece of work (4.4), the lead in every run (R3), a single piece of work that takes typical
 * times (4.3) and a clock source that sends its first at 0 (3.2, d): each test's name keeps the numbers of the
 * core's table and says the new ones after "now". The told cases were pinned once more with T3 as changed (4.6):
 * a told visit makes every call its connectors ask for.
 *
 * First the seven cases the rules were first tried on, rebuilt as documents, against the numbers the prototype
 * of the rules printed and the table at the end of section 3.3 of the core.
 */

const graphOf = (spec: CaseSpec) => factory(spec.shapes, spec.connectors)
const minutes = (seconds: number | undefined): number => Math.round((seconds ?? NaN) / 60)
const kinds = (run: FactoryRun, kind: string): number => run.items.filter((item) => item.kinds[0][1] === kind).length
const machineHours = (run: FactoryRun): number => spansOf(run, { at: 'computers', kind: 'work' }).reduce((sum, span) => sum + (span.end - span.start), 0) / HOUR

describe('the table at the end of 3.3', () => {
  it('row 1: ticket to merged pull request, one piece of work: 49 minutes, $1.47, 107,000 tokens, 8 model calls through the gateway, 6 tool calls, 2 posts; now 43 minutes and $1.43, at typical times', () => {
    const graph = graphOf(ticketToPr())
    const run = simulate(graph, scenario())
    expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, dropped: 0, open: 0, tokens: 107_000 })
    // A single piece of work takes the typical time at every shape (4.3): 2597.4 s, whatever the seed.
    expect(minutes(run.totals.leadTime?.typical)).toBe(43)
    expect(run.totals.leadTime?.typical).toBeCloseTo(2597.4, 6)
    expect(simulate(graph, scenario(), { seed: 99 }).totals).toEqual(run.totals)
    expect(run.totals.cost.toFixed(2)).toBe('1.43')
    expect(run.stopped).toBe('finished')
    expect(kinds(run, 'model-call')).toBe(16) // 8 from the agent to the gateway, each passed on to the model
    expect(spansOf(run, { at: 'e4', kind: 'move' }).filter((span) => !span.back).length).toBe(8)
    expect(kinds(run, 'tool-call')).toBe(6)
    expect(kinds(run, 'message')).toBe(2)
    // CI green, a reviewer agent, then a person.
    expect(spansOf(run, { item: 0, kind: 'work' }).filter((span) => span.via === undefined).map((span) => `${span.at} ${span.outcome ?? ''}`.trim())).toEqual([
      'ticket',
      'agent done',
      'pr done',
      'ci passed',
      'reviewerAgent approved',
      'reviewer approved',
      'merge done',
      'production done',
    ])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('row 2: review becomes the bottleneck: 704 started, 125 done, a line of 339 and a wait of 3.5 days at the reviewers, $9.93 each; with six reviewers 331 done, $3.79 each; now 705 started, 93 done, a line of 399, 3.8 days, $13.44; with six 280 done, $4.44', () => {
    const graph = graphOf(busyLine())
    const week = scenario({ load: 'stream', clock: { lasts: 5 * DAY } })
    const run = simulate(graph, week)
    // The 704 arrivals of the source as they were, and the lead at 0.
    expect(run.totals).toMatchObject({ started: 705, done: 93, failed: 0, dropped: 0, open: 612 })
    expect(run.stations.reviewer.longestLine).toBe(399)
    expect((run.stations.reviewer.longestWait / DAY).toFixed(1)).toBe('3.8')
    expect(run.stations.reviewer.outcomes).toEqual({ approved: 93, changed: 27 })
    expect(run.stations.ci.outcomes).toEqual({ passed: 564, failed: 119 })
    expect(run.totals.costPerDone?.toFixed(2)).toBe('13.44')
    expect(run.totals.cost.toFixed(2)).toBe('1249.88')
    expect(((run.totals.leadTime?.typical ?? 0) / HOUR).toFixed(1)).toBe('42.7')
    expect(run.totals.bottleneck).toBe('reviewer')
    expect([run.stopped, run.ended]).toEqual(['timeUp', 5 * DAY])
    expect(recordFaults(run, graph)).toEqual([])

    const six = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY }, changes: [{ target: { node: 'reviewer' }, set: { workers: 6 } }] }))
    expect(six.totals).toMatchObject({ started: 705, done: 280, open: 425 })
    expect(six.totals.costPerDone?.toFixed(2)).toBe('4.44')
    expect(six.stations.reviewer.longestLine).toBe(166)
    // The arrivals of the run with six reviewers are the arrivals of the run with two, to the second (4.4): a
    // source keeps its own stream of numbers, so they are the arrivals of the first pinning too, after the lead.
    const born = (one: FactoryRun) => casesOf(one).map((item) => item.born)
    expect(born(six)).toEqual(born(run))
    expect(born(run).slice(0, 6).map(Math.round)).toEqual([0, 809, 1177, 2265, 3479, 3647])
    // As drawn, the change is left out.
    const asDrawn = simulate(graph, six.scenario, { asDrawn: true })
    expect(asDrawn.totals).toEqual(run.totals)
  })

  it('row 3: every email, filtered, answered: 146 mails, 101 dropped, 45 answered after 45 approvals, 6 minutes typical; gathered: 6 approvals, 35 minutes, $0.06 a mail and not $0.45; now 147 mails, 99 dropped, 46 answered and 2 rejected after 48 approvals; gathered: 7 approvals, 38 minutes, $0.08 and not $0.46', () => {
    const graph = graphOf(emails())
    const day = scenario({ load: 'stream', clock: { lasts: 8 * HOUR } })
    const each = simulate(graph, day)
    // The approver rejects two this time, and the agent has no way on for that: they end there, failed (R11).
    expect(each.totals).toMatchObject({ started: 147, done: 46, failed: 2, dropped: 99, open: 0 })
    expect(each.stations.filter.outcomes).toEqual({ kept: 48, dropped: 99 })
    expect(each.stations.approver.outcomes).toEqual({ approved: 45, rejected: 2, changed: 1 })
    expect(kinds(each, 'approval')).toBe(48)
    expect(minutes(each.totals.leadTime?.typical)).toBe(6)
    expect(each.totals.costPerDone?.toFixed(2)).toBe('0.46')
    expect(each.stations.inbox.longestLine).toBe(2)
    expect(recordFaults(each, graph)).toEqual([])

    const batched = simulate(graph, scenario({ load: 'stream', clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { gathers: 20, patience: HOUR } }] }))
    expect(batched.totals).toMatchObject({ started: 147, done: 37, failed: 11, dropped: 99, open: 0 })
    expect(kinds(batched, 'approval')).toBe(7)
    expect(minutes(batched.totals.leadTime?.typical)).toBe(38)
    expect(batched.totals.costPerDone?.toFixed(2)).toBe('0.08')
    expect(recordFaults(batched, graph)).toEqual([])
  })

  it('row 4: an approval that waits over a weekend: asked on Friday at 18:00, answered on Monday at 09:00; the computer is held for 63 hours ($31.91), with parks for 3 minutes ($0.42); now 2 minutes 20 s ($0.41), at typical times', () => {
    const graph = graphOf(emailsKept())
    const friday = { day: 4, hour: 18 }
    const held = simulate(graph, scenario({ clock: friday }))
    expect(held.totals).toMatchObject({ started: 1, done: 1 })
    expect(machineHours(held).toFixed(1)).toBe('63.0')
    expect(held.totals.cost.toFixed(2)).toBe('31.91')
    // The approver picks the request up when the office opens: Monday 09:00 is 63 hours after Friday 18:00.
    expect(spansOf(held, { at: 'approver', kind: 'work' })[0].start).toBe(63 * HOUR)
    expect(spansOf(held, { at: 'inbox', kind: 'wait' })[0].start).toBeLessThan(200)

    const parked = simulate(graph, scenario({ clock: friday, changes: [{ target: { edge: 'm6' }, set: { parks: true } }] }))
    expect(parked.totals).toMatchObject({ started: 1, done: 1 })
    expect((machineHours(parked) * 60).toFixed(2)).toBe('2.34')
    expect(parked.totals.cost.toFixed(2)).toBe('0.41')
    expect(spansOf(parked, { at: 'agent', kind: 'hold' }).map((span) => span.reason)).toEqual(['machine', 'answer', 'machine'])
    expect(recordFaults(parked, graph)).toEqual([])
  })

  it('row 5: three reviewer agents, a join, a gate: of 30 pull requests, 20 with three approvals merge by themselves, 10 with mixed verdicts go to the person; now of 31, 24 and 7', () => {
    const graph = graphOf(lanes())
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 8 * HOUR } }))
    expect(run.totals).toMatchObject({ started: 31, done: 30, failed: 1, dropped: 0, open: 0 })
    expect(run.stations.router.outcomes).toEqual({ approved: 24, mixed: 7 })
    expect(run.stations.gate.outcomes).toEqual({ approved: 6, rejected: 1 })
    expect(run.items.filter((item) => item.fate === 'merged').length).toBe(62)
    expect(run.totals.cost.toFixed(2)).toBe('37.20')
    expect(recordFaults(run, graph)).toEqual([])
  })
})

describe('the two told cases of the prototype', () => {
  it('case 1b: the same ticket, told: CI goes red once, the agent fixes it, a person approves: 63 minutes, $2.20, 139,000 tokens; now 64 minutes, $2.66, 199,000 tokens, with every call made (T3, 4.6)', () => {
    const graph = graphOf(ticketToPr())
    const run = simulate(graph, scenario({ steps: toldTicketSteps }))
    // Two visits of the agent, each as in row 1 (10 s for a computer, 600 s, 16 calls of 62.4 s), two runs of CI, two reviews, a merge.
    expect(run.totals).toMatchObject({ started: 1, done: 1, tokens: 2 * (60_000 + 8 * 4_000) + 15_000 })
    expect(run.totals.leadTime?.typical).toBeCloseTo(2 * 672.4 + 2 * 600 + 120 + 1200 + 5, 6)
    expect(minutes(run.totals.leadTime?.typical)).toBe(64)
    expect(run.totals.cost.toFixed(2)).toBe('2.66')
    expect(spansOf(run, { item: 0, kind: 'work' }).filter((span) => span.via === undefined).map((span) => `${span.at} ${Math.round((span.end - span.start) * 100) / 100} ${span.outcome ?? ''} ${span.step ?? ''}`.trim())).toEqual([
      'ticket 0',
      'agent 662.4 done s1',
      'pr 0 done s6',
      'ci 600 failed s7',
      'agent 662.4 done s8',
      'pr 0 done s9',
      'ci 600 passed s10',
      'reviewerAgent 120 approved s11',
      'reviewer 1200 approved s12',
      'merge 5 done s13',
      'production 0 done s14',
    ])
    // The calls the steps name are made first, in the order of the steps: one post, one model call through the gateway, one tool call.
    const calls = run.items.filter((item) => item.call).map((item) => item.kinds[0][1])
    expect(calls.slice(0, 4)).toEqual(['message', 'model-call', 'model-call', 'tool-call'])
    // Then the rest of what the connectors ask for, on both visits of the agent: 2 posts, 8 model calls through the gateway and 6 tool calls each.
    expect([calls.length, kinds(run, 'message'), kinds(run, 'model-call'), kinds(run, 'tool-call')]).toEqual([48, 4, 32, 12])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('case 7: told, with a split, a join and an ask over a weekend', () => {
    const spec = toldSplit()
    const graph = graphOf(spec)
    // Friday 17:30. The owner works office hours, so the ask is answered on Monday from 09:00: 63.5 hours on.
    const run = simulate(graph, scenario({ steps: toldSplitSteps, clock: { day: 4, hour: 17.5 } }))
    expect(run.totals).toMatchObject({ started: 1, done: 1, tokens: 60_000 })
    expect(run.totals.cost.toFixed(2)).toBe('0.90')
    expect(toldSplitSteps.map((step) => spansOf(run, { kind: 'move' }).filter((span) => span.step === step.id).length)).toEqual([1, 1, 3, 3, 1, 1, 3, 1])
    expect(spansOf(run, { at: 'router', kind: 'work' })[0]).toMatchObject({ outcome: 'mixed', item: 0 })
    expect(spansOf(run, { at: 'owner', kind: 'work' })[0]).toMatchObject({ start: 63.5 * HOUR, end: 63.5 * HOUR + 300, outcome: 'approved', step: 't7' })
    expect(run.ended).toBe(63.5 * HOUR + 300 + 60)
    expect(recordFaults(run, graph)).toEqual([])
  })
})

/* ------------------------------------------------- pins that stood among the rules */

// Moved here as they were: each holds for the luck the engine has today and not for another, so each is pinned
// again with the rest. The rules they were written for are tested where they stood, on what does not depend on luck.

describe('4.4: chance belongs to the piece of work (it was R18; from simulate.test.ts)', () => {
  const busy = (reviewers: number) =>
    factory(
      [
        { id: 'src', role: 'source', by: 'system', every: 300, varies: 1 },
        { id: 'agent', workers: 3, takes: 600, varies: 0.6 },
        { id: 'ci', workers: 2, takes: 200, varies: 0.4, outcomes: { passed: 0.8, failed: 0.2 } },
        { id: 'reviewer', by: 'person', workers: reviewers, takes: 900, varies: 1, outcomes: { approved: 0.8, changed: 0.2 } },
        { id: 'merge' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'ci' },
        { id: 'e3', from: 'ci', to: 'reviewer', on: 'passed' },
        { id: 'e4', from: 'ci', to: 'agent', on: 'failed' },
        { id: 'e5', from: 'reviewer', to: 'merge', on: 'approved' },
        { id: 'e6', from: 'reviewer', to: 'agent', on: 'changed' },
      ],
    )
  const day = scenario({ load: 'stream', clock: { lasts: DAY } })

  it('4.4: a change at one shape does not move the arrivals or the luck of the others', () => {
    const two = simulate(busy(1), day)
    const six = simulate(busy(6), day)
    const changed = simulate(busy(1), scenario({ load: 'stream', clock: { lasts: DAY }, changes: [{ target: { node: 'reviewer' }, set: { workers: 6 } }] }))
    const born = (run: FactoryRun) => casesOf(run).map((item) => item.born)
    expect(born(six)).toEqual(born(two))
    expect(born(changed)).toEqual(born(two))
    // A visit of a piece of work to the agents takes the same time in both runs, whenever it begins: its luck is
    // the work's own. (The order the visits begin in is not the same: the reviewers send work back at other moments.)
    const agent = (run: FactoryRun) => new Map(spansOf(run, { at: 'agent', kind: 'work' }).map((span) => [`${span.item} ${span.lap}`, Math.round((span.end - span.start) * 1000)]))
    const [inTwo, inSix] = [agent(two), agent(six)]
    const both = [...inTwo.keys()].filter((visit) => inSix.has(visit))
    expect(both.length).toBeGreaterThan(200)
    // A visit that was under way when a run stopped is cut short there: only whole visits are compared.
    const whole = (run: FactoryRun, visit: string) => spansOf(run, { at: 'agent', kind: 'work' }).find((span) => `${span.item} ${span.lap}` === visit)?.outcome !== undefined
    expect(both.filter((visit) => whole(two, visit) && whole(six, visit) && inTwo.get(visit) !== inSix.get(visit))).toEqual([])
    expect(six.totals.done).toBeGreaterThan(two.totals.done)
    expect(changed.totals).toEqual(six.totals)
  })
})

describe('T1: a told lead in a stream (from told.test.ts)', () => {
  const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
  const call = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, role: 'call', carries: 'tool-call', ...more })
  const step = (id: string, ...edges: string[]): ScenarioStep => ({ id, hops: edges.map((edge) => ({ edge })), say: `Step ${id}.` })
  /** An agent that asks a model and runs a tool, CI that passes four times in five, and a second way in. */
  const shapes: ShapeSpec[] = [
    { id: 'src', role: 'source', by: 'system', every: 300, varies: 1 },
    { id: 'agent', by: 'agent', workers: 1, takes: 100, varies: 0.9, cost: 1 },
    { id: 'model', takes: 10, varies: 0.5, outcomes: { done: 1 } },
    { id: 'tool', takes: 4, varies: 0.5 },
    { id: 'ci', takes: 50, varies: 0.5, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'merge' },
    { id: 'chat', role: 'source', by: 'person' },
    { id: 'far', takes: 5 },
  ]
  const lines: ConnectorSpec[] = [
    flow('in', 'src', 'agent'),
    call('ask', 'agent', 'model', { times: 5, carries: 'model-call' }),
    call('run', 'agent', 'tool'),
    flow('pr', 'agent', 'ci'),
    flow('green', 'ci', 'merge', { on: 'passed' }),
    flow('red', 'ci', 'agent', { on: 'failed' }),
    flow('in2', 'chat', 'agent'),
    flow('x', 'far', 'merge'),
  ]
  const redOnce = [step('s1', 'in'), step('s2', 'ask'), step('s3', 'pr'), step('s4', 'red'), step('s5', 'run'), step('s6', 'pr'), step('s7', 'green')]

  it('T1: everything else in the run follows the rules of 3.3', () => {
    const run = simulate(factory(shapes, lines), scenario({ load: 'stream', steps: redOnce, clock: { lasts: DAY } }))
    expect(casesOf(run).length).toBeGreaterThan(200)
    expect(run.items[0].born).toBe(0)
    // Only the lead's spans carry a step; the others make their five model calls and take their chances at CI.
    expect(new Set(run.spans.filter((span) => span.step !== undefined).map((span) => span.case))).toEqual(new Set([0]))
    // The lead makes them too, on both of its visits to the agent (T3, 4.6): five model calls and a tool each time.
    expect(run.items.filter((item) => item.case === 0 && item.call).length).toBe(12)
    expect(run.items.filter((item) => item.case === 1 && item.call).length).toBeGreaterThanOrEqual(6)
    const { passed, failed } = run.stations.ci.outcomes
    expect(failed / (passed + failed)).toBeGreaterThan(0.1)
    expect(failed / (passed + failed)).toBeLessThan(0.3)
  })
})
