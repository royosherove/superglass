import { describe, expect, it } from 'vitest'
import type { FactoryRun, RecordedFacts } from '../../model/types'
import { parseRun, serializeRun } from '../../model/validate'
import { readFactory } from '../engine'
import { agentSays, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { isRefusal, namesToKeep, placeTrace, readSavedRun, readTrace, recordOf, reportOf, savedFacts, sayFile, sayLeft, sayNoShape, sayNotKept, sayPlaced, TRACE_NAMES_FACT } from './index'
import { drawing, fileOf, recorded, sample } from './testkit'
import type { DrawingOptions } from './testkit'
import type { Placing, TraceReading } from './types'

// What the independent check of this folder's second sitting found, each held here. Every file is MADE UP.

const XRAY = 'xray-batch-get-traces.json'
const FIRST = 'agent-3-model-2-tool.otlp.json'
const SAMPLES = [
  FIRST,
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

const work = (run: FactoryRun, at?: string) => run.spans.filter((span) => span.kind === 'work' && (at === undefined || span.at === at)).map((span) => [span.at, span.start, span.end])
const awsCall = (service: string): Record<string, string> => ({ 'rpc.system': 'aws-api', 'rpc.service': service, 'rpc.method': 'Invoke' })

/** The small drawing with AWS's two shapes at their own labels: each tool calls one of them. */
const AWS: DrawingOptions = {
  more: [['dynamo', 'Amazon DynamoDB', 'aws-dynamodb'], ['lambda', 'AWS Lambda', 'aws-lambda']],
  ways: [['w4', 'search', 'dynamo', 'call'], ['w5', 'send', 'lambda', 'call']],
}
/** The same with no shape for the tools: their spans are part of the agent's visit. */
const AWS_ALONE: DrawingOptions = {
  without: ['search', 'send'],
  more: [['dynamo', 'Amazon DynamoDB', 'aws-dynamodb'], ['lambda', 'AWS Lambda', 'aws-lambda']],
  ways: [['a1', 'agent', 'dynamo', 'call'], ['a2', 'agent', 'lambda', 'call']],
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
  const facts: Record<string, Record<string, string>> = { ...opts.facts }
  for (const fact of keep.facts) facts[fact.shape] = { ...facts[fact.shape], [TRACE_NAMES_FACT]: fact.value }
  const keptDoc = drawing({ ...opts, facts })
  const keptGraph = readFactory(keptDoc)
  const second = placeTrace(file, keptGraph)
  return { file, doc, graph, first, keep, keptDoc, keptGraph, second }
}
const where = (placing: Placing) => placing.rows.map((row) => [row.what, row.name, row.shape])
const row = (placing: Placing, name: string) => placing.rows.find((one) => one.name === name)

describe('a kept name moves no other name (and the names kept with the diagram)', () => {
  it('the X-Ray sample: the step that went with its call is not kept, and the tool stands on its own shape before and after', () => {
    const got = keptAndAgain(sample(XRAY), XRAY, AWS)
    // The function's own segment went with the call of Lambda; the tool that made the call is named as it is.
    expect(row(got.first, 'send-reply')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(row(got.first, 'send_reply')).toMatchObject({ shape: 'send', how: 'name' })
    // Kept: the one other guess. No fact holds "send-reply", and it is no name that "cannot be kept".
    expect(got.keep.facts).toEqual([{ shape: 'bedrock', value: 'Bedrock Runtime', added: ['Bedrock Runtime'] }])
    expect(got.keep.notKept).toEqual([])
    // The next trace: every name where it stood, and the kept one found by its fact.
    expect(where(got.second)).toEqual(where(got.first))
    expect(row(got.second, 'send_reply')).toMatchObject({ shape: 'send', how: 'name' })
    expect(row(got.second, 'send-reply')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(row(got.second, 'Bedrock Runtime')).toMatchObject({ shape: 'bedrock', how: 'kept', guess: false })
    // And the same record: the tool's visit and Lambda's, no pair with no connector.
    const before = recordOf(got.file, got.first, got.graph, got.doc) as TraceReading
    const after = recordOf(got.file, got.second, got.keptGraph, got.keptDoc) as TraceReading
    expect(isRefusal(before) || isRefusal(after)).toBe(false)
    expect(work(before.run, 'send')).toEqual([['send', 18.2, 19]])
    expect(work(before.run, 'lambda')).toEqual([['lambda', 18.3, 18.9]])
    expect(work(after.run)).toEqual(work(before.run))
    expect(sayPlaced(after.report.recorded)).toBe('9 of 9 spans are placed on 6 shapes.')
    expect(sayPlaced(before.report.recorded)).toBe('9 of 9 spans are placed on 6 shapes.')
    expect(before.report.recorded.noConnector).toEqual([])
    expect(after.report.recorded.noConnector).toEqual([])
  })

  it('the same written as OpenTelemetry: a tool named as the function its call of Lambda reaches', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') },
      { name: 'execute_tool send_reply', from: 1000, to: 5000, parent: 0, says: toolSays('send_reply') },
      { name: 'Lambda.Invoke', from: 2000, to: 4000, parent: 1, says: awsCall('Lambda') },
      { name: 'send-reply', from: 2500, to: 3500, parent: 2 },
    ]
    const got = keptAndAgain(otlpOf(spans, { service: 'orders-worker' }), 'otlp.json', AWS)
    expect(where(got.first)).toEqual([
      ['agent', 'Support agent', 'agent'],
      ['tool', 'send_reply', 'send'],
      ['step', 'Lambda.Invoke', 'lambda'],
      ['step', 'send-reply', 'lambda'],
    ])
    // The call's own name is a guess like any other and is kept; the step that went with it is not.
    expect(got.keep.facts).toEqual([{ shape: 'lambda', value: 'Lambda.Invoke', added: ['Lambda.Invoke'] }])
    expect(got.keep.notKept).toEqual([])
    expect(where(got.second)).toEqual(where(got.first))
    expect(got.second.rows.map((one) => one.how)).toEqual(['name', 'name', 'kept', 'aws'])
    const after = recordOf(got.file, got.second, got.keptGraph, got.keptDoc) as TraceReading
    expect(work(after.run, 'send')).toEqual([['send', 1, 5]])
    expect(sayPlaced(after.report.recorded)).toBe('4 of 4 spans are placed on 3 shapes.')
    expect(after.report.recorded.noConnector).toEqual([])
  })

  it('two guessed names that read alike and stand on two shapes are not kept, and nothing is said of them: the rules that guessed decide again', () => {
    // No shape for the tools: "send_reply" is part of the agent's visit by its service's name, and the function's
    // own segment "send-reply" stands on AWS Lambda by its AWS service. Kept, either would take the other with it.
    const got = keptAndAgain(sample(XRAY), XRAY, AWS_ALONE)
    expect(row(got.first, 'send_reply')).toMatchObject({ shape: 'agent', how: 'service', guess: true })
    expect(row(got.first, 'send-reply')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(got.keep.facts).toEqual([
      { shape: 'bedrock', value: 'Bedrock Runtime', added: ['Bedrock Runtime'] },
      { shape: 'agent', value: 'search_orders', added: ['search_orders'] },
    ])
    expect(got.keep.notKept).toEqual([])
    expect(where(got.second)).toEqual(where(got.first))
  })

  it('a person\'s word for a name another shape is called by is kept: the fact wins over a shape\'s text', () => {
    const got = keptAndAgain(sample(FIRST), FIRST, {}, new Map([['search_orders', 'send']]))
    expect(row(got.first, 'search_orders')).toMatchObject({ shape: 'send', how: 'you' })
    expect(got.keep.facts).toContainEqual({ shape: 'send', value: 'search_orders', added: ['search_orders'] })
    expect(got.keep.notKept).toEqual([])
    expect(row(got.second, 'search_orders')).toMatchObject({ shape: 'send', how: 'kept' })
    expect(where(got.second)).toEqual(where(got.first))
  })

  it('a person\'s word for a name that reads as another name of the trace, which stands elsewhere, is not kept, and that is said', () => {
    const got = keptAndAgain(sample(XRAY), XRAY, AWS, new Map([['send-reply', 'dynamo']]))
    expect(row(got.first, 'send-reply')).toMatchObject({ shape: 'dynamo', how: 'you' })
    expect(row(got.first, 'send_reply')).toMatchObject({ shape: 'send', how: 'name' })
    expect(got.keep.notKept).toEqual([{ name: 'send-reply', why: 'alike' }])
    expect(sayNotKept(got.keep.notKept.length)).toBe('1 name cannot be kept with the diagram: the next trace asks for it again.')
    expect(got.keep.facts.some((fact) => fact.value.includes('send-reply'))).toBe(false)
    // The next trace, with no word of the person's: the tool on its own shape still.
    expect(row(got.second, 'send_reply')).toMatchObject({ shape: 'send', how: 'name' })
    // The same where the other name is one the person left with no shape.
    const out = keptAndAgain(sample(XRAY), XRAY, AWS, new Map<string, string | null>([['send-reply', 'dynamo'], ['send_reply', null]]))
    expect(out.keep.notKept).toEqual([{ name: 'send-reply', why: 'alike' }])
  })

  it('for every sample on three drawings: with the kept names in the facts, no name that stood on a shape stands on another', () => {
    let kept = 0
    for (const name of SAMPLES) {
      for (const opts of [{}, AWS, AWS_ALONE]) {
        const got = keptAndAgain(sample(name), name, opts)
        const before = new Map(got.first.rows.map((one) => [one.key, one.shape]))
        for (const one of got.second.rows) {
          if (before.get(one.key) !== null && before.get(one.key) !== undefined) expect([name, one.name, one.shape]).toEqual([name, one.name, before.get(one.key)])
        }
        // What was kept is found by its fact, and is no guess any more.
        for (const fact of got.keep.facts) {
          for (const added of fact.added) {
            kept++
            expect(got.second.rows.filter((one) => one.name === added).map((one) => [one.shape, one.how])).toContainEqual([fact.shape, 'kept'])
          }
        }
      }
    }
    expect(kept).toBeGreaterThan(10)
  })
})

describe('an AWS SDK\'s span of Bedrock\'s runtime lights Bedrock, as X-Ray\'s subsegment does', () => {
  const doc = () => drawing({ more: [['table', 'Orders table', 'aws-dynamodb']], ways: [['a1', 'agent', 'table', 'call']] })
  const call = (service: string, says: Record<string, string | number> = awsCall(service)): MadeSpan[] => [
    { name: 'POST /invocations', from: 0, to: 10_000 },
    { name: `${service}.Converse`, from: 1000, to: 4000, parent: 0, says },
    { name: 'DynamoDB.Query', from: 5000, to: 6000, parent: 0, says: awsCall('DynamoDB') },
  ]
  const table = (reading: TraceReading) => reading.report.rows.map((one) => [one.what, one.name, one.shape, one.how])

  it('reads the call as a model served by aws.bedrock, by the service\'s word, in each way the word is written', () => {
    for (const service of ['Bedrock Runtime', 'BedrockRuntime', 'Bedrock', 'bedrock-runtime']) {
      const { reading, file } = recorded(otlpOf(call(service)), 'sdk.json', doc())
      expect(table(reading)).toEqual([
        ['step', 'POST /invocations', 'agent', 'service'],
        // By who serves it; the word "Bedrock" alone is the text on the shape, and rule 4 comes first.
        ['model', service, 'bedrock', service === 'Bedrock' ? 'name' : 'provider'],
        ['step', 'DynamoDB.Query', 'table', 'aws'],
      ])
      expect(file.spans[1]).toMatchObject({ what: 'model', name: service, said: `${service}.Converse`, provider: 'aws.bedrock', aws: service, service: '' })
      expect(work(reading.run, 'bedrock')).toEqual([['bedrock', 1, 4]])
      expect(work(reading.run, 'table')).toEqual([['table', 5, 6]])
      expect(sayPlaced(reading.report.recorded)).toBe('3 of 3 spans are placed on 3 shapes.')
      expect(parseRun(serializeRun(reading.run))).toEqual(reading.run)
    }
  })

  it('gives the same row as the same call in AWS X-Ray\'s file', () => {
    const start = 1795269720
    const id = '1-6b01a458-aaaaaaaaaaaaaaaaaaaaaaaa'
    const whole = {
      id: 'a000000000000001',
      name: 'support-agent',
      start_time: start,
      end_time: start + 10,
      trace_id: id,
      subsegments: [
        { id: 'b000000000000001', name: 'Bedrock Runtime', namespace: 'aws', start_time: start + 1, end_time: start + 4 },
        { id: 'b000000000000002', name: 'DynamoDB', namespace: 'aws', start_time: start + 5, end_time: start + 6 },
      ],
    }
    const xray = recorded(JSON.stringify({ Traces: [{ Id: id, Segments: [{ Id: whole.id, Document: JSON.stringify(whole) }] }] }), 'x.json', doc()).reading
    const otlp = recorded(otlpOf(call('Bedrock Runtime')), 'sdk.json', doc()).reading
    expect(table(xray)[1]).toEqual(['model', 'Bedrock Runtime', 'bedrock', 'provider'])
    expect(table(otlp)[1]).toEqual(table(xray)[1])
    expect(work(otlp.run, 'bedrock')).toEqual(work(xray.run, 'bedrock'))
    expect(sayPlaced(xray.report.recorded)).toBe('3 of 3 spans are placed on 3 shapes.')
  })

  it('keeps what the span itself says: its model\'s name, its own word for who serves it; and reads no other call so', () => {
    const spanOf = (says: Record<string, string | number>) => fileOf(otlpOf(call('Bedrock Runtime', says)), 'sdk.json').spans[1]
    // A model that is named goes by its name, and the call says who serves it where the span does not.
    expect(spanOf({ ...awsCall('Bedrock Runtime'), 'gen_ai.operation.name': 'chat', 'gen_ai.request.model': 'example-model-1' })).toMatchObject({ what: 'model', name: 'example-model-1', provider: 'aws.bedrock' })
    expect(spanOf({ ...awsCall('Bedrock Runtime'), 'gen_ai.system': 'example.vendor' })).toMatchObject({ what: 'model', name: 'Bedrock Runtime', provider: 'example.vendor' })
    // An agent's name that was passed down to the SDK's span does not make the call an agent.
    expect(spanOf({ ...awsCall('Bedrock Runtime'), 'gen_ai.agent.name': 'Support agent' })).toMatchObject({ what: 'model', name: 'Bedrock Runtime' })
    // A tool's span that is named stays a tool.
    expect(spanOf({ ...awsCall('Bedrock Runtime'), 'gen_ai.tool.name': 'search_orders' })).toMatchObject({ what: 'tool', name: 'search_orders' })
    // Not a call of an AWS service; and another service of Bedrock's family: steps, as before.
    expect(spanOf({ 'rpc.system': 'grpc', 'rpc.service': 'Bedrock Runtime' })).toMatchObject({ what: 'step', name: 'Bedrock Runtime.Converse', provider: '', aws: '' })
    expect(spanOf(awsCall('Bedrock Agent Runtime'))).toMatchObject({ what: 'step', name: 'Bedrock Runtime.Converse', provider: '', aws: 'Bedrock Agent Runtime' })
    expect(spanOf(awsCall('DynamoDB'))).toMatchObject({ what: 'step', provider: '', aws: 'DynamoDB' })
  })
})

describe('what a saved recorded run says of its file (item 10)', () => {
  // Two runs: an agent's with a span that has no shape and runs on, and one of which nothing is placed.
  const two = (): string =>
    [
      otlpOf(
        [
          { name: 'invoke_agent Support agent', from: 0, to: 10_000, says: agentSays('Support agent') },
          { name: 'cleanup', from: 9000, to: 30_000, parent: 0 },
        ],
        { service: 'other', trace: `${'a'.repeat(24)}00000001` },
      ),
      otlpOf([{ name: 'nightly job', from: 40_000, to: 50_000 }], { service: 'other', trace: `${'b'.repeat(24)}00000002` }),
    ].join('\n')

  it('says "runs" where the file holds a run of which nothing is placed, as it did when the file was read; its length is the record\'s own', () => {
    const { reading } = recorded(two(), 'two.json')
    const saved = readSavedRun(serializeRun(reading.run)) as TraceReading
    expect(isRefusal(saved)).toBe(false)
    expect(sayFile(reading.report)).toBe('two.json: 3 spans of 2 runs, Sat 21 Nov 2026, 14:02:00 UTC, 50 s.')
    expect(reading.run.scenario.about).toBe(sayFile(reading.report))
    // The record holds ONE piece of work of the file's two runs, and says so again.
    expect(reading.run.items.filter((item) => item.parent === null)).toHaveLength(1)
    expect(reading.run.recorded?.traces).toBe(2)
    expect(saved.report.left).toEqual([{ what: 'noWork', count: 1 }])
    expect(saved.report.left.map((one) => sayLeft(one))).toEqual(['1 run of the file has no span on a shape: it is no piece of work here.'])
    // The file's own length is in no field of a record: the report made again says the record's.
    expect(sayFile(saved.report)).toBe('two.json: 3 spans of 2 runs, Sat 21 Nov 2026, 14:02:00 UTC, 10 s.')
    expect(saved.report.length).toBe(reading.run.ended)
    expect(reportOf(reading.run).left).toEqual(saved.report.left)
  })

  it('lists a run by its label, the first stop\'s name with the end of the trace\'s id, where the report of a file says the name alone', () => {
    const { reading } = recorded(two(), 'two.json')
    expect(reading.report.traces.map((one) => [one.id.slice(-8), one.name, one.item])).toEqual([
      ['00000001', 'Support agent', 0],
      ['00000002', '', null],
    ])
    expect(reportOf(reading.run).traces.map((one) => [one.id, one.name, one.item])).toEqual([['', 'Support agent 00000001', 0]])
  })

  it('counts every piece of work of a record that holds more than it lists', () => {
    // 2,003 runs of one span each, the last three with no shape.
    const lines: string[] = []
    for (let i = 0; i < 2003; i++) lines.push(otlpOf([i < 2000 ? { name: 'invoke_agent Support agent', from: i * 10, to: i * 10 + 5, says: agentSays('Support agent') } : { name: 'nightly job', from: i * 10, to: i * 10 + 5 }], { service: 'other', trace: i.toString(16).padStart(32, '0') }))
    const { reading } = recorded(lines.join('\n'), 'day.jsonl')
    const again = reportOf(reading.run)
    expect(again.traces).toHaveLength(2000)
    expect(again.left).toEqual([{ what: 'noWork', count: 3 }])
    expect(sayFile(again)).toBe(sayFile(reading.report))
  })
})

describe('a saved record of more names with a shape than it lists', () => {
  const sum = (rows: ReadonlyArray<{ spans: number }>) => rows.reduce((total, one) => total + one.spans, 0)

  it('a service with 2,051 span names, each on the agent\'s shape: the names with no room are left out of the table, never put into a row with no shape, and their spans are said', () => {
    const spans: MadeSpan[] = [{ name: 'POST /invocations', from: 0, to: 100_000 }]
    for (let i = 0; i < 2050; i++) spans.push({ name: `GET /orders/${i}`, from: 1000 + i * 10, to: 1001 + i * 10, parent: 0 })
    const reading = readTrace(otlpOf(spans), 'routes.json', drawing()) as TraceReading
    expect(isRefusal(reading)).toBe(false)
    // The reading itself has every name in its table, and nothing left out.
    expect(reading.report.rows).toHaveLength(2051)
    expect(reading.report.left).toEqual([])
    const facts = reading.run.recorded as RecordedFacts
    expect(facts.names).toHaveLength(1999)
    expect(facts.names.every((one) => one.shape === 'agent' && one.how === 'service')).toBe(true)
    // No name went into a row with no shape: none is counted as one.
    expect(facts.cut).toEqual({ spans: 0, names: 0, deep: 0 })
    const saved = readSavedRun(serializeRun(reading.run)) as TraceReading
    expect(isRefusal(saved)).toBe(false)
    expect(saved.run).toEqual(reading.run)
    expect(saved.report.rows.filter((one) => one.shape === null)).toEqual([])
    expect(saved.report.left).toEqual([{ what: 'noRow', count: 52 }])
    expect(saved.report.left.map((one) => sayLeft(one))).toEqual(['The names of 52 placed spans are past the limit and are not listed.'])
    // Every span of the record is in a row of its table or is said to be in none.
    expect(sum(saved.report.rows) + 52).toBe(saved.report.recorded.spans)
    expect(sayPlaced(saved.report.recorded)).toBe('2,051 of 2,051 spans are placed on 1 shape.')
  })

  it('with names that ask among them: the row with no shape holds those alone, and each sentence is true of what it counts', () => {
    const base = recorded(sample(FIRST), FIRST).reading
    const placed = (index: number): RecordedFacts['names'][number] => ({ what: 'tool', name: `tool_${index}`, spans: 2, shape: 'agent', how: 'kept' })
    const whole: RecordedFacts = {
      ...base.report.recorded,
      spans: 2005 * 2 + 3 + 1,
      placed: 2005 * 2,
      names: [...Array.from({ length: 2005 }, (_, index) => placed(index)), { what: 'tool', name: 'asks', spans: 3, shape: null, how: 'none' }, { what: 'step', name: 'left out', spans: 1, shape: null, how: 'you' }],
    }
    const facts = savedFacts(whole)
    // 1,999 rows: the names with a shape and the person's word first; then the one row with no shape.
    expect(facts.names).toHaveLength(2000)
    expect(facts.names[1999]).toEqual({ what: 'step', name: '', spans: 4, shape: null, how: 'none' })
    expect(facts.cut.names).toBe(2)
    const again = reportOf(parseRun(serializeRun({ ...base.run, recorded: facts })))
    expect(again.rows[1999]).toMatchObject({ name: '', spans: 4, shape: null, more: 2 })
    expect(sayNoShape(again.rows[1999])).toBe('4 spans at 2 more names have no shape')
    expect(again.left.map((one) => sayLeft(one))).toEqual(['2 names past the limit are one row with no shape.', 'The names of 12 placed spans are past the limit and are not listed.'])
    expect(sum(again.rows) + 12).toBe(again.recorded.spans)
    // One span alone is said so.
    expect(sayLeft({ what: 'noRow', count: 1 })).toBe('The name of 1 placed span is past the limit and is not listed.')
    expect(sayLeft({ what: 'noRow', count: 3, limit: 2000 })).toBe('The names of 3 placed spans are past the limit of 2,000 and are not listed.')
  })
})
