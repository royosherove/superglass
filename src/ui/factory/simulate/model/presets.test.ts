import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR, scenario as scenarioOf } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { produce } from 'immer'
import { factoryOf, hasLoad } from '../../../../model/factory'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { loadSample } from '../../../../samples'
import { lineWithReviewer } from './fixtures'
import { burstFor, BURSTS, everyFor, expand, expandPreset, FACTORY_PRESETS, LENGTHS, lengthPatch, offerOf, offersFor, otherLength, RATES, SHAPE_PRESETS } from './presets'
import { addWhatIf, isSkipped, loadFactor, renameWhatIf, skipSet, stationsOf, tryChange, whatIfsOf } from './whatIf'
import type { Target, WhatIf } from './whatIf'
import { describeChange } from './words'

type Shape = ShapeSpec & { concept?: string }

function graphOf(shapes: readonly Shape[], connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): FactoryGraph {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...rest }) => rest),
    connectors,
    inner,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  return readFactory(doc)
}

/** One of everything the two tables are for. */
const graph = graphOf(
  [
    { id: 'chat', label: 'Chat message', concept: 'chat-message', role: 'source', every: 1800, varies: 1 },
    { id: 'hook', label: 'Webhook', concept: 'webhook', role: 'source', every: 600, varies: 1, z: 200 },
    { id: 'filter', label: 'Filter', concept: 'filter', by: 'code', outcomes: { kept: 0.3, dropped: 0.7 } },
    { id: 'agent', label: 'Coding agent', concept: 'ephemeral-agent', by: 'agent', workers: 1, takes: 600, cost: 0.9, tokens: 60_000 },
    { id: 'bedrock', label: 'Bedrock', concept: 'bedrock', by: 'system', workers: 8, takes: 6, cost: 0.03 },
    { id: 'gateway', label: 'LLM gateway', concept: 'llm-gateway', by: 'system', takes: 0.05 },
    { id: 'ci', label: 'CI pipeline', concept: 'ci-pipeline', by: 'code', workers: 4, takes: 600, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'unit', label: 'Unit tests', concept: 'unit-tests', by: 'code', workers: 4, takes: 180, outcomes: { passed: 0.92, failed: 0.08 } },
    { id: 'router', label: 'Risk router', concept: 'risk-router', by: 'code', outcomes: { routine: 0.6, risky: 0.4 } },
    { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 2, takes: 1200, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'main', label: 'Main branch' },
    { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait' },
    { id: 'batch', label: 'Batch', concept: 'batch', role: 'wait', gathers: 10, patience: 1800 },
    { id: 'computer', label: 'Cloud computers', concept: 'computer', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 },
    { id: 'budget', label: 'Budget', concept: 'budget', role: 'none', budget: 500 },
  ],
  [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'e1b', from: 'hook', to: 'filter' },
    { id: 'e1c', from: 'filter', to: 'agent', on: 'kept' },
    { id: 'e2', from: 'agent', to: 'ci' },
    { id: 'e3', from: 'ci', to: 'unit', on: 'passed' },
    { id: 'e4', from: 'unit', to: 'router', on: 'passed' },
    { id: 'e5', from: 'router', to: 'reviewer', on: 'risky' },
    { id: 'e6', from: 'router', to: 'main', on: 'routine' },
    { id: 'e7', from: 'reviewer', to: 'main' },
    { id: 'model', from: 'agent', to: 'gateway', role: 'call', times: 4 },
    { id: 'model2', from: 'gateway', to: 'bedrock', role: 'call' },
    { id: 'ask', from: 'agent', to: 'inbox', role: 'call', share: 0.5 },
    { id: 'serve', from: 'inbox', to: 'reviewer' },
    { id: 'uses', from: 'agent', to: 'computer', role: 'uses' },
  ],
)

const skipOf = (node: string): object => skipSet(stationsOf(graph, { node })[0])
const offered = (target: Target): string[] => offersFor(graph, [target]).map((offer) => offer.preset.id)

/**
 * 7.1, row for row: the row, a target it fits, what it sets there, a target it is not for. And rule 10 of 4.1
 * (the first design's "Out of action"; "Closed" in the Design tab's word), as the last row of each group the
 * table of 4.1 gives it to. Four rows are named in the Design tab's words for their number (8.4).
 */
const ROWS: ReadonlyArray<[id: string, name: string, fits: Target, sets: object, not: Target]> = [
  ['person.more', 'One more person', { node: 'reviewer' }, { workers: 3 }, { node: 'agent' }],
  ['person.fewer', 'One person fewer', { node: 'reviewer' }, { workers: 1 }, { node: 'agent' }],
  ['person.allHours', 'Works all hours', { node: 'reviewer' }, { hours: 'always' }, { node: 'agent' }],
  ['person.faster', 'Twice as fast', { node: 'reviewer' }, { takes: 600 }, { node: 'ci' }],
  ['person.skip', 'Skip it', { node: 'reviewer' }, skipOf('reviewer'), { node: 'bedrock' }],
  ['person.out', 'Closed', { node: 'reviewer' }, { hours: 'closed' }, { node: 'chat' }],
  ['agent.more', 'One more at once', { node: 'agent' }, { workers: 2 }, { node: 'reviewer' }],
  ['agent.sixteen', 'Sixteen at once', { node: 'agent' }, { workers: 16 }, { node: 'reviewer' }],
  ['agent.cheaper', 'Half the price, twice the time', { node: 'agent' }, { cost: 0.45, takes: 1200 }, { node: 'bedrock' }],
  ['agent.dearer', 'Twice the price, half the time', { node: 'agent' }, { cost: 1.8, takes: 300 }, { node: 'bedrock' }],
  ['agent.twice', 'Gives up after two laps', { node: 'agent' }, { laps: 2 }, { node: 'ci' }],
  ['agent.five', 'Gives up after five laps', { node: 'agent' }, { laps: 5 }, { node: 'ci' }],
  ['agent.crashes', 'Crashes one time in ten', { node: 'agent' }, { fails: 0.1 }, { node: 'reviewer' }],
  ['agent.resumes', 'Carries on where it was after a crash', { node: 'agent' }, { resumes: true }, { node: 'reviewer' }],
  ['agent.out', 'Closed', { node: 'agent' }, { hours: 'closed' }, { node: 'filter' }],
  ['model.slower', 'A slower model', { node: 'bedrock' }, { takes: 18 }, { node: 'agent' }],
  ['model.faster', 'A faster model', { node: 'bedrock' }, { takes: 3 }, { node: 'ci' }],
  ['model.limited', 'Rate limited to two at once', { node: 'bedrock' }, { workers: 2 }, { node: 'computer' }],
  ['model.dearer', 'Twice the price', { node: 'bedrock' }, { cost: 0.06 }, { node: 'agent' }],
  ['model.out', 'Closed', { node: 'bedrock' }, { hours: 'closed' }, { node: 'gateway' }],
  ['works.out', 'Closed', { node: 'gateway' }, { hours: 'closed' }, { node: 'bedrock' }],
  ['check.flaky', 'Flaky: fails one time in three', { node: 'ci' }, { outcomes: { passed: 0.67, failed: 0.33 } }, { node: 'bedrock' }],
  ['check.slower', 'Twice as slow', { node: 'ci' }, { takes: 1200 }, { node: 'bedrock' }],
  ['check.halfRunners', 'Half the runners', { node: 'unit' }, { workers: 2 }, { node: 'computer' }],
  ['check.skip', 'Skip it', { node: 'ci' }, skipOf('ci'), { node: 'router' }],
  ['check.out', 'Closed', { node: 'ci' }, { hours: 'closed' }, { node: 'inbox' }],
  ['source.twice', 'Twice as often', { node: 'chat' }, { every: 900 }, { node: 'agent' }],
  ['source.half', 'Half as often', { node: 'chat' }, { every: 3600 }, { node: 'agent' }],
  ['source.ten', 'Ten times as often', { node: 'chat' }, { every: 180 }, { node: 'reviewer' }],
  ['source.stops', 'Stops', { node: 'chat' }, { every: 0 }, { node: 'inbox' }],
  ['filter.half', 'Keeps half', { node: 'filter' }, { outcomes: { kept: 0.5, dropped: 0.5 } }, { node: 'router' }],
  ['filter.all', 'Keeps everything', { node: 'filter' }, { outcomes: { kept: 1, dropped: 0 } }, { node: 'router' }],
  ['router.mostToPeople', 'Sends eight in ten to people', { node: 'router' }, { outcomes: { routine: 0.2, risky: 0.8 } }, { node: 'filter' }],
  ['router.fewToPeople', 'Sends one in ten to people', { node: 'router' }, { outcomes: { routine: 0.9, risky: 0.1 } }, { node: 'filter' }],
  ['wait.patience', 'Waits at most a day', { node: 'inbox' }, { patience: DAY }, { node: 'batch' }],
  ['wait.holds', 'Holds at most twenty', { node: 'inbox' }, { holds: 20 }, { node: 'reviewer' }],
  ['batch.twenty', 'Passes on in batches of twenty, or after an hour', { node: 'batch' }, { gathers: 20, patience: HOUR }, { node: 'inbox' }],
  ['computer.half', 'Half the machines', { node: 'computer' }, { workers: 5 }, { node: 'bedrock' }],
  ['computer.twice', 'Twice the machines', { node: 'computer' }, { workers: 20 }, { node: 'agent' }],
  ['computer.slow', 'Slow to start: two minutes', { node: 'computer' }, { takes: 120 }, { node: 'ci' }],
  ['computer.out', 'Closed', { node: 'computer' }, { hours: 'closed' }, { node: 'batch' }],
  ['budget.half', 'Half the budget', { node: 'budget' }, { budget: 250 }, { node: 'agent' }],
  ['call.parks', 'Frees its place while it waits', { edge: 'ask' }, { parks: true }, { edge: 'e1' }],
  ['call.tenth', 'Asks one time in ten', { edge: 'ask' }, { share: 0.1 }, { edge: 'uses' }],
  ['call.always', 'Asks every time', { edge: 'ask' }, { share: 1 }, { node: 'agent' }],
  ['call.twice', 'Twice the calls', { edge: 'model' }, { times: 8 }, { edge: 'e2' }],
]

