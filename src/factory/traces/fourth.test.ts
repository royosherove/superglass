import { describe, expect, it } from 'vitest'
import { serializeRun } from '../../model/validate'
import { readFactory } from '../engine'
import { agentSays, modelSays, otlpOf, SAMPLE_STARTED, spansOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { isRefusal, namesToKeep, placeTrace, readSavedRun, readTraceFile, recordOf, reportOf, sayNotKept, sayPlaced, TRACE_NAMES_FACT } from './index'
import { drawing, fileOf, recorded, sample } from './testkit'
import type { DrawingOptions } from './testkit'
import type { NamesToKeep, Placing, TraceFile, TraceReading } from './types'

// What the second independent check of this folder's second sitting found, each held here. Every file is MADE UP.

const XRAY = 'xray-batch-get-traces.json'
const SAMPLES = [
  'agent-3-model-2-tool.otlp.json',
  'agent-3-model-2-tool.lenient.otlp.json',
  'two-agents-hand-off.otlp.jsonl',
  'broken-hostile-names.otlp.json',
  'broken-cut-short.otlp.jsonl',
  'broken-times.otlp.json',
  'broken-ids.otlp.json',
  'broken-parent-missing.otlp.json',
  'broken-long-name.otlp.json',
  XRAY,
]

/** A drawing of AWS's shapes at their own labels and an agent that the trace does not name: no shape for the agent of the trace or for its tools. */
const AWS_ONLY: DrawingOptions = {
  without: ['agent', 'bedrock', 'search', 'send'],
  more: [['hd', 'Helpdesk agent', 'ephemeral-agent'], ['br', 'Amazon Bedrock', 'bedrock'], ['dy', 'Amazon DynamoDB', 'aws-dynamodb'], ['la', 'AWS Lambda', 'aws-lambda']],
  ways: [['w1', 'hd', 'br', 'call'], ['w2', 'hd', 'dy', 'call'], ['w3', 'hd', 'la', 'call']],
}
/** Shapes named as the services of the samples are, and one shape of the family of models: no shape for a tool, none of AWS's. */
const SERVICES: DrawingOptions = {
  without: ['agent', 'bedrock', 'search', 'send'],
  more: [['s1', 'support-agent', 'ephemeral-agent'], ['s2', 'billing-agent', 'ephemeral-agent'], ['s3', 'triage-agent', 'ephemeral-agent'], ['m', 'Models', 'llm-inference']],
}
/** A shape that keeps the name "lookup" and one that keeps none. */
const PLACES: DrawingOptions = {
  without: ['bedrock', 'search', 'send'],
  more: [['old', 'Old place', 'mcp-server'], ['new', 'New place', 'mcp-server']],
  facts: { old: { [TRACE_NAMES_FACT]: 'lookup' } },
}

/** The facts of a drawing with what `namesToKeep` answers written into them, as a seat writes it: every fact that is answered. */
function written(opts: DrawingOptions, keep: NamesToKeep): DrawingOptions {
  const facts: Record<string, Record<string, string>> = { ...opts.facts }
  for (const fact of keep.facts) facts[fact.shape] = { ...facts[fact.shape], [TRACE_NAMES_FACT]: fact.value }
  return { ...opts, facts }
}

/**
 * A file placed on a drawing, what `namesToKeep` answers written into the facts of the same drawing, and the file
 * placed again there as the NEXT trace is: with no word of the person's.
 */
function keptAndAgain(text: string, name: string, opts: DrawingOptions, choices?: ReadonlyMap<string, string | null>) {
  const doc = drawing(opts)
  const graph = readFactory(doc)
  const file = fileOf(text, name)
  const first = placeTrace(file, graph, { choices })
  const keep = namesToKeep(first, graph)
  const keptDoc = drawing(written(opts, keep))
  const keptGraph = readFactory(keptDoc)
  const second = placeTrace(file, keptGraph)
  return { file, doc, graph, first, keep, keptDoc, keptGraph, second }
}
/** Where every row stands, the rows that ask too. */
const where = (placing: Placing) => placing.rows.map((row) => [row.what, row.name, row.shape])
const row = (placing: Placing, name: string) => placing.rows.find((one) => one.name === name)
const said = (file: TraceFile, placing: Placing, opts: DrawingOptions): string => {
  const doc = drawing(opts)
  const reading = recordOf(file, placing, readFactory(doc), doc)
  return isRefusal(reading) ? reading.say : sayPlaced(reading.report.recorded)
}

describe('a kept name moves no other name: a name that ASKS is a place too', () => {
  it('the X-Ray sample on AWS\'s shapes alone: the function that was guessed onto AWS Lambda is not kept, and the tool goes on asking', () => {
    const got = keptAndAgain(sample(XRAY), XRAY, AWS_ONLY)
    // The tool's own subsegment has no shape and asks; the function's segment stands on AWS Lambda by its AWS service.
    expect(row(got.first, 'send_reply')).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.first, 'send-reply')).toMatchObject({ shape: 'la', how: 'aws', guess: true })
    // Kept: the model alone. "send-reply" is in no fact, and it is no name that "cannot be kept".
    expect(got.keep.facts).toEqual([{ shape: 'br', value: 'Bedrock Runtime', added: ['Bedrock Runtime'] }])
    expect(got.keep.notKept).toEqual([])
    // The next trace: every row where it stood. What the door's table showed a person is what is opened.
    expect(where(got.second)).toEqual(where(got.first))
    expect(row(got.second, 'send_reply')).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.second, 'send-reply')).toMatchObject({ shape: 'la', how: 'aws', guess: true })
    expect(said(got.file, got.first, AWS_ONLY)).toBe('6 of 9 spans are placed on 3 shapes. 3 have no shape.')
    expect(said(got.file, got.second, written(AWS_ONLY, got.keep))).toBe('6 of 9 spans are placed on 3 shapes. 3 have no shape.')
    // The visit at AWS Lambda is the call's own time, not the tool's.
    const after = recordOf(got.file, got.second, got.keptGraph, got.keptDoc) as TraceReading
    expect(after.run.spans.filter((span) => span.kind === 'work' && span.at === 'la').map((span) => [span.start, span.end])).toEqual([[18.3, 18.9]])
  })

  it('the same sample where the agent\'s shape is named as its service: the tool that was guessed onto it is not kept beside the function that asks', () => {
    const got = keptAndAgain(sample(XRAY), XRAY, SERVICES)
    expect(row(got.first, 'send_reply')).toMatchObject({ shape: 's1', how: 'service', guess: true })
    expect(row(got.first, 'send-reply')).toMatchObject({ shape: null, how: 'none' })
    const agent = got.keep.facts.find((fact) => fact.shape === 's1')
    expect(agent?.added).toEqual(['search_orders'])
    expect(got.keep.notKept).toEqual([])
    expect(where(got.second)).toEqual(where(got.first))
    expect(row(got.second, 'send-reply')).toMatchObject({ shape: null, how: 'none' })
  })

  it('OpenTelemetry: a tool that asks, and a step that reads as it does and is guessed onto a shape by its service', () => {
    const spans = [
      { resource: { attributes: [{ key: 'service.name', value: { stringValue: 'support' } }] }, scopeSpans: [{ spans: spansOf([{ name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') }, { name: 'execute_tool lookup-orders', from: 1000, to: 5000, parent: 0, says: toolSays('lookup-orders') }]) }] },
      { resource: { attributes: [{ key: 'service.name', value: { stringValue: 'orders-api' } }] }, scopeSpans: [{ spans: [{ ...spansOf([{ name: 'lookup_orders', from: 2000, to: 4000 }])[0], spanId: 'aaaaaaaaaaaaaaaa', parentSpanId: '0000000000000002' }] }] },
    ]
    const opts: DrawingOptions = { without: ['bedrock', 'search', 'send'], more: [['oa', 'orders-api', 'mcp-server']], ways: [['w1', 'agent', 'oa', 'call']] }
    const got = keptAndAgain(JSON.stringify({ resourceSpans: spans }), 'alike.otlp.json', opts)
    expect(where(got.first)).toEqual([
      ['agent', 'Support agent', 'agent'],
      ['tool', 'lookup-orders', null],
      ['step', 'lookup_orders', 'oa'],
    ])
    expect(row(got.first, 'lookup_orders')).toMatchObject({ how: 'service', guess: true })
    expect(got.keep).toEqual({ facts: [], notKept: [] })
    expect(where(got.second)).toEqual(where(got.first))
  })

  it('a person\'s word for a name that reads as a name which asks is not kept, and that is said', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'execute_tool lookup-orders', from: 1000, to: 5000, parent: 0, says: toolSays('lookup-orders') },
      { name: 'execute_tool lookup_orders', from: 6000, to: 7000, parent: 0, says: toolSays('lookup_orders') },
    ]
    const opts: DrawingOptions = { without: ['bedrock', 'send'] }
    const got = keptAndAgain(otlpOf(spans), 'alike.otlp.json', opts, new Map([['lookup_orders', 'search']]))
    expect(row(got.first, 'lookup_orders')).toMatchObject({ shape: 'search', how: 'you' })
    expect(row(got.first, 'lookup-orders')).toMatchObject({ shape: null, how: 'none' })
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: 'lookup_orders', why: 'alike' }] })
    expect(sayNotKept(got.keep.notKept.length)).toBe('1 name cannot be kept with the diagram: the next trace asks for it again.')
    // The next trace asks for both, as the sentence says.
    expect(row(got.second, 'lookup_orders')).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.second, 'lookup-orders')).toMatchObject({ shape: null, how: 'none' })
  })

  it('a name that was cut is held against the others whole, as the next trace compares it', () => {
    // 300 characters that read as "send reply": the table keeps the name cut, with its true length.
    const long = `send_reply${'-'.repeat(290)}`
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'execute_tool', from: 1000, to: 5000, parent: 0, says: toolSays(long) },
      { name: 'send-reply', from: 6000, to: 7000, parent: 0 },
    ]
    const opts: DrawingOptions = { without: ['bedrock', 'search', 'send'], more: [['svc', 'orders', 'mcp-server']] }
    const got = keptAndAgain(otlpOf(spans, { service: 'orders' }), 'cut.otlp.json', opts)
    const cut = got.first.rows.find((one) => one.what === 'tool')
    expect(cut?.name.endsWith('… (300 characters)')).toBe(true)
    expect(cut).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.first, 'send-reply')).toMatchObject({ shape: 'svc', how: 'service', guess: true })
    expect(got.first.folds).toEqual(['support agent', 'send reply', 'send reply'])
    expect(got.keep).toEqual({ facts: [], notKept: [] })
    expect(where(got.second)).toEqual(where(got.first))
  })

  it('a name in the one row that stands for the names past the limit asks too', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'execute_tool first_tool', from: 1000, to: 2000, parent: 0, says: toolSays('first_tool') },
      { name: 'execute_tool send_reply', from: 3000, to: 4000, parent: 0, says: toolSays('send_reply') },
      { name: 'send-reply', from: 6000, to: 7000, parent: 0 },
    ]
    const opts: DrawingOptions = { without: ['bedrock', 'search', 'send'], more: [['svc', 'orders', 'mcp-server']] }
    const graph = readFactory(drawing(opts))
    const file = fileOf(otlpOf(spans, { service: 'orders' }), 'rest.otlp.json')
    const first = placeTrace(file, graph, { limits: { names: 1 } })
    expect(where(first)).toEqual([
      ['agent', 'Support agent', 'agent'],
      ['tool', 'first_tool', null],
      ['step', 'send-reply', 'svc'],
      ['step', '', null],
    ])
    expect(first.rows[3].more).toBe(1)
    expect(first.restFolds).toEqual(['send reply'])
    const keep = namesToKeep(first, graph)
    expect(keep).toEqual({ facts: [], notKept: [] })
    const second = placeTrace(file, readFactory(drawing(written(opts, keep))), { limits: { names: 1 } })
    expect(where(second)).toEqual(where(first))
    // A placing with no such row says nothing of it.
    expect(placeTrace(file, graph).restFolds).toBe(undefined)
  })

  it('a name with no letter and no digit is found by no fact: a person\'s word for it is said as not kept', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'execute_tool --', from: 1000, to: 2000, parent: 0, says: toolSays('--') },
    ]
    const got = keptAndAgain(otlpOf(spans), 'signs.otlp.json', {}, new Map([['--', 'search']]))
    expect(row(got.first, '--')).toMatchObject({ shape: 'search', how: 'you' })
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: '--', why: 'plain' }] })
    expect(row(got.second, '--')).toMatchObject({ shape: null, how: 'none' })
  })
})

