import { describe, expect, it } from 'vitest'
import { parseRun, serializeRun } from '../../model/validate'
import type { FactoryRun } from '../../model/types'
import { readFactory, readRun } from '../engine'
import { recordFaults } from '../engine/testkit'
import { readTrace, readTraceFile, sayFigures, sayFile, sayLeft, sayNoShape, sayPlaced, sayRecorded } from './index'
import { drawing, fileOf, recorded, refusalOf, sample } from './testkit'
import type { TraceReading } from './types'

// AWS X-Ray's BatchGetTraces. The sample is MADE UP (fixtures/MADE-UP.txt): no system wrote it.

const XRAY = 'xray-batch-get-traces.json'
const workSpans = (run: FactoryRun) => run.spans.filter((span) => span.kind === 'work')
const lengths = (run: FactoryRun, at: string) => workSpans(run).filter((span) => span.at === at).map((span) => Math.round((span.end - span.start) * 1e6) / 1e6)

function sound({ run }: TraceReading, doc = drawing()): void {
  expect(parseRun(serializeRun(run))).toEqual(run)
  expect(recordFaults(run, readFactory(doc))).toEqual([])
}

/** The sample with each `Document` as an object, as the console's raw data shows it. */
function asObjects(text: string): string {
  const whole = JSON.parse(text) as { Traces: Array<{ Segments: Array<{ Document: unknown }> }> }
  for (const trace of whole.Traces) for (const segment of trace.Segments) segment.Document = JSON.parse(segment.Document as string)
  return JSON.stringify(whole)
}

/** A file of one trace with the segments handed in. */
const START = 1795269720
function xrayOf(segments: Array<Record<string, unknown>>, id = '1-6b01a458-000000000000000000000001'): string {
  return JSON.stringify({ Traces: [{ Id: id, Segments: segments.map((segment) => ({ Id: segment.id, Document: JSON.stringify({ trace_id: id, ...segment }) })) }], UnprocessedTraceIds: [] })
}

/** A drawing with AWS's shapes at their own names: the agent, Bedrock, Amazon DynamoDB and AWS Lambda. */
const awsDrawing = () =>
  drawing({
    without: ['search', 'send'],
    more: [['dynamo', 'Amazon DynamoDB', 'mcp-server'], ['lambda', 'AWS Lambda', 'mcp-server']],
    ways: [['a1', 'agent', 'dynamo', 'call'], ['a2', 'agent', 'lambda', 'call']],
  })