describe('7.1: what-ifs for one shape or connector', () => {
  it('has the forty rows of the table and the six "Closed" of rule 10, by name and in its order', () => {
    expect(SHAPE_PRESETS.map((preset) => preset.name)).toEqual(ROWS.map(([, name]) => name))
    expect(SHAPE_PRESETS.map((preset) => preset.id)).toEqual(ROWS.map(([id]) => id))
    expect(new Set(SHAPE_PRESETS.map((preset) => preset.id)).size).toBe(46)
    expect(SHAPE_PRESETS.filter((preset) => preset.name !== 'Closed')).toHaveLength(40)
    expect([...new Set(SHAPE_PRESETS.map((preset) => preset.group))]).toEqual([
      'A shape worked by a person', 'A shape worked by an agent', 'A model', 'A tool, a store or a gateway', 'A pipeline or a test', 'A source', 'A filter', 'A risk router', 'A waiting place', 'A batch', 'A computer', 'A budget', 'A call',
    ])
    expect(SHAPE_PRESETS.filter((preset) => preset.scope === 'connector').map((preset) => preset.group)).toEqual(['A call', 'A call', 'A call', 'A call'])
    expect(SHAPE_PRESETS.every((preset) => preset.scope !== 'factory')).toBe(true)
  })

  it('names no row in the first design’s words for a number the Design tab names (8.4)', () => {
    const names = [...SHAPE_PRESETS, ...FACTORY_PRESETS].map((preset) => preset.name).join(' | ')
    expect(names).not.toMatch(/out of action|may try|gathers|arrives|stops sending/i)
    // "Gives up after" is said of laps and of nothing else: a waiting place waits at most so long.
    for (const preset of SHAPE_PRESETS) if (/gives up after/i.test(preset.name)) expect(preset.name, preset.id).toMatch(/laps?$/)
    // The line a row makes says its number in the same words as its name.
    expect(describeChange(expand('agent.twice', graph, [{ node: 'agent' }])[0], graph)).toBe('Coding agent: gives up after 2 laps (drawn: never)')
    expect(describeChange(expand('wait.patience', graph, [{ node: 'inbox' }])[0], graph)).toBe('Inbox: waits at most 1 day (drawn: for ever)')
    expect(describeChange(expand('batch.twenty', graph, [{ node: 'batch' }])[0], graph)).toBe('Batch: passes on in batches of 20, or after 1 h (drawn: 10, 30 min)')
    // By its name, at a shape (12.1).
    expect(expandPreset('Gives up after two laps', graph, 'Coding agent')).toEqual([{ target: { node: 'agent' }, set: { laps: 2 } }])
    expect(expandPreset('Waits at most a day', graph, 'Inbox')).toEqual([{ target: { node: 'inbox' }, set: { patience: DAY } }])
  })

  it.each(ROWS)('%s "%s": fits, sets, and is not for another kind', (id, _name, fits, sets, not) => {
    expect(offersFor(graph, [fits]).find((offer) => offer.preset.id === id)).toEqual({ preset: SHAPE_PRESETS.find((preset) => preset.id === id) })
    expect(expand(id, graph, [fits])).toEqual([{ target: fits, set: sets }])
    expect(offered(not)).not.toContain(id)
    expect(expand(id, graph, [not])).toEqual([])
  })

  it('offers a kind of shape the rows of its group and no others', () => {
    const groups = (target: Target): string[] => [...new Set(offersFor(graph, [target]).map((offer) => offer.preset.group))]
    expect(groups({ node: 'reviewer' })).toEqual(['A shape worked by a person'])
    expect(groups({ node: 'agent' })).toEqual(['A shape worked by an agent'])
    expect(groups({ node: 'bedrock' })).toEqual(['A model'])
    // A gateway is the front door to models, not one of them (7.2: "except gateways"): no row of "A model" is for it.
    expect(offered({ node: 'gateway' })).toEqual(['works.out'])
    expect(groups({ node: 'ci' })).toEqual(['A pipeline or a test'])
    expect(groups({ node: 'chat' })).toEqual(['A source'])
    expect(groups({ node: 'filter' })).toEqual(['A filter'])
    expect(groups({ node: 'router' })).toEqual(['A risk router'])
    expect(groups({ node: 'inbox' })).toEqual(['A waiting place'])
    expect(groups({ node: 'batch' })).toEqual(['A batch'])
    expect(groups({ node: 'computer' })).toEqual(['A computer'])
    expect(groups({ node: 'budget' })).toEqual(['A budget'])
    expect(groups({ edge: 'ask' })).toEqual(['A call'])
    // A tool, a store, a step in code: nothing ready-made but "Closed".
    expect(offered({ node: 'main' })).toEqual(['works.out'])
    expect(offersFor(graph, [{ node: 'main' }]).map((offer) => offer.preset.name)).toEqual(['Closed'])
    // What cannot be closed by a ready-made row: a source, a decision, a waiting place, a batch, a budget.
    for (const node of ['chat', 'filter', 'router', 'inbox', 'batch', 'budget']) {
      const names = offersFor(graph, [{ node }]).map((offer) => offer.preset.name)
      expect(names.length, node).toBeGreaterThan(0)
      expect(names, node).not.toContain('Closed')
    }
    expect(offersFor(graph, [{ edge: 'e1' }])).toEqual([])
    expect(offersFor(graph, [{ edge: 'uses' }])).toEqual([])
    expect(offersFor(graph, [{ node: 'nobody' }])).toEqual([])
  })

  it('greys a row that would change nothing, with the reason', () => {
    const reason = (target: Target, id: string): string | undefined => offersFor(graph, [target]).find((offer) => offer.preset.id === id)?.unfit
    // One person, no limit, nothing to double: each says so.
    const lone = graphOf(
      [
        { id: 'src', role: 'source', every: 0 },
        { id: 'solo', label: 'Reviewer', by: 'person', workers: 1, takes: 600, hours: 'always' },
        { id: 'free', label: 'Swarm', by: 'agent', workers: 0, takes: 600, laps: 2, resumes: true },
        { id: 'local', label: 'Local model', concept: 'model', by: 'system', workers: 2, takes: 6, hours: 'closed' },
      ],
      [
        { id: 'e1', from: 'src', to: 'solo' },
        { id: 'e2', from: 'solo', to: 'free' },
      ],
    )
    const at = (target: Target, id: string): string | undefined => offersFor(lone, [target]).find((offer) => offer.preset.id === id)?.unfit
    expect(at({ node: 'solo' }, 'person.fewer')).toBe('There is only one person here.')
    expect(at({ node: 'solo' }, 'person.allHours')).toBe('It would change nothing here.')
    expect(at({ node: 'solo' }, 'person.more')).toBeUndefined()
    expect(at({ node: 'free' }, 'agent.more')).toBe('There is no limit here on how many at once.')
    expect(at({ node: 'free' }, 'agent.twice')).toBe('It would change nothing here.')
    expect(at({ node: 'free' }, 'agent.resumes')).toBe('It would change nothing here.')
    expect(at({ node: 'src' }, 'source.twice')).toBe('It sends work only when asked.')
    expect(at({ node: 'src' }, 'source.stops')).toBe('It would change nothing here.')
    expect(expand('person.fewer', lone, [{ node: 'solo' }])).toEqual([])
    expect(at({ node: 'local' }, 'model.dearer')).toBe('It costs nothing.')
    // Closed as drawn: the row would change nothing, and makes nothing.
    expect(at({ node: 'local' }, 'model.out')).toBe('It would change nothing here.')
    expect(expand('model.out', lone, [{ node: 'local' }])).toEqual([])
    expect(at({ node: 'solo' }, 'person.out')).toBeUndefined()
    expect(reason({ edge: 'model' }, 'call.always')).toBe('It would change nothing here.')
    expect(reason({ node: 'reviewer' }, 'person.fewer')).toBeUndefined()
  })

  it('makes a change for each of several shapes it is for, and is offered only when it is for all of them', () => {
    const both: Target[] = [{ node: 'ci' }, { node: 'unit' }]
    expect(offersFor(graph, both).map((offer) => offer.preset.id)).toEqual(['check.flaky', 'check.slower', 'check.halfRunners', 'check.skip', 'check.out'])
    expect(expand('check.slower', graph, both)).toEqual([
      { target: { node: 'ci' }, set: { takes: 1200 } },
      { target: { node: 'unit' }, set: { takes: 360 } },
    ])
    expect(offersFor(graph, [{ node: 'ci' }, { node: 'reviewer' }])).toEqual([])
    // The same shape twice is one shape.
    expect(expand('check.slower', graph, [{ node: 'ci' }, { node: 'ci' }])).toHaveLength(1)
  })

  it('"x 2" doubles what is in force: the what-if’s, else the scenario’s own, else what is drawn', () => {
    const scenario = scenarioOf({ load: 'stream', changes: [{ target: { node: 'bedrock' }, set: { takes: 12 } }] })
    const whatIf: WhatIf = { id: 'w', name: 'Tried', changes: [{ target: { node: 'reviewer' }, set: { workers: 4 } }] }
    expect(expand('model.slower', graph, [{ node: 'bedrock' }], { scenario, whatIf })).toEqual([{ target: { node: 'bedrock' }, set: { takes: 36 } }])
    expect(expand('person.more', graph, [{ node: 'reviewer' }], { scenario, whatIf })).toEqual([{ target: { node: 'reviewer' }, set: { workers: 5 } }])
    expect(expand('person.more', graph, [{ node: 'reviewer' }], { scenario, whatIf: null })).toEqual([{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    expect(expand('model.slower', graph, [{ node: 'bedrock' }])).toEqual([{ target: { node: 'bedrock' }, set: { takes: 18 } }])
  })

  it('keeps a filter and a router in their own order, and leaves one that ends otherwise alone', () => {
    const odd = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'filter', label: 'Filter', concept: 'filter', by: 'code', outcomes: { dropped: 0.7, kept: 0.3 } },
        { id: 'own', label: 'Own filter', concept: 'filter', by: 'code', outcomes: { wanted: 0.3, unwanted: 0.7 } },
      ],
      [
        { id: 'e1', from: 'src', to: 'filter' },
        { id: 'e2', from: 'filter', to: 'own' },
      ],
    )
    expect(Object.keys((expand('filter.half', odd, [{ node: 'filter' }])[0].set as { outcomes: object }).outcomes)).toEqual(['dropped', 'kept'])
    expect(offersFor(odd, [{ node: 'own' }]).map((offer) => offer.unfit)).toEqual(['It does not end as kept or dropped.', 'It does not end as kept or dropped.'])
    expect(expand('filter.half', odd, [{ node: 'own' }])).toEqual([])
  })

  it('offers a shape that work goes inside what it runs by itself: how many at once, its tries and its hours', () => {
    const inner = { inner: { shapes: [{ id: 'in', role: 'source' as const }, { id: 'step', takes: 5 }], connectors: [{ id: 'ie', from: 'in', to: 'step' }] } }
    const nested = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600, cost: 0.9, inside: 'inner' },
        { id: 'desk', label: 'Help desk', by: 'person', workers: 1, takes: 600, hours: 'office', inside: 'inner' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'desk' },
      ],
      inner,
    )
    const decided = 'Work goes inside this shape: this is decided by the shapes inside it.'
    const offers = offersFor(nested, [{ node: 'agent' }])
    // The core's 3.6: only its own takes, outcomes, cost, tokens and calls are not used.
    expect(offers.filter((offer) => offer.unfit === undefined).map((offer) => offer.preset.id)).toEqual(['agent.more', 'agent.sixteen', 'agent.twice', 'agent.five', 'agent.out'])
    for (const id of ['agent.cheaper', 'agent.dearer', 'agent.crashes', 'agent.resumes']) expect(offers.find((offer) => offer.preset.id === id)?.unfit).toBe(decided)
    expect(expand('agent.more', nested, [{ node: 'agent' }])).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    expect(expand('agent.twice', nested, [{ node: 'agent' }])).toEqual([{ target: { node: 'agent' }, set: { laps: 2 } }])
    expect(expand('agent.five', nested, [{ node: 'agent' }])).toEqual([{ target: { node: 'agent' }, set: { laps: 5 } }])
    expect(expand('agent.cheaper', nested, [{ node: 'agent' }])).toEqual([])

    // A person: the hours are the shape's own; how fast, and passing straight through, are not.
    const person = offersFor(nested, [{ node: 'desk' }])
    expect(person.filter((offer) => offer.unfit === undefined).map((offer) => offer.preset.id)).toEqual(['person.more', 'person.allHours', 'person.out'])
    expect(person.find((offer) => offer.preset.id === 'person.faster')?.unfit).toBe(decided)
    expect(person.find((offer) => offer.preset.id === 'person.skip')?.unfit).toBe(decided)
    expect(expand('person.allHours', nested, [{ node: 'desk' }])).toEqual([{ target: { node: 'desk' }, set: { hours: 'always' } }])
    // 7.2: every shape worked by a person, this one too.
    expect(offersFor(nested, []).find((offer) => offer.preset.id === 'factory.allHours')?.unfit).toBeUndefined()
    expect(expand('factory.allHours', nested, [])).toEqual([{ target: { node: 'desk' }, set: { hours: 'always' } }])
  })

  it('judges a row by the number in force when it is told the scenario and the what-if', () => {
    const one = scenarioOf({ load: 'stream' })
    const held: WhatIf = { id: 'w1', name: 'Five reviewers', changes: [{ target: { node: 'reviewer' }, set: { workers: 1 } }] }
    const fewer = (context?: { scenario: typeof one; whatIf: WhatIf | null }): string | undefined =>
      offersFor(graph, [{ node: 'reviewer' }], context).find((offer) => offer.preset.id === 'person.fewer')?.unfit
    // Two are drawn: one fewer fits. With the what-if that holds one, it does not, as `expand` has it.
    expect(fewer()).toBeUndefined()
    expect(fewer({ scenario: one, whatIf: null })).toBeUndefined()
    expect(fewer({ scenario: one, whatIf: held })).toBe('There is only one person here.')
    expect(expand('person.fewer', graph, [{ node: 'reviewer' }], { scenario: one, whatIf: held })).toEqual([])
    // And the other way: the scenario itself has one, the what-if five.
    const own = scenarioOf({ load: 'stream', changes: [{ target: { node: 'reviewer' }, set: { workers: 1 } }] })
    const five: WhatIf = { id: 'w2', name: 'Five reviewers', changes: [{ target: { node: 'reviewer' }, set: { workers: 5 } }] }
    expect(fewer({ scenario: own, whatIf: null })).toBe('There is only one person here.')
    expect(fewer({ scenario: own, whatIf: five })).toBeUndefined()
    expect(expand('person.fewer', graph, [{ node: 'reviewer' }], { scenario: own, whatIf: five })).toEqual([{ target: { node: 'reviewer' }, set: { workers: 4 } }])
    // 7.2 the same: with every source stopped by the scenario there is no work to double.
    const silent = scenarioOf({ load: 'stream', changes: [{ target: { node: 'chat' }, set: { every: 0 } }, { target: { node: 'hook' }, set: { every: 0 } }] })
    expect(offersFor(graph, []).find((offer) => offer.preset.id === 'factory.twice')?.unfit).toBeUndefined()
    expect(offersFor(graph, [], { scenario: silent, whatIf: null }).find((offer) => offer.preset.id === 'factory.twice')?.unfit).toBe('No source here sends work by itself.')
  })

  it('rounds a half up: five machines become three, three people two', () => {
    const odd = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'agent', by: 'agent', workers: 1, takes: 60 },
        { id: 'people', label: 'Reviewers', concept: 'reviewer', by: 'person', workers: 3, takes: 60 },
        { id: 'checks', concept: 'unit-tests', by: 'code', workers: 7, takes: 60 },
        { id: 'machines', concept: 'computer', by: 'system', workers: 5, takes: 10 },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'people' },
        { id: 'e3', from: 'people', to: 'checks' },
        { id: 'uses', from: 'agent', to: 'machines', role: 'uses' },
      ],
    )
    expect(expand('computer.half', odd, [{ node: 'machines' }])).toEqual([{ target: { node: 'machines' }, set: { workers: 3 } }])
    expect(expand('check.halfRunners', odd, [{ node: 'checks' }])).toEqual([{ target: { node: 'checks' }, set: { workers: 4 } }])
    expect(expand('factory.halfPeople', odd, [])).toEqual([{ target: { node: 'people' }, set: { workers: 2 } }])
    expect(expand('factory.halfMachines', odd, [])).toEqual([{ target: { node: 'machines' }, set: { workers: 3 } }])
  })

  it('makes nothing of a row nobody knows', () => {
    expect(expand('nothing.like.this', graph, [{ node: 'reviewer' }])).toEqual([])
  })

  it('a batch drawn gathering nothing is a batch: "Passes on in batches of twenty, or after an hour" is for it', () => {
    const mail = graphOf(
      [
        { id: 'src', label: 'Mailbox', role: 'source', every: 180 },
        { id: 'loose', label: 'Batch', concept: 'batch', role: 'wait', gathers: 0, patience: 0 },
        { id: 'usual', label: 'Usual batch', concept: 'batch', role: 'wait', gathers: 20, patience: HOUR },
        { id: 'join', label: 'Join', concept: 'join', role: 'wait', joins: false },
        { id: 'end', label: 'Done' },
      ],
      [
        { id: 'e1', from: 'src', to: 'loose' },
        { id: 'e2', from: 'loose', to: 'usual' },
        { id: 'e3', from: 'usual', to: 'join' },
        { id: 'e4', from: 'join', to: 'end' },
      ],
    )
    expect(offersFor(mail, [{ node: 'loose' }])).toEqual([{ preset: SHAPE_PRESETS.find((preset) => preset.id === 'batch.twenty') }])
    const made = expand('batch.twenty', mail, [{ node: 'loose' }])
    expect(made).toEqual([{ target: { node: 'loose' }, set: { gathers: 20, patience: HOUR } }])
    expect(describeChange(made[0], mail)).toBe('Batch: passes on in batches of 20, or after 1 h (drawn: one by one, for ever)')
    // The catalogue's own batch gathers twenty or an hour already: the row says so.
    expect(offersFor(mail, [{ node: 'usual' }]).map((offer) => offer.unfit)).toEqual(['It would change nothing here.'])
    // A join has the card's numbers of a batch and no ready-made row; neither has a waiting place's rows.
    expect(offersFor(mail, [{ node: 'join' }])).toEqual([])
  })

  it('"Closed" (the view’s own design, 4.1, rule 10; the word is the Design tab’s) is said so, and takes the place of "Skip it"', () => {
    const [out] = expand('person.out', graph, [{ node: 'reviewer' }])
    expect(describeChange(out, graph)).toBe('Reviewer is closed')
    expect(isSkipped(out.set)).toBe(false)
    // Into a what-if that skips the shape: the one whole is replaced, and the other way round.
    const scenario = scenarioOf({ load: 'stream' })
    const [skipped, id] = (() => {
      let made = ''
      const next = produce(scenario, (draft) => {
        made = tryChange(draft, null, { node: 'reviewer' }, skipSet(stationsOf(graph, { node: 'reviewer' })[0]), graph)
      })
      return [next, made] as const
    })()
    const stopped = produce(skipped, (draft) => void tryChange(draft, id, { node: 'reviewer' }, out.set, graph))
    expect(whatIfsOf(stopped)[0].changes).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'closed' } }])
    expect(whatIfsOf(stopped)[0].name).toBe('Reviewer is closed')
    // Judged by the number in force: with the what-if that stops it the row is greyed, and "Works all hours" brings it back.
    const context = { scenario: stopped, whatIf: whatIfsOf(stopped)[0] }
    expect(offersFor(graph, [{ node: 'reviewer' }], context).find((offer) => offer.preset.id === 'person.out')?.unfit).toBe('It would change nothing here.')
    expect(expand('person.allHours', graph, [{ node: 'reviewer' }], context)).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'always' } }])
  })

  it('half of one is no half: "There is only one here."', () => {
    const single = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'agent', by: 'agent', workers: 1, takes: 60 },
        { id: 'tests', label: 'Tests', concept: 'unit-tests', by: 'code', workers: 1, takes: 60 },
        { id: 'free', label: 'Free tests', concept: 'unit-tests', by: 'code', workers: 0, takes: 60 },
        { id: 'machine', label: 'Laptop', concept: 'local-computer', by: 'system', workers: 1 },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'tests' },
        { id: 'e3', from: 'tests', to: 'free' },
        { id: 'uses', from: 'agent', to: 'machine', role: 'uses' },
      ],
    )
    const why = (node: string, id: string): string | undefined => offersFor(single, [{ node }]).find((offer) => offer.preset.id === id)?.unfit
    expect(why('tests', 'check.halfRunners')).toBe('There is only one here.')
    expect(why('machine', 'computer.half')).toBe('There is only one here.')
    expect(why('free', 'check.halfRunners')).toBe('There is no limit here on how many at once.')
    expect(expand('check.halfRunners', single, [{ node: 'tests' }])).toEqual([])
    expect(expand('computer.half', single, [{ node: 'machine' }])).toEqual([])
  })
})

