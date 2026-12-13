import { beforeEach, describe, expect, it, vi } from 'vitest'
import { inLineAt, sayAfter } from '../factory/bottleneck'
import type { PlayContext, Tried } from '../factory/bottleneck'
import { readFactory, readRun, simulate } from '../factory/engine'
import { lineAtReviewer } from '../factory/waits/testkit'
import { changedShape } from '../factory/waits'
import type { Constraint, TriedRun } from '../factory/waits'
import { scenariosOf } from '../model/factory'
import type { ArchDocument, FactoryRun, Scenario, ScenarioChange, WhatIf } from '../model/types'
import { FactoryRequestError } from './factory'
import { runScenario } from '../testing/workedRun'
import { describeRun } from './factoryText'
import { applyOps } from './ops'

/*
 * How a run's answer is put together from what the readers of "What work waits for, and the view Bottleneck" say
 * (ai-factory-toc.md, T8.1 and T8.2): the block in the text, and "bottleneck", "plays", "waiting" and "trials"
 * as data. The readers and the writers are other folders' (src/factory/waits, src/factory/bottleneck) and are
 * tested there; here each is stood in for by one that says something known, so that these tests hold what THIS
 * folder does with their answers whether those are written yet or not: what it asks them with, where it puts
 * what they say, and what it works out with the engine itself (every what-if, every trial). The records are the
 * product's engine's.
 */

const told = vi.hoisted(() => ({
  text: [] as Array<{ run: unknown; verdict: unknown; opts: Record<string, unknown> }>,
  plays: [] as unknown[],
  proof: [] as Array<{ constraint: unknown; scenario: unknown; whatIf: unknown; stations: unknown }>,
  rows: [] as Array<{ scenario: unknown; trail: unknown[] }>,
  say: [] as Array<{ constraint: unknown; shown: unknown }>,
  card: [] as Array<{ constraint: unknown; whatIf: unknown; was: unknown; tried: readonly unknown[] }>,
  asks: 1,
}))

/** The bottleneck the stand-in rule names in every record: the reviewer, too few at once, worst two hours in. */
const AT_REVIEWER = { none: null, at: 'reviewer', seenAt: null, kind: 'tooFew', rule: false, limits: 'done', share: 0.8, closedShare: 0, also: null, second: null, room: [], moment: 7200, usual: false }

vi.mock('../factory/waits', async (original) => {
  const real = await original<typeof import('../factory/waits')>()
  return {
    ...real,
    constraintOf: (run: { part: string; totals: { done: number } }) => (run.part === 'lead' ? { ...AT_REVIEWER, none: 'lead', at: null, kind: null, limits: 'leadTime' } : { ...AT_REVIEWER, share: run.totals.done }),
    sayConstraint: (constraint: { none: string | null }, _run: unknown, _graph: unknown, shown: unknown) => {
      told.say.push({ constraint, shown })
      return constraint.none === null ? 'The bottleneck is Reviewer: too few at once.' : 'One piece of work shows what holds it, not what holds the factory back.'
    },
    waitingText: (waiting: { time: number }, _ctx: unknown, opts: { for: string }) => `Waiting at ${waiting.time} s, for the ${opts.for}:\n- Reviewer holds up 12: every place taken.\n- Tickets holds up 1: closed until Mon 09:00.\n`,
  }
})

