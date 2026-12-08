import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../model/factory'
import type { NodeItem, Scenario, ScenarioStep } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { checkScenario, readFactory } from './graph'
import { simulate } from './simulate'
import { casesOf, DAY, factoryDoc, recordFaults, scenario, spansOf, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })

/** A build step with a diagram inside: a trigger, a build of 40 s and a test of 20 s that passes. */
const inside = (testOutcome = 'passed') => ({
  shapes: [
    { id: 'start', role: 'source', by: 'system', every: 5, makes: 'task' },
    { id: 'build', takes: 40, cost: 2 },
    { id: 'test', takes: 20, outcomes: { [testOutcome]: 1 } },
  ] as ShapeSpec[],
  connectors: [flow('i1', 'start', 'build'), flow('i2', 'build', 'test')],
})
const outer = (door: Partial<ShapeSpec> = {}): ShapeSpec[] => [
  { id: 'src', role: 'source', by: 'system' },
  { id: 'door', workers: 1, takes: 999, cost: 9, tokens: 9, outcomes: { never: 1 }, inside: 'in', ...door },
  { id: 'ok' },
  { id: 'bad' },
]
const outerLines = [flow('e1', 'src', 'door'), flow('yes', 'door', 'ok', { on: 'passed' }), flow('no', 'door', 'bad', { on: 'failed' })]
const at = (node: string, when = 0, count = 1) => ({ at: { node }, when, count })

