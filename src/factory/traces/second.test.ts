import { afterEach, describe, expect, it, vi } from 'vitest'
import { AWS_CONCEPTS, conceptById, CONCEPTS } from '../../model/defaults'
import { parseRun, serializeRun } from '../../model/validate'
import { readFactory } from '../engine'
import { recordFaults } from '../engine/testkit'
import { agentSays, modelSays, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { namesToKeep, placeTrace, readTraceFile, sayLeft, sayPlaced } from './index'
import { awsTables } from './place'
import { NO_TRACE_LINES } from './tell'
import { drawing, fileOf, leftOf, recorded, refusalOf, sample } from './testkit'
import type { TraceReading } from './types'

// What the second independent check of this folder found, each held here. Every file is MADE UP.

function sound({ run }: TraceReading, doc = drawing()): void {
  expect(parseRun(serializeRun(run))).toEqual(run)
  expect(recordFaults(run, readFactory(doc))).toEqual([])
}

const three: MadeSpan[] = [
  { name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') },
  { name: 'chat example-model-1', from: 100, to: 900, parent: 0, says: modelSays('example-model-1', 100, 10) },
  { name: 'execute_tool search_orders', from: 1000, to: 2000, parent: 0, says: toolSays('search_orders') },
]

describe('a text of many lines that is no trace is refused at once', () => {
  afterEach(() => vi.restoreAllMocks())

  it('hands the parser no line that does not begin and end as an object or a list does', () => {
    // 300,000 short lines that are no JSON. A failed parse each is what made 8 MB of them take ten seconds.
    const text = 'ab\n'.repeat(300_000)
    const parse = vi.spyOn(JSON, 'parse')
    const refusal = refusalOf(readTraceFile(text, 'log.txt'))
    const asked = parse.mock.calls.length
    expect(refusal.why).toBe('none')
    // The whole text once, and not one line.
    expect(asked).toBeLessThanOrEqual(2)
  })

  it('stops at the first 10,000 lines that hold no trace, whatever they are', () => {
    // Lines that begin and end as an object does and are no JSON: the parser is asked, and only so often.
    const parse = vi.spyOn(JSON, 'parse')
    const refusal = refusalOf(readTraceFile('{x}\n'.repeat(60_000), 'rows.txt'))
    const asked = parse.mock.calls.length
    expect(refusal.why).toBe('none')
    expect(asked).toBeLessThanOrEqual(NO_TRACE_LINES + 2)
    // Lines of JSON that are no trace end there too.
    expect(refusalOf(readTraceFile('{"a":1}\n'.repeat(60_000), 'rows.jsonl')).why).toBe('none')
    expect(NO_TRACE_LINES).toBe(10_000)
  })

  it('reads a trace that stands after fewer such lines, and counts them; after 10,000 the text is no file of traces', () => {
    const line = otlpOf(three)
    const file = fileOf(`${'no\n'.repeat(NO_TRACE_LINES - 1)}${line}\n`, 'late.jsonl')
    expect(file.spans).toHaveLength(3)
    expect(leftOf(file.left, 'line')).toBe(NO_TRACE_LINES - 1)
    expect(sayLeft(file.left.find((one) => one.what === 'line')!)).toBe(
      '9,999 lines could not be read. The file may have been copied while it was being written. Lines 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 9,989 more.',
    )
    expect(refusalOf(readTraceFile(`${'no\n'.repeat(NO_TRACE_LINES)}${line}\n`, 'late.jsonl')).why).toBe('none')
  })

  it('counts every line that could not be read once a trace was found, to the end of the text', () => {
    const file = fileOf(`${otlpOf(three)}\n${'no\n'.repeat(NO_TRACE_LINES + 500)}${otlpOf(three, { trace: 'b'.repeat(32) })}\n`, 'tail.jsonl')
    expect(file.spans).toHaveLength(6)
    expect(file.traces).toBe(2)
    expect(leftOf(file.left, 'line')).toBe(NO_TRACE_LINES + 500)
  })

  it('does not count lines of metrics or logs towards it: a file that begins with a day of metrics is read', () => {
    const file = fileOf(`${'{"resourceMetrics":[]}\n'.repeat(NO_TRACE_LINES + 1)}${otlpOf(three)}\n`, 'all-signals.jsonl')
    expect(file.spans).toHaveLength(3)
    expect(leftOf(file.left, 'notTraces')).toBe(NO_TRACE_LINES + 1)
    // Metrics alone are still said by their name.
    expect(refusalOf(readTraceFile('{"resourceMetrics":[]}\n'.repeat(NO_TRACE_LINES + 1), 'metrics.jsonl')).why).toBe('metrics')
  })

  it('counts a line that is cut, and one that only begins as an object, without asking the parser', () => {
    const cut = otlpOf(three).slice(0, 200)
    const parse = vi.spyOn(JSON, 'parse')
    const file = fileOf(`${otlpOf(three)}\n${cut}\n   {"resourceSpans": [\n`, 'cut.jsonl')
    // The whole text, and the one line that is a trace.
    const asked = parse.mock.calls.length
    expect(asked).toBe(2)
    expect(file.left).toEqual([{ what: 'line', count: 2, at: [2, 3] }])
  })

  it('tells a console print whose lists end in a value on a line of its own', () => {
    // A number, a text or a flag alone on a line is JSON, and says nothing of what the file is.
    const print = JSON.stringify({ name: 'chat', context: { trace_id: '0x5b8aa5a2d2c872e8321cf37308d69df2', span_id: '0x051581bf3cb55c13' }, events: [1, true, 'done'] }, null, 4)
    expect(refusalOf(readTraceFile(`${print}\n${print}\n`, 'print.txt')).why).toBe('console')
  })
})

describe('a call under more calls than are shown', () => {
  it('is counted, each one, whichever shape it stands on', () => {
    // 100 spans one inside the other, the two tools in turn, the limit of what is shown 10: the agent, 10 calls,
    // and 89 calls too deep. Each of them stands on another shape than the span over it: each is a call.
    const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 1000, says: agentSays('Support agent') }]
    for (let k = 1; k < 100; k++) spans.push({ name: 'x', from: k, to: 1000 - k, parent: k - 1, says: toolSays(k % 2 === 1 ? 'search_orders' : 'send_reply') })
    const { reading } = recorded(otlpOf(spans), 'deep.json', drawing(), { limits: { shown: 10 } })
    expect(reading.run.items).toHaveLength(11)
    expect(reading.report.recorded.cut.deep).toBe(89)
    expect(sayLeft(reading.report.left.find((one) => one.what === 'deep')!)).toBe('89 calls under more than 9 calls are added to the call above them.')
    sound(reading)
  })

  it('is not counted where it stands on the shape of the span over it: that is one visit, shown or not', () => {
    // Under the 10th call: two spans on search_orders (a call, and a part of its visit), then one on send_reply.
    const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 1000, says: agentSays('Support agent') }]
    for (let k = 1; k <= 10; k++) spans.push({ name: 'x', from: k, to: 1000 - k, parent: k - 1, says: toolSays(k % 2 === 1 ? 'search_orders' : 'send_reply') })
    spans.push({ name: 'x', from: 11, to: 989, parent: 10, says: toolSays('search_orders') })
    spans.push({ name: 'x', from: 12, to: 988, parent: 11, says: toolSays('search_orders') })
    spans.push({ name: 'x', from: 13, to: 987, parent: 12, says: toolSays('send_reply') })
    const { reading } = recorded(otlpOf(spans), 'deep.json', drawing(), { limits: { shown: 10 } })
    expect(reading.run.items).toHaveLength(11)
    expect(reading.report.recorded.cut.deep).toBe(2)
    sound(reading)
  })
})