describe('10.6: what-ifs for the whole factory', () => {
  const five = ['Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people']
  const behind = ['Half the work', 'Half the people', 'People work all hours', 'Flaky tests', 'Half the machines']
  const names = [...five, ...behind]

  it('leads with the five of the table, in its order, and keeps the first wave’s five behind them, told apart by `more`', () => {
    expect(FACTORY_PRESETS.map((preset) => preset.name)).toEqual(names)
    expect(FACTORY_PRESETS.slice(0, 5).map((preset) => preset.more)).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(FACTORY_PRESETS.slice(5).map((preset) => preset.more)).toEqual([true, true, true, true, true])
    expect(FACTORY_PRESETS.every((preset) => preset.scope === 'factory' && preset.group === 'The whole factory')).toBe(true)
    expect(offersFor(graph, []).map((offer) => offer.preset.name)).toEqual(names)
    // A menu puts its rule before the first row that has `more`.
    expect(offersFor(graph, []).findIndex((offer) => offer.preset.more === true)).toBe(5)
    expect(new Set(FACTORY_PRESETS.map((preset) => preset.id)).size).toBe(10)
  })

  it('fits every row where there is one of everything', () => {
    expect(offersFor(graph, []).map((offer) => offer.unfit)).toEqual(names.map(() => undefined))
  })

  it.each([
    ['factory.twice', [
      { target: { node: 'chat' }, set: { every: 900 } },
      { target: { node: 'hook' }, set: { every: 300 } },
    ]],
    ['factory.half', [
      { target: { node: 'chat' }, set: { every: 3600 } },
      { target: { node: 'hook' }, set: { every: 1200 } },
    ]],
    ['factory.secondReviewer', [{ target: { node: 'reviewer' }, set: { workers: 3 } }]],
    ['factory.noReview', [{ target: { node: 'reviewer' }, set: skipOf('reviewer') }]],
    ['factory.halfPeople', [{ target: { node: 'reviewer' }, set: { workers: 1 } }]],
    ['factory.allHours', [{ target: { node: 'reviewer' }, set: { hours: 'always' } }]],
    // Every model but the gateway.
    ['factory.slowerModel', [{ target: { node: 'bedrock' }, set: { takes: 18 } }]],
    // The share of failed times three, at most a half; passed takes the rest.
    ['factory.flakyTests', [
      { target: { node: 'ci' }, set: { outcomes: { passed: 0.5, failed: 0.5 } } },
      { target: { node: 'unit' }, set: { outcomes: { passed: 0.76, failed: 0.24 } } },
    ]],
    ['factory.halfMachines', [{ target: { node: 'computer' }, set: { workers: 5 } }]],
    // The call that ends at a waiting place; not the calls to the gateway and the model.
    ['factory.letGo', [{ target: { edge: 'ask' }, set: { parks: true } }]],
  ])('%s sets', (id, changes) => {
    expect(expand(id, graph, [])).toEqual(changes)
    // The selection is not looked at.
    expect(expand(id, graph, [{ node: 'main' }])).toEqual(changes)
  })

  it('"Twice the work" is the load what-if of 4.6', () => {
    const scenario = scenarioOf({ load: 'stream' })
    expect(loadFactor({ id: 'w', name: 'Twice the work', changes: expand('factory.twice', graph, []) }, scenario, graph)).toBe(2)
    expect(loadFactor({ id: 'w', name: 'Half the work', changes: expand('factory.half', graph, []) }, scenario, graph)).toBe(0.5)
  })

  it('greys "Twice the work" where the scenario only lists its work and no source sends, in the specification’s words', () => {
    const says = 'This scenario lists its work. Change how many under Load.'
    const listed = scenarioOf({ load: 'one', starts: [{ at: { node: 'agent' }, when: 0, count: 40 }] })
    const offers = offersFor(graph, [], { scenario: listed, whatIf: null })
    expect(offers[0]).toEqual({ preset: FACTORY_PRESETS[0], unfit: says })
    expect(offers.find((offer) => offer.preset.name === 'Half the work')?.unfit).toBe(says)
    expect(expand('factory.twice', graph, [], { scenario: listed, whatIf: null })).toEqual([])
    // The other rows are judged as ever.
    expect(offers.slice(1, 5).map((offer) => offer.unfit)).toEqual([undefined, undefined, undefined, undefined])
    // In a stream the sources send: the row fits. With no scenario told, the drawing alone is judged.
    expect(offersFor(graph, [], { scenario: scenarioOf({ load: 'stream' }), whatIf: null })[0].unfit).toBeUndefined()
    expect(offersFor(graph, [])[0].unfit).toBeUndefined()
  })

  it('lists a row that fits nothing with the reason', () => {
    const bare = graphOf(
      [
        { id: 'src', role: 'source', every: 0 },
        { id: 'step', label: 'Step', takes: 5 },
      ],
      [{ id: 'e1', from: 'src', to: 'step' }],
    )
    expect(offersFor(bare, []).map((offer) => [offer.preset.name, offer.unfit])).toEqual([
      ['Twice the work', 'No source here sends work by itself.'],
      ['A second reviewer', 'This diagram has no reviewer.'],
      ['No human review', 'This diagram has no reviewer.'],
      ['A slower model', 'This diagram has no model.'],
      ['Free their place while waiting for people', 'Nothing here asks a person or a waiting place.'],
      ['Half the work', 'No source here sends work by itself.'],
      ['Half the people', 'This diagram has no shape worked by a person.'],
      ['People work all hours', 'This diagram has no shape worked by a person.'],
      ['Flaky tests', 'This diagram has no tests.'],
      ['Half the machines', 'This diagram has no computer.'],
    ])
    for (const preset of FACTORY_PRESETS) expect(expand(preset, bare, []), preset.name).toEqual([])
    const none = graphOf([{ id: 'only', label: 'Only', kind: 'zone' }], [])
    expect(offersFor(none, [])[0].unfit).toBe('This diagram has no source.')
  })

  it('says why when what it is about would not change', () => {
    const settled = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'solo', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 600, hours: 'always' },
        { id: 'tests', label: 'Tests', concept: 'unit-tests', by: 'code', workers: 4, takes: 60 },
        { id: 'machine', label: 'Laptop', concept: 'local-computer', by: 'system', workers: 1 },
        { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait' },
      ],
      [
        { id: 'e1', from: 'src', to: 'solo' },
        { id: 'e2', from: 'solo', to: 'tests' },
        { id: 'ask', from: 'tests', to: 'inbox', role: 'call', parks: true },
        { id: 'e3', from: 'inbox', to: 'solo' },
      ],
    )
    const why = Object.fromEntries(offersFor(settled, []).map((offer) => [offer.preset.name, offer.unfit]))
    expect(why['Half the people']).toBe('Nobody here works more than one at once.')
    expect(why['People work all hours']).toBe('People here work all hours already.')
    expect(why['Flaky tests']).toBe('No test here can fail more often.')
    expect(why['Half the machines']).toBe('No computer here has more than one machine.')
    expect(why['Free their place while waiting for people']).toBe('Every call to people here frees its place already.')
    expect(why['A second reviewer']).toBeUndefined()

    // A reviewer with no limit on how many at once, and a model that takes no time.
    const through = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'gate', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 0, takes: 600, hours: 'always', outcomes: { approved: 1 } },
        { id: 'model', label: 'Bedrock', concept: 'bedrock', by: 'system', workers: 8, takes: 0 },
      ],
      [
        { id: 'e1', from: 'src', to: 'gate' },
        { id: 'e2', from: 'gate', to: 'model' },
      ],
    )
    const whyNot = Object.fromEntries(offersFor(through, []).map((offer) => [offer.preset.name, offer.unfit]))
    expect(whyNot['A second reviewer']).toBe('No reviewer here has a limit on how many at once.')
    expect(whyNot['No human review']).toBeUndefined()
    expect(whyNot['A slower model']).toBe('No model here takes any time.')
    expect(whyNot['Twice the work']).toBeUndefined()
    // With the what-if that skips the reviewer on the stage the row says so: the reviewer is still the diagram's reviewer.
    const skipping: WhatIf = { id: 'w', name: 'No human review', changes: expand('factory.noReview', through, []) }
    expect(skipping.changes).toHaveLength(1)
    const onStage = { scenario: scenarioOf({ load: 'stream' }), whatIf: skipping }
    expect(offerOf('No human review', through, [], onStage)?.unfit).toBe('Every reviewer here is skipped already.')
    expect(expand('factory.noReview', through, [], onStage)).toEqual([])
  })

  it('"A second reviewer" and "No human review" are for every reviewer, code-review, approval-gate, human-in-the-loop and domain-owner worked by a person, and for no other', () => {
    const concepts = ['reviewer', 'code-review', 'approval-gate', 'human-in-the-loop', 'domain-owner']
    const gates = graphOf(
      [
        { id: 'src', label: 'Tickets', role: 'source', every: 600 },
        ...concepts.map((concept): Shape => ({ id: concept, label: concept, concept, by: 'person', workers: 1, takes: 600, hours: 'office', outcomes: { approved: 0.9, rejected: 0.1 } })),
        { id: 'on-call', label: 'On call', concept: 'on-call', by: 'person', workers: 1, takes: 300, hours: 'always' },
      ],
      [
        { id: 'e0', from: 'src', to: 'reviewer' },
        { id: 'e1', from: 'reviewer', to: 'code-review' },
        { id: 'e2', from: 'code-review', to: 'approval-gate' },
        { id: 'e3', from: 'approval-gate', to: 'human-in-the-loop' },
        { id: 'e4', from: 'human-in-the-loop', to: 'domain-owner' },
        { id: 'e5', from: 'domain-owner', to: 'on-call' },
      ],
    )
    expect(expand('factory.secondReviewer', gates, [])).toEqual(concepts.map((concept) => ({ target: { node: concept }, set: { workers: 2 } })))
    expect(expand('factory.noReview', gates, [])).toEqual(concepts.map((concept) => ({ target: { node: concept }, set: skipSet(stationsOf(gates, { node: concept })[0]) })))
    expect(expand('factory.noReview', gates, []).map((change) => describeChange(change, gates))).toEqual(concepts.map((concept) => `${concept} is skipped`))
    // Each of the five alone makes the row fit: a diagram whose only gate is one of them has a reviewer.
    for (const concept of concepts) {
      const lone = graphOf(
        [
          { id: 'src', role: 'source', every: 600 },
          { id: 'gate', label: 'Gate', concept, by: 'person', workers: 1, takes: 600 },
        ],
        [{ id: 'e1', from: 'src', to: 'gate' }],
      )
      expect(expand('factory.secondReviewer', lone, []), concept).toEqual([{ target: { node: 'gate' }, set: { workers: 2 } }])
      expect(offersFor(lone, []).find((offer) => offer.preset.id === 'factory.noReview')?.unfit, concept).toBeUndefined()
    }
  })

  it('leaves a gate done by code or by an agent alone: it is no human review (the reference’s "Reviewer approves")', () => {
    const gates = graphOf(
      [
        { id: 'src', label: 'Tickets', role: 'source', every: 600 },
        { id: 'person', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 600, hours: 'office', outcomes: { approved: 0.9, rejected: 0.1 } },
        { id: 'code', label: 'Reviewer approves', concept: 'approval-gate', by: 'code', workers: 0, takes: 0, outcomes: { approved: 1 } },
        { id: 'agent', label: 'Review agent', concept: 'code-review', by: 'agent', workers: 2, takes: 60 },
        { id: 'end', label: 'Merged' },
      ],
      [
        { id: 'e0', from: 'src', to: 'person' },
        { id: 'e1', from: 'person', to: 'code' },
        { id: 'e2', from: 'code', to: 'agent' },
        { id: 'e3', from: 'agent', to: 'end' },
      ],
    )
    expect(expand('factory.secondReviewer', gates, [])).toEqual([{ target: { node: 'person' }, set: { workers: 2 } }])
    expect(expand('factory.noReview', gates, []).map((change) => change.target)).toEqual([{ node: 'person' }])
    // With gates done by code and by agents only, the diagram has no reviewer.
    const noPerson = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'code', label: 'Reviewer approves', concept: 'approval-gate', by: 'code', workers: 0, takes: 0, outcomes: { approved: 1 } },
      ],
      [{ id: 'e0', from: 'src', to: 'code' }],
    )
    expect(offerOf('No human review', noPerson)?.unfit).toBe('This diagram has no reviewer.')
    expect(offerOf('A second reviewer', noPerson)?.unfit).toBe('This diagram has no reviewer.')
    // "Worked by a person" is what is in force (rule 7): a scenario that gives the gate to a person makes it one.
    const given = scenarioOf({ load: 'stream', changes: [{ target: { node: 'code' }, set: { by: 'person', workers: 1 } }] })
    expect(expand('factory.secondReviewer', gates, [], { scenario: given, whatIf: null })).toEqual([
      { target: { node: 'person' }, set: { workers: 2 } },
      { target: { node: 'code' }, set: { workers: 2 } },
    ])
  })

  it('"People work all hours" and "Half the people" leave a source worked by a person as it is', () => {
    const asked = graphOf(
      [
        { id: 'product', label: 'Product', concept: 'product-person', role: 'source', by: 'person', workers: 4, every: 3600, hours: 'office' },
        { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 4, takes: 600, hours: 'office' },
      ],
      [{ id: 'e1', from: 'product', to: 'reviewer' }],
    )
    expect(expand('factory.allHours', asked, [])).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'always' } }])
    expect(expand('factory.halfPeople', asked, [])).toEqual([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
  })

  it('names a shape of a diagram that is inside several shapes once', () => {
    const nested = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'one', inside: 'inner' },
        { id: 'two', inside: 'inner' },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
      ],
      { inner: { shapes: [{ id: 'in', role: 'source' }, { id: 'rev', by: 'person', workers: 4, takes: 60 }], connectors: [{ id: 'ie', from: 'in', to: 'rev' }] } },
    )
    expect(expand('factory.halfPeople', nested, [])).toEqual([{ target: { node: 'rev', diagram: 'inner' }, set: { workers: 2 } }])
  })
})