describe('AWS X-Ray, the sample', () => {
  it('reads 9 spans of 1 piece of work, 42.5 s, with no tokens and no cost', () => {
    const { file, reading } = recorded(sample(XRAY), XRAY)
    const { run, report } = reading
    expect(file.from).toBe('xray')
    expect(file.spans).toHaveLength(9)
    expect(file.found).toBe(9)
    expect(file.left).toEqual([])
    expect(file.startedAt).toBe('2026-11-21T14:02:00.000Z')
    expect(file.madeUp).toBe(false)
    // Two segments and seven subsegments: steps by their names, but for the three calls of Bedrock, which are a model's.
    expect(file.spans.map((span) => [span.what, span.name, span.start, span.end])).toEqual([
      ['step', 'support-agent', 0, 42.5],
      ['model', 'Bedrock Runtime', 0.4, 6.9],
      ['step', 'search_orders', 7, 9.3],
      ['step', 'DynamoDB', 7.2, 9.1],
      ['model', 'Bedrock Runtime', 9.4, 18.1],
      ['step', 'send_reply', 18.2, 19],
      ['step', 'Lambda', 18.3, 18.9],
      ['model', 'Bedrock Runtime', 19.1, 42.3],
      ['step', 'send-reply', 18.35, 18.85],
    ])
    // The segment of the function hangs under the subsegment that called it.
    expect(file.spans[8].parent).toBe(6)
    expect(file.spans.map((span) => span.orphan)).not.toContain(true)
    expect(file.spans.filter((span) => span.what === 'model').map((span) => span.provider)).toEqual(['aws.bedrock', 'aws.bedrock', 'aws.bedrock'])
    expect(file.spans.map((span) => span.aws)).toEqual(['', 'Bedrock Runtime', '', 'DynamoDB', 'Bedrock Runtime', '', 'Lambda', 'Bedrock Runtime', 'AWS::Lambda::Function'])

    expect(run.items.filter((item) => item.parent === null)).toHaveLength(1)
    expect(run.ended).toBe(42.5)
    expect(run.items[0].label).toBe('support-agent 69bab5d6')
    // 6.5, 8.7 and 23.2 s, exact: the times are whole microseconds before anything is worked out with them.
    expect(lengths(run, 'bedrock')).toEqual([6.5, 8.7, 23.2])
    expect(report.recorded).toMatchObject({ from: 'xray', traces: 1, spans: 9, tokens: { in: 0, out: 0, other: 0 }, unknown: ['cost', 'tokens'] })
    expect(sayFigures(report)).toBe('42.5 s, cost and tokens not in the trace')
    expect(sayRecorded(report.recorded)).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(sayFile(report)).toBe('xray-batch-get-traces.json: 9 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s.')
    sound(reading)
  })

  it('lands on the small drawing: the agent and its tools by their names, the model by who serves it; the AWS services ask', () => {
    const { reading, graph } = recorded(sample(XRAY), XRAY)
    const { run, report } = reading
    expect(report.rows.map((row) => [row.what, row.name, row.spans, row.shape, row.how])).toEqual([
      ['step', 'support-agent', 1, 'agent', 'name'],
      ['model', 'Bedrock Runtime', 3, 'bedrock', 'provider'],
      ['step', 'search_orders', 1, 'search', 'name'],
      ['step', 'DynamoDB', 1, null, 'none'],
      ['step', 'send_reply', 1, 'send', 'name'],
      ['step', 'Lambda', 1, null, 'none'],
      // The function's own segment is named as its tool is: it is part of that tool's visit.
      ['step', 'send-reply', 1, 'send', 'name'],
    ])
    expect(sayPlaced(report.recorded)).toBe('7 of 9 spans are placed on 4 shapes. 2 have no shape.')
    expect(report.rows.filter((row) => row.shape === null).map((row) => sayNoShape(row))).toEqual(['1 span at DynamoDB has no shape', '1 span at Lambda has no shape'])
    expect(workSpans(run).map((span) => [span.at, span.start, span.end])).toEqual([
      ['agent', 0, 42.5],
      ['bedrock', 0.4, 6.9],
      ['search', 7, 9.3],
      ['bedrock', 9.4, 18.1],
      ['send', 18.2, 19],
      ['bedrock', 19.1, 42.3],
    ])
    expect(report.recorded.noConnector).toEqual([])
    expect(report.left).toEqual([])
    expect(readRun(run, graph).beats({ calls: 'each' })[0].say).toBe('Support agent asks Bedrock: a model call.')
  })

  it('reads a Document that is an object as one that is text: the same record', () => {
    const text = recorded(sample(XRAY), XRAY).reading
    const object = recorded(asObjects(sample(XRAY)), XRAY).reading
    expect(object.run.items).toEqual(text.run.items)
    expect(object.run.spans).toEqual(text.run.spans)
    expect(object.report.rows).toEqual(text.report.rows)
    expect(object.report.recorded.spans).toBe(9)
    expect(object.run.ended).toBe(42.5)
  })

  it('lands by itself on a drawing with the shapes Amazon DynamoDB, AWS Lambda and Bedrock', () => {
    const doc = awsDrawing()
    const { reading } = recorded(sample(XRAY), XRAY, doc)
    const { run, report } = reading
    const row = (name: string) => report.rows.find((one) => one.name === name)
    expect(row('DynamoDB')).toMatchObject({ shape: 'dynamo', how: 'name', guess: false })
    expect(row('Lambda')).toMatchObject({ shape: 'lambda', how: 'name', guess: false })
    expect(row('Bedrock Runtime')).toMatchObject({ shape: 'bedrock', how: 'provider', guess: true })
    // The agent's own work between its calls stands on the agent, by its service's name: a guess, and said.
    expect(row('search_orders')).toMatchObject({ shape: 'agent', how: 'service', guess: true })
    // The call of Lambda and the function it reached are one visit to one shape.
    expect(row('send-reply')).toMatchObject({ shape: null, how: 'none' })
    expect(lengths(run, 'lambda')).toEqual([0.6])
    expect(lengths(run, 'dynamo')).toEqual([1.9])
    expect(report.recorded.noConnector).toEqual([])
    sound(reading, doc)
  })
})