describe('the record of one run alone', () => {
  const TRACE = 'c'.repeat(32)

  it('begins at 0 where a part of its first visit began before the visit', () => {
    // The agent's span from 0.5 s; under it a span of the same agent that began at 0.2 s (a child that begins
    // before its parent: as written), and a call. The part has no span of its own, so it sets no 0.
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 500, to: 5500, says: agentSays('Support agent') },
      { name: 'invoke_agent Support agent', from: 200, to: 5400, parent: 0, says: agentSays('Support agent') },
      { name: 'execute_tool search_orders', from: 3300, to: 5400, parent: 0, says: toolSays('search_orders') },
    ]
    const text = otlpOf(spans, { trace: TRACE })
    const { reading } = recorded(text, 'early.json', drawing(), { only: TRACE })
    expect(Math.min(...reading.run.spans.map((span) => span.start))).toBe(0)
    expect(reading.run.items[0].born).toBe(0)
    expect(reading.run.spans.filter((span) => span.kind === 'work').map((span) => [span.at, span.start, span.end])).toEqual([['agent', 0, 5], ['search', 2.8, 4.9]])
    // The instant of that 0 is the visit's own start.
    expect(reading.report.recorded.startedAt).toBe('2026-11-21T14:02:00.500Z')
    sound(reading)
    // The whole file's record keeps the file's 0, the earliest start of any span in it, as before.
    const whole = recorded(text, 'early.json').reading
    expect(whole.run.spans.filter((span) => span.kind === 'work').map((span) => [span.at, span.start, span.end])).toEqual([['agent', 0.3, 5.3], ['search', 3.1, 5.2]])
    expect(whole.report.recorded.startedAt).toBe('2026-11-21T14:02:00.200Z')
  })

  it('keeps a failure of such a part within the record', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 500, to: 5500, says: agentSays('Support agent') },
      { name: 'invoke_agent Support agent', from: 100, to: 300, parent: 0, says: agentSays('Support agent'), status: { code: 2, message: 'Gave up early' } },
    ]
    const { reading } = recorded(otlpOf(spans, { trace: TRACE }), 'early.json', drawing(), { only: TRACE })
    expect(reading.run.marks).toEqual([{ time: 0, kind: 'problem', at: 'agent', item: 0, say: 'Gave up early' }])
    expect(Math.min(...reading.run.spans.map((span) => span.start))).toBe(0)
    sound(reading)
  })

  it('begins at 0 where a call began before the visit that made it', () => {
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 700, to: 900, says: agentSays('Support agent') },
      { name: 'execute_tool search_orders', from: 500, to: 800, parent: 0, says: toolSays('search_orders') },
    ]
    const { reading } = recorded(otlpOf(spans, { trace: TRACE }), 'early.json', drawing(), { only: TRACE })
    expect(Math.min(...reading.run.spans.map((span) => span.start))).toBe(0)
    expect(reading.run.spans.filter((span) => span.kind === 'work').map((span) => [span.at, span.start, span.end])).toEqual([['search', 0, 0.3], ['agent', 0.2, 0.4]])
    sound(reading)
  })
})

