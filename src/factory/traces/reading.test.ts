import { describe, expect, it } from 'vitest'
import { marksRead } from '../../model/formatMarks'
import { parseRun, serializeRun } from '../../model/validate'
import { serializeDocument } from '../../model/validate'
import { quickestAndLast } from '../../testing/time'
import { readFactory, simulate } from '../engine'
import { agentSays, deepTrace, manySpans, modelSays, oneLongLine, otlpOf, spansOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { headKind, readTrace, readTraceFile, sayLeft, sayRefusal, TRACE_LIMITS } from './index'
import { nanosOf } from './otlp'
import { drawing, fileOf, leftOf, recorded, refusalOf, sample } from './testkit'
import type { ReadSpan } from './types'

// Every sample is MADE UP (fixtures/MADE-UP.txt): no system wrote it.

const AGENT: MadeSpan = { name: 'invoke_agent Support agent', from: 0, to: 10_000, says: agentSays('Support agent') }
const three: MadeSpan[] = [
  AGENT,
  { name: 'chat example-model-1', from: 500, to: 4000, parent: 0, says: modelSays('example-model-1', 800, 90) },
  { name: 'execute_tool search_orders', from: 4100, to: 6000, parent: 0, says: toolSays('search_orders'), status: { code: 2, message: 'No such order' } },
]
/** What is compared of a span: everything but nothing of how the file wrote it. */
const told = (spans: readonly ReadSpan[]) => spans.map((span) => ({ ...span }))
/** The whole of a made file as a value, to write it another way. */
const whole = (spans: readonly MadeSpan[]) => JSON.parse(otlpOf(spans)) as { resourceSpans: Array<{ resource: unknown; scopeSpans: Array<{ scope: unknown; spans: Array<Record<string, unknown>> }> }> }
const spansIn = (value: ReturnType<typeof whole>) => value.resourceSpans[0].scopeSpans[0].spans

describe('which file it is', () => {
  it('tells from the first characters what a text is, before anything is parsed', () => {
    expect(headKind('{ "format": "superglass", "version": 1')).toBe('diagram')
    expect(headKind('{"format":"superglass-run","version":1')).toBe('run')
    expect(headKind('{"resourceSpans":[')).toBe('trace')
    expect(headKind('{ "Traces": [')).toBe('trace')
    expect(headKind('hello')).toBe('unknown')
    // Only the first 1,024 characters are looked at.
    expect(headKind(`${' '.repeat(1024)}{"resourceSpans":[`)).toBe('unknown')
  })

  it('tells a drawing from a run by either mark: from the first characters, and from the whole value', () => {
    for (const mark of marksRead('drawing')) expect(headKind(`{ "format": "${mark}", "version": 1`)).toBe('diagram')
    for (const mark of marksRead('run')) expect(headKind(`{"format":"${mark}","version":1`)).toBe('run')
    // The whole value: a file that is no trace is refused by what it is.
    const says = (value: object) => sayRefusal(refusalOf(readTraceFile(JSON.stringify(value), 'x.json')))
    for (const mark of marksRead('drawing')) expect(says({ ...drawing(), format: mark })).toBe('This is a Superglass diagram: open it with Open diagram.')
    for (const mark of marksRead('run')) {
      expect(says({ format: mark, source: 'simulated' })).toBe('This is a simulated run saved from Superglass. Opening one again is not built yet: play its scenario instead.')
      expect(says({ format: mark, source: 'recorded' })).toBe('This is a recorded run saved from Superglass. Opening one again is not built yet.')
    }
  })

  it('reads OTLP as one object or one a line, after a byte order mark too', () => {
    expect(fileOf(`${String.fromCharCode(0xfeff)}${otlpOf(three)}`).spans).toHaveLength(3)
    expect(fileOf(`${otlpOf(three)}\r\n\r\n${otlpOf([AGENT], { trace: 'ff' })}\n`).spans).toHaveLength(4)
  })

  it('refuses each file it does not read by its name, never as "not JSON" and never by guess', () => {
    const says = (text: string) => sayRefusal(refusalOf(readTraceFile(text, 'x.json')))
    // AWS X-Ray's BatchGetTraces is read (xray.test.ts): with no trace in it, it holds no span.
    expect(says('{"Traces":[],"UnprocessedTraceIds":[]}')).toBe('This file holds no span that can be read.')
    expect(says(serializeDocument(drawing()))).toBe('This is a Superglass diagram: open it with Open diagram.')
    const graph = readFactory(drawing())
    const simulated = simulate(graph, { id: 's', name: 'One', about: '', load: 'one', starts: [{ at: { node: 'agent' }, when: 0 }], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
    expect(says(serializeRun(simulated))).toBe('This is a simulated run saved from Superglass. Opening one again is not built yet: play its scenario instead.')
    expect(says(serializeRun(recorded(sample('agent-3-model-2-tool.otlp.json'), 'a.json').reading.run))).toBe('This is a recorded run saved from Superglass. Opening one again is not built yet.')
    // With what IS read for an agent on AWS, command for command.
    const cloudwatch =
      "This looks like a CloudWatch Logs export. Superglass does not read it yet: the shape of its spans has to be confirmed with a real file. What is read today is AWS X-Ray's BatchGetTraces: aws xray batch-get-traces --trace-ids <id> > last-night.json"
    expect(says(JSON.stringify({ events: [{ timestamp: 1, message: '{"traceId":"a"}', ingestionTime: 2 }], nextToken: 'n' }))).toBe(cloudwatch)
    expect(says(JSON.stringify({ results: [[{ field: '@message', value: '{"traceId":"a"}' }]], status: 'Complete' }))).toBe(cloudwatch)
    expect(says(JSON.stringify({ data: [{ traceID: 'a', spans: [{ spanID: 'b' }], processes: {} }] }))).toBe("This looks like Jaeger's download, which is not OTLP.")
    expect(says(JSON.stringify({ batches: [{ resource: {}, scopeSpans: [] }] }))).toBe("This looks like Grafana Tempo's answer, which is not OTLP.")
    const print = JSON.stringify({ name: 'chat', context: { trace_id: '0x1', span_id: '0x2' }, parent_id: null, start_time: '2026-11-21T14:02:00.000000Z', attributes: {} }, null, 4)
    expect(says(`${print}\n${print}\n`)).toBe('This looks like an OpenTelemetry console print, which is not OTLP.')
    expect(says(print)).toBe('This looks like an OpenTelemetry console print, which is not OTLP.')
    expect(says(JSON.stringify({ resourceMetrics: [] }))).toBe('This file holds OpenTelemetry metrics or logs, which are not traces.')
    expect(says(`{"resourceLogs":[]}\n{"resourceLogs":[]}\n`)).toBe('This file holds OpenTelemetry metrics or logs, which are not traces.')
    expect(says('a\u0000b\u0000c\u0000')).toBe('This file is not UTF-8 text.')
    expect(says(`${String.fromCharCode(0xfffd, 0xfffd)}{"resourceSpans":[]}`)).toBe('This file is not UTF-8 text.')
    expect(says('  \n ')).toBe('This file is empty.')
    const none = "This is none of the files Superglass reads as a recorded run: OpenTelemetry traces as JSON (OTLP), or AWS X-Ray's BatchGetTraces."
    expect(says('just some words')).toBe(none)
    expect(says('[1, 2, 3]')).toBe(none)
    expect(says('{"hello": "world"}')).toBe(none)
    expect(says('{"resourceSpans":[]}')).toBe('This file holds no span that can be read.')
  })

  it('never quotes the file in a refusal: a text that is no trace and holds a secret word', () => {
    for (const text of ['-----BEGIN KEY----- TOPSECRETWORD -----END KEY-----', '{"password": "TOPSECRETWORD"}', '{"TOPSECRETWORD": 1}', '{"resourceSpans": "TOPSECRETWORD"}', '{"a":TOPSECRETWORD']) {
      const refusal = refusalOf(readTraceFile(text, 'id_rsa'))
      expect(JSON.stringify(refusal)).not.toMatch(/TOPSECRET|BEGIN|password/)
    }
  })

  it('skips lines of metrics and logs in a file of traces, and counts them', () => {
    const file = fileOf(`{"resourceMetrics":[]}\n${otlpOf(three)}\n{"resourceLogs":[]}\n`)
    expect(file.spans).toHaveLength(3)
    expect(leftOf(file.left, 'notTraces')).toBe(2)
  })
})

describe('the limits, on small numbers', () => {
  it('says its limits', () => {
    expect(TRACE_LIMITS).toEqual({ text: 64 * 1024 * 1024, spans: 400_000, shown: 64, attributes: 1000, name: 200, words: 2000, names: 2000, pairs: 500, traces: 2000, days: 366 })
    // A limit that nothing reads is no limit: the one on how deep a nested value is followed was taken out.
    expect(Object.keys(TRACE_LIMITS)).not.toContain('nested')
  })

  it('refuses a text over the limit before it is parsed', () => {
    const refusal = refusalOf(readTraceFile(`{"resourceSpans":[${' '.repeat(200)}`, 'big.json', { limits: { text: 100 } }))
    expect(refusal.why).toBe('tooLarge')
    expect(refusal.say).toBe('This file is larger than Superglass reads as a recorded run: 100 characters of text at the most.')
    expect(sayRefusal(refusalOf(readTraceFile('x'.repeat(64 * 1024 * 1024 + 1), 'big.json')))).toBe('This file is larger than Superglass reads as a recorded run: 64 MB of text at the most.')
  })

  it('reads the first spans up to the limit, says the run outgrew it and how many were left', () => {
    const { file, reading } = recorded(manySpans(50), 'many.json', drawing(), { limits: { spans: 40 } })
    expect(file.spans).toHaveLength(40)
    expect(file.found).toBe(50)
    expect(reading.run.stopped).toBe('tooBig')
    expect(reading.report.recorded.cut.spans).toBe(10)
    const left = reading.report.left.find((one) => one.what === 'limit')
    expect(left).toMatchObject({ count: 10, limit: 40 })
    expect(sayLeft(left!)).toBe('10 spans past the limit of 40 were not read.')
    expect(parseRun(serializeRun(reading.run))).toEqual(reading.run)
  })

  it('keeps the names that ask past the limit of the table as one row with no shape', () => {
    const spans: MadeSpan[] = [AGENT]
    for (let i = 0; i < 9; i++) spans.push({ name: `execute_tool tool_${i}`, from: 100 + i * 100, to: 150 + i * 100, parent: 0, says: toolSays(`tool_${i}`) })
    const { reading } = recorded(otlpOf(spans), 'names.json', drawing(), { limits: { names: 4 } })
    // The agent has a shape: its row is not counted. The first four names that ask are rows, the other five one row.
    expect(reading.report.rows.map((row) => [row.name, row.shape, row.more])).toEqual([
      ['Support agent', 'agent', undefined],
      ['tool_0', null, undefined],
      ['tool_1', null, undefined],
      ['tool_2', null, undefined],
      ['tool_3', null, undefined],
      ['', null, 5],
    ])
    expect(reading.report.rows[5]).toMatchObject({ spans: 5, how: 'none', guess: false })
    expect(reading.report.recorded.cut.names).toBe(5)
    expect(sayLeft(reading.report.left.find((one) => one.what === 'names')!)).toBe('5 names past the limit of 4 are one row with no shape.')
  })

  it('reads spans 400 deep with no recursion, shows them 64 deep and says so', () => {
    const { file, reading } = recorded(deepTrace(400, 2000), 'deep.json')
    expect(file.spans).toHaveLength(400)
    expect(reading.run.ended).toBe(0.8)
    // The agent, and 64 calls one inside the other: every call under more than 63 calls is added to the call above it.
    expect(reading.run.items).toHaveLength(65)
    // The 335 spans under the 64th call are the two tools in turn: each stands on another shape than the span
    // over it, so each is a call, too deep to be shown, and each is counted (not only those that stand on
    // another shape than the 64th call's).
    expect(reading.report.recorded.cut.deep).toBe(335)
    const left = reading.report.left.find((one) => one.what === 'deep')
    expect(sayLeft(left!)).toBe('335 calls under more than 63 calls are added to the call above them.')
    expect(sayLeft({ what: 'deep', count: 1, limit: 64 })).toBe('1 call under more than 63 calls is added to the call above it.')
    // Nothing of them is lost: the 64th call's visit lasts as long as its own span.
    expect(reading.run.spans.filter((span) => span.kind === 'work')).toHaveLength(65)
    expect(parseRun(serializeRun(reading.run))).toEqual(reading.run)
    expect(readFactory(drawing()).stations.size).toBeGreaterThan(0)
  })

  it('reads 50,000 spans one inside the other', () => {
    const { file, reading } = recorded(deepTrace(50_000), 'deeper.json')
    expect(file.spans).toHaveLength(50_000)
    expect(reading.run.items).toHaveLength(65)
    expect(reading.report.recorded.cut.deep).toBe(50_000 - 1 - 64)
    expect(reading.run.ended).toBe(100)
  })

  it('reads 400 spans on one long line', () => {
    const text = oneLongLine()
    expect(text.includes('\n')).toBe(false)
    const { file, reading } = recorded(text, 'line.json')
    expect(file.spans).toHaveLength(400)
    expect(file.left).toEqual([])
    expect(file.spans.filter((span) => span.what === 'model')).toHaveLength(200)
    expect(file.spans.filter((span) => span.what === 'tool')).toHaveLength(199)
    expect(reading.run.ended).toBe(4)
    expect(reading.report.recorded.tokens).toEqual({ in: 20_000, out: 2000, other: 0 })
  })

  it('looks at 1,000 attributes of a span and no more', () => {
    const value = whole([AGENT])
    const filler = Array.from({ length: 5 }, (_, i) => ({ key: `filler.${i}`, value: { stringValue: 'x' } }))
    spansIn(value)[0].attributes = [...filler, ...(spansIn(value)[0].attributes as unknown[])]
    const file = fileOf(JSON.stringify(value), 'a.json', { limits: { attributes: 5 } })
    expect(file.spans[0]).toMatchObject({ what: 'step', name: 'invoke_agent Support agent' })
    expect(leftOf(file.left, 'attributes')).toBe(1)
  })
})

describe('reading OTLP leniently, in six ways', () => {
  const plain = told(fileOf(otlpOf(three)).spans)

  it('(a) a time or a count as a decimal string or a number', () => {
    const value = whole(three)
    for (const span of spansIn(value)) {
      span.startTimeUnixNano = Number(span.startTimeUnixNano)
      span.endTimeUnixNano = Number(span.endTimeUnixNano)
      for (const attribute of span.attributes as Array<{ value: { intValue?: unknown } }>) if (attribute.value.intValue !== undefined) attribute.value.intValue = Number(attribute.value.intValue)
    }
    expect(told(fileOf(JSON.stringify(value)).spans)).toEqual(plain)
  })

  it('(b) kind and status.code as a number or a word', () => {
    const value = whole(three)
    spansIn(value).forEach((span) => {
      span.kind = 'SPAN_KIND_INTERNAL'
    })
    spansIn(value)[2].status = { code: 'STATUS_CODE_ERROR', message: 'No such order' }
    spansIn(value)[1].status = { code: 'STATUS_CODE_OK' }
    const read = told(fileOf(JSON.stringify(value)).spans)
    expect(read).toEqual(plain)
    expect(read.map((span) => [span.failed, span.words])).toEqual([[false, ''], [false, ''], [true, 'No such order']])
    // An unset status is no failure, and neither is 1.
    spansIn(value)[2].status = { code: 1 }
    expect(fileOf(JSON.stringify(value)).spans[2].failed).toBe(false)
  })

  it('(c) a root as an empty parent or no key', () => {
    const value = whole(three)
    delete spansIn(value)[0].parentSpanId
    expect(told(fileOf(JSON.stringify(value)).spans)).toEqual(plain)
  })

  it('(d) ids in any case, as opaque text', () => {
    const value = whole(three)
    spansIn(value)[1].parentSpanId = String(spansIn(value)[1].parentSpanId).toUpperCase()
    spansIn(value)[2].traceId = String(spansIn(value)[2].traceId).toUpperCase()
    const read = fileOf(JSON.stringify(value))
    expect(told(read.spans)).toEqual(plain)
    expect(read.left).toEqual([])
    // An id is text, whatever it looks like: base64, or a word every object has.
    const odd = whole(three)
    spansIn(odd).forEach((span) => {
      span.traceId = '__proto__'
    })
    spansIn(odd)[0].spanId = 'constructor'
    spansIn(odd)[1].parentSpanId = 'constructor'
    spansIn(odd)[2].parentSpanId = 'CONSTRUCTOR'
    const file = fileOf(JSON.stringify(odd))
    expect(file.spans.map((span) => span.parent)).toEqual([-1, 0, 0])
    expect(file.traces).toBe(1)
  })

  it('(d) keeps no id longer than any system writes: it stands as a hash, and still joins child to parent', () => {
    const value = whole(three)
    const long = 'A'.repeat(100_000)
    spansIn(value).forEach((span) => {
      span.traceId = `${long}-trace`
    })
    spansIn(value)[0].spanId = long
    spansIn(value)[1].parentSpanId = long.toLowerCase()
    spansIn(value)[2].parentSpanId = long
    const { file, reading } = recorded(JSON.stringify(value), 'long-ids.json')
    expect(file.spans.map((span) => span.parent)).toEqual([-1, 0, 0])
    expect(file.traces).toBe(1)
    expect(file.spans[0].trace).toMatch(/^long-[a-z0-9]+$/)
    expect(JSON.stringify(reading).length).toBeLessThan(20_000)
    expect(recorded(JSON.stringify(value), 'long-ids.json', drawing(), { only: reading.report.traces[0].id }).reading.run.items).toHaveLength(3)
  })

  it('(e) attributes as a plain object (unconfirmed: what AWS may hand out)', () => {
    const value = whole(three)
    for (const span of spansIn(value)) span.attributes = Object.fromEntries((span.attributes as Array<{ key: string; value: Record<string, unknown> }>).map(({ key, value: said }) => [key, said.stringValue ?? Number(said.intValue)]))
    const resource = value.resourceSpans[0].resource as { attributes: unknown }
    resource.attributes = { 'service.name': 'support-agent' }
    expect(told(fileOf(JSON.stringify(value)).spans)).toEqual(plain)
  })

  it('(f) scopeSpans or instrumentationLibrarySpans', () => {
    const value = whole(three) as unknown as { resourceSpans: Array<Record<string, unknown>> }
    value.resourceSpans[0].instrumentationLibrarySpans = value.resourceSpans[0].scopeSpans
    delete value.resourceSpans[0].scopeSpans
    expect(told(fileOf(JSON.stringify(value)).spans)).toEqual(plain)
  })

  it('reads what a span is and the name its row goes by', () => {
    const file = fileOf(
      otlpOf([
        AGENT,
        { name: 'chat', from: 1, to: 2, parent: 0, says: { 'gen_ai.response.model': 'answered-model', 'gen_ai.system': 'AWS.Bedrock', 'gen_ai.usage.prompt_tokens': 7, 'gen_ai.usage.completion_tokens': 3 } },
        { name: 'execute_tool search_orders', from: 3, to: 4, parent: 0 },
        { name: 'POST /invocations', from: 5, to: 6, parent: 0 },
        { name: 'DynamoDB.Query', from: 7, to: 8, parent: 0, says: { 'rpc.system': 'aws-api', 'rpc.service': 'DynamoDB', 'superglass.cost': '0.25', 'superglass.shape': 'orders table' } },
        { name: 'embeddings', from: 9, to: 10, parent: 0 },
      ]),
    )
    expect(file.spans.map((span) => [span.what, span.name, span.said])).toEqual([
      ['agent', 'Support agent', 'invoke_agent Support agent'],
      // The operation is the first word of the span's name; the model is the one that answered.
      ['model', 'answered-model', 'chat'],
      // A tool's operation with no tool's name: a step by the span's own name.
      ['step', 'execute_tool search_orders', 'execute_tool search_orders'],
      ['step', 'POST /invocations', 'POST /invocations'],
      ['step', 'DynamoDB.Query', 'DynamoDB.Query'],
      ['step', 'embeddings', 'embeddings'],
    ])
    expect(file.spans[1]).toMatchObject({ provider: 'aws.bedrock', in: 7, out: 3, total: null, service: 'support-agent', serviceFold: 'support agent' })
    expect(file.spans[4]).toMatchObject({ aws: 'DynamoDB', cost: 0.25, shape: 'orders table' })
    expect(file.madeUp).toBe(false)
  })

  it('takes a failure\'s words from the status, else from the exception event', () => {
    const value = whole(three)
    spansIn(value)[2].status = { code: 2 }
    spansIn(value)[2].events = [
      { name: 'gen_ai.user.message', attributes: [{ key: 'content', value: { stringValue: 'what a customer wrote' } }] },
      { name: 'exception', attributes: [{ key: 'exception.type', value: { stringValue: 'Timeout' } }, { key: 'exception.message', value: { stringValue: 'It took\ntoo long' } }] },
    ]
    expect(fileOf(JSON.stringify(value)).spans[2]).toMatchObject({ failed: true, words: 'It took too long' })
  })
})

describe('what was said is never read', () => {
  it('keeps no word of a prompt of 100,000 characters, wherever it is written', () => {
    const prompt = `PROMPTWORD ${'what a customer wrote '.repeat(5000)}`
    expect(prompt.length).toBeGreaterThan(100_000)
    const said = ['gen_ai.input.messages', 'gen_ai.output.messages', 'gen_ai.system_instructions', 'gen_ai.prompt', 'gen_ai.completion', 'gen_ai.tool.call.arguments', 'gen_ai.tool.call.result', 'gen_ai.tool.definitions', 'input.value', 'output.value', 'llm.input_messages.0.message.content', 'traceloop.entity.input']
    const value = whole(three)
    for (const span of spansIn(value)) {
      const attributes = span.attributes as unknown[]
      for (const key of said) attributes.push({ key, value: { stringValue: prompt } })
      span.events = ['gen_ai.user.message', 'gen_ai.assistant.message', 'gen_ai.system.message', 'gen_ai.tool.message', 'gen_ai.choice'].map((name) => ({ name, attributes: [{ key: 'content', value: { stringValue: prompt } }, { key: 'gen_ai.prompt', value: { stringValue: prompt } }] }))
    }
    const text = JSON.stringify(value)
    const file = fileOf(text)
    const reading = readTrace(text, 'said.json', drawing())
    for (const result of [file, reading]) {
      const written = JSON.stringify(result, (_key, held) => (held instanceof Int32Array ? [...held] : held))
      expect(written).not.toContain('PROMPTWORD')
      expect(written).not.toContain('customer')
      expect(written.length).toBeLessThan(20_000)
    }
  })
})

describe('time', () => {
  it('reads a time as a string of digits or as a whole number, and nothing else', () => {
    expect(nanosOf('1795269720000000000')).toBe(1795269720000000000n)
    expect(nanosOf(1795269720000000000)).toBe(1795269720000000000n)
    expect(nanosOf('0')).toBe(0n)
    for (const no of ['', ' 12 ', '0x10', '-5', '1e3', '12.5', 'yesterday', '9'.repeat(21), null, undefined, true, 12.5, -5, Number.NaN, Number.POSITIVE_INFINITY, 1e300, {}, []]) expect(nanosOf(no)).toBe(null)
    // A string of two million digits is no time, at once.
    const long = '9'.repeat(2_000_000)
    const { ms, last } = quickestAndLast(5, () => nanosOf(long))
    expect(last).toBe(null)
    // By the clock: the digits are read inside the engine of the language, where a test cannot count.
    expect(ms).toBeLessThan(1000)
  })

  it('gives the same moments from 1795269720000000000 as a string and as a number: 21 November 2026, 14:02 UTC, a Saturday', () => {
    const asText = fileOf(otlpOf(three))
    const value = whole(three)
    for (const span of spansIn(value)) {
      span.startTimeUnixNano = Number(span.startTimeUnixNano)
      span.endTimeUnixNano = Number(span.endTimeUnixNano)
    }
    const asNumber = fileOf(JSON.stringify(value))
    expect(asNumber.spans.map((span) => [span.start, span.end])).toEqual(asText.spans.map((span) => [span.start, span.end]))
    expect(asText.spans.map((span) => [span.start, span.end])).toEqual([[0, 10], [0.5, 4], [4.1, 6]])
    expect(asText.startedAt).toBe('2026-11-21T14:02:00.000Z')
    expect(asNumber.startedAt).toBe('2026-11-21T14:02:00.000Z')
    expect(recorded(otlpOf(three), 'a.json').reading.run.scenario.clock.day).toBe(5)
  })

  it('leaves out a time that cannot be used, each at once, and the rest stand', () => {
    for (const bad of ['', ' 12 ', '0x10', '-5', '9'.repeat(2_000_000)]) {
      const value = whole(three)
      spansIn(value)[1].startTimeUnixNano = bad
      const file = fileOf(JSON.stringify(value))
      expect(file.spans).toHaveLength(2)
      expect(file.left).toEqual([{ what: 'time', count: 1 }])
      expect(sayLeft(file.left[0])).toBe('1 span has a time that cannot be used: it is left out.')
    }
  })

  it('keeps the file standing when one span is in 1970', () => {
    const value = whole(three)
    spansIn(value)[1].startTimeUnixNano = '1795269728'
    spansIn(value)[1].endTimeUnixNano = '1795269729'
    const file = fileOf(JSON.stringify(value))
    expect(file.spans).toHaveLength(2)
    expect(file.startedAt).toBe('2026-11-21T14:02:00.000Z')
    expect(file.left).toEqual([{ what: 'far', count: 1, limit: 366 }])
    expect(sayLeft(file.left[0])).toBe('1 span is more than 366 days from the rest: it is left out.')
  })

  it('reads a child that begins before its parent as written', () => {
    const { run } = recorded(otlpOf([{ ...AGENT, from: 1000 }, { name: 'chat example-model-1', from: 0, to: 2000, parent: 0, says: modelSays('example-model-1') }]), 'early.json').reading
    expect(run.spans.filter((span) => span.kind === 'work').map((span) => [span.at, span.start, span.end])).toEqual([['bedrock', 0, 2], ['agent', 1, 10]])
    expect(parseRun(serializeRun(run))).toEqual(run)
  })
})

describe('every broken file', () => {
  it('broken-hostile-names: 4 spans, 8.0 s, names are data and nothing is polluted', () => {
    const text = sample('broken-hostile-names.otlp.json')
    const file = fileOf(text, 'hostile.json')
    expect(file.spans).toHaveLength(4)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(file.spans.map((span) => [span.what, span.name])).toEqual([
      ['agent', 'toString'],
      ['tool', '<script>alert(1)</script>'],
      ['model', 'hasOwnProperty'],
      // Of a key that is there twice in a list the first value counts.
      ['model', 'constructor'],
    ])
    expect(file.spans[0]).toMatchObject({ said: '__proto__', service: 'constructor' })
    // A direction mark, a NUL and a line break in a name: one line, and nothing of the app's own words is turned round.
    expect(file.spans[2].said).toBe('chat evil model')
    expect(file.spans.reduce((sum, span) => sum + (span.in ?? 0), 0)).toBe(100)
    expect(file.spans.reduce((sum, span) => sum + (span.out ?? 0), 0)).toBe(10)
    // On a drawing whose shapes are called so, each name is a row like any other.
    const doc = drawing({ without: ['agent', 'bedrock', 'search', 'send'], more: [['a', 'toString', 'ephemeral-agent'], ['m', 'constructor', 'bedrock'], ['h', 'hasOwnProperty', 'llm-inference'], ['p', '__proto__', 'mcp-server']], ways: [['w1', 'a', 'm', 'call'], ['w2', 'a', 'h', 'call']] })
    const { reading } = recorded(text, 'hostile.json', doc)
    expect(reading.report.rows.map((row) => [row.name, row.shape, row.how])).toEqual([
      ['toString', 'a', 'name'],
      ['<script>alert(1)</script>', null, 'none'],
      ['hasOwnProperty', 'h', 'name'],
      ['constructor', 'm', 'name'],
    ])
    expect(reading.run.ended).toBe(8)
    expect(reading.report.recorded.tokens).toEqual({ in: 100, out: 10, other: 0 })
    expect(parseRun(serializeRun(reading.run))).toEqual(reading.run)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('a span named __proto__ and a trace whose id is __proto__ are a row and a piece of work like any other', () => {
    const text = JSON.stringify({
      resourceSpans: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: '__proto__' } }] }, scopeSpans: [{ spans: spansOf([{ name: '__proto__', from: 0, to: 1000 }, { name: 'constructor', from: 100, to: 200, parent: 0 }], '__proto__') }] }],
    })
    const doc = drawing({ more: [['p', '__proto__', 'mcp-server'], ['c', 'constructor', 'mcp-server']], ways: [['w', 'p', 'c', 'call']] })
    const { reading } = recorded(text, 'proto.json', doc)
    expect(reading.report.rows.map((row) => [row.what, row.name, row.shape, row.how])).toEqual([['step', '__proto__', 'p', 'name'], ['step', 'constructor', 'c', 'name']])
    expect(reading.report.traces).toEqual([{ id: '__proto__', name: '__proto__', start: 0, length: 1, spans: 2, item: 0 }])
    expect(reading.run.items).toHaveLength(2)
    // The first stop's name, and the last 8 characters of the trace's id.
    expect(reading.run.items[0].label).toBe('__proto__ _proto__')
    expect(parseRun(serializeRun(reading.run))).toEqual(reading.run)
  })

  it('broken-cut-short: 2 lines read, 1 could not be read, 3 spans, 9.0 s', () => {
    const { file, reading } = recorded(sample('broken-cut-short.otlp.jsonl'), 'cut.jsonl')
    expect(file.spans).toHaveLength(3)
    expect(file.left).toEqual([{ what: 'line', count: 1, at: [4] }])
    // A line that is not JSON is said by its number, never by what is in it.
    expect(sayLeft(file.left[0])).toBe('1 line could not be read. The file may have been copied while it was being written. Line 4.')
    expect(reading.run.ended).toBe(9)
    // The model call of the cut line (900, 70) is not there.
    expect(reading.report.recorded.tokens).toEqual({ in: 600, out: 50, other: 0 })
  })

  it('broken-times: 4 read, 2 left out, each said; 10.0 s', () => {
    const { file, reading } = recorded(sample('broken-times.otlp.json'), 'times.json')
    const { run, report } = reading
    expect(file.found).toBe(6)
    expect(file.spans).toHaveLength(4)
    expect(file.left).toEqual([{ what: 'time', count: 1 }, { what: 'far', count: 1, limit: 366 }, { what: 'noEnd', count: 1 }, { what: 'endFirst', count: 1 }])
    expect(file.left.map((left) => sayLeft(left))).toEqual([
      '1 span has a time that cannot be used: it is left out.',
      '1 span is more than 366 days from the rest: it is left out.',
      '1 span has no end: it is shown as still open.',
      '1 span ends before it starts: it is shown with no length.',
    ])
    expect(run.ended).toBe(10)
    expect(report.recorded.tokens).toEqual({ in: 200, out: 20, other: 0 })
    const work = run.spans.filter((span) => span.kind === 'work').map((span) => [span.at, span.start, span.end])
    // The model call with no end is drawn to the end of the run; the tool from numbers; the tool that ends before it starts has no length.
    expect(work).toEqual([['agent', 0, 10], ['bedrock', 2.5, 10], ['search', 5.5, 6.5], ['send', 7, 7]])
    expect(run.items.map((item) => [item.fate, item.ended])).toEqual([['done', 10], ['open', null], ['done', 6.5], ['done', 7]])
    expect(run.totals).toMatchObject({ started: 1, done: 1, open: 0 })
    expect(parseRun(serializeRun(run))).toEqual(run)
  })

  it('broken-ids: no endless walk; 8 spans in the file, 7 read; 10.0 s', () => {
    const { file, reading } = recorded(sample('broken-ids.otlp.json'), 'ids.json')
    const { run, report } = reading
    expect(file.found).toBe(8)
    expect(file.spans).toHaveLength(7)
    // The double counts once; two rings (a span that is its own parent, two that are each other's); the parent in capitals is found.
    expect(file.left).toEqual([{ what: 'twice', count: 1 }, { what: 'ring', count: 2 }])
    expect(file.left.map((left) => sayLeft(left))).toEqual(['1 span is in the file twice: the first counts.', '2 rings of parents were cut at the span that began first.'])
    const byId = new Map(file.spans.map((span, at) => [span.id, at]))
    // The one that is its own parent stands at the top; the ring is cut at the span that began first, the other under it.
    expect(file.spans[byId.get('458a93da54457e28')!].parent).toBe(-1)
    expect(file.spans[byId.get('7ba644755fbe0af0')!].parent).toBe(-1)
    expect(file.spans[byId.get('8fda9c586fedb5f8')!].parent).toBe(byId.get('7ba644755fbe0af0'))
    expect(file.spans[byId.get('decb999797b276b0')!].parent).toBe(0)
    // The span with no id is a step nothing can hang under.
    expect(file.spans[byId.get('')!]).toMatchObject({ what: 'tool', parent: 0 })
    expect(run.ended).toBe(10)
    expect(file.spans.filter((span) => span.what === 'model')).toHaveLength(3)
    expect(file.spans.filter((span) => span.what === 'tool')).toHaveLength(3)
    // Tokens once: after the cut one model call lies under the other, so the upper one's 100 and 10 are not added
    // (every model call counted alone would give 600 and 60).
    expect(report.recorded.tokens).toEqual({ in: 500, out: 50, other: 0 })
    expect(parseRun(serializeRun(run))).toEqual(run)
  })

  it('broken-parent-missing: nothing is dropped: 4 spans, 2 pieces of work', () => {
    const { file, reading } = recorded(sample('broken-parent-missing.otlp.json'), 'missing.json')
    const { run, report } = reading
    expect(file.spans).toHaveLength(4)
    expect(file.traces).toBe(2)
    expect(run.items.filter((item) => item.parent === null)).toHaveLength(2)
    expect(report.recorded.tokens).toEqual({ in: 1300, out: 130, other: 0 })
    // The tool whose parent is not in the file is shown under the agent's span, which was open when it began.
    const tool = run.items.find((item) => item.call && item.born === 4.1)
    expect(tool).toMatchObject({ parent: 0, ended: 6 })
    expect(run.spans.filter((span) => span.item === tool!.id).map((span) => span.kind)).toEqual(['work'])
    // The second piece of work is one step.
    expect(run.items[run.items.length - 1]).toMatchObject({ parent: null, born: 20, ended: 23 })
    const left = report.left.find((one) => one.what === 'parent')
    expect(left).toEqual({ what: 'parent', count: 2, under: 1 })
    expect(sayLeft(left!)).toBe('2 spans name a parent that is not in this file: 1 of them is shown under the span that was open when it began.')
    expect(sayLeft({ what: 'parent', count: 1, under: 1 })).toBe('1 span names a parent that is not in this file: it is shown under the span that was open when it began.')
    expect(parseRun(serializeRun(run))).toEqual(run)
  })

  it('broken-long-name: 2 spans; the name is kept cut, with its true length', () => {
    const { file, reading } = recorded(sample('broken-long-name.otlp.json'), 'long.json')
    expect(file.spans).toHaveLength(2)
    const name = file.spans[0].name
    expect(name).toHaveLength(200)
    expect(name.startsWith('ABCDEFGHIJKLMNOPQRSTUVWX')).toBe(true)
    expect(name.endsWith('… (10,000 characters)')).toBe(true)
    expect(file.spans[0].said).toHaveLength(200)
    expect(file.spans[0].said.endsWith('… (10,000 characters)')).toBe(true)
    // It is compared whole, and matches no shape.
    expect(reading.report.rows.find((row) => row.what === 'agent')).toMatchObject({ shape: null, how: 'none' })
    expect(reading.report.traces[0]).toMatchObject({ length: 5, spans: 2 })
    expect(reading.report.recorded.tokens).toEqual({ in: 700, out: 60, other: 0 })
    expect(JSON.stringify(reading).length).toBeLessThan(20_000)
  })
})