describe('I1 to I7: a shape with a diagram inside is a doorway', () => {
  it('I1: work waits in the doorway’s own line for one of its workers, then goes in and appears at the inner entry', () => {
    const graph = readFactory(factoryDoc(outer(), outerLines, { in: inside() }))
    expect(graph.stations.get('door')?.inner).toEqual({ entries: ['door/start'] })
    const run = simulate(graph, scenario({ starts: [at('src', 0, 2)] }))
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work door 0-60 passed > work door/start 0 > move door/i1 0 > work door/build 0-40 done > move door/i2 40 > work door/test 40-60 passed > move yes 60 > work ok 60 done')
    // One may be inside at once: the second waits at the door.
    expect(story(run, 1)).toBe('work src 0 > move e1 0 > wait door 0-60 > work door 60-120 passed > work door/start 60 > move door/i1 60 > work door/build 60-100 done > move door/i2 100 > work door/test 100-120 passed > move yes 120 > work ok 120 done')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I1: it takes what the doorway uses before it goes in, and gives it back when it comes out', () => {
    const shapes = [...outer(), { id: 'pool', workers: 1, takes: 10 }]
    const graph = readFactory(factoryDoc(shapes, [...outerLines, { id: 'u', from: 'door', to: 'pool', role: 'uses' }], { in: inside() }))
    const run = simulate(graph, scenario())
    expect(spansOf(run, { at: 'pool' })[0]).toMatchObject({ via: 'u', start: 10, end: 70 })
    expect(spansOf(run, { at: 'door' }).map((span) => `${span.kind} ${span.start}-${span.end}`)).toEqual(['hold 0-10', 'work 10-70'])
  })

  it('I1: the entry is the inner source that makes its kind, else the first source in reading order, else the first shape no hand-off arrives at', () => {
    const two = {
      shapes: [
        { id: 'tasks', role: 'source', makes: 'task' },
        { id: 'incidents', role: 'source', makes: 'incident' },
        { id: 'plan', takes: 10 },
        { id: 'fix', takes: 30 },
      ] as ShapeSpec[],
      connectors: [flow('i1', 'tasks', 'plan'), flow('i2', 'incidents', 'fix')],
    }
    const shapes = (makes: string): ShapeSpec[] => [{ id: 'src', role: 'source', makes }, { id: 'door', inside: 'in' }]
    const run = (makes: string) => simulate(readFactory(factoryDoc(shapes(makes), [flow('e1', 'src', 'door')], { in: two })), scenario())
    expect(spansOf(run('incident'), { kind: 'work' }).map((span) => span.at)).toEqual(['src', 'door', 'door/incidents', 'door/fix'])
    expect(spansOf(run('task'), { kind: 'work' }).map((span) => span.at)).toEqual(['src', 'door', 'door/tasks', 'door/plan'])
    expect(spansOf(run('release'), { kind: 'work' }).map((span) => span.at)).toEqual(['src', 'door', 'door/tasks', 'door/plan'])
    // No source inside: the first shape no hand-off arrives at.
    const plain = { shapes: [{ id: 'second', takes: 5 }, { id: 'first', takes: 5, x: -500 }] as ShapeSpec[], connectors: [flow('i1', 'first', 'second')] }
    const graph = readFactory(factoryDoc(shapes('task'), [flow('e1', 'src', 'door')], { in: plain }))
    expect(graph.stations.get('door')?.inner).toEqual({ entries: ['door/first'] })
    expect(story(simulate(graph, scenario()))).toBe('work src 0 > move e1 0 > work door 0-10 done > work door/first 0-5 done > move door/i1 5 > work door/second 5-10 done')
  })

  it('I1: sources of an inner diagram send nothing by themselves while it is run from outside', () => {
    const doc = factoryDoc([{ id: 'src', role: 'source', by: 'system', every: 600 }, ...outer().slice(1)], outerLines, { in: inside() })
    const run = simulate(readFactory(doc), scenario({ load: 'stream', clock: { lasts: 3600 } }))
    // The lead and the clock's first at 0 (R3; 3.2, d), then one every ten minutes: seven went in, and the inner source sent none.
    expect(casesOf(run).map((item) => item.born)).toEqual([0, 0, 600, 1200, 1800, 2400, 3000])
    expect(spansOf(run, { at: 'door/start' }).length).toBe(7)
  })

  it('I2: inside, the rules are the same; the doorway’s own takes, outcomes, cost, tokens and calls are not used', () => {
    const shapes = [...outer(), { id: 'tool', takes: 7 }]
    const graph = readFactory(factoryDoc(shapes, [...outerLines, { id: 'c', from: 'door', to: 'tool', role: 'call', carries: 'tool-call' }], { in: inside() }))
    const run = simulate(graph, scenario())
    const door = spansOf(run, { at: 'door' })[0]
    expect(door).toMatchObject({ kind: 'work', start: 0, end: 60, outcome: 'passed' })
    expect(door.cost).toBeUndefined()
    expect(spansOf(run, { at: 'tool' })).toEqual([])
    expect(run.totals).toMatchObject({ cost: 2, tokens: 0 })
  })

  it('I3: when its journey inside ends the work comes out with the outcome it ended with inside, and leaves by the doorway’s own connectors', () => {
    const failing = simulate(readFactory(factoryDoc(outer(), outerLines, { in: inside('failed') })), scenario())
    expect(story(failing)).toBe('work src 0 > move e1 0 > work door 0-60 failed > work door/start 0 > move door/i1 0 > work door/build 0-40 done > move door/i2 40 > work door/test 40-60 failed > move no 60 > work bad 60 done')
    // A bad outcome with no way out of the doorway ends the work there, failed.
    const stuck = simulate(readFactory(factoryDoc(outer(), [outerLines[0], outerLines[1]], { in: inside('failed') })), scenario())
    expect(stuck.items[0]).toMatchObject({ fate: 'failed', outcome: 'failed', ended: 60 })
  })

  it('I3: a call into a doorway is answered when its journey inside ends', () => {
    const shapes: ShapeSpec[] = [{ id: 'src', role: 'source' }, { id: 'agent', takes: 20 }, { id: 'door', inside: 'in' }, { id: 'ok' }]
    const lines: ConnectorSpec[] = [flow('e1', 'src', 'agent'), { id: 'c', from: 'agent', to: 'door', role: 'call', carries: 'task' }, flow('e2', 'agent', 'ok', { on: 'passed' })]
    const run = simulate(readFactory(factoryDoc(shapes, lines, { in: inside() })), scenario())
    expect(story(run, 1)).toBe('move c 10 > work door 10-70 passed > work door/start 10 > move door/i1 10 > work door/build 10-50 done > move door/i2 50 > work door/test 50-70 passed > move c 70 back')
    // The answer is an outcome the agent has a hand-off for, so its visit ends with it at once (R10).
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work agent 0-70 passed > move e2 70 > work ok 70 done')
  })

  it('I4: every doorway has its own copy of the inner diagram, named doorway/inner: its own lines, counts and luck', () => {
    const shapes: ShapeSpec[] = [{ id: 'src', role: 'source', sends: 'all' }, { id: 'left', inside: 'in' }, { id: 'right', inside: 'in' }]
    const one = { shapes: [{ id: 'only', workers: 1, takes: 30 }] as ShapeSpec[], connectors: [] }
    const graph = readFactory(factoryDoc(shapes, [flow('a', 'src', 'left'), flow('b', 'src', 'right')], { in: one }))
    expect([...graph.stations.keys()]).toEqual(['src', 'left', 'right', 'left/only', 'right/only'])
    expect(graph.stations.get('left/only')).toMatchObject({ nodeId: 'only', diagram: 'in', parent: 'left' })
    const run = simulate(graph, scenario())
    // Both parts work at once: the one worker of the inner shape is one for each doorway.
    expect(spansOf(run, { kind: 'work' }).filter((span) => span.at.includes('/')).map((span) => `${span.at} ${span.start}-${span.end}`)).toEqual(['right/only 0-30', 'left/only 0-30'])
    expect(run.stations['left/only'].finished).toBe(1)
    expect(run.stations['right/only'].finished).toBe(1)
  })

  it('I4: at most three levels deep, and a diagram is never entered from inside itself', () => {
    const level = (next?: string) => ({ shapes: [{ id: 'step', takes: 10, ...(next ? { inside: next } : {}) }] as ShapeSpec[], connectors: [] })
    const doc = factoryDoc([{ id: 'src', role: 'source' }, { id: 'door', inside: 'd1' }], [flow('e1', 'src', 'door')], { d1: level('d2'), d2: level('d3'), d3: level('d4'), d4: level() })
    const graph = readFactory(doc)
    expect([...graph.stations.keys()]).toEqual(['src', 'door', 'door/step', 'door/step/step', 'door/step/step/step'])
    expect(graph.stations.get('door/step/step/step')?.inner).toBeUndefined()
    const run = simulate(graph, scenario())
    expect(spansOf(run, { kind: 'work' }).map((span) => `${span.at} ${span.end - span.start}`)).toEqual(['src 0', 'door 10', 'door/step 10', 'door/step/step 10', 'door/step/step/step 10'])
    // A diagram whose shape opens the same diagram again: the second time it is a plain shape.
    const loop = readFactory(factoryDoc([{ id: 'src', role: 'source' }, { id: 'door', inside: 'self' }], [flow('e1', 'src', 'door')], { self: level('self') }))
    expect([...loop.stations.keys()]).toEqual(['src', 'door', 'door/step'])
    expect(simulate(loop, scenario()).stopped).toBe('finished')
  })

  it('I5: a step of a told scenario may name a connector of an inner diagram', () => {
    const graph = readFactory(factoryDoc(outer(), outerLines, { in: inside() }))
    const steps: ScenarioStep[] = [
      { id: 'a', hops: [{ edge: 'e1' }], say: 'It goes to the build step.' },
      { id: 'b', hops: [{ edge: 'i1', diagram: 'in' }], say: 'Inside, the build starts.' },
      { id: 'c', hops: [{ edge: 'i2', diagram: 'in' }], say: 'Then the tests.' },
      { id: 'd', hops: [{ edge: 'no' }], say: 'They fail.' },
    ]
    const run = simulate(graph, scenario({ steps }))
    expect(spansOf(run, { kind: 'move' }).map((span) => `${span.at}:${span.step}`)).toEqual(['e1:a', 'door/i1:b', 'door/i2:c', 'no:d'])
    // The story says the work leaves by the connector for failed, so that is how the visit to the doorway ends.
    expect(story(run)).toBe('work src 0 > move e1 0 > work door 0-60 failed > work door/start 0 > move door/i1 0 > work door/build 0-40 done > move door/i2 40 > work door/test 40-60 passed > move no 60 > work bad 60 done')
    expect(run.marks).toEqual([])
  })

  it('I6: while work is inside, the record has it at the doorway and at the inner shape, so both pictures can be drawn', () => {
    const graph = readFactory(factoryDoc(outer(), outerLines, { in: inside() }))
    const run = simulate(graph, scenario())
    const at30 = run.spans.filter((span) => span.kind !== 'move' && span.start <= 30 && span.end > 30).map((span) => span.at)
    expect(at30).toEqual(['door', 'door/build'])
    expect(run.stations.door).toMatchObject({ arrived: 1, finished: 1, outcomes: { passed: 1 } })
    expect(run.stations['door/build']).toMatchObject({ arrived: 1, finished: 1, worked: 40 })
  })

  it('I7: readFactory with a root runs one inner diagram alone, as if it were the main one', () => {
    const doc = factoryDoc(outer(), outerLines, { in: inside() })
    const alone = readFactory(doc, { root: 'in' })
    expect([...alone.stations.keys()]).toEqual(['start', 'build', 'test'])
    expect(alone.entries).toEqual(['start'])
    expect(alone.stations.get('build')).toMatchObject({ diagram: 'in', parent: null })
    expect(alone.basis).not.toBe(readFactory(doc).basis)
    const run = simulate(alone, scenario({ load: 'stream', clock: { lasts: 60 } }))
    // Run alone, its own source sends: the lead and its first at 0, then one every 5 s.
    expect(casesOf(run).length).toBe(13)
    expect(story(run, 2)).toBe('work start 5 > move i1 5 > work build 5-45 done > move i2 45 > work test 45-60')
    expect(readFactory(doc, { root: 'nothing' }).stations.size).toBe(0)
  })

  it('a batch inside a doorway: work that became part of another does not come out, and the door is free again', () => {
    const batch = { shapes: [{ id: 'gather', gathers: 2, takes: 10 }, { id: 'after', takes: 5 }] as ShapeSpec[], connectors: [flow('i1', 'gather', 'after')] }
    const graph = readFactory(factoryDoc([{ id: 'src', role: 'source' }, { id: 'door', workers: 2, inside: 'in' }, { id: 'end' }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'end')], { in: batch }))
    const run = simulate(graph, scenario({ starts: [at('src', 0), at('src', 20), at('src', 100), at('src', 100)] }))
    expect(run.items.map((item) => [item.fate, item.into, item.count])).toEqual([
      ['done', null, 2],
      ['merged', 0, 1],
      ['done', null, 2],
      ['merged', 2, 1],
    ])
    expect(run.stopped).toBe('finished')
    expect(recordFaults(run, graph)).toEqual([])
    expect(run.ended).toBeLessThan(DAY)
  })
})

