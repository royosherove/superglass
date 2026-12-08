import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { importRun } from '../api/traces'
import { HEAD, headKind, isRefusal, readTrace, TRACE_NAMES_FACT } from '../factory/traces'
import { createDocument } from '../model/defaults'
import { resolveEdgeFactory } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { STANDS_FOR_FACT } from './binding'
import { FIXTURE_PATH, recordedRequestText } from './fixture'
import { stampedOtlp } from './spans'
import { id } from './testkit'
import { CLIENTS_CALL } from './words'

/**
 * THE MAP AND THE RULE SEEN WORKING WITH NO ACCOUNT: the recorded request, stamped by the bindings of the example
 * drawing, read by the trace reader as it is (docs/live-aws.md, "The demo with no account"). This file and
 * door.test.ts alone of the folder's tests cross to the reader and to the two doors: the modules do not.
 */

const NAME = 'recorded-request.json'
const example = (): ArchDocument => structuredClone(loadSample('agentcore-on-aws')!)
const withFact = (doc: ArchDocument, key: string, fact: string, said: string): ArchDocument => {
  doc.nodes[id(key)].factory = { ...doc.nodes[id(key)].factory, facts: { ...doc.nodes[id(key)].factory?.facts, [fact]: said } }
  return doc
}
const lines = (text: string, from: string): string[] => {
  const all = text.split('\n')
  const at = all.indexOf(from)
  return all.slice(at + 1, all.indexOf('', at)).map((line) => line.trimEnd())
}

describe('the example drawing', () => {
  it('is five shapes on three layers, each with what it stands for, and holds no account', () => {
    const doc = example()
    expect(doc.layers.map((layer) => layer.name)).toEqual(['What the agent calls', 'The agent', 'Who calls'])
    expect(Object.values(doc.nodes).map((node) => [node.label, node.factory?.facts?.[STANDS_FOR_FACT]])).toEqual([
      ['Client', 'client'],
      ['Agent runtime', 'stack:superglass-demo-agent/AgentRuntime'],
      ['Orders API', 'stack:superglass-demo-agent/OrdersApi'],
      ['Tools gateway', 'stack:superglass-demo-agent/ToolsGateway'],
      ['Orders tool', 'tool:orders'],
    ])
    expect(JSON.stringify(doc)).not.toMatch(/\d{12}|eu-west-1/)
  })

  it('is the same drawing as its operations make', () => {
    const ops = JSON.parse(readFileSync(new URL('../../docs/live-aws/agentcore-on-aws.ops.json', import.meta.url), 'utf8')) as unknown[]
    const made = applyOps(createDocument('On AWS'), ops)
    expect(made.warnings).toEqual([])
    const told = (doc: ArchDocument) => {
      const label = (node: string): string => doc.nodes[node].label
      const layer = (layerId: string): string => doc.layers.find((one) => one.id === layerId)!.name
      const edges = Object.values(doc.edges)
      const hop = (edge: string): string => `${label(doc.edges[edge].source.nodeId)} > ${label(doc.edges[edge].target.nodeId)}`
      const scenario = doc.factory!.scenarios[0]
      return {
        layers: doc.layers.map((one) => one.name),
        ground: layer(doc.groundLayerId),
        shapes: Object.values(doc.nodes).map((node) => [node.label, node.concept, layer(node.layerId), node.position, node.factory?.facts]),
        connectors: edges.map((edge) => [hop(edge.id), edge.source.side, edge.target.side, edge.waypoints ?? [], resolveEdgeFactory(doc, edge).role, edge.style]),
        scenario: [scenario.name, scenario.about, scenario.starts?.map((start) => [label(start.at.node), start.count, start.label]), scenario.steps.map((step) => [step.hops.map((one) => hop(one.edge)), step.title, step.say])],
      }
    }
    expect(told(made.doc)).toEqual(told(example()))
  })
})

