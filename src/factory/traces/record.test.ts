import { describe, expect, it } from 'vitest'
import { parseRun, serializeRun } from '../../model/validate'
import type { FactoryRun } from '../../model/types'
import { readFactory, readRun, simulate, totalsOf } from '../engine'
import { recordFaults } from '../engine/testkit'
import { traceOf } from '../observe'
import { agentSays, modelSays, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { placeTrace, readTrace, recordOf } from './index'
import { drawing, fileOf, leftOf, recorded, refusalOf, sample } from './testkit'
import type { TraceReading } from './types'

// Every sample is MADE UP (fixtures/MADE-UP.txt): no system wrote it.

const FIRST = 'agent-3-model-2-tool.otlp.json'
const TWIN = 'agent-3-model-2-tool.lenient.otlp.json'
const HAND_OFF = 'two-agents-hand-off.otlp.jsonl'

/** The drawing of the second sample: two agents, the first calls the second; each asks Bedrock; Billing agent calls its tool. */
const twoAgents = (opts: Parameters<typeof drawing>[0] = {}) =>
  drawing({
    without: ['agent', 'search', 'send', ...(opts.without ?? [])],
    more: [
      ['triage', 'Triage agent', 'ephemeral-agent'],
      ['billing', 'Billing agent', 'ephemeral-agent'],
      ['lookup', 'lookup_invoice', 'mcp-server'],
    ],
    ways: [
      ['t1', 'triage', 'bedrock', 'call'],
      ['t2', 'triage', 'billing', 'call'],
      ['b1', 'billing', 'bedrock', 'call'],
      ['b2', 'billing', 'lookup', 'call'],
    ],
  })

const works = (run: FactoryRun) => run.items.filter((item) => item.parent === null)
const workSpans = (run: FactoryRun) => run.spans.filter((span) => span.kind === 'work')
const moves = (run: FactoryRun) => run.spans.filter((span) => span.kind === 'move')

/** A record goes through a file and comes back as it was, and holds what the engine's own records hold. */
function sound({ run }: TraceReading, doc = drawing()): void {
  expect(parseRun(serializeRun(run))).toEqual(run)
  expect(recordFaults(run, readFactory(doc))).toEqual([])
}

describe('OTLP, good files', () => {
  it('reads the first sample: 1 piece of work, 6 spans, 42.5 s, tokens once, nothing failed, cost not known', () => {
    const { file, reading, graph } = recorded(sample(FIRST), FIRST)
    const { run, report } = reading
    expect(file.spans).toHaveLength(6)
    expect(file.startedAt).toBe('2026-11-21T14:02:00.000Z')
    expect(works(run)).toHaveLength(1)
    expect(run.ended).toBe(42.5)
    expect(run.source).toBe('recorded')
    // The agent's span repeats the sum of its model calls: 12,300 would be wrong.
    expect(report.recorded.tokens).toEqual({ in: 6150, out: 890, other: 0 })
    expect(run.totals.tokens).toBe(7040)
    expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0, cost: 0 })
    expect(report.recorded.unknown).toEqual(['cost'])
    expect(run.marks).toEqual([])
    expect(report.recorded).toMatchObject({ traces: 1, spans: 6, placed: 6, shapes: 4, from: 'otlp', file: FIRST, startedAt: '2026-11-21T14:02:00.000Z' })
    // The agent's visit and its five calls, in the order they were made, each with its own time.
    expect(workSpans(run).map((span) => [span.at, span.start, span.end, span.tokens])).toEqual([
      ['agent', 0, 42.5, undefined],
      ['bedrock', 0.4, 6.9, 2060],
      ['search', 7, 9.3, undefined],
      ['bedrock', 9.4, 18.1, 2310],
      ['send', 18.2, 19, undefined],
      ['bedrock', 19.1, 42.3, 2670],
    ])
    expect(run.items.map((item) => [item.id, item.parent, item.call, item.kinds[0][1], item.fate])).toEqual([
      // What the first shape makes: an agent of the catalogue makes a task.
      [0, null, false, 'task', 'done'],
      [1, 0, true, 'model-call', 'done'],
      [2, 0, true, 'tool-call', 'done'],
      [3, 0, true, 'model-call', 'done'],
      [4, 0, true, 'tool-call', 'done'],
      [5, 0, true, 'model-call', 'done'],
    ])
    expect(run.items[0].label).toBe('Support agent 563fa330')
    // Every call has a way out and a way back along its connector.
    expect(moves(run).map((span) => [span.at, span.start, span.back === true])).toEqual([
      ['c1', 0.4, false],
      ['c1', 6.9, true],
      ['c2', 7, false],
      ['c2', 9.3, true],
      ['c1', 9.4, false],
      ['c1', 18.1, true],
      ['c3', 18.2, false],
      ['c3', 19, true],
      ['c1', 19.1, false],
      ['c1', 42.3, true],
    ])
    expect(report.said[workSpans(run)[1].id]).toBe('chat example-model-1')
    expect(report.traces).toEqual([{ id: 'c404392e64527e582481d343563fa330', name: 'Support agent', start: 0, length: 42.5, spans: 6, item: 0 }])
    expect(totalsOf(run, graph)).toEqual(run.totals)
    sound(reading)
  })

  it('reads the lenient twin the same, figure for figure and item for item, though its spans are in reverse', () => {
    const first = recorded(sample(FIRST), FIRST).reading
    const twin = recorded(sample(TWIN), TWIN).reading
    expect(twin.run.items).toEqual(first.run.items)
    expect(twin.run.spans).toEqual(first.run.spans)
    expect(twin.run.totals).toEqual(first.run.totals)
    expect(twin.run.stations).toEqual(first.run.stations)
    expect(twin.report.said).toEqual(first.report.said)
    expect({ ...twin.report.recorded, file: '' }).toEqual({ ...first.report.recorded, file: '' })
    // The same record but for its id and the scenario's, and for the name of the file it was read from (which
    // the scenario and the record's own facts say).
    expect(twin.run.id).not.toBe(first.run.id)
    const { id: _a, scenario: _b, recorded: twinFacts, ...rest } = twin.run
    const { id: _c, scenario: _d, recorded: firstFacts, ...same } = first.run
    expect(rest).toEqual(same)
    expect({ ...twinFacts, file: '' }).toEqual({ ...firstFacts, file: '' })
    expect([firstFacts?.file, twinFacts?.file]).toEqual([FIRST, TWIN])
    sound(twin)
  })

  it('takes the usage off the model calls: the agent\'s own count is used', () => {
    const bare = sample(FIRST).replace(/\{\s*"key": "gen_ai\.usage\.(input|output)_tokens",\s*"value": \{\s*"intValue": "(?!6150|890)\d+"\s*\}\s*\},?/g, '')
    const { reading } = recorded(bare.replace(/,(\s*\])/g, '$1'), FIRST)
    expect(reading.report.recorded.tokens).toEqual({ in: 6150, out: 890, other: 0 })
    expect(workSpans(reading.run)[0]).toMatchObject({ at: 'agent', tokens: 7040 })
  })

  it('reads two lines out of order: 9 spans, 31.0 s, one visit to Billing agent, one failed call', () => {
    const doc = twoAgents()
    const { file, reading } = recorded(sample(HAND_OFF), HAND_OFF, doc)
    const { run, report } = reading
    expect(file.spans).toHaveLength(9)
    expect(run.ended).toBe(31)
    expect(report.recorded.tokens).toEqual({ in: 4200, out: 650, other: 0 })
    expect(works(run)).toHaveLength(1)
    // Two agents, not three: the client span, the web framework's span and the agent's own are ONE visit.
    const visits = workSpans(run).filter((span) => span.at === 'billing')
    expect(visits).toHaveLength(1)
    expect(visits[0]).toMatchObject({ start: 5, end: 30.5 })
    expect(moves(run).filter((span) => span.at === 't2').map((span) => [span.start, span.back === true])).toEqual([[5, false], [30.5, true]])
    // "POST /invocations" stands on Billing agent by its service's name: a guess, inside that visit.
    expect(report.rows.find((row) => row.name === 'POST /invocations')).toMatchObject({ what: 'step', shape: 'billing', how: 'service', guess: true, spans: 1 })
    expect(report.recorded).toMatchObject({ spans: 9, placed: 9, shapes: 4 })
    // One failed call, with its words.
    const failed = run.items.filter((item) => item.fate === 'failed')
    expect(failed).toHaveLength(1)
    expect(failed[0]).toMatchObject({ call: true, born: 11.1, ended: 13 })
    expect(run.marks).toEqual([{ time: 13, kind: 'problem', at: 'lookup', item: failed[0].id, say: 'Invoice service timed out' }])
    expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0 })
    sound(reading, doc)
    // The lines swapped: the same record but for its id.
    const [one, two] = sample(HAND_OFF).split('\n')
    const swapped = recorded(`${two}\n${one}\n`, HAND_OFF, doc).reading
    expect(swapped.run.items).toEqual(run.items)
    expect(swapped.run.spans).toEqual(run.spans)
    expect(swapped.run.marks).toEqual(run.marks)
  })

  it('keeps a count that came as a total alone as a third sum, in the record and in no other', () => {
    const text = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') },
      { name: 'chat example-model-1', from: 100, to: 900, parent: 0, says: { ...modelSays('example-model-1'), 'gen_ai.usage.total_tokens': 500 } },
      { name: 'chat example-model-1', from: 1000, to: 1900, parent: 0, says: { ...modelSays('example-model-1', 300, 40), 'gen_ai.usage.total_tokens': 340 } },
    ])
    const { run, report } = recorded(text, 'total.json').reading
    expect(report.recorded.tokens).toEqual({ in: 300, out: 40, other: 500 })
    expect(run.totals.tokens).toBe(840)
    expect(workSpans(run).map((span) => span.tokens)).toEqual([undefined, 500, 340])
  })
})