describe('a person\'s word for a name that another shape keeps', () => {
  const spans: MadeSpan[] = [
    { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
    { name: 'execute_tool lookup', from: 1000, to: 5000, parent: 0, says: toolSays('lookup') },
  ]
  const text = otlpOf(spans)

  it('the name is taken out of the other shape\'s fact, and the next trace finds it where the person put it', () => {
    // As it stands the name is found on the shape that keeps it.
    expect(row(placeTrace(fileOf(text), readFactory(drawing(PLACES))), 'lookup')).toMatchObject({ shape: 'old', how: 'kept' })
    const got = keptAndAgain(text, 'moved.otlp.json', PLACES, new Map([['lookup', 'new']]))
    expect(row(got.first, 'lookup')).toMatchObject({ shape: 'new', how: 'you' })
    expect(got.keep).toEqual({
      facts: [
        { shape: 'new', value: 'lookup', added: ['lookup'] },
        { shape: 'old', value: '', added: [], removed: ['lookup'] },
      ],
      notKept: [],
    })
    expect(row(got.second, 'lookup')).toMatchObject({ shape: 'new', how: 'kept' })
    expect(where(got.second)).toEqual(where(got.first))
    expect(said(got.file, got.second, written(PLACES, got.keep))).toBe('2 of 2 spans are placed on 2 shapes.')
  })

  it('the other names of that fact stay, and the name goes in every spelling that reads as it', () => {
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'fetch, Lookup, LOOKUP , find' } } }
    const got = keptAndAgain(text, 'moved.otlp.json', opts, new Map([['lookup', 'new']]))
    expect(got.keep.facts).toEqual([
      { shape: 'new', value: 'lookup', added: ['lookup'] },
      { shape: 'old', value: 'fetch, find', added: [], removed: ['Lookup', 'LOOKUP'] },
    ])
    expect(row(got.second, 'lookup')).toMatchObject({ shape: 'new', how: 'kept' })
  })

  it('a name that two shapes keep is found by neither: the person\'s word for one of them takes it out of the other, with nothing to add', () => {
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'lookup' }, new: { [TRACE_NAMES_FACT]: 'lookup' } } }
    expect(row(placeTrace(fileOf(text), readFactory(drawing(opts))), 'lookup')).toMatchObject({ shape: null, how: 'none' })
    const got = keptAndAgain(text, 'moved.otlp.json', opts, new Map([['lookup', 'new']]))
    expect(got.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [] })
    expect(row(got.second, 'lookup')).toMatchObject({ shape: 'new', how: 'kept' })
  })

  it('a word that cannot be kept still takes the name out of the other shape, so that the next trace asks; but where another name stands there', () => {
    // No room: the fact of the shape it was put on is full. The name leaves the shape that kept it, and is said.
    const full: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'lookup' }, new: { [TRACE_NAMES_FACT]: 'x'.repeat(198) } } }
    const noRoom = keptAndAgain(text, 'moved.otlp.json', full, new Map([['lookup', 'new']]))
    expect(noRoom.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [{ name: 'lookup', why: 'room' }] })
    expect(row(noRoom.second, 'lookup')).toMatchObject({ shape: null, how: 'none' })
    // Alike: another name of the trace reads as it does and stands on the shape that keeps it. Taken out, that
    // name would move: nothing is taken out, and the name is answered with the shape it goes back to (fifth.test.ts).
    const two = otlpOf([...spans, { name: 'execute_tool LOOKUP', from: 6000, to: 7000, parent: 0, says: toolSays('LOOKUP') }])
    const alike = keptAndAgain(two, 'moved.otlp.json', PLACES, new Map([['lookup', 'new']]))
    expect(row(alike.first, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
    expect(alike.keep).toEqual({ facts: [], notKept: [{ name: 'lookup', why: 'alike', stays: 'old' }] })
    expect(row(alike.second, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
  })

  it('a guess never takes a name out: where other shapes keep the name it guessed, the guess is not kept', () => {
    // Two shapes keep the model's name, so neither is found by it, and the model lands on Bedrock by who serves it.
    const opts: DrawingOptions = { more: [['old', 'Old place', 'mcp-server'], ['new', 'New place', 'mcp-server']], facts: { old: { [TRACE_NAMES_FACT]: 'example-model-1' }, new: { [TRACE_NAMES_FACT]: 'example-model-1' } } }
    const model: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'chat example-model-1', from: 1000, to: 5000, parent: 0, says: modelSays('example-model-1', 100, 10) },
    ]
    const got = keptAndAgain(otlpOf(model), 'guess.otlp.json', opts)
    expect(row(got.first, 'example-model-1')).toMatchObject({ shape: 'bedrock', how: 'provider', guess: true })
    expect(got.keep).toEqual({ facts: [], notKept: [] })
    expect(where(got.second)).toEqual(where(got.first))
  })
})