describe('AWS X-Ray, the edges of the sample', () => {
  it('reads several answers, one a line, as the runs of one file', () => {
    const one = JSON.stringify(JSON.parse(sample(XRAY)))
    const other = one.replaceAll('1-6b01a458-1a46e6a68c37e8f969bab5d6', '1-6b01a458-000000000000000000000009')
    const { file, reading } = recorded(`${one}\r\n\n${other}\n`, 'two.jsonl')
    expect(file.from).toBe('xray')
    expect(file.spans).toHaveLength(18)
    expect(file.traces).toBe(2)
    expect(reading.run.items.filter((item) => item.parent === null)).toHaveLength(2)
    expect(reading.run.scenario.load).toBe('stream')
    sound(reading)
  })

  it('lets the function\'s own segment go with the call where the tool that made the call is named as the function is, and the drawing has AWS Lambda too', () => {
    // send_reply calls Lambda, and the function it reached is named as the tool is. By rule 4 alone it would
    // stand on the tool's shape again, under the call of Lambda: a call back into the tool that made the call,
    // listed as "drawn the other way round" against a drawing with no fault. The tool's shape is the shape of a
    // span OVER that call, so the segment goes with the call: one visit to AWS Lambda.
    const doc = drawing({ more: [['lambda', 'AWS Lambda', 'mcp-server']], ways: [['s1', 'send', 'lambda', 'call']] })
    const { reading } = recorded(sample(XRAY), XRAY, doc)
    const row = (name: string) => reading.report.rows.find((one) => one.name === name)
    expect(row('send_reply')).toMatchObject({ shape: 'send', how: 'name', guess: false })
    expect(row('Lambda')).toMatchObject({ shape: 'lambda', how: 'name', guess: false })
    expect(row('send-reply')).toMatchObject({ shape: 'lambda', how: 'aws', guess: true })
    expect(reading.report.recorded.noConnector).toEqual([])
    expect(lengths(reading.run, 'lambda')).toEqual([0.6])
    expect(lengths(reading.run, 'send')).toEqual([0.8])
    // The call goes out along the drawing's connector and comes back along it.
    expect(reading.run.spans.filter((span) => span.kind === 'move' && span.at === 's1').map((span) => [span.start, span.back ?? false])).toEqual([[18.3, false], [18.9, true]])
    sound(reading, doc)
    // The person's word still comes first: with no shape for it, the same one visit, and nothing is listed.
    const chosen = recorded(sample(XRAY), XRAY, doc, { choices: new Map([['send-reply', null]]) }).reading
    expect(chosen.report.rows.find((one) => one.name === 'send-reply')).toMatchObject({ shape: null, how: 'you' })
    expect(chosen.report.recorded.noConnector).toEqual([])
    expect(lengths(chosen.run, 'lambda')).toEqual([0.6])
    sound(chosen, doc)
    // And a name kept with the diagram: the fact "Trace names" of the tool's shape holds the function's name.
    const kept = recorded(sample(XRAY), XRAY, drawing({ more: [['lambda', 'AWS Lambda', 'mcp-server']], ways: [['s1', 'send', 'lambda', 'call']], facts: { send: { 'Trace names': 'send-reply' } } })).reading
    expect(kept.report.rows.find((one) => one.name === 'send-reply')).toMatchObject({ shape: 'send', how: 'kept' })
  })

  it('leaves a function on its own shape everywhere else: the cure touches nothing but that collision', () => {
    // The tool goes by another name than the function it calls, and the function has a shape of its own: rule 4
    // puts the function's segment there, and that shape is no span's over the call. It stays.
    const text = sample(XRAY).replaceAll('send_reply', 'reply_tool')
    const own = drawing({ without: ['send'], more: [['tool', 'reply_tool', 'mcp-server'], ['lambda', 'AWS Lambda', 'mcp-server'], ['fn', 'send-reply', 'mcp-server']], ways: [['t1', 'agent', 'tool', 'call'], ['s1', 'tool', 'lambda', 'call'], ['f1', 'lambda', 'fn', 'call']] })
    const { reading } = recorded(text, XRAY, own)
    const row = (name: string) => reading.report.rows.find((one) => one.name === name)
    expect(row('reply_tool')).toMatchObject({ shape: 'tool', how: 'name' })
    expect(row('send-reply')).toMatchObject({ shape: 'fn', how: 'name', guess: false })
    expect(lengths(reading.run, 'fn')).toEqual([0.5])
    expect(reading.report.recorded.noConnector).toEqual([])
    sound(reading, own)
    // No shape for Lambda on the drawing: the call has no shape to go with, and the function's segment, named
    // as the tool is, is part of the tool's visit as before.
    const bare = recorded(sample(XRAY), XRAY).reading
    expect(bare.report.rows.find((one) => one.name === 'send-reply')).toMatchObject({ shape: 'send', how: 'name' })
    expect(bare.report.rows.find((one) => one.name === 'Lambda')).toMatchObject({ shape: null, how: 'none' })
    expect(lengths(bare.run, 'send')).toEqual([0.8])
  })
})