describe('by its name (12.1): `expandPreset`, `expand` and `offerOf`', () => {
  it('expands a row for the whole factory by its name: the five of 10.6, and the five behind them', () => {
    for (const preset of FACTORY_PRESETS) {
      expect(expandPreset(preset.name, graph), preset.name).toEqual(expand(preset.id, graph, []))
      expect(expandPreset(preset.id, graph), preset.id).toEqual(expand(preset.id, graph, []))
      expect(expandPreset(preset.name, graph).length, preset.name).toBeGreaterThan(0)
    }
    // A name is read as a person writes it.
    expect(expandPreset('  a second REVIEWER ', graph)).toEqual([{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    expect(expandPreset('No human review', graph)).toEqual([{ target: { node: 'reviewer' }, set: skipOf('reviewer') }])
  })

  it('"Skip it" for the shape `at`: its id, or what is written on it', () => {
    const skipped = [{ target: { node: 'reviewer' }, set: skipOf('reviewer') }]
    expect(expandPreset('Skip it', graph, 'reviewer')).toEqual(skipped)
    expect(expandPreset('Skip it', graph, 'Reviewer')).toEqual(skipped)
    expect(expandPreset('skip it', graph, ' reviewer ')).toEqual(skipped)
    expect(expandPreset('Skip it', graph, 'CI pipeline')).toEqual([{ target: { node: 'ci' }, set: skipOf('ci') }])
    // A shape worked by an agent has no row "Skip it" in the table; the card offers it there, and so does the name.
    expect(expandPreset('Skip it', graph, 'Coding agent')).toEqual([{ target: { node: 'agent' }, set: skipOf('agent') }])
    expect(isSkipped(expandPreset('Skip it', graph, 'Coding agent')[0].set)).toBe(true)
  })

  it('gives nothing when it fits nothing', () => {
    expect(expandPreset('Skip it', graph, 'Nobody of that name')).toEqual([])
    // A source, a waiting place and a model are not skipped.
    expect(expandPreset('Skip it', graph, 'Chat message')).toEqual([])
    expect(expandPreset('Skip it', graph, 'Inbox')).toEqual([])
    expect(expandPreset('Skip it', graph, 'Bedrock')).toEqual([])
    // "Skip it" is for a shape: with none named it is no row for the whole factory.
    expect(expandPreset('Skip it', graph)).toEqual([])
    expect(expandPreset('Nothing anybody knows', graph)).toEqual([])
    expect(expandPreset('Nothing anybody knows', graph, 'Reviewer')).toEqual([])
    const bare = graphOf([{ id: 'src', role: 'source', every: 600 }, { id: 'step', label: 'Step', takes: 5 }], [{ id: 'e1', from: 'src', to: 'step' }])
    expect(expandPreset('A second reviewer', bare)).toEqual([])
    expect(expandPreset('No human review', bare)).toEqual([])
  })

  it('finds any row for one shape or connector by its name, at the shape or connector', () => {
    expect(expandPreset('One more person', graph, 'Reviewer')).toEqual([{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    expect(expandPreset('Closed', graph, 'Bedrock')).toEqual([{ target: { node: 'bedrock' }, set: { hours: 'closed' } }])
    expect(expandPreset('Closed', graph, 'Reviewer')).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'closed' } }])
    expect(expandPreset('Frees its place while it waits', graph, 'ask')).toEqual([{ target: { edge: 'ask' }, set: { parks: true } }])
    // A row for the whole factory named with `at` makes only its changes there.
    expect(expandPreset('Twice the work', graph, 'Webhook')).toEqual([{ target: { node: 'hook' }, set: { every: 300 } }])
    expect(expandPreset('A second reviewer', graph, 'Reviewer')).toEqual([{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    expect(expandPreset('Twice the work', graph, 'Reviewer')).toEqual([])
  })

  it('with the scenario and the what-if on the stage, works from the number in force (10.6, rule 7), as `expand` does', () => {
    // The scenario has three reviewers where two are drawn: one more is four.
    const three = { scenario: scenarioOf({ load: 'stream', changes: [{ target: { node: 'reviewer' }, set: { workers: 3 } }] }), whatIf: null }
    const four = [{ target: { node: 'reviewer' }, set: { workers: 4 } }]
    expect(expandPreset('A second reviewer', graph, undefined, three)).toEqual(four)
    expect(expandPreset('A second reviewer', graph, 'Reviewer', three)).toEqual(four)
    expect(expandPreset('One more person', graph, 'Reviewer', three)).toEqual(four)
    // The what-if on the stage counts before the scenario's own change.
    const onStage: WhatIf = { id: 'w', name: 'Five reviewers', changes: [{ target: { node: 'reviewer' }, set: { workers: 5 } }] }
    expect(expandPreset('A second reviewer', graph, undefined, { scenario: three.scenario, whatIf: onStage })).toEqual([{ target: { node: 'reviewer' }, set: { workers: 6 } }])
    // Every row for the whole factory is what the card's "+" makes of it in that scenario.
    const stopped = { scenario: scenarioOf({ load: 'stream', changes: [{ target: { node: 'hook' }, set: { every: 0 } }] }), whatIf: null }
    for (const context of [three, stopped]) for (const preset of FACTORY_PRESETS) expect(expandPreset(preset.name, graph, undefined, context), preset.name).toEqual(expand(preset.id, graph, [], context))
    // A source the scenario stops stays stopped under "Twice the work"; the other is sent twice as often.
    const twice = expandPreset('Twice the work', graph, undefined, stopped)
    expect(twice.length).toBeGreaterThan(0)
    expect(twice.some((change) => 'node' in change.target && change.target.node === 'hook')).toBe(false)
    expect(expandPreset('Twice the work', graph).some((change) => 'node' in change.target && change.target.node === 'hook')).toBe(true)
    // A scenario that only lists its work gets nothing from "Twice the work" (10.6: the row is greyed there).
    expect(expandPreset('Twice the work', graph, undefined, { scenario: scenarioOf({ load: 'one' }), whatIf: null })).toEqual([])
    // A shape that is skipped already, by the scenario, is not skipped again.
    const skipped = { scenario: scenarioOf({ load: 'stream', changes: [{ target: { node: 'reviewer' }, set: skipOf('reviewer') }] }), whatIf: null }
    expect(expandPreset('Skip it', graph, 'Reviewer', skipped)).toEqual([])
    expect(expandPreset('Skip it', graph, 'CI pipeline', skipped)).toEqual([{ target: { node: 'ci' }, set: skipOf('ci') }])
    // Without a scenario: from what is drawn, as before.
    expect(expandPreset('A second reviewer', graph)).toEqual([{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    expect(expandPreset('Skip it', graph, 'Reviewer')).toEqual([{ target: { node: 'reviewer' }, set: skipOf('reviewer') }])
  })

  it('`expand` finds a row by its name as well as by its id', () => {
    expect(expand('No human review', graph, [])).toEqual(expand('factory.noReview', graph, []))
    expect(expand('Skip it', graph, [{ node: 'reviewer' }, { node: 'ci' }])).toEqual([
      { target: { node: 'reviewer' }, set: skipOf('reviewer') },
      { target: { node: 'ci' }, set: skipOf('ci') },
    ])
    // A name both tables have: the selection's row when something is selected, the whole factory's when nothing is.
    expect(expand('A slower model', graph, [{ node: 'bedrock' }])).toEqual([{ target: { node: 'bedrock' }, set: { takes: 18 } }])
    expect(expand('A slower model', graph, [])).toEqual(expand('factory.slowerModel', graph, []))
    expect(expand('Half the machines', graph, [])).toEqual([{ target: { node: 'computer' }, set: { workers: 5 } }])
    expect(expand('Nothing anybody knows', graph, [{ node: 'reviewer' }])).toEqual([])
  })

  it('`offerOf` asks for one row, with the reason when it fits nothing', () => {
    const bare = graphOf([{ id: 'src', role: 'source', every: 600 }, { id: 'step', label: 'Step', takes: 5 }], [{ id: 'e1', from: 'src', to: 'step' }])
    expect(offerOf('A second reviewer', bare)).toEqual({ preset: FACTORY_PRESETS[1], unfit: 'This diagram has no reviewer.' })
    expect(offerOf('factory.secondReviewer', graph)).toEqual({ preset: FACTORY_PRESETS[1] })
    expect(offerOf('Skip it', graph, [{ node: 'ci' }])?.preset.id).toBe('check.skip')
    expect(offerOf('Skip it', graph, [{ node: 'reviewer' }])?.preset.id).toBe('person.skip')
    // No row of that name for the selection: the row for the whole factory.
    expect(offerOf('No human review', graph, [{ node: 'reviewer' }])?.preset.id).toBe('factory.noReview')
    expect(offerOf('Nothing anybody knows', graph)).toBeNull()
  })

  it('a change on a shape of a diagram that several shapes share is one change, and holds for every copy (4.7)', () => {
    const nested = graphOf(
      [
        { id: 'src', label: 'Tickets', role: 'source', every: 600, varies: 1 },
        { id: 'one', label: 'First agent', inside: 'inner' },
        { id: 'two', label: 'Second agent', inside: 'inner' },
        { id: 'end', label: 'Done' },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
        { id: 'e3', from: 'two', to: 'end' },
      ],
      {
        inner: {
          shapes: [
            { id: 'in', label: 'In', role: 'source' },
            { id: 'rev', label: 'Reviewer', by: 'person', workers: 4, takes: 60, hours: 'always', outcomes: { approved: 1 } },
          ],
          connectors: [{ id: 'ie', from: 'in', to: 'rev' }],
        },
      },
    )
    const skip = expandPreset('Skip it', nested, 'Reviewer')
    expect(skip).toHaveLength(1)
    expect(skip[0].target).toEqual({ node: 'rev', diagram: 'inner' })
    const copies = stationsOf(nested, skip[0].target)
    expect(copies).toHaveLength(2)
    expect(new Set(copies.map((copy) => copy.parent)).size).toBe(2)
    // In the engine: a person works at both copies as drawn, and at neither with the change.
    const day = scenarioOf({ load: 'stream', clock: { lasts: DAY } })
    const drawn = simulate(nested, day)
    const tried = simulate(nested, day, { extra: { changes: skip } })
    for (const copy of copies) {
      expect(drawn.stations[copy.id].finished, copy.id).toBeGreaterThan(0)
      expect(drawn.stations[copy.id].worked, copy.id).toBeGreaterThan(0)
      expect(tried.stations[copy.id].finished, copy.id).toBeGreaterThan(0)
      expect(tried.stations[copy.id].worked, copy.id).toBe(0)
    }
    expect(drawn.totals.peopleTime).toBeGreaterThan(0)
    expect(tried.totals.peopleTime).toBe(0)
  })
})

describe('the five of 10.6 on the reference and on "Ticket to merged pull request"', () => {
  const FIVE: ReadonlyArray<[name: string, sets: (set: Record<string, unknown>) => boolean, reasons: string[]]> = [
    ['Twice the work', (set) => typeof set.every === 'number' && set.every > 0, ['This diagram has no source.', 'No source here sends work by itself.', 'This scenario lists its work. Change how many under Load.']],
    ['A second reviewer', (set) => typeof set.workers === 'number' && set.workers > 1, ['This diagram has no reviewer.', 'No reviewer here has a limit on how many at once.']],
    ['No human review', (set) => isSkipped(set), ['This diagram has no reviewer.', 'Every reviewer here is skipped already.']],
    ['A slower model', (set) => typeof set.takes === 'number' && set.takes > 0, ['This diagram has no model.', 'No model here takes any time.']],
    ['Free their place while waiting for people', (set) => set.parks === true, ['Nothing here asks a person or a waiting place.', 'Every call to people here frees its place already.']],
  ]
  const REVIEW = ['reviewer', 'code-review', 'approval-gate', 'human-in-the-loop', 'domain-owner']

  it.each(['agent-platform-2027', 'ticket-to-pull-request'])('%s: the first five are the five in order; each fits, or is greyed with its reason', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`the sample ${id} is gone`)
    const graph_ = readFactory(doc)
    // In a stream of my own and in each scenario the example brings, whatever it is called (7.4).
    const scenarios = [scenarioOf({ name: 'A working day', load: 'stream', clock: { lasts: 8 * HOUR } }), ...factoryOf(doc).scenarios]
    for (const scenario of scenarios) {
      const context = { scenario, whatIf: null }
      const offers = offersFor(graph_, [], context)
      expect(offers.slice(0, 5).map((offer) => offer.preset.name), scenario.name).toEqual(FIVE.map(([name]) => name))
      expect(offers.slice(0, 5).every((offer) => offer.preset.more === undefined)).toBe(true)
      expect(offers.slice(5).every((offer) => offer.preset.more === true)).toBe(true)
      FIVE.forEach(([name, sets, reasons], index) => {
        const offer = offers[index]
        const changes = expand(offer.preset, graph_, [], context)
        if (offer.unfit !== undefined) {
          expect(reasons, `${scenario.name}: ${name}`).toContain(offer.unfit)
          expect(changes, `${scenario.name}: ${name}`).toEqual([])
          return
        }
        expect(changes.length, `${scenario.name}: ${name}`).toBeGreaterThan(0)
        for (const change of changes) {
          // It names something that is in the drawing, and sets what the row is for.
          const there = 'edge' in change.target ? graph_.links.size > 0 && [...graph_.links.values()].some((link) => 'edge' in change.target && link.edgeId === change.target.edge) : stationsOf(graph_, change.target).length > 0
          expect(there, `${scenario.name}: ${name}`).toBe(true)
          expect(sets(change.set as Record<string, unknown>), `${scenario.name}: ${name}: ${describeChange(change, graph_)}`).toBe(true)
        }
      })
      // "A row is said only where the scenario lists its work": a stream never greys "Twice the work" so.
      if (scenario.load === 'stream') expect(offers[0].unfit).not.toBe('This scenario lists its work. Change how many under Load.')
      else expect(offers[0].unfit).toBe('This scenario lists its work. Change how many under Load.')
    }
  })

  it.each(['agent-platform-2027', 'ticket-to-pull-request'])('%s: "No human review" skips the shapes of the five concepts worked by a person, and no gate done by code', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`the sample ${id} is gone`)
    const graph_ = readFactory(doc)
    const taking = [...graph_.stations.values()].filter((station) => station.role !== 'none' && station.concept !== undefined && REVIEW.includes(station.concept))
    const byPeople = taking.filter((station) => station.by === 'person')
    const changes = expandPreset('No human review', graph_)
    const skipped = changes.flatMap((change) => stationsOf(graph_, change.target))
    // Every one of them that a person works, and nothing else: no gate done by code or by an agent, no other shape.
    expect(new Set(skipped.map((station) => station.id))).toEqual(new Set(byPeople.map((station) => station.id)))
    expect(skipped.every((station) => station.by === 'person')).toBe(true)
    expect(changes.every((change) => isSkipped(change.set))).toBe(true)
    if (byPeople.length === 0) expect(offerOf('No human review', graph_)?.unfit).toBe('This diagram has no reviewer.')
    else expect(offerOf('No human review', graph_)?.unfit).toBeUndefined()
    // "A second reviewer" is about the same shapes.
    const second = expandPreset('A second reviewer', graph_).flatMap((change) => stationsOf(graph_, change.target))
    expect(second.every((station) => byPeople.includes(station))).toBe(true)
  })

  it.each(['agent-platform-2027', 'ticket-to-pull-request'])('%s: with "No human review" nobody reviews, and more flawed work escapes than without (4.5)', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`the sample ${id} is gone`)
    const graph_ = readFactory(doc)
    const changes = expandPreset('No human review', graph_)
    const skipped = changes.flatMap((change) => stationsOf(graph_, change.target))
    expect(skipped.length).toBeGreaterThan(0)
    // Over every load the example brings, whatever its scenarios are called and however many they send (7.4).
    let loads = 0
    let caught = 0
    let escaped = 0
    let escapedWithout = 0
    for (const scenario of factoryOf(doc).scenarios) {
      if (!hasLoad(scenario)) continue
      const asItIs = simulate(graph_, scenario, { part: 'load' })
      const noReview = simulate(graph_, scenario, { part: 'load', extra: { changes } })
      loads++
      escapedWithout += asItIs.totals.escaped
      escaped += noReview.totals.escaped
      for (const station of skipped) {
        caught += asItIs.stations[station.id]?.caught ?? 0
        // No person works there any more (the calls it makes stay, as its connectors do), and nothing is caught there.
        expect(noReview.spans.some((span) => span.at === station.id && span.by === 'person'), `${scenario.name}: ${station.label}`).toBe(false)
        expect(noReview.stations[station.id]?.caught ?? 0, `${scenario.name}: ${station.label}`).toBe(0)
      }
    }
    expect(loads).toBeGreaterThan(0)
    // As drawn the reviewer catches flawed work; with nobody reviewing, more of it ends as done.
    expect(caught).toBeGreaterThan(0)
    expect(escaped).toBeGreaterThan(escapedWithout)
  })
})

describe('four what-ifs made one after another on one scenario (the view’s own design, walk 2, steps 3 to 6), on a fixture', () => {
  it('makes "Twice the work", "A slower model", "No human review" and one on the card that a person then names', () => {
    const target: Target = { node: 'reviewer' }
    let scenario = scenarioOf({ name: 'A working week', load: 'stream', clock: { lasts: 5 * DAY } })
    // A row for the whole factory makes one what-if, which brings its name.
    for (const id of ['factory.twice', 'factory.slowerModel', 'factory.noReview']) {
      const preset = FACTORY_PRESETS.find((one) => one.id === id)
      if (!preset) throw new Error(`no ${id}`)
      scenario = produce(scenario, (draft) => {
        addWhatIf(draft, { name: preset.name, changes: expand(preset, graph, [], { scenario: draft, whatIf: null }) }, graph)
      })
    }
    // An arrow up on the Reviewer with "No what-if" on the stage, then a name the person types.
    let made = ''
    scenario = produce(scenario, (draft) => {
      made = tryChange(draft, null, target, { workers: 3 }, graph)
    })
    expect(whatIfsOf(scenario).map((whatIf) => whatIf.name)).toEqual(['Twice the work', 'A slower model', 'No human review', 'Reviewer: 3 at once'])
    scenario = produce(scenario, (draft) => renameWhatIf(draft, made, 'A second reviewer'))
    const [twice, slower, noReview, second] = whatIfsOf(scenario)
    expect(whatIfsOf(scenario).map((whatIf) => whatIf.name)).toEqual(['Twice the work', 'A slower model', 'No human review', 'A second reviewer'])
    // Each got its id from the model's one giver of ids, and no two are alike.
    expect(new Set(whatIfsOf(scenario).map((whatIf) => whatIf.id)).size).toBe(4)
    expect(whatIfsOf(scenario).every((whatIf) => /^w/.test(whatIf.id))).toBe(true)

    expect(loadFactor(twice, scenario, graph)).toBe(2)
    expect(slower.changes.map((change) => describeChange(change, graph))).toEqual(['Bedrock: takes 18 s (drawn: 6 s)'])
    expect(noReview.changes.map((change) => describeChange(change, graph))).toEqual(['Reviewer is skipped'])
    expect(noReview.changes.every((change) => isSkipped(change.set))).toBe(true)
    expect(second.changes).toEqual([{ target, set: { workers: 3 } }])
    expect(describeChange(second.changes[0], graph)).toBe('Reviewer: 3 at once (drawn: 2)')
  })
})

describe('the engine reads these changes as they are meant', () => {
  /** The view's fixture of a reviewer who falls behind, with the reviewer drawn as the catalogue's Reviewer. */
  const doc = lineWithReviewer()
  doc.nodes.reviewer.concept = 'reviewer'
  const graph_ = readFactory(doc)
  const week = scenarioOf({ name: 'A working week', load: 'stream', clock: { lasts: 5 * DAY } })
  const run = (preset: string): ReturnType<typeof simulate> => simulate(graph_, { ...week, changes: preset ? expandPreset(preset, graph_) : [] })

  it('a working week: twice the work, no human review, a second reviewer', () => {
    const asItIs = run('').totals
    expect(asItIs.started).toBeGreaterThan(100)
    expect(asItIs.peopleTime).toBeGreaterThan(0)
    // Twice the work: about twice as much arrives.
    const twice = run('Twice the work').totals
    expect(twice.started / asItIs.started).toBeGreaterThan(1.8)
    expect(twice.started / asItIs.started).toBeLessThan(2.2)
    // No human review: no person sees the work any more, and more gets done.
    const noReview = run('No human review').totals
    expect(noReview.peopleTime).toBe(0)
    expect(noReview.touches).toBe(0)
    expect(noReview.done).toBeGreaterThan(asItIs.done)
    // A second reviewer: more gets done.
    expect(run('A second reviewer').totals.done).toBeGreaterThan(asItIs.done)
    // A slower model: nothing is done sooner.
    expect(run('A slower model').totals.done).toBeLessThanOrEqual(asItIs.done)
  })

  it('with "No human review" no less flawed work escapes, and more where the reviewer caught any', () => {
    const asItIs = run('')
    const noReview = run('No human review')
    expect(noReview.totals.escaped).toBeGreaterThanOrEqual(asItIs.totals.escaped)
    // Once the engine makes flawed work (4.5): what the reviewer caught as drawn escapes when nobody reviews.
    if (asItIs.stations.reviewer.caught > 0) expect(noReview.totals.escaped).toBeGreaterThan(asItIs.totals.escaped)
    expect(noReview.stations.reviewer.caught).toBe(0)
  })
})

describe('a ready-made change by a name it had before 26 November 2026', () => {
  const asks = graphOf(
    [
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
      { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait' },
    ],
    [{ id: 'ask', from: 'agent', to: 'inbox', role: 'call' }],
  )
  const frees = [{ target: { edge: 'ask' }, set: { parks: true } }]

  it.each(['Let go while waiting for people', '  let go   while waiting for PEOPLE '])('the whole factory\'s, sent as "%s", is the row it is now', (was) => {
    expect(expandPreset(was, asks)).toEqual(frees)
    expect(expandPreset(was, asks)).toEqual(expandPreset('Free their place while waiting for people', asks))
    expect(expand(was, asks, [])).toEqual(frees)
    expect(offerOf(was, asks)?.preset).toEqual({ id: 'factory.letGo', name: 'Free their place while waiting for people', scope: 'factory', group: 'The whole factory' })
  })

  it('a call\'s, sent as "Lets go while it waits", is the row it is now', () => {
    expect(expand('Lets go while it waits', asks, [{ edge: 'ask' }])).toEqual(frees)
    expect(offerOf('lets go while it waits', asks, [{ edge: 'ask' }])?.preset.id).toBe('call.parks')
  })

  it('no row is shown by a former name', () => {
    const shown = [...SHAPE_PRESETS, ...FACTORY_PRESETS].map((row) => row.name)
    for (const name of shown) expect(name).not.toMatch(/\blets? go\b/i)
  })
})

describe('10.6, "Free their place while waiting for people": every call that ends at a waiting place or at a person', () => {
  const asking = graphOf(
    [
      { id: 'src', role: 'source', every: 600 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
      { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait' },
      { id: 'owner', label: 'Domain owner', by: 'person', workers: 1, takes: 900 },
      { id: 'bedrock', label: 'Bedrock', by: 'system', workers: 8, takes: 6 },
      { id: 'lead', label: 'Team lead', by: 'person', workers: 1, takes: 300 },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'toInbox', from: 'agent', to: 'inbox', role: 'call' },
      { id: 'toPerson', from: 'agent', to: 'owner', role: 'call' },
      { id: 'toModel', from: 'agent', to: 'bedrock', role: 'call' },
      { id: 'parked', from: 'agent', to: 'lead', role: 'call', parks: true },
    ],
  )

  it('takes the call to a waiting place and the call to a person, and no other', () => {
    expect(expand('factory.letGo', asking, [])).toEqual([
      { target: { edge: 'toInbox' }, set: { parks: true } },
      { target: { edge: 'toPerson' }, set: { parks: true } },
    ])
    expect(offersFor(asking, []).find((offer) => offer.preset.id === 'factory.letGo')?.unfit).toBeUndefined()
  })

  it('fits a diagram whose only such call ends at a person', () => {
    const person = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'agent', by: 'agent', workers: 1, takes: 600 },
        { id: 'owner', label: 'Domain owner', by: 'person', workers: 1, takes: 900 },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'toPerson', from: 'agent', to: 'owner', role: 'call' },
      ],
    )
    expect(expand('factory.letGo', person, [])).toEqual([{ target: { edge: 'toPerson' }, set: { parks: true } }])
    expect(offersFor(person, []).find((offer) => offer.preset.id === 'factory.letGo')?.unfit).toBeUndefined()
  })
})

