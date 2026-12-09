import { describe, expect, it } from 'vitest'
import { parseRun, serializeRun } from '../../model/validate'
import type { FactoryRun } from '../../model/types'
import { readFactory, readRun } from '../engine'
import { recordFaults } from '../engine/testkit'
import { traceOf } from '../observe'
import { agentSays, modelSays, otlpOf, spansOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { placeTrace, readTrace, readTraceFile, refuse, sayFigures, sayFile, sayLeft, sayNoConnector, sayNoShape, sayPlaced, sayTooLarge, TRACE_NAMES_FACT } from './index'
import { drawing, fileOf, recorded, refusalOf, sample } from './testkit'
import { TRACE_LIMITS } from './limits'
import type { PlaceOptions, TraceReading } from './types'

// What the first independent check of this folder found, each held here. Every file is MADE UP.

const FIRST = 'agent-3-model-2-tool.otlp.json'
const refuseLimits = TRACE_LIMITS
const workSpans = (run: FactoryRun) => run.spans.filter((span) => span.kind === 'work')

function sound({ run }: TraceReading, doc = drawing()): void {
  expect(parseRun(serializeRun(run))).toEqual(run)
  expect(recordFaults(run, readFactory(doc))).toEqual([])
}

describe('a name is compared whole', () => {
  it('two names that are longer than they are kept, begin alike and are as long, are two rows, each on its own shape', () => {
    const base = 'x'.repeat(190)
    const one = `${base}${'a'.repeat(30)}`
    const two = `${base}${'b'.repeat(30)}`
    const doc = drawing({ more: [['one', one, 'mcp-server'], ['two', two, 'mcp-server']] })
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') },
      { name: 'p', from: 1000, to: 2000, parent: 0, says: toolSays(one) },
      { name: 'q', from: 3000, to: 4000, parent: 0, says: toolSays(two) },
      { name: 'r', from: 4100, to: 4200, parent: 0, says: toolSays(two) },
    ]
    const { file, reading } = recorded(otlpOf(spans), 'long.json', doc)
    // Kept alike, to the character, and each with the mark that tells it from the other.
    expect(file.spans[1].name).toBe(file.spans[2].name)
    expect(file.spans[1].name).toHaveLength(200)
    expect(file.spans[1].name.endsWith('… (220 characters)')).toBe(true)
    expect(file.spans[1].cut).not.toBe(file.spans[2].cut)
    expect(file.spans[2].cut).toBe(file.spans[3].cut)
    expect(file.spans[0].cut).toBeUndefined()
    const long = reading.report.rows.filter((row) => row.what === 'tool')
    expect(long.map((row) => [row.spans, row.shape, row.how])).toEqual([
      [1, 'one', 'name'],
      [2, 'two', 'name'],
    ])
    expect(long[0].key).not.toBe(long[1].key)
    expect(workSpans(reading.run).map((span) => span.at)).toEqual(['agent', 'one', 'two', 'two'])
    sound(reading, doc)
  })

  it('a name that is kept whole has the key it always had', () => {
    const file = fileOf(sample(FIRST))
    expect(placeTrace(file, readFactory(drawing())).rows.map((row) => row.key)).toEqual(['agent\nSupport agent', 'model\nexample-model-1', 'tool\nsearch_orders', 'tool\nsend_reply'])
  })
})