describe('the record', () => {
  it('gives the same record back from a file for a name with a tab, of 300 characters, and ".json" alone', () => {
    const names: Array<[string, string]> = [
      ['a\tb.json', 'a b'],
      [`${'n'.repeat(300)}.json`, 'n'.repeat(200)],
      ['.json', 'A recorded run'],
      [FIRST, 'agent-3-model-2-tool.otlp'],
    ]
    for (const [name, title] of names) {
      const reading = recorded(sample(FIRST), name).reading
      expect(reading.run.scenario.name).toBe(title)
      expect(reading.run.scenario.id).toBe(`recorded:${reading.run.id.slice(2)}`)
      sound(reading)
    }
  })

  it('keeps the base name of a file only, should a path be handed in', () => {
    for (const path of ['/home/someone/secret-project/last-night.otlp.json', 'C:\\Users\\someone\\secret-project\\last-night.otlp.json']) {
      const { run, report } = recorded(sample(FIRST), path).reading
      expect(report.recorded.file).toBe('last-night.otlp.json')
      expect(run.scenario.name).toBe('last-night.otlp')
      expect(JSON.stringify({ run, report })).not.toMatch(/someone|secret-project/)
    }
  })

  it('writes every field of the run and of its scenario', () => {
    const { run } = recorded(sample(FIRST), FIRST).reading
    expect(run).toMatchObject({ format: 'superglass-run', version: 1, source: 'recorded', seed: 0, asDrawn: false, part: 'load', stopped: 'finished', checks: [] })
    expect(run.id).toMatch(/^r_[a-z0-9]+$/)
    // 21 November 2026 is a Saturday: the clock's day 5 (0 is Monday), at 14:02 UTC.
    expect(run.scenario).toMatchObject({ load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 5, lasts: 0, seed: 0 } })
    expect(run.scenario.clock.hour).toBeCloseTo(14 + 2 / 60, 9)
    expect(run.scenario.about).toBe('agent-3-model-2-tool.otlp.json: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s.')
    expect(run.names).toMatchObject({ agent: 'Support agent', bedrock: 'Bedrock', search: 'search_orders', send: 'send_reply' })
    expect(Object.keys(run.names).sort()).toEqual(['agent', 'bedrock', 'c1', 'c2', 'c3', 'search', 'send'])
  })

  it('gives the engine\'s reader its beats, in order', () => {
    const { reading, graph } = recorded(sample(FIRST), FIRST)
    const reader = readRun(reading.run, graph)
    expect(reader.beats()[0].say).toBe('Support agent asks Bedrock: a model call.')
    expect(reader.beats({ calls: 'each' }).map((beat) => beat.say)).toEqual([
      'Support agent asks Bedrock: a model call.',
      'Support agent asks search_orders: a tool call.',
      'Support agent asks Bedrock: a model call.',
      'Support agent asks send_reply: a tool call.',
      'Support agent asks Bedrock: a model call.',
    ])
    expect(reader.cases()).toHaveLength(1)
    expect(reader.cases()[0]).toMatchObject({ name: 'Support agent 563fa330', fate: 'done' })
  })

  it('makes no move where no connector is drawn, and counts the pair', () => {
    const doc = drawing({ without: ['c1'] })
    const { reading } = recorded(sample(FIRST), FIRST, doc)
    expect(moves(reading.run).some((span) => span.at === 'c1')).toBe(false)
    expect(workSpans(reading.run).filter((span) => span.at === 'bedrock')).toHaveLength(3)
    expect(reading.report.recorded.noConnector).toEqual([{ from: 'agent', to: 'bedrock', times: 3, as: 'call', drawn: 'none' }])
    // No span is at an id that is gone.
    sound(reading, doc)
  })

  it('says when the connector is drawn the other way round', () => {
    const doc = drawing({ turned: ['c1'] })
    const { reading } = recorded(sample(FIRST), FIRST, doc)
    expect(reading.report.recorded.noConnector).toEqual([{ from: 'agent', to: 'bedrock', times: 3, as: 'call', drawn: 'other-way' }])
    expect(moves(reading.run).some((span) => span.at === 'c1')).toBe(false)
    sound(reading, doc)
  })

  it('leaves a span with no shape out of every item, lists its row, and keeps the tokens', () => {
    const doc = drawing({ without: ['search'] })
    const { reading } = recorded(sample(FIRST), FIRST, doc)
    const { run, report } = reading
    expect(run.items).toHaveLength(5)
    expect(run.spans.some((span) => span.at === 'search' || span.at === 'c2')).toBe(false)
    expect(report.rows.find((row) => row.name === 'search_orders')).toMatchObject({ shape: null, how: 'none', spans: 1 })
    expect(report.recorded).toMatchObject({ spans: 6, placed: 5, shapes: 3, tokens: { in: 6150, out: 890, other: 0 } })
    expect(run.totals.tokens).toBe(7040)
    sound(reading, doc)
  })

  it('adds the tokens of a span with no shape to the nearest placed span over it', () => {
    // The model has no shape here: its calls' tokens are the agent's visit's.
    const doc = drawing({ without: ['bedrock'] })
    const { run, report } = recorded(sample(FIRST), FIRST, doc).reading
    expect(workSpans(run)[0]).toMatchObject({ at: 'agent', tokens: 7040 })
    expect(report.recorded).toMatchObject({ placed: 3, tokens: { in: 6150, out: 890, other: 0 } })
  })

  it('keeps a span placed on a shape of the concept traces as a row of Observe\'s trace, with its own time', () => {
    const doc = drawing({ concepts: { bedrock: 'traces' } })
    const { reading, graph } = recorded(sample(FIRST), FIRST, doc, { choices: new Map([['example-model-1', 'bedrock']]) })
    const { run } = reading
    // A call is never of the kind "trace": Observe would give it no row and hand its spans to its caller.
    expect(run.items.filter((item) => item.call).map((item) => item.kinds[0][1])).toEqual(['tool-call', 'tool-call', 'tool-call', 'tool-call', 'tool-call'])
    const trace = traceOf(run, graph, readRun(run, graph), 0, { fold: false })
    const rows = [...trace.rows.values()].filter((row) => row.station === 'bedrock')
    expect(rows.map((row) => [row.start, row.end])).toEqual([[0.4, 6.9], [9.4, 18.1], [19.1, 42.3]])
    sound(reading, doc)
  })

  it('makes the record of ONE trace of a file, with its own 0', () => {
    const text = sample('broken-parent-missing.otlp.json')
    const whole = recorded(text, 'two.json').reading
    expect(whole.run.scenario.load).toBe('stream')
    expect(works(whole.run)).toHaveLength(2)
    const second = whole.report.traces[1]
    expect(second).toMatchObject({ start: 20, length: 3, spans: 1, item: works(whole.run)[1].id })
    const { run, report } = recorded(text, 'two.json', drawing(), { only: second.id }).reading
    expect(works(run)).toHaveLength(1)
    expect(run.scenario.load).toBe('one')
    expect(run.items[0].born).toBe(0)
    expect(run.ended).toBe(3)
    expect(report.recorded).toMatchObject({ startedAt: '2026-11-21T14:02:20.000Z', traces: 1, spans: 1, placed: 1 })
    expect(run.id).not.toBe(whole.run.id)
    sound({ run, report })
    expect(refusalOf(recordOf(fileOf(text), placeTrace(fileOf(text), readFactory(drawing())), readFactory(drawing()), drawing(), { only: 'no-such-id' })).why).toBe('noSuchTrace')
  })

  it('refuses a file of which nothing is placed, with the table so that the door can ask', () => {
    const doc = drawing({ without: ['agent', 'bedrock', 'search', 'send'], more: [['other', 'Something else', 'ephemeral-agent']] })
    const refusal = refusalOf(readTrace(sample(FIRST), FIRST, doc))
    expect(refusal.why).toBe('nothingPlaced')
    expect(refusal.report?.rows.map((row) => [row.what, row.name, row.spans, row.shape])).toEqual([
      ['agent', 'Support agent', 1, null],
      ['model', 'example-model-1', 3, null],
      ['tool', 'search_orders', 1, null],
      ['tool', 'send_reply', 1, null],
    ])
    expect(refusal.report?.recorded).toMatchObject({ spans: 6, placed: 0, shapes: 0, traces: 1 })
    // The file's own length is said of it all the same; there is no record to have one.
    expect(refusal.report?.length).toBe(42.5)
    expect(refusal.report?.ended).toBe(0)
  })

  it('makes stops of one item with a hand-off between them, and a call of a stop that was open', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Triage agent', from: 0, to: 4000, says: agentSays('Triage agent') },
      { name: 'invoke_agent Billing agent', from: 5000, to: 9000, says: agentSays('Billing agent') },
      { name: 'invoke_agent Triage agent', from: 9500, to: 9900, says: agentSays('Triage agent') },
      { name: 'execute_tool lookup_invoice', from: 9600, to: 9700, says: toolSays('lookup_invoice') },
    ]
    const doc = drawing({
      without: ['agent', 'search', 'send', 'bedrock'],
      more: [['triage', 'Triage agent', 'ephemeral-agent'], ['billing', 'Billing agent', 'ephemeral-agent'], ['lookup', 'lookup_invoice', 'mcp-server']],
      ways: [['h1', 'triage', 'billing', 'flow'], ['x1', 'triage', 'lookup', 'call']],
    })
    const { reading } = recorded(otlpOf(spans), 'stops.json', doc)
    const { run, report } = reading
    expect(works(run)).toHaveLength(1)
    expect(run.spans.filter((span) => span.item === 0).map((span) => [span.kind, span.at, span.start, span.lap])).toEqual([
      ['work', 'triage', 0, 1],
      ['move', 'h1', 5, undefined],
      ['work', 'billing', 5, 1],
      ['work', 'triage', 9.5, 2],
    ])
    // Back from Billing agent to Triage agent no connector is drawn: counted, and said to be the other way round.
    expect(report.recorded.noConnector).toEqual([{ from: 'billing', to: 'triage', times: 1, as: 'hand-off', drawn: 'other-way' }])
    // The tool began while the last stop was open: a call of that stop with no way drawn.
    expect(run.items[1]).toMatchObject({ parent: 0, call: true, born: 9.6 })
    expect(run.spans.filter((span) => span.item === 1).map((span) => span.kind)).toEqual(['work'])
    sound(reading, doc)
  })

  it('reads an engine\'s record written out as OTLP back with the same shapes, parents and moves', () => {
    const doc = drawing()
    const graph = readFactory(doc)
    const made = simulate(graph, { id: 's', name: 'One', about: '', load: 'one', starts: [{ at: { node: 'agent' }, when: 0 }], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }, { part: 'load' })
    const kept = made.spans.filter((span) => span.kind === 'work' && span.via === undefined)
    const index = new Map(made.items.map((item) => [item.id, kept.findIndex((span) => span.item === item.id)]))
    const text = otlpOf(
      kept.map((span) => {
        const item = made.items.find((one) => one.id === span.item) as FactoryRun['items'][number]
        const name = made.names[span.at]
        return {
          name,
          from: span.start * 1000,
          to: span.end * 1000,
          ...(item.parent === null ? {} : { parent: index.get(item.parent) }),
          says: { 'superglass.shape': span.at },
        }
      }),
    )
    const { run } = recorded(text, 'engine.json', doc).reading
    const shapeOfItem = (record: FactoryRun, id: number) => record.spans.find((span) => span.item === id && span.kind === 'work')?.at
    const tree = (record: FactoryRun) => record.items.map((item) => [shapeOfItem(record, item.id), item.parent === null ? null : shapeOfItem(record, item.parent), item.call])
    expect(tree(run).sort()).toEqual(tree(made).sort())
    expect(moves(run).map((span) => [span.at, span.back === true]).sort()).toEqual(moves(made).map((span) => [span.at, span.back === true]).sort())
    expect(leftOf(recorded(text, 'engine.json', doc).reading.report.left, 'parent')).toBe(0)
  })
})

