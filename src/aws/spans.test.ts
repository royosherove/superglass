import { describe, expect, it } from 'vitest'
import { markKey, marksRead, markWritten } from '../model/formatMarks'
import { traceWordsRead, traceWordWritten } from '../model/traceWords'
import { loadSample } from '../samples'
import { placesOf, STANDS_FOR_FACT } from './binding'
import { recordOfFlat, recordOfOtlp } from './fields'
import { firstRequestFlat, recordedRequestText } from './fixture'
import { seenOfSpan } from './seen'
import { NO_SHAPE, otlpOfFlat, stampedOtlp, stampWords } from './spans'
import { drawing, id } from './testkit'
import { CLIENTS_CALL, DEMO_STACK } from './words'

interface Stamped {
  traceId: string
  spanId: string
  parentSpanId: string
  name: string
  startTimeUnixNano: string
  endTimeUnixNano: string
  status?: Record<string, unknown>
  attributes: Array<{ key: string; value: Record<string, unknown> }>
}
const spansOf = (text: string): Stamped[] => (JSON.parse(text).resourceSpans as Array<{ scopeSpans: Array<{ spans: Stamped[] }> }>).flatMap((resource) => resource.scopeSpans.flatMap((scope) => scope.spans))
const said = (span: Stamped, key: string): unknown => Object.values(span.attributes.find((attribute) => attribute.key === key)?.value ?? {})[0]
const tool = (span: Stamped): string => (said(span, 'gen_ai.tool.name') as string | undefined) ?? span.name

const example = loadSample('agentcore-on-aws')!
const bound = (binding: string, key = 'tool') => {
  const doc = structuredClone(example)
  doc.nodes[id(key)].factory = { facts: { [STANDS_FOR_FACT]: binding } }
  return doc
}

describe('a text that no binding routes', () => {
  it.each([
    ['a drawing with nothing bound', recordedRequestText, drawing({ agent: null })],
    ['spans of something else', JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [{ traceId: 'a', spanId: 'b', name: 'other', attributes: [] }] }] }] }, null, 3), example],
    ['a file of X-Ray', '{ "Traces": [ { "Segments": [] } ] }', example],
    ['a text that is no JSON', 'resourceSpans, said a person\n', example],
    ['a line that is no JSON among lines', '{"resourceSpans":[]}\nnot a line of JSON', example],
  ])('is answered byte for byte as it came: %s', (_what, text, doc) => {
    expect(stampedOtlp(text, doc)).toBe(text)
    expect(stampWords(text, doc)).toEqual([])
  })
})