describe('the limit of names counts the names that ask', () => {
  // Two steps with no shape come first in the file; then the agent, a tool, and a tool that says its own shape.
  const spans: MadeSpan[] = [
    { name: 'step one', from: 0, to: 1000 },
    { name: 'step two', from: 1000, to: 2000 },
    { name: 'step three', from: 1500, to: 1800 },
    { name: 'invoke_agent Support agent', from: 2000, to: 9000, says: agentSays('Support agent') },
    { name: 'execute_tool search_orders', from: 3000, to: 4000, parent: 3, says: toolSays('search_orders') },
    { name: 'execute_tool other', from: 5000, to: 6000, parent: 3, says: { ...toolSays('other_tool'), 'superglass.shape': 'send' } },
  ]
  // Written by a service whose name is on no shape: a step is not placed by its service's name here.
  const text = otlpOf(spans, { service: 'web' })
  const limits = { names: 2 }
  const rowsOf = (doc = drawing(), opts: PlaceOptions = {}) => placeTrace(fileOf(text), readFactory(doc), { limits, ...opts }).rows.map((row) => [row.name, row.spans, row.shape, row.how, row.more ?? null])

  it('a name that a rule places has its row, wherever it stands in the file', () => {
    expect(rowsOf()).toEqual([
      ['step one', 1, null, 'none', null],
      ['step two', 1, null, 'none', null],
      ['Support agent', 1, 'agent', 'name', null],
      ['search_orders', 1, 'search', 'name', null],
      ['other_tool', 1, 'send', 'trace', null],
      ['', 1, null, 'none', 1],
    ])
  })

  it('the person\'s word and a name kept with the diagram win before the limit is asked', () => {
    // A step the person placed, and one they left out: both have their rows, and neither counts.
    expect(rowsOf(drawing(), { choices: new Map([['step three', 'agent']]), leftOut: ['step two'] })).toEqual([
      ['step one', 1, null, 'none', null],
      ['step two', 1, null, 'you', null],
      ['step three', 1, 'agent', 'you', null],
      ['Support agent', 1, 'agent', 'name', null],
      ['search_orders', 1, 'search', 'name', null],
      ['other_tool', 1, 'send', 'trace', null],
    ])
    expect(rowsOf(drawing({ facts: { send: { [TRACE_NAMES_FACT]: 'step three' } } }))[2]).toEqual(['step three', 1, 'send', 'kept', null])
  })

  it('a file whose agent is on the drawing is read, however many names stand before it', () => {
    const reading = readTrace(text, 'names.json', drawing(), { limits: { names: 1 } })
    const { run, report } = reading as TraceReading
    expect(workSpans(run).map((span) => span.at)).toEqual(['agent', 'search', 'send'])
    expect(report.recorded.cut.names).toBe(2)
    expect(sayNoShape(report.rows[report.rows.length - 1])).toBe('2 spans at 2 more names have no shape')
    expect(sayPlaced(report.recorded)).toBe('3 of 6 spans are placed on 3 shapes. 3 have no shape.')
    // With no shape for any of them the file is refused, and the table still holds the names a person can place.
    const refused = refusalOf(readTrace(text, 'names.json', drawing({ without: ['agent', 'search', 'send'] }), { limits: { names: 1 } }))
    expect(refused.why).toBe('nothingPlaced')
    expect(refused.report?.rows.map((row) => [row.name, row.more ?? null])).toEqual([['step one', null], ['', 5]])
  })

  it('the table is the same however the file lists its spans', () => {
    const doc = readFactory(drawing())
    const forward = placeTrace(fileOf(text), doc, { limits })
    const backward = placeTrace(fileOf(JSON.stringify({ resourceSpans: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: 'web' } }] }, scopeSpans: [{ spans: spansOf(spans).reverse() }] }] })), doc, { limits })
    expect(backward.rows).toEqual(forward.rows)
    expect(backward.hash).toBe(forward.hash)
  })
})

describe('what is said of a pair of shapes', () => {
  it('says of no pair that no connector is drawn there where one is that carries no work: it is listed as that', () => {
    for (const role of ['uses', 'link'] as const) {
      // The connector from the agent to Bedrock says that the agent uses it, or that they belong together.
      for (const turned of [false, true]) {
        const doc = drawing({ without: ['c1'], ways: [['u1', 'agent', 'bedrock', role]], turned: turned ? ['u1'] : [] })
        const { reading, graph } = recorded(sample(FIRST), FIRST, doc)
        // No move is made along it (nothing moves there), the three calls are in the record, and no sentence is false.
        expect(reading.run.spans.filter((span) => span.at === 'u1')).toEqual([])
        expect(workSpans(reading.run).filter((span) => span.at === 'bedrock')).toHaveLength(3)
        expect(reading.report.recorded.noConnector).toEqual([{ from: 'agent', to: 'bedrock', times: 3, as: 'call', drawn: 'no-work' }])
        expect(reading.report.recorded.noConnector.map((pair) => sayNoConnector(pair, graph))).toEqual(['The trace went from Support agent to Bedrock 3 times. A connector is drawn there, and it carries no work.'])
        sound(reading, doc)
      }
    }
    // With no connector at all the pair is counted, as it was.
    const { reading, graph } = recorded(sample(FIRST), FIRST, drawing({ without: ['c1'] }))
    expect(reading.report.recorded.noConnector.map((pair) => sayNoConnector(pair, graph))).toEqual(['The trace went from Support agent to Bedrock 3 times. No connector is drawn there.'])
  })

  it('still says "the other way round" where a connector that carries work runs back', () => {
    const doc = drawing({ without: ['c1'], ways: [['u1', 'agent', 'bedrock', 'uses'], ['back', 'bedrock', 'agent', 'call']] })
    const { reading } = recorded(sample(FIRST), FIRST, doc)
    expect(reading.report.recorded.noConnector).toEqual([{ from: 'agent', to: 'bedrock', times: 3, as: 'call', drawn: 'other-way' }])
  })
})