/** A small generator of numbers that is the same every time (mulberry32). */
function numbers(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('for every sample and for made traces: the next trace stands as this one does, row by row, the rows that ask too', () => {
  it('every sample on five drawings, with no word of a person', () => {
    const drawings: Array<[string, DrawingOptions]> = [
      ['small', {}],
      ['aws only', AWS_ONLY],
      ['services', SERVICES],
      ['tools and aws', { more: [['dynamo', 'Amazon DynamoDB', 'aws-dynamodb'], ['lambda', 'AWS Lambda', 'aws-lambda']], ways: [['w4', 'search', 'dynamo', 'call'], ['w5', 'send', 'lambda', 'call']] }],
      ['no tools', { without: ['search', 'send'], more: [['dynamo', 'Amazon DynamoDB', 'aws-dynamodb'], ['lambda', 'AWS Lambda', 'aws-lambda']] }],
    ]
    const moved: unknown[] = []
    let rows = 0
    for (const name of SAMPLES) {
      for (const [key, opts] of drawings) {
        const got = keptAndAgain(sample(name), name, opts)
        rows += got.first.rows.length
        if (JSON.stringify(where(got.second)) !== JSON.stringify(where(got.first))) moved.push([name, key, where(got.first), where(got.second), got.keep])
      }
    }
    expect(moved).toEqual([])
    expect(rows).toBeGreaterThan(200)
  })

  it('300 made traces of names that read alike, on drawings that keep some of them, with a person\'s words: said again for what cannot be kept, every row stands', () => {
    const NAMES = ['search_orders', 'send_reply', 'send-reply', 'Send Reply', 'lookup', 'LOOKUP', 'Search Orders', 'toString', 'GET /orders/{id}', '--', 'a, b']
    const SHAPES: Array<[string, string, string]> = [['x1', 'support-agent', 'ephemeral-agent'], ['x2', 'orders', 'mcp-server'], ['x3', 'lookup', 'mcp-server'], ['x4', 'Amazon DynamoDB', 'aws-dynamodb'], ['x5', 'Side', 'mcp-server']]
    const faults: unknown[] = []
    let kept = 0
    let removed = 0
    let notKept = 0
    let asking = 0
    for (let seed = 1; seed <= 300; seed++) {
      const r = numbers(seed)
      const pick = <V>(list: readonly V[]): V => list[Math.floor(r() * list.length)]
      // The trace: an agent, and under it tools, steps of two services, calls of an AWS service and model calls.
      const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 60_000, says: agentSays('Support agent') }]
      const count = 2 + Math.floor(r() * 8)
      for (let k = 0; k < count; k++) {
        const parent = Math.floor(r() * spans.length)
        const from = 1000 + k * 500
        const kind = r()
        if (kind < 0.45) spans.push({ name: 'execute_tool', from, to: from + 300, parent, says: toolSays(pick(NAMES)) })
        else if (kind < 0.75) spans.push({ name: pick(NAMES), from, to: from + 300, parent })
        else if (kind < 0.85) spans.push({ name: pick(NAMES), from, to: from + 300, parent, says: { 'rpc.system': 'aws-api', 'rpc.service': 'DynamoDB' } })
        else spans.push({ name: 'chat', from, to: from + 300, parent, says: modelSays(pick(['example-model-1', 'lookup'])) })
      }
      // The drawing: the small one with some shapes left out, some more, and names kept here and there (one name on two shapes too).
      const without = ['bedrock', 'search', 'send'].filter(() => r() < 0.3)
      const more = SHAPES.filter(() => r() < 0.6)
      const ids = ['agent', 'bedrock', 'search', 'send'].filter((id) => !without.includes(id)).concat(more.map(([id]) => id))
      const facts: Record<string, Record<string, string>> = {}
      for (const id of ids) if (r() < 0.35) facts[id] = { [TRACE_NAMES_FACT]: [pick(NAMES), pick(NAMES)].filter((name) => !name.includes(',')).join(', ') }
      const opts: DrawingOptions = { without, more, facts }
      const graph = readFactory(drawing(opts))
      const file = fileOf(otlpOf(spans, { service: pick(['support-agent', 'orders', 'svc']) }), 'made.otlp.json')
      // The person's words: for some rows a shape, for some "no shape", by the row's key.
      const asked = placeTrace(file, graph)
      const choices = new Map<string, string | null>()
      for (const one of asked.rows) if (r() < 0.3) choices.set(one.key, r() < 0.25 ? null : pick(ids))
      const first = placeTrace(file, graph, { choices })
      const keep = namesToKeep(first, graph)
      kept += keep.facts.reduce((sum, fact) => sum + fact.added.length, 0)
      removed += keep.facts.reduce((sum, fact) => sum + (fact.removed?.length ?? 0), 0)
      notKept += keep.notKept.length
      asking += first.rows.filter((one) => one.shape === null && one.how === 'none').length
      // The next trace: the kept names are in the facts; the person says again only what they left with no shape and
      // what was said to them as not kept ("the next trace asks for them again").
      const again = new Map<string, string | null>()
      const unkept = new Set(keep.notKept.map((one) => one.name))
      for (const one of first.rows) if (one.how === 'you' && (one.shape === null || unkept.has(one.name))) again.set(one.key, one.shape)
      const second = placeTrace(file, readFactory(drawing(written(opts, keep))), { choices: again })
      const differs = first.rows.map((one, at) => [one, second.rows[at]] as const).filter(([was, now]) => was.key !== now?.key || was.shape !== now.shape)
      if (differs.length > 0) faults.push([seed, differs.map(([was, now]) => [was.what, was.name, was.shape, was.how, now?.shape, now?.how]), keep, opts.facts])
      // No fact is answered that is longer than a fact may be, and none twice.
      for (const fact of keep.facts) if (fact.value.length > 200) faults.push([seed, 'a fact over its limit', fact])
      if (new Set(keep.facts.map((fact) => fact.shape)).size !== keep.facts.length) faults.push([seed, 'a shape answered twice'])
    }
    expect(faults.slice(0, 3)).toEqual([])
    // The trial means something: names were kept, taken out and said as not kept, and rows asked.
    expect(kept).toBeGreaterThan(100)
    expect(removed).toBeGreaterThan(5)
    expect(notKept).toBeGreaterThan(20)
    expect(asking).toBeGreaterThan(100)
  })
})