describe('the recorded request, stamped on the example', () => {
  const stamped = spansOf(stampedOtlp(recordedRequestText, example))
  const first = stamped.filter((span) => span.traceId.endsWith('0001'))

  it('puts every span on a shape by its binding: a call on the shape it calls, a tool on its shape', () => {
    expect(first.map((span) => [tool(span), said(span, 'superglass.shape')]).sort()).toEqual(
      [
        ['AgentCore.Runtime.Invoke', id('runtime')],
        ['GET /orders/{id}', id('api')],
        ['POST /mcp', id('gateway')],
        ['orders___get_order', id('tool')],
        ['refunds___list_refunds', id('gateway')],
        [CLIENTS_CALL, id('client')],
      ].sort(),
    )
  })

  it('renames no span, and takes nothing off one', () => {
    const before = spansOf(recordedRequestText)
    for (const span of before) {
      const after = stamped.find((other) => other.traceId === span.traceId && other.spanId === span.spanId)!
      expect(after.name).toBe(span.name)
      expect(after.attributes.slice(0, span.attributes.length)).toEqual(span.attributes)
    }
    expect(stamped).toHaveLength(before.length + 2)
  })

  it('ADDS ONE SPAN A REQUEST, the client\'s call: above the first span, of its trace and its two times, named as read', () => {
    const added = stamped.filter((span) => said(span, 'superglass.added') === true)
    expect(added.map((span) => span.name)).toEqual([CLIENTS_CALL, CLIENTS_CALL])
    for (const call of added) {
      const under = stamped.filter((span) => span.traceId === call.traceId && span.parentSpanId === call.spanId)
      expect(under.map((span) => span.name)).toEqual(['AgentCore.Runtime.Invoke'])
      expect([call.parentSpanId, call.startTimeUnixNano, call.endTimeUnixNano]).toEqual(['', under[0].startTimeUnixNano, under[0].endTimeUnixNano])
      // The one fixed rule: every digit of the first span's id, turned into the one that makes fifteen with it.
      expect(call.spanId).toBe(under[0].spanId.replace(/./g, (digit) => (15 - parseInt(digit, 16)).toString(16)))
      expect(said(call, 'superglass.shape')).toBe(id('client'))
    }
  })

  it('gives the client\'s call the end of the request it is read from: failed in its words where that failed, and of a status nothing else', () => {
    const ends = (text: string): unknown[] => spansOf(stampedOtlp(text, example)).filter((span) => said(span, 'superglass.added') === true).map((span) => span.status)
    expect(ends(recordedRequestText)).toEqual([undefined, { code: 2, message: 'the tool refused order 0' }])
    expect(ends(recordedRequestText.replace('"code": 2,', '"code": 2, "detail": "MARKER-SECRET",'))).toEqual([undefined, { code: 2, message: 'the tool refused order 0' }])
  })

  it('says why in words only for a part, the client\'s call and a clash', () => {
    expect(stampWords(recordedRequestText, example)).toEqual([
      { say: "AWS writes no span for a client: this call is read from the agent's first span", count: 2 },
      { say: 'a part of Tools gateway', count: 1 },
    ])
    expect(first.filter((span) => said(span, 'superglass.why') !== undefined).map(tool).sort()).toEqual(['refunds___list_refunds', CLIENTS_CALL].sort())
  })

  it('is the same text when it is stamped again', () => {
    const once = stampedOtlp(recordedRequestText, example)
    expect(stampedOtlp(once, example)).toBe(once)
  })

  it('adds no client\'s call where no shape bound "client" is joined to the agent', () => {
    const none = spansOf(stampedOtlp(recordedRequestText, bound('service:someone', 'client')))
    expect(none.some((span) => said(span, 'superglass.added') === true)).toBe(false)
    expect(none).toHaveLength(9)
  })

  it('sends the other tool\'s calls to Orders tool once it stands for tool:refunds, and the orders calls to the gateway as a part', () => {
    const moved = spansOf(stampedOtlp(recordedRequestText, bound('tool:refunds'))).filter((span) => span.traceId.endsWith('0001'))
    expect(moved.filter((span) => said(span, 'gen_ai.tool.name') !== undefined).map((span) => [tool(span), said(span, 'superglass.shape'), said(span, 'superglass.why')])).toEqual([
      ['orders___get_order', id('gateway'), 'a part of Tools gateway'],
      ['refunds___list_refunds', id('tool'), undefined],
    ])
  })

  it('gives a span that two equal bindings claim the word of no shape, and says "2 shapes stand for it"', () => {
    const twice = bound('stack:superglass-demo-agent/OrdersApi')
    const clashed = spansOf(stampedOtlp(recordedRequestText, twice)).filter((span) => span.name === 'GET /orders/{id}')
    expect(clashed.map((span) => [said(span, 'superglass.shape'), said(span, 'superglass.why')])).toEqual(Array(2).fill([NO_SHAPE, '2 shapes stand for it']))
    expect(stampWords(recordedRequestText, twice)).toContainEqual({ say: '2 shapes stand for it', count: 2 })
  })

  it('keeps the word of a span that says its own shape', () => {
    const own = recordedRequestText.replace('"key": "gateway.id"', '"key": "superglass.shape", "value": { "stringValue": "Somewhere else" } }, { "key": "gateway.id"')
    const kept = spansOf(stampedOtlp(own, example)).filter((span) => said(span, 'superglass.shape') === 'Somewhere else')
    expect(kept).toHaveLength(1)
    expect(kept[0].attributes.filter(({ key }) => key === 'superglass.shape')).toHaveLength(1)
  })

  it('keeps the word of a span that says its own shape under every word that is read: no second word is laid on it', () => {
    const spellings = traceWordsRead('shape')
    for (const spelling of spellings) {
      const own = recordedRequestText.replace('"key": "gateway.id"', `"key": "${spelling}", "value": { "stringValue": "Somewhere else" } }, { "key": "gateway.id"`)
      const kept = spansOf(stampedOtlp(own, example)).filter((span) => said(span, spelling) === 'Somewhere else')
      expect(kept, spelling).toHaveLength(1)
      expect(kept[0].attributes.map(({ key }) => key).filter((key) => spellings.includes(key)), spelling).toEqual([spelling])
    }
  })

  it('stamps with the words that the declaration writes: a shape, a why, the added call and the word of no shape', () => {
    const [shape, why, added] = (['shape', 'why', 'added'] as const).map(traceWordWritten)
    expect(first.map((span) => typeof said(span, shape))).toEqual(first.map(() => 'string'))
    expect(first.filter((span) => said(span, added) === true).map((span) => span.name)).toEqual([CLIENTS_CALL])
    const twice = bound(`stack:${DEMO_STACK}/OrdersApi`)
    const clashed = spansOf(stampedOtlp(recordedRequestText, twice)).filter((span) => span.name === 'GET /orders/{id}')
    expect(clashed.map((span) => [said(span, shape), said(span, why)])).toEqual(Array(2).fill([traceWordWritten('noShape'), '2 shapes stand for it']))
    expect(NO_SHAPE).toBe(traceWordWritten('noShape'))
  })

  it('stamps a file of one value a line, line by line', () => {
    const lines = `${JSON.stringify(JSON.parse(recordedRequestText))}\n${JSON.stringify(JSON.parse(recordedRequestText))}\n`
    const out = stampedOtlp(lines, example).split('\n')
    expect(out).toHaveLength(2)
    expect(spansOf(out[1]).filter((span) => said(span, 'superglass.shape') !== undefined)).toHaveLength(11)
  })

  it('writes a shape inside a shape as the engine names it: parent/id', () => {
    const factory = structuredClone(loadSample('ai-software-factory')!)
    const inner = placesOf(factory).shapes.find((placed) => placed.holder !== null)!
    factory.diagrams![inner.diagram!].nodes[inner.node.id].factory = { facts: { [STANDS_FOR_FACT]: 'stack:superglass-demo-agent/AgentRuntime' } }
    const word = said(spansOf(stampedOtlp(recordedRequestText, factory)).find((span) => span.name === 'AgentCore.Runtime.Invoke')!, 'superglass.shape')
    expect(word).toBe(inner.station)
    expect(word).toContain('/')
  })
})