vi.mock('../factory/bottleneck', async (original) => {
  const real = await original<typeof import('../factory/bottleneck')>()
  return {
    ...real,
    bottleneckText: (run: { part: string }, _graph: unknown, _reader: unknown, verdict: unknown, opts: Record<string, unknown>) => {
      told.text.push({ run, verdict, opts })
      // Of a lead this writer says nothing: what waits at a moment must still be answered.
      if (run.part === 'lead') return ''
      const trials = (opts.trials as Array<{ whatIf: string | null; name: string; trial: boolean }> | undefined) ?? []
      const whatIfs = trials.filter((row) => !row.trial && row.whatIf !== null)
      // The rows that are in no file: the trials of "Prove it".
      const proved = trials.filter((row) => row.whatIf === null && row.name !== 'No what-if')
      return [
        'The bottleneck: Reviewer. Too few at once.',
        proved.length > 0 ? `Tried: ${proved.map((row) => row.name).join(', ')}.` : 'Not tried yet.',
        'Worst moment: 7,200 s in: 12 in line at Reviewer.',
        ...(opts.plays === true ? ['4 of 5, add to it:', '- One more at once. · {"preset":"A second reviewer","play":"oneMore"}'] : []),
        ...(whatIfs.length > 0 ? [`Tried so far: ${whatIfs.map((row) => row.name).join(', ')}.`] : []),
        ...(opts.at === undefined ? [] : [`Waiting at ${opts.at === 'worst' ? 7200 : String(opts.at)} s, for the ${String(opts.for)}:`, '- Reviewer holds up 12: every place taken.', '- Tickets holds up 1: closed until Mon 09:00.']),
      ].join('\n')
    },
    playsFor: (context: { tried: unknown[] }) => {
      told.plays.push(context)
      return [
        { play: { id: 'allHours', of: 2, name: 'Open when work is waiting', offer: () => ({ not: '' }) }, offer: null, not: 'Reviewer works all hours already.', tried: null },
        { play: { id: 'oneMore', of: 4, name: 'One more at once', offer: () => ({ not: '' }) }, offer: { why: 'Too few at once.', watch: 'What it costs.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }, not: null, tried: context.tried[1] ?? null },
      ]
    },
    proofAsks: (constraint: unknown, _graph: unknown, scenario: unknown, whatIf: unknown, stations: unknown) => {
      told.proof.push({ constraint, scenario, whatIf, stations })
      const asks = [
        { name: 'One more at once', at: 'reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }], play: 'oneMore' },
        { name: 'Trial: Reviewer 3 at once', at: 'reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 3 } }], play: null },
      ]
      return asks.slice(0, told.asks)
    },
    triedRows: (scenario: { whatIfs?: Array<{ id: string; play?: string; by?: 'agent' }> }, trail: Array<{ whatIf: string | null; name: string; summary: { totals: unknown }; constraint: unknown }>) => {
      told.rows.push({ scenario, trail })
      return trail.map((row) => {
        const of = (scenario.whatIfs ?? []).find((one) => one.id === row.whatIf)
        return { whatIf: row.whatIf, name: row.name, play: of?.play ?? null, by: of?.by ?? null, totals: row.summary.totals, constraint: row.constraint, before: null, trial: false }
      })
    },
    // The card's first sentence has its one writer in that folder: what it is asked with is kept, and it answers itself.
    cardSentence: (given: Parameters<typeof real.cardSentence>[0]) => {
      told.card.push(given)
      return real.cardSentence(given)
    },
  }
})

const NOW = '2026-11-23T12:00:00.000Z'
const TWO: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 2 } }]

/** The factory in which a line grows in front of one reviewer, with a scenario of its own that sends a stream and has two what-ifs. */
function busy(): { doc: ArchDocument; scenario: Scenario; whatIfs: WhatIf[] } {
  const { doc: drawn } = lineAtReviewer()
  const { doc } = applyOps(drawn, [
    {
      op: 'setScenario',
      scenario: 'A busy day',
      load: 'stream',
      clock: { lasts: 4 * 3600 },
      starts: ['Tickets'],
      whatIfs: [
        { name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] },
        { name: 'Ten minutes each', changes: [{ shape: 'Reviewer', set: { takes: 600 } }] },
      ],
    },
  ])
  const scenario = scenariosOf(doc).find((one) => one.name === 'A busy day')!
  return { doc, scenario, whatIfs: scenario.whatIfs ?? [] }
}

/** The totals of the scenario's load with that what-if, by the engine alone. */
function engineTotals(doc: ArchDocument, scenario: Scenario, whatIf: WhatIf | null): FactoryRun['totals'] {
  return simulate(readFactory(doc), scenario, whatIf ? { part: 'load', whatIf: whatIf.id } : { part: 'load' }).totals
}

beforeEach(() => {
  for (const list of [told.text, told.plays, told.proof, told.rows, told.say, told.card]) list.length = 0
  told.asks = 1
})