describe('a report made again: what a listed run says of its spans and its length', () => {
  it('a run of which a call never ended has no length, in the report of the file and in the report made again', () => {
    const got = recorded(sample('broken-times.otlp.json'), 'broken-times.otlp.json')
    expect(got.reading.report.traces.map((one) => one.length)).toEqual([null])
    // The piece of work itself ended; one of its calls did not.
    expect(got.reading.run.items.filter((item) => item.parent === null).map((item) => item.ended)).toEqual([10])
    expect(got.reading.run.items.some((item) => item.parent !== null && item.ended === null)).toBe(true)
    expect(reportOf(got.reading.run).traces.map((one) => one.length)).toEqual([null])
    const saved = readSavedRun(serializeRun(got.reading.run))
    expect(!isRefusal(saved) && saved.report.traces.map((one) => one.length)).toEqual([null])
  })

  it('a listed run of a report made again counts its visits in the record, where the report of the file counts the trace\'s spans', () => {
    const got = recorded(sample('two-agents-hand-off.otlp.jsonl'), 'two-agents-hand-off.otlp.jsonl', drawing({ more: [['triage', 'Triage agent', 'ephemeral-agent'], ['billing', 'Billing agent', 'ephemeral-agent']] }))
    const visits = got.reading.run.spans.filter((span) => span.kind === 'work').length
    expect(got.reading.report.traces.map((one) => [one.spans, one.length])).toEqual([[9, 31]])
    expect(visits).toBeLessThan(9)
    expect(reportOf(got.reading.run).traces.map((one) => [one.spans, one.length])).toEqual([[visits, 31]])
    // The record's own count of the file's spans stays whole.
    expect(reportOf(got.reading.run).recorded.spans).toBe(9)
  })
})