describe('7.4: how long a run lasts', () => {
  it('has the six lengths of the design', () => {
    expect(LENGTHS.map((length) => [length.id, length.name, length.lasts])).toEqual([
      ['day', 'A working day', 8 * HOUR],
      ['fullDay', 'A day and a night', 24 * HOUR],
      ['week', 'A working week', 5 * DAY],
      ['fullWeek', 'A whole week', 7 * DAY],
      ['month', 'A month', 30 * DAY],
      ['untilDone', 'Until the work is done', 0],
    ])
    expect(Math.max(...LENGTHS.map((length) => length.lasts))).toBeLessThanOrEqual(FACTORY_LIMITS.seconds)
  })

  it('gives "Until the work is done" only to a scenario that sends only what is listed', () => {
    expect(LENGTHS.filter((length) => length.load !== undefined).map((length) => [length.id, length.load])).toEqual([['untilDone', 'one']])
    const stream = scenarioOf({ name: 'A working day', load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 } })
    // A stream never is done: its clock and its name stay.
    expect(lengthPatch(stream, 'untilDone')).toEqual({ clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 } })
    const listed = scenarioOf({ name: 'A working day', load: 'one', clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 } })
    expect(lengthPatch(listed, 'untilDone')).toEqual({ clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, name: 'Until the work is done' })
  })

  it('sets the clock’s length and keeps its day, hour and luck', () => {
    const scenario = scenarioOf({ name: 'Month-end', load: 'stream', clock: { day: 2, hour: 14, lasts: 8 * HOUR, seed: 7 } })
    expect(lengthPatch(scenario, 'week')).toEqual({ clock: { day: 2, hour: 14, lasts: 5 * DAY, seed: 7 } })
    expect(lengthPatch(scenario, 'week').clock).not.toBe(scenario.clock)
  })

  it('renames a scenario that still has the name of a length, and no other (4.3)', () => {
    const day = scenarioOf({ name: 'A working day', load: 'stream', clock: { lasts: 8 * HOUR } })
    expect(lengthPatch(day, 'week')).toEqual({ clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 }, name: 'A working week' })
    expect(lengthPatch(day, 'day')).toEqual({ clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 } })
    expect(lengthPatch(scenarioOf({ name: 'Six agents, two reviewers' }), 'month').name).toBeUndefined()
    expect(lengthPatch(day, 'for ever')).toEqual({ clock: day.clock })
  })
})