describe('the text of a run: the bottleneck’s block', () => {
  it('of a load it stands before the last line, in its writer’s lines, for the agent; the three are asked only when they are asked', () => {
    const { doc, scenario } = busy()
    const report = runScenario(doc, { scenario: 'A busy day' }, NOW)
    const lines = report.text.trimEnd().split('\n')
    const from = lines.indexOf('The bottleneck: Reviewer. Too few at once.')
    expect(lines.slice(from, from + 3)).toEqual(['The bottleneck: Reviewer. Too few at once.', 'Not tried yet.', 'Worst moment: 7,200 s in: 12 in line at Reviewer.'])
    // A block of its own, after the results and before the one line that says it is simulated.
    expect(lines[from - 1]).toBe('')
    expect(lines[from + 3]).toBe('')
    expect(lines[from + 4]).toMatch(/^Simulated in Superglass, run 1\./)
    expect(lines).toHaveLength(from + 5)
    expect(report.text).not.toMatch(/of 5|Waiting at|Tried so far/)
    // What its writer was asked with: the document and its scenario, for the agent, and nothing that was not asked.
    expect(told.text).toHaveLength(1)
    const { opts, verdict } = told.text[0]
    expect(opts.doc).toBeDefined()
    expect((opts.scenario as Scenario).id).toBe(scenario.id)
    expect(opts.for).toBe('agent')
    expect('plays' in opts || 'at' in opts).toBe(false)
    // The block is told whether the text's last line says how many shapes run on usual numbers: here every shape has its numbers, and it says none.
    expect(opts.usualSaid).toBe(/shapes run on usual numbers\.$/.test(report.text.trimEnd().split('\n').pop() ?? ''))
    expect(opts.usualSaid).toBe(false)
    expect(verdict).toMatchObject({ kind: expect.any(String), say: expect.any(String) })
  })

  it('with "plays", "at" and "prove" the block has the things to try, what waits at that moment and what was tried', () => {
    const { doc } = busy()
    const report = runScenario(doc, { scenario: 'A busy day', plays: true, at: 5400, prove: true }, NOW)
    expect(told.text[0].opts).toMatchObject({ plays: true, at: 5400, for: 'agent' })
    for (const line of [
      'Tried: One more at once.',
      '4 of 5, add to it:',
      '- One more at once. · {"preset":"A second reviewer","play":"oneMore"}',
      'Tried so far: Two reviewers, Ten minutes each.',
      'Waiting at 5400 s, for the agent:',
      '- Reviewer holds up 12: every place taken.',
    ]) {
      expect(report.text.split('\n'), line).toContain(line)
    }
    // What waits is said once: the block holds its writer's lines, so they are not said after it again.
    expect(report.text.match(/Waiting at 5400 s/g)).toHaveLength(1)
    expect(runScenario(doc, { scenario: 'A busy day', at: 'worst' }, NOW).text).toContain('Waiting at 7200 s, for the agent:')
  })

  it('of a lead it is there only when something of it is asked; what waits at a moment is answered all the same', () => {
    const { doc } = busy()
    const plain = runScenario(doc, { scenario: 'A busy day', part: 'lead' }, NOW)
    expect(told.text).toHaveLength(0)
    expect(plain.text).not.toMatch(/bottleneck|Waiting at/)
    const asked = runScenario(doc, { scenario: 'A busy day', part: 'lead', at: 600 }, NOW)
    // Its writer was asked and said nothing of a lead: the lines of what waits are the reader's own, after it.
    expect(told.text).toHaveLength(1)
    expect(told.text[0].opts).toMatchObject({ at: 600, for: 'agent' })
    const lines = asked.text.trimEnd().split('\n')
    const from = lines.indexOf('Waiting at 600 s, for the agent:')
    expect(lines.slice(from, from + 3)).toEqual(['Waiting at 600 s, for the agent:', '- Reviewer holds up 12: every place taken.', '- Tickets holds up 1: closed until Mon 09:00.'])
    expect(lines[lines.length - 1]).toMatch(/^Simulated in Superglass/)
    expect(asked.waiting).toEqual(['Reviewer holds up 12: every place taken.', 'Tickets holds up 1: closed until Mon 09:00.'])
    expect('bottleneck' in asked).toBe(false)
  })

  it('of a run made with a what-if, beside the run with no what-if, its writer is handed how many stood in line at the end of each', () => {
    const { doc, scenario, whatIfs } = busy()
    const graph = readFactory(doc)
    const now = simulate(graph, scenario, { part: 'load', whatIf: whatIfs[0].id })
    const was = simulate(graph, scenario, { part: 'load' })
    // The shape work waited at for longest in the run with the what-if: the line the counts are of.
    const longest = now.totals.bottleneck
    if (longest === null) throw new Error('No work waited in the run with the what-if: the fixture no longer shows a line.')
    runScenario(doc, { scenario: 'A busy day', whatIf: 'Two reviewers' }, NOW)
    expect(told.text[0].opts.lines).toEqual({ now: inLineAt(now, graph, readRun(now, graph), longest, now.ended), was: inLineAt(was, graph, readRun(was, graph), longest, was.ended) })
    // Two reviewers leave a shorter line than one: the two counts are of two runs.
    expect((told.text[0].opts.lines as { now: number; was: number }).now).toBeLessThan((told.text[0].opts.lines as { now: number; was: number }).was)
    // Not of a run with no what-if, and not beside a run that is not the one with no what-if.
    for (const request of [{}, { whatIf: 'Two reviewers', compare: 'Ten minutes each' }, { whatIf: 'Two reviewers', compare: 'asDrawn' }]) {
      told.text.length = 0
      runScenario(doc, { scenario: 'A busy day', ...request }, NOW)
      expect('lines' in told.text[0].opts, JSON.stringify(request)).toBe(false)
    }
  })

  it('is not written without the document, which its writer reads, and of a run that no work entered', () => {
    const { doc, scenario } = busy()
    const graph = readFactory(doc)
    const run = simulate(graph, scenario, { part: 'load' })
    expect(describeRun(run, graph)).not.toContain('The bottleneck:')
    expect(told.text).toHaveLength(0)
    expect(describeRun(run, graph, { doc, at: 60 })).toContain('The bottleneck: Reviewer. Too few at once.')
    const empty = applyOps(doc, [{ op: 'setScenario', scenario: 'Nothing arrives', load: 'one', starts: [] }, { op: 'updateShape', shape: 'Tickets', factory: { every: 0 } }]).doc
    told.text.length = 0
    const none = runScenario(empty, { scenario: 'Nothing arrives', part: 'load', plays: true, at: 0, prove: true }, NOW)
    if (none.totals.started === 0) {
      expect(told.text).toHaveLength(0)
      expect([none.plays, none.waiting, none.trials]).toEqual([[], [], []])
      expect('bottleneck' in none).toBe(false)
    }
  })
})