describe('T7: the owner`s case, a story that stays outside a shape with a diagram inside', () => {
  // "Ticket to merged pull request" as it ships, told (fourteen steps, none of them inside), with the diagram the
  // owner's agent drew inside "CI pipeline": Build, Lint, Unit tests, Integration tests, in a line. The story
  // comes to CI pipeline twice. As built, each visit ended inside at the entry shape: only Build ran.
  const owned = () => {
    const doc = ticketToPullRequest()
    const ci = Object.values(doc.nodes).find((node) => node.label === 'CI pipeline') as NodeItem
    const inner: ShapeSpec[] = [
      { id: 'build', label: 'Build', by: 'code', takes: 120 },
      { id: 'lint', label: 'Lint', by: 'code', takes: 30 },
      { id: 'unit', label: 'Unit tests', by: 'code', takes: 90, cost: 0.02, outcomes: { passed: 0.9, failed: 0.1 } },
      { id: 'integration', label: 'Integration tests', by: 'code', takes: 132, cost: 0.05, outcomes: { passed: 0.9, failed: 0.1 } },
    ]
    const lines = [flow('b1', 'build', 'lint'), flow('b2', 'lint', 'unit'), flow('b3', 'unit', 'integration')]
    const drawn = factoryDoc(inner, lines)
    const layer = { ...doc.layers[0], id: 'g1-layer' }
    for (const node of Object.values(drawn.nodes)) node.layerId = layer.id
    doc.diagrams = { ...doc.diagrams, g1: { id: 'g1', name: 'Inside CI pipeline', layers: [layer], groundLayerId: layer.id, nodes: drawn.nodes, edges: drawn.edges, views: [] } }
    ci.explodesTo = 'g1'
    // "…and CI goes red once": the example's told scenario that comes to CI pipeline twice (the one with most steps).
    const told = [...factoryOf(doc).scenarios].sort((a, b) => b.steps.length - a.steps.length)[0] as Scenario
    return { doc, ci: ci.id, told }
  }
  const INSIDE = ['build', 'lint', 'unit', 'integration']

  it('T7: both visits to CI pipeline run all four inner shapes, and each stay is the whole inside', () => {
    const { doc, ci, told } = owned()
    const graph = readFactory(doc)
    expect(told.steps.some((step) => step.hops.some((hop) => hop.diagram !== undefined))).toBe(false)
    const run = simulate(graph, told, { part: 'lead' })
    expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
    expect(run.marks.filter((mark) => mark.kind === 'problem')).toEqual([])
    expect(checkScenario(graph, told).filter((problem) => problem.code === 'stepCannotHappen')).toEqual([])
    // The story comes to CI pipeline twice, and leaves it as it says: failed the first time, passed the second (T2).
    const stays = spansOf(run, { at: ci, kind: 'work' })
    // (To a thousandth: the agent's visits before it are sums of stretches of work that are not whole seconds.)
    const length = (span: { start: number; end: number }): number => Math.round((span.end - span.start) * 1000) / 1000
    expect(stays.map((span) => [span.lap, span.outcome, length(span)])).toEqual([[1, 'failed', 372], [2, 'passed', 372]])
    // Each time all four inner shapes work, one after the other, for as long as each takes.
    for (const stay of stays) {
      const inside = run.spans.filter((span) => span.kind === 'work' && span.at.startsWith(`${ci}/`) && span.start >= stay.start && span.end <= stay.end)
      expect(inside.map((span) => [span.at, length(span)])).toEqual(INSIDE.map((id, index) => [`${ci}/${id}`, [120, 30, 90, 132][index]]))
      // What happens inside rides in the beat of the step that brought the work to the doorway.
      expect(new Set(inside.map((span) => span.step)).size).toBe(1)
    }
    expect(spansOf(run, { at: `${ci}/integration`, kind: 'work' }).length).toBe(2)
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('T7: the story costs what the inside costs, and takes its time: 2 × 372 s and 2 × $0.07 more than with nothing inside', () => {
    const { doc, ci, told } = owned()
    const withInside = simulate(readFactory(doc), told, { part: 'lead' })
    const plain = ticketToPullRequest()
    const without = simulate(readFactory(plain), told, { part: 'lead' })
    const took = (run: ReturnType<typeof simulate>) => spansOf(run, { at: ci, kind: 'work' }).reduce((sum, span) => sum + (span.end - span.start), 0)
    expect(took(withInside)).toBeCloseTo(2 * 372, 6)
    expect(spansOf(withInside, { at: `${ci}/unit`, kind: 'work' }).map((span) => span.cost)).toEqual([0.02, 0.02])
    const insideCost = withInside.spans.filter((span) => span.at.startsWith(`${ci}/`)).reduce((sum, span) => sum + (span.cost ?? 0), 0)
    expect(insideCost).toBeCloseTo(0.14, 6)
    // Nothing else about the story moved: the same steps happened, in the same order.
    const stepsOf = (run: ReturnType<typeof simulate>) => spansOf(run, { kind: 'move' }).filter((span) => !span.at.startsWith(`${ci}/`)).map((span) => `${span.at} ${span.step}`)
    expect(stepsOf(withInside)).toEqual(stepsOf(without))
    expect(took(without)).toBeGreaterThan(0)
  })
})