describe('never in silence', () => {
  it('says a line that is not JSON by its number: one, several, and more than are numbered', () => {
    expect(sayLeft({ what: 'line', count: 1, at: [4] })).toBe('1 line could not be read. The file may have been copied while it was being written. Line 4.')
    expect(sayLeft({ what: 'line', count: 3, at: [4, 9, 12] })).toBe('3 lines could not be read. The file may have been copied while it was being written. Lines 4, 9 and 12.')
    expect(sayLeft({ what: 'line', count: 10, at: [4, 9, 1200] })).toBe('10 lines could not be read. The file may have been copied while it was being written. Lines 4, 9, 1,200 and 7 more.')
    // With no number known, the sentence as it always was.
    expect(sayLeft({ what: 'line', count: 1 })).toBe('1 line could not be read. The file may have been copied while it was being written.')
    // From a file: the first ten are numbered, the rest counted.
    const good = otlpOf([{ name: 'invoke_agent Support agent', from: 0, to: 1000, says: agentSays('Support agent') }])
    const { reading } = recorded(`${good}\n${'not json\n'.repeat(12)}`, 'lines.jsonl')
    expect(sayLeft(reading.report.left[0])).toBe('12 lines could not be read. The file may have been copied while it was being written. Lines 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 and 2 more.')
  })

  it('says the tokens and the cost that only a span with no shape says, and does not call them "not in the trace"', () => {
    // The agent alone says the tokens and a cost (its model calls say none), and the agent has no shape.
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 42_500, says: { ...agentSays('Support agent'), 'gen_ai.usage.input_tokens': 6150, 'gen_ai.usage.output_tokens': 890, 'gen_ai.usage.cost': '0.42' } },
      { name: 'chat example-model-1', from: 200, to: 6700, parent: 0, says: modelSays('example-model-1') },
      { name: 'execute_tool search_orders', from: 7000, to: 9000, parent: 0, says: toolSays('search_orders') },
    ]
    const { reading } = recorded(otlpOf(spans), 'unplaced.json', drawing({ without: ['agent'] }))
    const { run, report } = reading
    expect(report.recorded.unknown).toEqual([])
    expect(report.recorded.tokens).toEqual({ in: 0, out: 0, other: 0 })
    expect(run.totals).toMatchObject({ tokens: 0, cost: 0 })
    expect(report.left).toEqual([
      { what: 'tokensNoShape', count: 7040 },
      { what: 'costNoShape', count: 0.42 },
    ])
    expect(report.left.map((one) => sayLeft(one))).toEqual(['7,040 tokens are at spans with no shape: they are not counted.', '$0.42 is at spans with no shape: it is not counted.'])
    // The record's own figures are what is placed: none of either. The two sentences above say where the rest is.
    expect(sayFigures(report)).toBe('9 s, 0 tokens, $0')
    sound(reading, drawing({ without: ['agent'] }))
    // Placed again, the same counts are the record's, and nothing is said.
    const placed = recorded(otlpOf(spans), 'placed.json').reading
    expect(placed.report.left).toEqual([])
    expect(placed.report.recorded.tokens).toEqual({ in: 6150, out: 890, other: 0 })
    expect(placed.run.totals.cost).toBe(0.42)
    // A file in which no span says any is still "not in the trace".
    const silent = recorded(otlpOf(spans.map((span) => ({ ...span, says: span.says && Object.fromEntries(Object.entries(span.says).filter(([key]) => !key.startsWith('gen_ai.usage.'))) }))), 'silent.json').reading
    expect(silent.report.recorded.unknown).toEqual(['cost', 'tokens'])
    expect(sayFigures(silent.report)).toBe('42.5 s, cost and tokens not in the trace')
  })

  it('says of a file of which nothing is placed what its spans say of tokens', () => {
    const refused = refusalOf(readTrace(sample(FIRST), FIRST, drawing({ without: ['agent', 'bedrock', 'search', 'send'] })))
    expect(refused.why).toBe('nothingPlaced')
    expect(refused.report?.recorded.unknown).toEqual(['cost'])
    expect(refused.report?.left.map((one) => sayLeft(one))).toEqual(['7,040 tokens are at spans with no shape: they are not counted.', '1 run of the file has no span on a shape: it is no piece of work here.'])
  })

  it('says two stops that ran side by side under a span with no shape: one is shown under the other', () => {
    const spans: MadeSpan[] = [
      { name: 'POST /chat', from: 0, to: 10_000 },
      { name: 'execute_tool search_orders', from: 1000, to: 6000, parent: 0, says: toolSays('search_orders') },
      { name: 'execute_tool send_reply', from: 2000, to: 5000, parent: 0, says: toolSays('send_reply') },
      { name: 'execute_tool search_orders', from: 2500, to: 3000, parent: 0, says: toolSays('search_orders') },
    ]
    const doc = drawing()
    // Written by a service whose name is on no shape, so that the span over the tools has none.
    const { reading, graph } = recorded(otlpOf(spans, { service: 'web' }), 'beside.json', doc)
    const { run, report } = reading
    // The picture: send_reply as a call of search_orders' visit, which the trace never said. So it is said.
    expect(run.items.map((item) => [item.id, item.parent, item.call])).toEqual([[0, null, false], [1, 0, true]])
    const rows = [...traceOf(run, graph, readRun(run, graph), 0, { fold: false }).rows.values()]
    expect(rows.filter((row) => row.station !== null).map((row) => [row.station, row.depth])).toEqual([['search', 1], ['send', 2]])
    // Two are shown so: the other tool, and the second span at search_orders, which is part of the open visit.
    expect(report.left).toEqual([{ what: 'under', count: 2 }])
    expect(sayLeft(report.left[0])).toBe('2 spans are shown under the span that was open when each began: no span over them has a shape.')
    expect(report.recorded.noConnector).toEqual([])
    sound(reading, doc)
  })

  it('counts a span whose parent is not in the file as before, and not twice', () => {
    const { reading } = recorded(sample('broken-parent-missing.otlp.json'), 'missing.json')
    expect(reading.report.left.filter((one) => one.what === 'under')).toEqual([])
    expect(reading.report.left.filter((one) => one.what === 'parent')).toHaveLength(1)
  })
})

