import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { traceWordsRead } from '../../model/traceWords'
import { own } from '../fields'
import { MADE_UP } from '../words'
import { FIXTURE_PATH, recordedRequest, recordedRequestText, socketStillOpen } from '.'

type Span = (typeof recordedRequest.resourceSpans)[number]['scopeSpans'][number]['spans'][number]
const spansOf = (file: typeof recordedRequest): Span[] => file.resourceSpans.flatMap((resource) => resource.scopeSpans.flatMap((scope) => scope.spans))
const said = (span: Span, key: string): unknown => Object.values(span.attributes.find((attribute) => attribute.key === key)?.value ?? {})[0]

describe('the recorded request', () => {
  const spans = spansOf(recordedRequest)

  it('is the file of the checkout, to the letter', () => {
    expect(readFileSync(new URL(`../../../${FIXTURE_PATH}`, import.meta.url), 'utf8')).toBe(recordedRequestText)
  })

  it('says at its head that it is made up, and holds only the last four digits of the account beside its spans', () => {
    expect(recordedRequest.note).toContain(MADE_UP)
    expect(recordedRequest.arch3d).toMatchObject({ account: '3333', region: 'eu-west-1' })
    expect(recordedRequest.resourceSpans.every((resource) => resource.resource.attributes.some(({ key }) => key === 'superglass.made_up'))).toBe(true)
  })

  it('is two requests: nine spans; the tool that refused and the request that failed over it say the tool\'s own words', () => {
    expect(new Set(spans.map((span) => span.traceId)).size).toBe(2)
    expect(spans).toHaveLength(9)
    expect(spans.filter((span) => span.status !== undefined).map((span) => [span.name, span.status])).toEqual([
      ['AgentCore.Runtime.Invoke', { code: 2, message: 'the tool refused order 0' }],
      ['tools/call', { code: 2, message: 'the tool refused order 0' }],
    ])
  })

  it('HOLDS NO SPAN OF A CLIENT: each request begins at the runtime\'s own span, and nothing in it is stamped or added', () => {
    const first = spans.filter((span) => span.parentSpanId === '')
    expect(first.map((span) => [span.name, said(span, 'aws.xray.origin')])).toEqual(Array(2).fill(['AgentCore.Runtime.Invoke', 'AWS::BedrockAgentCore::Runtime']))
    const ofAStamp = ["client's call", ...(['shape', 'added', 'why'] as const).flatMap((kind) => traceWordsRead(kind))]
    expect(ofAStamp.filter((words) => recordedRequestText.includes(words))).toEqual([])
  })

  it('has one call of the API in the form of an endpoint tied to it, and one in the plain form', () => {
    const hosts = spans.map((span) => said(span, 'aws.remote.service')).filter((host) => typeof host === 'string' && host.includes('execute-api'))
    expect(hosts).toEqual(['a1b2c3d4e5-vpce-0a1b2c3d4e5f67890.execute-api.eu-west-1.amazonaws.com', 'a1b2c3d4e5.execute-api.eu-west-1.amazonaws.com'])
  })

  it('has no span of the API itself (seen only from the caller), and nothing that was said in a request', () => {
    expect(spans.some((span) => String(said(span, 'aws.xray.origin')).includes('ApiGateway'))).toBe(false)
    expect(recordedRequestText).not.toMatch(/input\.value|output\.value|messages|header/)
  })
})

describe('a request whose socket is still open', () => {
  it('is apart from the recorded file: a third request, in three batches of one trace', () => {
    const traces = new Set(socketStillOpen.flatMap((batch) => spansOf(batch).map((span) => span.traceId)))
    expect(traces.size).toBe(1)
    expect(recordedRequestText).not.toContain([...traces][0])
    expect(socketStillOpen).toHaveLength(3)
  })

  it('brings the inner spans first and the request\'s first span last', () => {
    const first = socketStillOpen.map((batch) => spansOf(batch).filter((span) => span.parentSpanId === '').length)
    expect(first).toEqual([0, 0, 1])
    expect(spansOf(socketStillOpen[2])).toHaveLength(1)
    expect(own(socketStillOpen[0], 'arch3d')).toEqual(recordedRequest.arch3d)
  })
})