describe('every sample', () => {
  it('gives a record that comes back from a file as it was, and that holds together as the engine\'s do', () => {
    const doc = drawing({ more: [['triage', 'Triage agent', 'ephemeral-agent'], ['billing', 'Billing agent', 'ephemeral-agent'], ['lookup', 'lookup_invoice', 'mcp-server']], ways: [['t2', 'triage', 'billing', 'call'], ['b2', 'billing', 'lookup', 'call']] })
    const graph = readFactory(doc)
    const names = [FIRST, TWIN, HAND_OFF, 'broken-cut-short.otlp.jsonl', 'broken-hostile-names.otlp.json', 'broken-ids.otlp.json', 'broken-long-name.otlp.json', 'broken-parent-missing.otlp.json', 'broken-times.otlp.json']
    for (const name of names) {
      const { run } = recorded(sample(name), name, doc, name.includes('hostile') ? { choices: new Map([['toString', 'agent']]) } : undefined).reading
      expect(parseRun(serializeRun(run)), name).toEqual(run)
      expect(recordFaults(run, graph), name).toEqual([])
      expect(totalsOf(run, graph), name).toEqual(run.totals)
      // Never made: a wait, a hold, a unit in use, who did it, a step, flawed work, work dropped or merged.
      expect(run.spans.every((span) => (span.kind === 'work' || span.kind === 'move') && span.via === undefined && span.by === undefined && span.step === undefined && span.reason === undefined), name).toBe(true)
      expect(run.items.every((item) => item.flawed === undefined && item.into === null && item.fate !== 'dropped' && item.fate !== 'merged'), name).toBe(true)
      expect(run.totals.time.inLine + run.totals.time.forPeople + run.totals.time.closed + run.totals.time.held + run.totals.time.forMachines, name).toBe(0)
    }
  })

  it('lists the first runs of a file and the first pairs with no connector, and counts the rest', () => {
    const lines = Array.from({ length: 5 }, (_, i) =>
      otlpOf(
        [
          { name: 'invoke_agent Support agent', from: i * 1000, to: i * 1000 + 500, says: agentSays('Support agent') },
          { name: `execute_tool tool_${i}`, from: i * 1000 + 100, to: i * 1000 + 200, parent: 0, says: toolSays(`tool_${i}`) },
        ],
        { trace: `0${i}` },
      ),
    )
    const more: Array<[string, string, string]> = Array.from({ length: 5 }, (_, i) => [`t${i}`, `tool_${i}`, 'mcp-server'])
    // The lines in another order than the runs began: the list is in the order of time all the same.
    const { run, report } = recorded([lines[3], lines[0], lines[4], lines[2], lines[1]].join('\n'), 'day.jsonl', drawing({ more }), { limits: { traces: 3, pairs: 2 } }).reading
    expect(run.items.filter((item) => item.parent === null)).toHaveLength(5)
    expect(report.traces.map((trace) => [trace.id, trace.start, trace.length, trace.item])).toEqual([['00', 0, 0.5, 0], ['01', 1, 0.5, 2], ['02', 2, 0.5, 4]])
    expect(report.recorded.noConnector).toHaveLength(2)
    expect(report.left).toEqual([{ what: 'pairs', count: 3, limit: 2 }])
    expect(report.recorded.traces).toBe(5)
  })

  it('leaves a piece of work open whose stop never ended, and marks a failure the trace has no words for', () => {
    const text = otlpOf([
      { name: 'invoke_agent Support agent', from: 0, says: agentSays('Support agent') },
      { name: 'execute_tool search_orders', from: 100, to: 900, parent: 0, says: toolSays('search_orders'), status: { code: 2 } },
    ])
    const { run, report } = recorded(text, 'open.json').reading
    expect(run.items.map((item) => [item.fate, item.ended, item.outcome])).toEqual([['open', null, 'done'], ['failed', 0.9, 'failed']])
    expect(run.spans.filter((span) => span.kind === 'work').map((span) => [span.at, span.start, span.end, span.outcome])).toEqual([['agent', 0, 0.9, undefined], ['search', 0.1, 0.9, 'failed']])
    expect(run.marks).toEqual([{ time: 0.9, kind: 'problem', at: 'search', item: 1, say: 'Failed: the trace has no words for it.' }])
    expect(run.totals).toMatchObject({ started: 1, done: 0, open: 1 })
    expect(report.traces[0].length).toBe(null)
    expect(parseRun(serializeRun(run))).toEqual(run)
  })
})