// Item 11: rule 6 (by its AWS service) and the tables of rules 6 and 7, read from the catalogue on this disk.

const XRAY = 'xray-batch-get-traces.json'
const labelOf = (concept: string): string => conceptById(concept)?.label ?? ''

/** A span that is a call of an AWS service, as an AWS SDK's instrumentation writes it. */
const awsCall = (service: string): Record<string, string | number> => ({ 'rpc.system': 'aws-api', 'rpc.service': service, 'rpc.method': 'Query' })

describe('the tables of rules 6 and 7 are read from the catalogue', () => {
  it('finds every AWS concept of the catalogue by its label and by its name, and no word names two', () => {
    const aws = [...CONCEPTS, ...AWS_CONCEPTS].filter((concept) => concept.aws !== undefined)
    expect(aws.length).toBeGreaterThan(300)
    for (const concept of aws) {
      expect(awsTables.conceptOf(concept.label), concept.id).toBe(concept.id)
      expect(awsTables.conceptOf(concept.name), concept.id).toBe(concept.id)
    }
  })

  it('reads a service\'s word as a trace writes it: an SDK\'s, an X-Ray subsegment\'s, a segment\'s origin', () => {
    expect(awsTables.conceptOf('DynamoDB')).toBe('aws-dynamodb')
    expect(awsTables.conceptOf('Lambda')).toBe('aws-lambda')
    expect(awsTables.conceptOf('AWS::Lambda::Function')).toBe('aws-lambda')
    expect(awsTables.conceptOf('AWS::StepFunctions::StateMachine')).toBe('aws-step-functions')
    expect(awsTables.conceptOf('S3')).toBe(awsTables.conceptOf('Amazon Simple Storage Service'))
    expect(awsTables.conceptOf('Bedrock')).toBe('bedrock')
    // No row that the catalogue does not state: an SDK's own word for a part of a service is not guessed at.
    expect(awsTables.conceptOf('BedrockRuntime')).toBeNull()
    expect(awsTables.conceptOf('no such service')).toBeNull()
    expect(awsTables.conceptOf('')).toBeNull()
  })

  it('reads who serves a model from the same table: aws.bedrock is AWS Bedrock, and no other vendor is an AWS concept', () => {
    expect(awsTables.providerConcept('aws.bedrock')).toBe('bedrock')
    for (const provider of ['anthropic', 'openai', 'gcp.vertex_ai', 'azure.ai.openai', 'bedrock', 'aws.', '']) expect(awsTables.providerConcept(provider), provider).toBeNull()
  })
})