describe('AWS X-Ray, what a segment may hold', () => {
  const agent = (more: Record<string, unknown> = {}) => ({ id: 'a000000000000001', name: 'Support agent', start_time: START, end_time: START + 10, ...more })

  it('reads a fault, an error and a throttle as a failure, with the words of the first exception', () => {
    const text = xrayOf([
      agent({
        subsegments: [
          { id: 'b1', name: 'search_orders', start_time: START + 1, end_time: START + 2, fault: true, cause: { exceptions: [{ type: 'Timeout', message: 'The table did not answer\nin time' }, { message: 'not this' }] } },
          { id: 'b2', name: 'send_reply', start_time: START + 3, end_time: START + 4, error: true, cause: 'a000000000000009' },
          { id: 'b3', name: 'search_orders', start_time: START + 5, end_time: START + 6, throttle: true },
          { id: 'b4', name: 'send_reply', start_time: START + 7, end_time: START + 8, fault: false, error: 'yes', cause: { exceptions: [{ message: 'no failure, no words' }] } },
        ],
      }),
    ])
    const { file, reading } = recorded(text, 'faults.json')
    expect(file.spans.map((span) => [span.failed, span.words])).toEqual([
      [false, ''],
      [true, 'The table did not answer in time'],
      // A cause that is a text names a cause elsewhere: no words.
      [true, ''],
      [true, ''],
      [false, ''],
    ])
    expect(reading.run.marks.map((mark) => [mark.time, mark.at, mark.say])).toEqual([
      [2, 'search', 'The table did not answer in time'],
      [4, 'send', 'Failed: the trace has no words for it.'],
      [6, 'search', 'Failed: the trace has no words for it.'],
    ])
    expect(reading.run.totals.failed).toBe(0)
    sound(reading)
  })

  it('reads a segment that is in progress as still open', () => {
    const { file, reading } = recorded(xrayOf([agent({ end_time: undefined, in_progress: true }), { id: 'c1', name: 'search_orders', parent_id: 'a000000000000001', start_time: START + 1, end_time: START + 2 }]), 'open.json')
    expect(file.spans[0].end).toBe(null)
    expect(file.left).toEqual([{ what: 'noEnd', count: 1 }])
    expect(reading.run.items[0]).toMatchObject({ fate: 'open', ended: null })
    sound(reading)
  })

  it('reads times that are numbers of seconds, and nothing else as a time', () => {
    const one = (start: unknown, end: unknown) => readTraceFile(xrayOf([agent(), { id: 'd1', name: 'search_orders', parent_id: 'a000000000000001', start_time: start, end_time: end }]), 'times.json')
    for (const [start, end] of [['1795269721', START + 2], [START + 1, 'soon'], [-5, START + 2], [Number.NaN, START + 2], [START + 1, 1e300], [null, START + 2]]) {
      const file = one(start, end)
      expect(fileOf(JSON.stringify(JSON.parse(xrayOf([agent()])))).spans).toHaveLength(1)
      expect('spans' in file && file.spans.length, String(start)).toBe(1)
      expect('left' in file && file.left.map((left) => sayLeft(left)), String(start)).toEqual(['1 span has a time that cannot be used: it is left out.'])
    }
    // 1795269720.4 less 1795269720 is 0.4, to the microsecond.
    const exact = fileOf(xrayOf([agent(), { id: 'd1', name: 'search_orders', parent_id: 'a000000000000001', start_time: 1795269720.4, end_time: 1795269720.7 }]))
    expect([exact.spans[1].start, exact.spans[1].end]).toEqual([0.4, 0.7])
  })

  it('walks subsegments 5,000 deep with no recursion, and shows them 64 deep', () => {
    // The subsegments are written as text: JSON.stringify recurses, and so deep a value is past the stack of Node.js 22 and 24.
    let inner = ''
    for (let depth = 1; depth <= 5000; depth++) {
      const one = JSON.stringify({ id: `s${depth}`, name: depth % 2 === 0 ? 'search_orders' : 'send_reply', start_time: START + depth / 1000, end_time: START + 10 - depth / 1000 })
      inner += depth < 5000 ? `${one.slice(0, -1)},"subsegments":[` : one
    }
    inner += ']}'.repeat(4999)
    const whole = JSON.stringify({ Traces: [{ Id: '1-6b01a458-000000000000000000000002', Segments: [{ Id: 'a000000000000001', Document: agent({ subsegments: ['INNER'] }) }] }] }).replace('"INNER"', inner)
    const { file, reading } = recorded(whole, 'deep.json')
    expect(file.spans).toHaveLength(5001)
    expect(reading.run.items).toHaveLength(65)
    expect(reading.report.recorded.cut.deep).toBeGreaterThan(0)
    sound(reading)
  })

  it('never reads what was said: annotations, metadata and the attributes an exporter put there', () => {
    const secret = 'TOPSECRETWORD'
    const said = { annotations: { gen_ai_prompt: secret, session: secret }, metadata: { default: { 'gen_ai.input.messages': secret, 'gen_ai.usage.input_tokens': 999 } }, http: { request: { url: secret } }, sql: { sanitized_query: secret }, user: secret }
    const text = xrayOf([agent({ ...said, subsegments: [{ id: 'e1', name: 'search_orders', start_time: START + 1, end_time: START + 2, ...said }] })])
    const reading = readTrace(text, 'said.json', drawing())
    expect(JSON.stringify(reading)).not.toContain(secret)
    // No tokens are read from a segment, whatever an exporter put there.
    expect((reading as TraceReading).report.recorded.unknown).toEqual(['cost', 'tokens'])
  })

  it('says a segment whose document is not JSON, a parent that is not in the file, and a segment that is there twice', () => {
    const whole = JSON.parse(xrayOf([agent(), { id: 'f1', name: 'search_orders', parent_id: 'not-in-this-file', start_time: START + 1, end_time: START + 2 }, agent()])) as { Traces: Array<{ Segments: unknown[] }> }
    whole.Traces[0].Segments.push({ Id: 'x', Document: '{"id": "cut sho' }, { Id: 'y', Document: 12 }, { Id: 'z' })
    const { file } = recorded(JSON.stringify(whole), 'odd.json')
    expect(file.spans).toHaveLength(2)
    expect(file.left.map((left) => sayLeft(left))).toEqual(['3 segments could not be read: their documents are not JSON.', '1 span names a parent that is not in this file.', '1 span is in the file twice: the first counts.'])
  })

  it('reads the first spans up to the limit, counts the rest, and holds no span where the file holds no trace', () => {
    const { reading } = recorded(sample(XRAY), XRAY, drawing(), { limits: { spans: 4 } })
    expect(reading.run.stopped).toBe('tooBig')
    expect(reading.report.left.map((left) => sayLeft(left))).toContain('5 spans past the limit of 4 were not read.')
    expect(refusalOf(readTraceFile('{"Traces":[],"UnprocessedTraceIds":["1-6b01a458-000000000000000000000003"]}', 'none.json')).why).toBe('noSpans')
    // A file that says Traces and holds something else is none of the files that are read.
    expect(refusalOf(readTraceFile('{"Traces":"none"}', 'none.json')).why).toBe('none')
  })
})