describe('the 366 days that hold the most spans, on a tie', () => {
  const two = (toolStart: string, toolEnd: string): string => {
    const spans = spansOf([
      { name: 'invoke_agent Support agent', from: 0, to: 10_000, says: agentSays('Support agent') },
      { name: 'execute_tool search_orders', from: 3000, to: 5000, parent: 0, says: toolSays('search_orders') },
    ])
    spans[1] = { ...spans[1], startTimeUnixNano: toolStart, endTimeUnixNano: toolEnd }
    return JSON.stringify({ resourceSpans: [{ resource: { attributes: [] }, scopeSpans: [{ spans }] }] })
  }

  it('one span of today and one whose times are written in seconds: the later stretch of days is the one that is read', () => {
    const file = readTraceFile(two('1795269723', '1795269725'), 'tie.json')
    if (isRefusal(file)) throw new Error(file.say)
    expect(file.startedAt).toBe(SAMPLE_STARTED)
    expect(file.spans.map((span) => span.name)).toEqual(['Support agent'])
    expect(file.left).toEqual([{ what: 'far', count: 1, limit: 366 }])
  })

  it('whichever of the two comes first in the file', () => {
    const text = two('1795269723', '1795269725')
    const whole = JSON.parse(text) as { resourceSpans: Array<{ scopeSpans: Array<{ spans: unknown[] }> }> }
    whole.resourceSpans[0].scopeSpans[0].spans.reverse()
    const file = readTraceFile(JSON.stringify(whole), 'tie.json')
    if (isRefusal(file)) throw new Error(file.say)
    expect(file.startedAt).toBe(SAMPLE_STARTED)
    expect(file.spans.map((span) => span.name)).toEqual(['Support agent'])
  })

  it('where one stretch holds more spans it is read, the earlier one too', () => {
    // Two spans in 1970 against one of today: the two are the file.
    const spans = spansOf([
      { name: 'invoke_agent Support agent', from: 0, to: 10_000, says: agentSays('Support agent') },
      { name: 'execute_tool search_orders', from: 3000, to: 5000, parent: 0, says: toolSays('search_orders') },
      { name: 'execute_tool send_reply', from: 6000, to: 7000, parent: 0, says: toolSays('send_reply') },
    ])
    spans[1] = { ...spans[1], startTimeUnixNano: '1795269723', endTimeUnixNano: '1795269725' }
    spans[2] = { ...spans[2], startTimeUnixNano: '1795269726', endTimeUnixNano: '1795269727' }
    const file = readTraceFile(JSON.stringify({ resourceSpans: [{ resource: { attributes: [] }, scopeSpans: [{ spans }] }] }), 'more.json')
    if (isRefusal(file)) throw new Error(file.say)
    expect(file.startedAt.startsWith('1970-01-01T00:00:01.795')).toBe(true)
    expect(file.spans.map((span) => span.name)).toEqual(['search_orders', 'send_reply'])
  })
})