describe('the answer of a run: the bottleneck, the things to try, what waits and what was tried, as data', () => {
  it('names the bottleneck of a load by its label, with its kind, its sentence and the worst moment; the three others only when asked', () => {
    const { doc } = busy()
    const report = runScenario(doc, { scenario: 'A busy day' }, NOW)
    expect(report.bottleneck).toEqual({ at: 'Reviewer', kind: 'tooFew', say: 'The bottleneck is Reviewer: too few at once.', moment: 7200 })
    for (const key of ['plays', 'waiting', 'trials'] as const) expect(key in report, key).toBe(false)
    // The sentence is the card's, by its one writer: asked with the bottleneck the rule named and the rows of what
    // was tried, of which that writer makes what the trials have shown; with no what-if and no run to set it beside.
    const asked = told.card[told.card.length - 1]
    expect(asked.constraint).toEqual(expect.objectContaining({ at: 'reviewer', kind: 'tooFew' }))
    expect(asked.tried).toEqual([expect.objectContaining({ whatIf: null, name: 'No what-if', trial: false })])
    expect([asked.whatIf, asked.was]).toEqual([null, null])
    expect(told.say[told.say.length - 1].constraint).toBe(asked.constraint)
  })

  it('of a run made with a what-if the bottleneck’s sentence is the card’s there: where it is now against the run with no what-if, with the two counts of the line', () => {
    const { doc, scenario, whatIfs } = busy()
    const graph = readFactory(doc)
    const now = simulate(graph, scenario, { part: 'load', whatIf: whatIfs[0].id })
    const was = simulate(graph, scenario, { part: 'load' })
    const longest = now.totals.bottleneck
    if (longest === null) throw new Error('No work waited in the run with the what-if: the fixture no longer shows a line.')
    const lines = { now: inLineAt(now, graph, readRun(now, graph), longest, now.ended), was: inLineAt(was, graph, readRun(was, graph), longest, was.ended) }
    // The stand-in rule names the reviewer in every record and writes what the record got done into its answer.
    const said = sayAfter({ ...AT_REVIEWER, share: now.totals.done } as Constraint, { ...AT_REVIEWER, share: was.totals.done } as Constraint, now.totals, was.totals, graph, lines)
    expect(said).toMatch(/Reviewer/)
    const report = runScenario(doc, { scenario: 'A busy day', whatIf: 'Two reviewers' }, NOW)
    expect(report.bottleneck).toEqual({ at: 'Reviewer', kind: 'tooFew', say: said, moment: 7200 })
    // Beside another run than the one with no what-if there is nothing to say it against: the run's own sentence.
    expect(runScenario(doc, { scenario: 'A busy day', whatIf: 'Two reviewers', compare: 'Ten minutes each' }, NOW).bottleneck?.say).toBe('The bottleneck is Reviewer: too few at once.')
    // And of a run with no what-if, as it always was.
    expect(runScenario(doc, { scenario: 'A busy day' }, NOW).bottleneck?.say).toBe('The bottleneck is Reviewer: too few at once.')
  })

  it('"plays": the rows of the playbook as data, without the play’s function, each asked with the run, the scenario and what was tried', () => {
    const { doc, scenario, whatIfs } = busy()
    const report = runScenario(doc, { scenario: 'A busy day', plays: true }, NOW)
    expect(report.plays).toEqual([
      { id: 'allHours', of: 2, name: 'Open when work is waiting', offer: null, not: 'Reviewer works all hours already.', tried: null },
      {
        id: 'oneMore',
        of: 4,
        name: 'One more at once',
        offer: { why: 'Too few at once.', watch: 'What it costs.', usual: false, at: { node: 'reviewer' }, makes: 'whatIf', button: 'Try: one more at once', changes: TWO },
        not: null,
        tried: expect.objectContaining({ whatIf: whatIfs[0].id, name: 'Two reviewers', trial: false }),
      },
    ])
    expect(JSON.parse(JSON.stringify(report.plays))).toEqual(report.plays)
    const context = told.plays[0] as PlayContext
    expect(context.scenario.id).toBe(scenario.id)
    expect(context.whatIf).toBeNull()
    expect(context.constraint).toMatchObject({ at: 'reviewer', kind: 'tooFew' })
    expect(context.verdict.kind).toEqual(expect.any(String))
    expect(Array.isArray(context.findings)).toBe(true)
    expect([context.kept, context.adopted]).toEqual([[], null])
    expect(context.tried.map((row) => row.name)).toEqual(['No what-if', 'Two reviewers', 'Ten minutes each'])
  })

  it('with "plays" every what-if of the scenario is worked out by the engine: the list of what was tried has the numbers a run with each gives', () => {
    const { doc, scenario, whatIfs } = busy()
    runScenario(doc, { scenario: 'A busy day', plays: true }, NOW)
    const trail = told.rows[0].trail as TriedRun[]
    expect(trail.map((row) => [row.whatIf, row.name])).toEqual([[null, 'No what-if'], [whatIfs[0].id, 'Two reviewers'], [whatIfs[1].id, 'Ten minutes each']])
    expect(trail[0].summary.totals).toEqual(engineTotals(doc, scenario, null))
    expect(trail[1].summary.totals).toEqual(engineTotals(doc, scenario, whatIfs[0]))
    expect(trail[2].summary.totals).toEqual(engineTotals(doc, scenario, whatIfs[1]))
    // Two reviewers get more done than one: the rows are of different runs, each with where its bottleneck was.
    expect(trail[1].summary.totals.done).toBeGreaterThan(trail[0].summary.totals.done)
    expect(trail.map((row) => (row.constraint as Constraint).share)).toEqual(trail.map((row) => row.summary.totals.done))
    expect(new Set(trail.map((row) => row.ground)).size).toBe(1)
    // The same as the run itself answers when it is asked with that what-if.
    expect(runScenario(doc, { scenario: 'A busy day', whatIf: 'Two reviewers' }, NOW).totals).toEqual(trail[1].summary.totals)
  })

  it('the row of a what-if that changes exactly one shape says which, as the runtime’s trail does; "No what-if" and a what-if of two shapes say none', () => {
    const { doc } = busy()
    const more = applyOps(doc, [
      { op: 'setScenario', scenario: 'A busy day', addWhatIf: { name: 'Both of them', changes: [{ shape: 'Reviewer', set: { workers: 2 } }, { shape: 'Tickets', set: { every: 600 } }] } },
      { op: 'setScenario', scenario: 'A busy day', addWhatIf: { name: 'Nothing changed', changes: [] } },
    ]).doc
    runScenario(more, { scenario: 'A busy day', plays: true }, NOW)
    const trail = told.rows[0].trail as TriedRun[]
    expect(trail.map((row) => [row.name, row.at])).toEqual([
      ['No what-if', undefined],
      ['Two reviewers', 'reviewer'],
      ['Ten minutes each', 'reviewer'],
      ['Both of them', undefined],
      ['Nothing changed', undefined],
    ])
    // Where no one shape is changed the row has no such field at all: it is JSON as it is sent.
    expect(trail.map((row) => 'at' in row)).toEqual([false, true, true, false, false])
    // The one reading of the pure folder, not a second one here: what it says of each what-if is what the row says.
    const graph = readFactory(more)
    const whatIfs = scenariosOf(more).find((one) => one.name === 'A busy day')?.whatIfs ?? []
    expect(trail.slice(1).map((row) => row.at)).toEqual(whatIfs.map((one) => changedShape(one, graph)))
    // Without "plays" too: the rows of the run and of the run it is compared with.
    told.rows.length = 0
    runScenario(more, { scenario: 'A busy day', whatIf: 'Ten minutes each' }, NOW)
    expect((told.rows[0].trail as TriedRun[]).map((row) => [row.name, row.at])).toEqual([['No what-if', undefined], ['Ten minutes each', 'reviewer']])
  })

  it('without "plays" or "prove" only the records the request has are in the list: the run, and the run it is compared with', () => {
    const { doc, whatIfs } = busy()
    runScenario(doc, { scenario: 'A busy day' }, NOW)
    expect((told.rows[0].trail as TriedRun[]).map((row) => row.name)).toEqual(['No what-if'])
    told.rows.length = 0
    // A run with a what-if is compared with no what-if unasked: both are whole records.
    runScenario(doc, { scenario: 'A busy day', whatIf: 'Two reviewers' }, NOW)
    expect((told.rows[0].trail as TriedRun[]).map((row) => [row.whatIf, row.name])).toEqual([[null, 'No what-if'], [whatIfs[0].id, 'Two reviewers']])
    told.rows.length = 0
    runScenario(doc, { scenario: 'A busy day', whatIf: 'Two reviewers', compare: 'Ten minutes each' }, NOW)
    expect((told.rows[0].trail as TriedRun[]).map((row) => row.name)).toEqual(['Two reviewers', 'Ten minutes each'])
  })

  it('"at": what waits at that moment, a line a shape that holds work up, as the text says it; "worst" is the bottleneck’s worst moment', () => {
    const { doc } = busy()
    const report = runScenario(doc, { scenario: 'A busy day', at: 5400 }, NOW)
    expect(report.waiting).toEqual(['Reviewer holds up 12: every place taken.', 'Tickets holds up 1: closed until Mon 09:00.'])
    for (const line of report.waiting ?? []) expect(report.text).toContain(`- ${line}`)
    expect(runScenario(doc, { scenario: 'A busy day', at: 'worst' }, NOW).text).toContain('Waiting at 7200 s')
  })

  it('"prove": each trial is worked out by the engine on the scenario’s own ground, its one change alone; beside a what-if it is refused; nothing is written', () => {
    const { doc, scenario, whatIfs } = busy()
    const before = JSON.stringify(doc)
    told.asks = 2
    const report = runScenario(doc, { scenario: 'A busy day', prove: true }, NOW)
    expect(JSON.stringify(doc)).toBe(before)
    // After the rows of the what-ifs, in the order they were asked. The trial of the bottleneck's own lever is that
    // thing to try's what-if (its play, not marked a trial); the other is a trial that is in no file.
    const trials = (report.trials ?? []).slice(3)
    expect(trials.map((row) => [row.whatIf, row.name, row.play, row.by, row.before, row.trial])).toEqual([[null, 'One more at once', 'oneMore', null, null, false], [null, 'Trial: Reviewer 3 at once', null, null, null, true]])
    // Each says the one shape it changed, and the trials were asked with the run's shapes, for "the busiest first" (99 a).
    expect(trials.map((row) => row.at)).toEqual(['reviewer', 'reviewer'])
    expect(Object.keys(told.proof[0].stations as object).sort()).toEqual(Object.keys(report.stations).sort())
    // The first trial changes what "Two reviewers" changes: the engine gives the same numbers for both.
    expect(trials[0].totals).toEqual(engineTotals(doc, scenario, whatIfs[0]))
    expect(trials[1].totals?.done).toBeGreaterThan(trials[0].totals?.done ?? 0)
    expect(trials[0].constraint).toMatchObject({ at: 'reviewer' })
    // Beside the trials: the what-ifs of the scenario, worked out, as with "plays".
    expect((report.trials ?? []).slice(0, 3).map((row) => [row.name, row.trial])).toEqual([['No what-if', false], ['Two reviewers', false], ['Ten minutes each', false]])
    // "No what-if" stays the first row with no what-if: what the readers of the rows take the trials against.
    expect((report.trials ?? []).find((row) => row.whatIf === null && !row.trial)?.name).toBe('No what-if')
    expect(told.proof[0]).toMatchObject({ whatIf: null, constraint: { at: 'reviewer' } })
    expect((told.proof[0].scenario as Scenario).id).toBe(scenario.id)
    expect(JSON.parse(JSON.stringify(report.trials))).toEqual(report.trials)

    // The trials are of the scenario's own ground: asked of the bottleneck of the run
    // with no what-if, with that run's shapes, and each its one change alone.
    told.asks = 1
    const plain = runScenario(doc, { scenario: 'A busy day' }, NOW)
    const proved = runScenario(doc, { scenario: 'A busy day', prove: true }, NOW)
    const trial = (proved.trials ?? []).find((row: Tried) => row.play === 'oneMore')
    // The trial changes what "Two reviewers" changes and nothing else: the engine gives that what-if's numbers.
    expect(trial?.totals).toEqual(engineTotals(doc, scenario, whatIfs[0]))
    const asked = told.proof[told.proof.length - 1]
    expect(asked.whatIf).toBeNull()
    // The stand-in rule writes what a record got done into its answer: the one asked of is the run with no what-if.
    expect((asked.constraint as { share: number }).share).toBe(plain.totals.done)
    expect(asked.stations).toEqual(simulate(readFactory(doc), scenario, { part: 'load' }).stations)
    // Beside a what-if the request is refused, in a sentence that says what to send: one answer would say the
    // trials of one ground in the text of another run. Nothing is asked of the playbook for it.
    const asks = told.proof.length
    expect(() => runScenario(doc, { scenario: 'A busy day', whatIf: 'Ten minutes each', prove: true }, NOW)).toThrow(
      '"prove" tries the scenario with no what-if (each trial is one change alone, set beside the run with no what-if), so it is not answered together with "whatIf": "Ten minutes each". Ask the two one at a time: the trials with no what-if, and the run with that what-if without the trials.',
    )
    expect(told.proof.length).toBe(asks)
    expect(JSON.stringify(doc)).toBe(before)

    // A what-if of the scenario that is that thing to try's own was worked out with the others: it is its trial, and no second row is made.
    const own = applyOps(doc, [{ op: 'setScenario', scenario: 'A busy day', addWhatIf: { name: 'Two reviewers', play: 'oneMore', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } }]).doc
    told.asks = 2
    const again = runScenario(own, { scenario: 'A busy day', prove: true }, NOW)
    expect((again.trials ?? []).map((row) => [row.name, row.play, row.trial])).toEqual([['No what-if', null, false], ['Two reviewers', 'oneMore', false], ['Ten minutes each', null, false], ['Trial: Reviewer 3 at once', null, true]])
  })

  it('refuses "plays" and "prove" for the factory as drawn, by name; "at" is answered for it', () => {
    const { doc } = busy()
    const refused = (request: Record<string, unknown>): string => {
      try {
        runScenario(doc, { scenario: 'A busy day', ...request }, NOW)
      } catch (error) {
        expect(error).toBeInstanceOf(FactoryRequestError)
        return (error as Error).message
      }
      throw new Error('not refused')
    }
    expect(refused({ asDrawn: true, plays: true })).toBe('"plays" tries things on the scenario, with its own changes in force, and "asDrawn" leaves those out: send one of the two.')
    expect(refused({ asDrawn: true, prove: true })).toBe('"prove" tries things on the scenario, with its own changes in force, and "asDrawn" leaves those out: send one of the two.')
    const drawn = runScenario(doc, { scenario: 'A busy day', asDrawn: true, at: 60 }, NOW)
    expect(drawn.waiting).toHaveLength(2)
    expect(drawn.bottleneck?.at).toBe('Reviewer')
    // What was tried is tried on the scenario: of the factory as drawn nothing is listed.
    expect(told.rows).toHaveLength(0)
  })

})