describe('the flat lines of aws/spans', () => {
  it('become OpenTelemetry\'s JSON that says of each span what the line said, by the names of the table alone', () => {
    const lines = `${firstRequestFlat}\nnot a line of JSON`
    const spans = (JSON.parse(otlpOfFlat(lines)).resourceSpans as Array<{ resource: unknown; scopeSpans: Array<{ spans: unknown[] }> }>).map((resource) => seenOfSpan(recordOfOtlp(resource.scopeSpans[0].spans[0], resource.resource)))
    expect(spans).toEqual(firstRequestFlat.split('\n').map((line) => seenOfSpan(recordOfFlat(JSON.parse(line)))))
    expect(spans).toHaveLength(5)
  })

  it('carry over nothing that was said in a request', () => {
    const line = JSON.stringify({ traceId: 'a', spanId: 'b', name: 'chat', attributes: { 'input.value': 'MARKER-SECRET', 'aws.local.service': 'support_agent' }, resource: { attributes: { 'service.name': 'support_agent' } } })
    expect(otlpOfFlat(line)).not.toContain('MARKER-SECRET')
    expect(otlpOfFlat(line)).toContain('support_agent')
  })
})

describe('what a connection resolved, beside the spans', () => {
  const recorded = JSON.parse(recordedRequestText) as Record<string, unknown>
  // The recording carries what a connection resolved under one word's key: whichever it is, it is taken out here.
  const { [markKey('resolved', recorded) ?? '']: resolved, ...rest } = recorded
  /** Where each span of a file stands on the example, and why. */
  const stands = (file: object) => spansOf(stampedOtlp(JSON.stringify(file), example)).map((span) => [span.name, said(span, 'superglass.shape'), said(span, 'superglass.why')])

  it('takes what a connection resolved from the key beside the spans under either word, and nothing from a file that holds both', () => {
    expect(resolved).toBeDefined()
    const asWritten = stands({ ...rest, [markWritten('resolved')]: resolved })
    const without = stands(rest)
    // The names matter: without them a span of the request stands elsewhere.
    expect(without).not.toEqual(asWritten)
    for (const key of marksRead('resolved')) {
      expect(stands({ ...rest, [key]: resolved })).toEqual(asWritten)
      // To the letter: the key in other capitals holds nothing that is read.
      expect(stands({ ...rest, [key.toUpperCase()]: resolved })).toEqual(without)
    }
    expect(stands({ ...rest, ...Object.fromEntries(marksRead('resolved').map((key) => [key, resolved])) })).toEqual(without)
  })
})
