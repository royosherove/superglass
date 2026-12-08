import { describe, expect, it } from 'vitest'
import { ATTRIBUTES, recordOfFlat, recordOfOtlp, SPAN_FIELDS, STATUS_FIELDS } from './fields'
import { firstRequestFlat, recordedRequest } from './fixture'
import { seenOfSpan } from './seen'
import { record, RUNTIME_ARN } from './testkit'

describe('one span as one thing seen', () => {
  it('says where it happened, most exact first: the resource, the gateway, the service', () => {
    const seen = seenOfSpan(record({}, { resource: RUNTIME_ARN, service: 'Support_Agent', origin: 'AWS::BedrockAgentCore::Runtime' }))
    expect(seen.at).toEqual([RUNTIME_ARN.toLowerCase(), 'id:support_agent-abc123', 'service:support_agent'])
    expect(seen).toMatchObject({ source: 'span', calls: [], tool: '', type: 'AWS::BedrockAgentCore::Runtime', parent: 'p1' })
  })

  it('says what a CLIENT span called, by every name of it, the host of a URL and nothing else of the URL', () => {
    const host = 'a1b2c3d4e5-vpce-0a1b.execute-api.eu-west-1.amazonaws.com'
    const seen = seenOfSpan(record({ kind: 'SPAN_KIND_CLIENT' }, { local: 'support_agent', remote: host, url: `https://user:secret@${host}:443/prod/orders/7?token=MARKER#x`, remoteType: 'AWS::ApiGateway::Stage' }))
    expect(seen.at).toEqual(['service:support_agent'])
    expect(seen.calls).toEqual([`host:${host}`, 'id:a1b2c3d4e5-vpce-0a1b', 'id:a1b2c3d4e5'])
    expect(seen.type).toBe('AWS::ApiGateway::Stage')
    expect(JSON.stringify(seen)).not.toMatch(/MARKER|secret|orders\/7/)
  })

  it('reads a call of no known thing as no call', () => {
    expect(seenOfSpan(record({ kind: '3' }, { local: 'support_agent', remote: 'UnknownRemoteService' })).calls).toEqual([])
    expect(seenOfSpan(record({ kind: '2' }, { remote: 'orders.internal.example' })).calls).toEqual([])
  })

  it('names the tool of a gateway only on its tools/call', () => {
    expect(seenOfSpan(record({}, { gateway: 'tools-gw-x1', path: 'tools/call', genTool: 'Orders___get_order' }))).toMatchObject({ at: ['id:tools-gw-x1'], tool: 'orders___get_order' })
    expect(seenOfSpan(record({}, { gateway: 'tools-gw-x1', path: 'tools/call', tool: 'refunds___list' })).tool).toBe('refunds___list')
    expect(seenOfSpan(record({}, { gateway: 'tools-gw-x1', path: 'tools/list', genTool: 'orders___get_order' })).tool).toBe('')
  })

  it('adds what a connection resolved to the keys it is given for', () => {
    const names = new Map([['id:tools-gw-x1', ['stack:Demo/ToolsGateway']]])
    expect(seenOfSpan(record({}, { gateway: 'tools-gw-x1' }), names).at).toEqual(['id:tools-gw-x1', 'stack:demo/toolsgateway'])
  })

  it('says when, how long, and whether it failed, in the failure\'s own words', () => {
    expect(seenOfSpan(record())).toMatchObject({ start: 1795716000, seconds: 0.4, failed: false, why: '' })
    expect(seenOfSpan(record({ status: 'STATUS_CODE_ERROR', message: 'the tool refused order 0' }))).toMatchObject({ failed: true, why: 'the tool refused order 0' })
    expect(seenOfSpan(record({}, { httpStatus: '429' }))).toMatchObject({ failed: true, why: 'HTTP 429' })
    expect(seenOfSpan(record({ end: '' })).seconds).toBeNull()
  })

  it('cuts a name at 200 characters and a failure\'s words at 300', () => {
    const seen = seenOfSpan(record({ name: 'n'.repeat(500), status: '2', message: 'w'.repeat(500) }))
    expect([seen.name.length, seen.why.length]).toEqual([200, 300])
  })
})

describe('the two forms of a span', () => {
  const groups = recordedRequest.resourceSpans.flatMap((resource) => resource.scopeSpans.flatMap((scope) => scope.spans.map((span) => ({ span, resource: resource.resource }))))

  it('read the flat line of aws/spans and OpenTelemetry\'s JSON as the same records', () => {
    const flat = firstRequestFlat.split('\n').map((line) => recordOfFlat(JSON.parse(line)))
    expect(flat).toHaveLength(5)
    const bySpan = (a: { span: string }, b: { span: string }) => (a.span < b.span ? -1 : 1)
    const first = groups.map(({ span, resource }) => recordOfOtlp(span, resource)).filter((read) => read.trace === flat[0].trace)
    expect(flat.sort(bySpan)).toEqual(first.sort(bySpan))
  })

  it('NEVER read what was said in a request: a marker in every such place is in no record and in no thing seen', () => {
    const call = groups.find(({ span }) => span.name === 'GET /orders/{id}')!
    const marked = { ...call.span, attributes: [...call.span.attributes.filter(({ key }) => key !== 'url.full' && key !== 'server.address' && key !== 'aws.remote.service'), ...['input.value', 'output.value', 'gen_ai.input.messages', 'gen_ai.output.messages', 'http.request.header.authorization', 'url.query'].map((key) => ({ key, value: { stringValue: 'MARKER-SECRET' } })), { key: 'url.full', value: { stringValue: 'https://orders.internal.example/orders?key=MARKER-SECRET' } }], events: [{ name: 'gen_ai.content.prompt', attributes: [{ key: 'gen_ai.prompt', value: { stringValue: 'MARKER-SECRET' } }] }] }
    const read = recordOfOtlp(marked, call.resource)
    expect(JSON.stringify(read)).toContain('https://orders.internal.example/orders?key=MARKER-SECRET')
    expect(JSON.stringify({ ...read, attributes: { ...read.attributes, url: '' } })).not.toContain('MARKER-SECRET')
    const seen = seenOfSpan(read)
    expect(JSON.stringify(seen)).not.toContain('MARKER-SECRET')
    expect(seen.calls).toContain('host:orders.internal.example')
    const flat = recordOfFlat({ name: 'x', attributes: { 'input.value': 'MARKER-SECRET', 'gen_ai.input.messages': 'MARKER-SECRET' }, resource: { attributes: { 'service.name': 'a' } } })
    expect(JSON.stringify(flat)).not.toContain('MARKER-SECRET')
  })

  it('reads nothing off a prototype', () => {
    const hostile = JSON.parse('{"__proto__":{"name":"MARKER"},"attributes":{"__proto__":{"service.name":"MARKER"}}}')
    expect(JSON.stringify(recordOfFlat(hostile))).not.toContain('MARKER')
  })

  it('marks every name of the table as documented, with where, or as not confirmed', () => {
    for (const [name, marked] of [...Object.values(SPAN_FIELDS), ...Object.values(STATUS_FIELDS), ...Object.values(ATTRIBUTES)]) expect(marked, name).toMatch(/^(DOCUMENTED skills\/.+:\d+|NOT CONFIRMED$)/)
    expect(Object.values(ATTRIBUTES).filter(([, marked]) => marked === 'NOT CONFIRMED').map(([name]) => name)).toEqual(['cloud.resource_id', 'server.address', 'url.full'])
  })
})