describe('3.5: the menu of a source in Load', () => {
  it('has the rows of the design, without "Other…"', () => {
    expect(RATES.map((row) => [row.id, row.name])).toEqual([
      ['twice', 'Twice as often'],
      ['half', 'Half as often'],
      ['four', '4 times'],
      ['ten', '10 times'],
      ['stops', 'Stops'],
      ['asDrawn', 'As drawn'],
    ])
  })

  it('gives the gap for each row, from the gap that is drawn', () => {
    expect(everyFor('twice', 1800)).toBe(900)
    expect(everyFor('half', 1800)).toBe(3600)
    expect(everyFor('four', 1800)).toBe(450)
    expect(everyFor('ten', 1800)).toBe(180)
    expect(everyFor('stops', 1800)).toBe(0)
    expect(everyFor('asDrawn', 1800)).toBeNull()
    expect(everyFor('nothing', 1800)).toBeNull()
    // A source that sends only when asked has no gap to halve.
    expect(everyFor('twice', 0)).toBe(0)
    expect(everyFor('half', FACTORY_LIMITS.seconds)).toBe(FACTORY_LIMITS.seconds)
  })
})

describe('7.4: "Other…" and the three bursts', () => {
  it('reads a number and hours or days as a length, inside what a run may last', () => {
    expect(otherLength(3, 'hours')).toBe(3 * HOUR)
    expect(otherLength(2, 'days')).toBe(2 * DAY)
    expect(otherLength(1.5, 'days')).toBe(36 * HOUR)
    expect(otherLength(1000, 'days')).toBe(FACTORY_LIMITS.seconds)
    expect(otherLength(0, 'hours')).toBeNull()
    expect(otherLength(-2, 'days')).toBeNull()
    expect(otherLength(Number.NaN, 'hours')).toBeNull()
  })

  it('has the three starts of the design, by name', () => {
    expect(BURSTS.map((burst) => burst.name)).toEqual(['A Monday-morning burst: 50 at the start', 'A storm: 30 at the playhead', 'A batch: 40 at the start'])
  })

  it('makes each a start at the shape: at the start of the run, or at the playhead', () => {
    expect(burstFor('monday', { node: 'chat' }, 7200)).toEqual({ at: { node: 'chat' }, when: 0, count: 50 })
    expect(burstFor('storm', { node: 'hook' }, 7200.4)).toEqual({ at: { node: 'hook' }, when: 7200, count: 30 })
    expect(burstFor('storm', { node: 'hook' })).toEqual({ at: { node: 'hook' }, when: 0, count: 30 })
    expect(burstFor('batch', { node: 'step', diagram: 'inner' }, 60)).toEqual({ at: { node: 'step', diagram: 'inner' }, when: 0, count: 40 })
    expect(burstFor('nothing', { node: 'chat' })).toBeNull()
  })

  it('a burst is work the engine starts: forty at the start of a scenario that sends only what is listed', () => {
    const start = burstFor('batch', { node: 'chat' })
    if (!start) throw new Error('no such burst')
    const run = simulate(graph, scenarioOf({ load: 'one', starts: [start], clock: { lasts: 8 * HOUR } }))
    expect(run.totals.started).toBe(40)
  })
})