describe('the recorded request on the example drawing', () => {
  it('tells its kind by its head, so the file let go on the app goes the door that stamps', () => {
    expect(headKind(readFileSync(new URL(`../../${FIXTURE_PATH}`, import.meta.url), 'utf8').slice(0, HEAD))).toBe('trace')
  })

  it('is placed by the bindings alone: no name asks, every span is on a shape by the trace\'s own word', () => {
    const doc = example()
    const reading = readTrace(stampedOtlp(recordedRequestText, doc), NAME, doc)
    if (isRefusal(reading)) throw new Error(reading.say)
    expect(reading.report.rows.map((row) => [row.how, row.shape !== null])).toEqual(Array(reading.report.rows.length).fill(['trace', true]))
    expect(reading.report.recorded.noConnector ?? []).toEqual([])
  })

  it('plays two pieces of work by the command line\'s door; the first: four calls, each along its own connector, the API in 0.4 s', () => {
    const report = importRun(example(), { text: recordedRequestText, name: NAME, trace: 1 })
    expect(lines(report.text, 'Trace').slice(1)).toEqual([
      '  - Client: done, 3.1 s',
      '    - Agent runtime: done, 3.1 s',
      '      - Orders API: done, 0.4 s',
      '      - Tools gateway: done, 2 s',
      '        - Orders tool: done, 0.8 s',
    ])
    // The piece is named by the request's own span, not by the call that was added above it; the count says the two that were.
    expect(lines(report.text, 'Trace')[0]).toBe('- "AgentCore.Runtime.Invoke c3d20001": done, 3.1 s')
    expect(report.text).not.toContain(CLIENTS_CALL)
    expect(report.text).toContain('11 of 11 spans are placed on 5 shapes. 2 added by Superglass, not read from the file.')
  })

  it('the second fails at Orders tool, in the trace\'s own words, and nothing after it is made up', () => {
    const report = importRun(example(), { text: recordedRequestText, name: NAME, trace: 2 })
    expect(lines(report.text, 'Trace').slice(1)).toEqual([
      '  - Client: failed, 1.4 s',
      '    - Agent runtime: failed, 1.4 s',
      '      - Orders API: done, 0.2 s',
      '      - Tools gateway: done, 0.8 s',
      '        - Orders tool: failed, 0.6 s',
    ])
    expect(report.text).toContain('Orders tool failed at 21.2 s: "the tool refused order 0"')
  })

  it('says of the whole run which piece of work failed, so that the failure is seen before any piece is opened', () => {
    const report = importRun(example(), { text: recordedRequestText, name: NAME })
    expect(report.text).toContain('c3d20001": done at Client, 3.1 s')
    expect(report.text).toContain('c3d20002": failed at Client, 1.4 s')
  })

  it('says a failed tool that the drawing leaves out on the gateway it is a part of, in the trace\'s own words', () => {
    const report = importRun(withFact(example(), 'tool', STANDS_FOR_FACT, 'tool:refunds'), { text: recordedRequestText, name: NAME, trace: 2 })
    expect(report.text).toContain('Tools gateway failed at 21.2 s: "the tool refused order 0"')
  })

  it('stands the tool that is not drawn on Tools gateway; and on Orders tool once that stands for tool:refunds', () => {
    const moved = importRun(withFact(example(), 'tool', STANDS_FOR_FACT, 'tool:refunds'), { text: recordedRequestText, name: NAME, trace: 1 })
    expect(lines(moved.text, 'Trace').at(-1)).toBe('        - Orders tool: done, 0.6 s')
  })

  it('says in the row why a span stands where it does: "a part of Tools gateway" for the tool that is not drawn', () => {
    const doc = example()
    const reading = readTrace(stampedOtlp(recordedRequestText, doc), NAME, doc)
    if (isRefusal(reading)) throw new Error(reading.say)
    expect(reading.report.rows.find((row) => row.name === 'refunds___list_refunds')).toMatchObject({ shape: id('gateway'), how: 'trace', why: 'a part of Tools gateway' })
  })

  it('stands a span that two shapes claim alike on NEITHER: its row has no shape and says "2 shapes stand for it"', () => {
    const doc = withFact(example(), 'tool', STANDS_FOR_FACT, 'stack:superglass-demo-agent/OrdersApi')
    const reading = readTrace(stampedOtlp(recordedRequestText, doc), NAME, doc)
    if (isRefusal(reading)) throw new Error(reading.say)
    expect(reading.report.rows.find((row) => row.name === 'GET /orders/{id}')).toMatchObject({ shape: null, how: 'none', why: '2 shapes stand for it' })
  })

  it('lists the pair whose connector is taken away as having no connector: no move is made up', () => {
    const doc = example()
    const gone = Object.values(doc.edges).find((edge) => edge.source.nodeId === id('runtime') && edge.target.nodeId === id('api'))!
    delete doc.edges[gone.id]
    doc.factory!.scenarios = []
    const reading = readTrace(stampedOtlp(recordedRequestText, doc), NAME, doc)
    if (isRefusal(reading)) throw new Error(reading.say)
    expect(reading.report.recorded.noConnector).toMatchObject([{ from: id('runtime'), to: id('api'), times: 2, drawn: 'none' }])
  })

  it('lets a name the drawing keeps go before the binding: "Trace names" on Orders API takes the gateway\'s span', () => {
    const doc = withFact(example(), 'api', TRACE_NAMES_FACT, 'refunds___list_refunds')
    const reading = readTrace(stampedOtlp(recordedRequestText, doc), NAME, doc)
    if (isRefusal(reading)) throw new Error(reading.say)
    expect(reading.report.rows.find((row) => row.name === 'refunds___list_refunds')).toMatchObject({ shape: id('api'), how: 'kept' })
  })

  it('shows nothing of what was said in a request: a marker in a span is nowhere in the answer', () => {
    const marked = recordedRequestText.replace('"key": "gateway.id"', '"key": "input.value", "value": { "stringValue": "MARKER-SECRET" } }, { "key": "gateway.id"')
    expect(marked).toContain('MARKER-SECRET')
    expect(JSON.stringify(importRun(example(), { text: marked, name: NAME }))).not.toContain('MARKER-SECRET')
  })

  it('leaves a text that no binding routes to the reader as it came: the same report, to the letter', () => {
    const plain = example()
    for (const node of Object.values(plain.nodes)) delete node.factory
    const direct = readTrace(recordedRequestText, NAME, plain)
    const stamped = readTrace(stampedOtlp(recordedRequestText, plain), NAME, plain)
    expect(stamped).toEqual(direct)
  })
})