describe('rule 6: a step that is a call of one AWS service lands on the one shape of that service', () => {
  /** The agent, Bedrock, and the two AWS services as the AWS part of the library makes them. */
  const awsShapes = (dynamo = labelOf('aws-dynamodb'), lambda = labelOf('aws-lambda')) =>
    drawing({
      without: ['search', 'send'],
      more: [['dynamo', dynamo, 'aws-dynamodb'], ['lambda', lambda, 'aws-lambda']],
      ways: [['a1', 'agent', 'dynamo', 'call'], ['a2', 'agent', 'lambda', 'call']],
    })

  it('the X-Ray sample, with the shapes left at their AWS labels: the function\'s segment lands by its origin, on the shape of the call that reached it', () => {
    expect([labelOf('aws-dynamodb'), labelOf('aws-lambda'), labelOf('bedrock')]).toEqual(['AWS DynamoDB', 'AWS Lambda', 'AWS Bedrock'])
    const doc = awsShapes()
    const { reading, placing, graph } = recorded(sample(XRAY), XRAY, doc)
    const row = (name: string) => reading.report.rows.find((one) => one.name === name)
    // By their names, as before: the vendor word is left off both sides.
    expect(row('DynamoDB')).toMatchObject({ shape: 'dynamo', how: 'name', guess: false })
    expect(row('Lambda')).toMatchObject({ shape: 'lambda', how: 'name', guess: false })
    expect(row('Bedrock Runtime')).toMatchObject({ shape: 'bedrock', how: 'provider', guess: true })
    // The function's own segment (origin AWS::Lambda::Function) is named as nothing on the drawing is: by its
    // AWS service it stands on AWS Lambda, a guess, and is one visit there with the call that reached it.
    expect(row('send-reply')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(reading.run.spans.filter((span) => span.kind === 'work' && span.at === 'lambda').map((span) => [span.start, span.end])).toEqual([[18.3, 18.9]])
    expect(sayPlaced(reading.report.recorded)).toBe('9 of 9 spans are placed on 4 shapes.')
    expect(reading.report.recorded.noConnector).toEqual([])
    // A guess is kept with the diagram so that the next trace asks nothing. Not this one: "send-reply" reads as
    // "send_reply" does, which stands on the agent's shape by its service's name, and a kept name moves no other
    // (third.test.ts holds what the next trace then does).
    expect(namesToKeep(placing, graph).facts).toContainEqual({ shape: 'bedrock', value: 'Bedrock Runtime', added: ['Bedrock Runtime'] })
    expect(namesToKeep(placing, graph).facts.some((fact) => fact.shape === 'lambda')).toBe(false)
    sound(reading, doc)
  })

  it('the same sample with the shapes named as a person names them: the calls land by their AWS service', () => {
    const doc = awsShapes('Orders table', 'Reply function')
    const { reading } = recorded(sample(XRAY), XRAY, doc)
    const row = (name: string) => reading.report.rows.find((one) => one.name === name)
    expect(row('DynamoDB')).toMatchObject({ shape: 'dynamo', how: 'aws', guess: true })
    expect(row('Lambda')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(row('send-reply')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(sayPlaced(reading.report.recorded)).toBe('9 of 9 spans are placed on 4 shapes.')
    sound(reading, doc)
  })

  it('places nothing by it where two shapes are of the service, or none is', () => {
    const two = drawing({ without: ['search', 'send'], more: [['one', 'Reply function', 'aws-lambda'], ['other', 'Billing function', 'aws-lambda']] })
    expect(recorded(sample(XRAY), XRAY, two).reading.report.rows.find((one) => one.name === 'Lambda')).toMatchObject({ shape: null, how: 'none' })
    // A shape that is only CALLED as the service is, and is of another concept, is found by its name alone.
    const named = drawing({ without: ['search', 'send'], more: [['lambda', 'Reply function', 'mcp-server']] })
    expect(recorded(sample(XRAY), XRAY, named).reading.report.rows.find((one) => one.name === 'Lambda')).toMatchObject({ shape: null, how: 'none' })
  })

  it('OpenTelemetry: a span of an AWS SDK lands by rpc.service, where rpc.system is aws-api', () => {
    const doc = drawing({ more: [['table', 'Orders table', 'aws-dynamodb']], ways: [['a1', 'agent', 'table', 'call']] })
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') },
      { name: 'DynamoDB.Query', from: 1000, to: 2000, parent: 0, says: awsCall('DynamoDB') },
      { name: 'DynamoDB.Query', from: 3000, to: 3500, parent: 0, says: awsCall('DynamoDB') },
    ]
    // Its service's name is on no shape here, so rule 5 has nothing to say before rule 6.
    const { reading } = recorded(otlpOf(spans, { service: 'orders-worker' }), 'sdk.json', doc)
    expect(reading.report.rows.find((one) => one.name === 'DynamoDB.Query')).toMatchObject({ shape: 'table', how: 'aws', guess: true, spans: 2 })
    expect(reading.run.spans.filter((span) => span.kind === 'move' && span.at === 'a1')).toHaveLength(4)
    sound(reading, doc)
    // The same name for calls of two services, or a span of that name that calls none: not all of one service.
    const mixed = recorded(otlpOf([spans[0], spans[1], { ...spans[2], says: awsCall('S3') }], { service: 'orders-worker' }), 'sdk.json', doc).reading
    expect(mixed.report.rows.find((one) => one.name === 'DynamoDB.Query')).toMatchObject({ shape: null, how: 'none' })
    const some = recorded(otlpOf([spans[0], spans[1], { ...spans[2], says: {} }], { service: 'orders-worker' }), 'sdk.json', doc).reading
    expect(some.report.rows.find((one) => one.name === 'DynamoDB.Query')).toMatchObject({ shape: null, how: 'none' })
    // A span that says rpc.service of another system is no call of an AWS service.
    const other = recorded(otlpOf([spans[0], { ...spans[1], says: { 'rpc.system': 'grpc', 'rpc.service': 'DynamoDB' } }], { service: 'orders-worker' }), 'sdk.json', doc).reading
    expect(other.report.rows.find((one) => one.name === 'DynamoDB.Query')).toMatchObject({ shape: null, how: 'none' })
  })

  it('comes after a name on a shape; and an AWS call lights the AWS shape, not its caller\'s by the program\'s service name', () => {
    const doc = drawing({ more: [['table', 'Orders table', 'aws-dynamodb'], ['query', 'DynamoDB.Query', 'mcp-server']], ways: [['a1', 'agent', 'table', 'call']] })
    const spans: MadeSpan[] = [
      { name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') },
      { name: 'DynamoDB.Query', from: 1000, to: 2000, parent: 0, says: awsCall('DynamoDB') },
      { name: 'DynamoDB.Scan', from: 3000, to: 3500, parent: 0, says: awsCall('DynamoDB') },
      { name: 'POST /invocations', from: 100, to: 4900, parent: 0, says: {} },
    ]
    // The program's service is named as the agent's shape is ("support-agent" is "Support agent").
    const text = otlpOf(spans, { service: 'support-agent' })
    const { reading, file } = recorded(text, 'sdk.json', doc)
    const rows = reading.report.rows
    expect(rows.find((one) => one.name === 'DynamoDB.Query')).toMatchObject({ shape: 'query', how: 'name' })
    // The SDK's span is a call OUT of the program: it is not of the service that made it, so rule 5 does not
    // put it into its caller's visit, and rule 6 lights the AWS shape, as it does for X-Ray's calls.
    expect(rows.find((one) => one.name === 'DynamoDB.Scan')).toMatchObject({ shape: 'table', how: 'aws', guess: true })
    expect(reading.run.spans.filter((span) => span.kind === 'work' && span.at === 'table').map((span) => [span.start, span.end])).toEqual([[3, 3.5]])
    expect(reading.run.spans.filter((span) => span.kind === 'move' && span.at === 'a1')).toHaveLength(2)
    // A span of the program that calls no AWS service is still of its service: the web framework's span stands
    // on the agent's shape by rule 5, inside the agent's visit.
    expect(rows.find((one) => one.name === 'POST /invocations')).toMatchObject({ shape: 'agent', how: 'service', guess: true })
    expect(file.spans.map((span) => [span.said, span.service, span.aws])).toEqual([
      ['invoke_agent Support agent', 'support-agent', ''],
      ['DynamoDB.Query', '', 'DynamoDB'],
      ['DynamoDB.Scan', '', 'DynamoDB'],
      ['POST /invocations', 'support-agent', ''],
    ])
    sound(reading, doc)
    // rpc.service of another system is no call of an AWS service: the span keeps its service, and rule 5 has it.
    const grpc = recorded(otlpOf([spans[0], { ...spans[2], says: { 'rpc.system': 'grpc', 'rpc.service': 'DynamoDB' } }], { service: 'support-agent' }), 'sdk.json', doc)
    expect(grpc.file.spans[1]).toMatchObject({ service: 'support-agent', aws: '' })
    expect(grpc.reading.report.rows.find((one) => one.name === 'DynamoDB.Scan')).toMatchObject({ shape: 'agent', how: 'service' })
  })
})

describe('two things the sister seats\' checks found, cured in this seat\'s second sitting', () => {
  it('keeps a name with braces with the diagram: a route as OpenTelemetry writes it is plain', () => {
    const route = 'GET /orders/{id}'
    const text = otlpOf(
      [
        { name: 'invoke_agent Support agent', from: 0, to: 5000, says: agentSays('Support agent') },
        { name: route, from: 1000, to: 2000, parent: 0, says: {} },
        { name: 'execute_tool a', from: 2100, to: 2200, parent: 0, says: toolSays('toString') },
        { name: 'execute_tool b', from: 2300, to: 2400, parent: 0, says: toolSays('<b>bold</b>') },
      ],
      { service: 'orders-api' },
    )
    const file = fileOf(text)
    const graph = readFactory(drawing())
    // It asks. Placed by hand it is kept in the fact of its shape; so is a name that every object has as a
    // member (the value of a fact, never a key); a name of markup is still not plain.
    expect(placeTrace(file, graph).rows.find((row) => row.name === route)).toMatchObject({ shape: null, how: 'none' })
    const placing = placeTrace(file, graph, { choices: new Map([[route, 'search'], ['toString', 'search'], ['<b>bold</b>', 'search']]) })
    expect(namesToKeep(placing, graph)).toEqual({ facts: [{ shape: 'search', value: `${route}, toString`, added: [route, 'toString'] }], notKept: [{ name: '<b>bold</b>', why: 'plain' }] })
    // With the fact written, the next trace asks nothing of it: the name is found by rule 2.
    const kept = readFactory(drawing({ facts: { search: { 'Trace names': `${route}, toString` } } }))
    const again = placeTrace(file, kept).rows
    expect(again.find((row) => row.name === route)).toMatchObject({ shape: 'search', how: 'kept' })
    expect(again.find((row) => row.name === 'toString')).toMatchObject({ shape: 'search', how: 'kept' })
  })

  it('takes every mark that turns the direction of a text out of a name it keeps, the three single ones too', () => {
    // Written by their numbers: none of them is seen in a file. Arabic letter, left to right, right to left; an
    // embedding, an override and the two ends of the isolates.
    for (const code of [0x061c, 0x200e, 0x200f, 0x202a, 0x202e, 0x2066, 0x2069]) {
      const mark = String.fromCharCode(code)
      const file = fileOf(otlpOf([{ name: `invoke_agent${mark} x`, from: 0, to: 10, says: agentSays(`Support${mark} agent`) }]), `a${mark}b.json`)
      expect([file.name, file.title], code.toString(16)).toEqual(['ab.json', 'ab'])
      expect([file.spans[0].name, file.spans[0].said], code.toString(16)).toEqual(['Support agent', 'invoke_agent x'])
      // It is compared as it is kept: the name finds the shape of that text.
      expect(placeTrace(file, readFactory(drawing())).rows[0], code.toString(16)).toMatchObject({ name: 'Support agent', shape: 'agent', how: 'name' })
    }
  })

  it('keeps the base name alone of a path whose folder\'s name holds a line break', () => {
    const unix = fileOf(otlpOf(three), '/home/some\none/Secret Project/x.json')
    expect([unix.name, unix.title]).toEqual(['x.json', 'x'])
    const windows = fileOf(otlpOf(three), 'C:\\Users\\some\r\none\\Secret Project\\y.otlp.json')
    expect([windows.name, windows.title]).toEqual(['y.otlp.json', 'y.otlp'])
    // Nothing of the folders is in the record or its report.
    const { reading } = recorded(otlpOf(three), '/home/some\none/Secret Project/x.json')
    expect(reading.run.recorded?.file).toBe('x.json')
    expect(reading.run.scenario.name).toBe('x')
    expect(JSON.stringify(reading)).not.toContain('Secret')
    sound(reading)
  })
})