describe('what a door needs before it reads a file\'s text', () => {
  it('passes the sentence of a file that is too large, and every refusal, on from the index', () => {
    expect(sayTooLarge()).toBe('This file is larger than Superglass reads as a recorded run: 64 MB of text at the most.')
    expect(sayTooLarge({ ...refuseLimits, text: 1000 })).toBe('This file is larger than Superglass reads as a recorded run: 1,000 characters of text at the most.')
    // The same sentence as the reader's own refusal of such a text.
    expect(refusalOf(readTraceFile('x'.repeat(1001), 'large.json', { limits: { text: 1000 } })).say).toBe(sayTooLarge({ ...refuseLimits, text: 1000 }))
    expect(refuse('tooLarge')).toEqual({ refused: true, why: 'tooLarge', say: sayTooLarge() })
    expect(refuse('notText').say).toBe('This file is not UTF-8 text.')
    expect(refuse('nothingPlaced').say).toBe('No span of this file is placed on a shape of the drawing.')
  })
})

describe('small things in what is said and kept', () => {
  it('never cuts the label of a piece of work through the note of its name\'s true length', () => {
    const long = `${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(400).slice(0, 10_000)}`
    const text = otlpOf([{ name: 'invoke_agent', from: 0, to: 1000, says: agentSays(long) }], { trace: '5b8aa5a2d2c872e8321cf373137170ee' })
    const doc = drawing({ more: [['long', long, 'ephemeral-agent']] })
    const { reading } = recorded(text, 'label.json', doc)
    const label = reading.run.items[0].label ?? ''
    expect(label).toHaveLength(200)
    expect(label.endsWith('… (10,000 characters) 137170ee')).toBe(true)
    expect(label.startsWith('ABCDEFGHIJKLMNOPQRSTUVWXYZABC')).toBe(true)
    sound(reading, doc)
    // A name that was whole and is too long beside the id gets its note there.
    const whole = 'n'.repeat(196)
    const second = recorded(otlpOf([{ name: 'invoke_agent', from: 0, to: 1000, says: agentSays(whole) }], { trace: '5b8aa5a2d2c872e8321cf373137170ee' }), 'label.json', drawing({ more: [['whole', whole, 'ephemeral-agent']] })).reading
    expect(second.run.items[0].label).toBe(`${'n'.repeat(173)}… (196 characters) 137170ee`)
    expect(second.run.items[0].label).toHaveLength(200)
    // And a short one is as it was.
    expect(recorded(sample(FIRST), FIRST).reading.run.items[0].label).toBe('Support agent 563fa330')
  })

  it('counts for one run alone what is counted span by span', () => {
    const text = sample('broken-parent-missing.otlp.json')
    const whole = recorded(text, 'two.json').reading
    const parents = (reading: TraceReading) => reading.report.left.filter((one) => one.what === 'parent').map((one) => [one.count, one.under])
    const each = whole.report.traces.map((trace) => parents(recorded(text, 'two.json', drawing(), { only: trace.id }).reading))
    // What the runs say alone adds up to what the file says, and no run says another's.
    expect(parents(whole)).toHaveLength(1)
    expect(each.flat().reduce((sum, [count]) => sum + (count ?? 0), 0)).toBe(parents(whole)[0][0])
    expect(each.some((one) => one.length === 0 || (one[0][0] ?? 0) < (parents(whole)[0][0] ?? 0))).toBe(true)
  })

  it('counts the runs of a file as runs where some of them are no piece of work', () => {
    const spans = [
      ...spansOf([{ name: 'invoke_agent Support agent', from: 0, to: 1000, says: agentSays('Support agent') }], 'aa'),
      ...spansOf([{ name: 'nothing here', from: 100, to: 200 }], 'bb'),
      ...spansOf([{ name: 'nothing here', from: 300, to: 400 }], 'cc'),
    ]
    const { reading } = recorded(JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] }), 'runs.json')
    expect(sayFile(reading.report)).toBe('runs.json: 3 spans of 3 runs, Sat 21 Nov 2026, 14:02:00 UTC, 1 s.')
    expect(reading.report.left.map((one) => sayLeft(one))).toEqual(['2 runs of the file have no span on a shape: they are no piece of work here.'])
    expect(reading.run.scenario.about).toBe('runs.json: 3 spans of 3 runs, Sat 21 Nov 2026, 14:02:00 UTC, 1 s.')
    expect(reading.run.scenario.load).toBe('one')
    // Where every run is a piece of work, the sentence as it is pinned.
    expect(sayFile(recorded(sample(FIRST), FIRST).reading.report)).toBe('agent-3-model-2-tool.otlp.json: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s.')
  })

  it('gives two marks of one moment and one item the same order however the file lists its spans', () => {
    // Two failed spans on the agent's own shape, inside its visit, that end at the same moment.
    const failed = (words: string): MadeSpan => ({ name: 'invoke_agent Support agent', from: 1000, to: 2000, parent: 0, says: agentSays('Support agent'), status: { code: 2, message: words } })
    const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') }, failed('second words'), failed('first words')]
    const made = spansOf(spans)
    const forward = recorded(JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: made }] }] }), 'marks.json').reading
    const backward = recorded(JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [...made].reverse() }] }] }), 'marks.json').reading
    expect(forward.run.marks.map((mark) => [mark.time, mark.item, mark.say])).toEqual([
      [2, 0, 'second words'],
      [2, 0, 'first words'],
    ])
    expect(backward.run.marks).toEqual(forward.run.marks)
    expect(backward.run.spans).toEqual(forward.run.spans)
    expect(backward.run.items).toEqual(forward.run.items)
  })
})
