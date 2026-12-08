import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { FACTORY_LIMITS } from '../model/validate'
import { loadSample } from '../samples'
import { bindingsOf, placesOf, readBinding, STANDS_FOR_FACT, whyNotBound } from './binding'
import { keysOf } from './keys'
import { RUNTIME_ARN } from './testkit'

const shape = (facts: Record<string, string>) => ({ ...createNode({ kind: 'box', layerId: 'l', x: 0, z: 0 }), factory: { facts } })

describe('a binding, form by form', () => {
  it('reads a pasted ARN, folded, with its account and region', () => {
    expect(readBinding(` ${RUNTIME_ARN} `)).toEqual({ form: 'arn', text: RUNTIME_ARN.toLowerCase(), service: 'bedrock-agentcore', region: 'eu-west-1', account: '111122223333', resource: 'runtime/support_agent-abc123', open: false })
  })

  it('reads an ARN that ends in a star as everything that begins so', () => {
    expect(readBinding('arn:aws:bedrock-agentcore:eu-west-1:111122223333:runtime/*')).toMatchObject({ form: 'arn', open: true, resource: 'runtime/', text: 'arn:aws:bedrock-agentcore:eu-west-1:111122223333:runtime/' })
  })

  it.each([
    ['stack:superglass-demo-agent/AgentRuntime', 'stack', 'superglass-demo-agent/agentruntime'],
    ['tag:arch3d:shape=agent', 'tag', 'arch3d:shape=agent'],
    ['service:support-agent', 'service', 'support-agent'],
    ['host:orders.internal.example', 'host', 'orders.internal.example'],
    ['logs:/aws/lambda/orders', 'logs', '/aws/lambda/orders'],
    ['tool:orders', 'tool', 'orders'],
  ])('reads %s', (written, form, name) => {
    expect(readBinding(written)).toEqual({ form, text: `${form}:${name}`, name })
  })

  it('reads the caller', () => {
    expect(readBinding('Client')).toEqual({ form: 'client', text: 'client' })
  })

  it.each(['', 'orders', 'arn:aws:lambda', 'arn:aws:s3:::*', 'stack:no-logical-id', 'tag:no-value', 'tool:', 'https://example.com'])('refuses %j, which is none of the forms', (written) => {
    expect(readBinding(written)).toBeNull()
  })

  it('reads several from one fact, separated by a comma and a space, and leaves out a part that is no form', () => {
    expect(bindingsOf(shape({ [STANDS_FOR_FACT]: 'tool:orders, nonsense, service:orders-fn' })).map((binding) => binding.text)).toEqual(['tool:orders', 'service:orders-fn'])
    expect(bindingsOf(shape({ Owner: 'the platform team' }))).toEqual([])
  })

  it('gives a shape with no factory part no binding, and says a full map of facts cannot take one', () => {
    expect(bindingsOf(createNode({ kind: 'box', layerId: 'l', x: 0, z: 0 }))).toEqual([])
    const full = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, at) => [`Fact ${at}`, 'x']))
    expect(whyNotBound(shape(full))).toBe('This shape has 24 facts already: take one off to say what it stands for.')
    const { 'Fact 0': _first, ...rest } = full
    expect(whyNotBound(shape({ ...rest, [STANDS_FOR_FACT]: 'client' }))).toBeNull()
    expect(whyNotBound(shape({}))).toBeNull()
  })
})

describe('the keys of a binding', () => {
  const keys = (written: string) => keysOf(readBinding(written)!)

  it('an ARN: itself and its last part, and for a runtime the log group it writes to', () => {
    expect(keys(RUNTIME_ARN)).toEqual([RUNTIME_ARN.toLowerCase(), 'id:support_agent-abc123', 'logs:/aws/bedrock-agentcore/runtimes/support_agent-abc123-default'])
    expect(keys('arn:aws:apigateway:eu-west-1::/restapis/a1b2c3d4e5')).toEqual(['arn:aws:apigateway:eu-west-1::/restapis/a1b2c3d4e5', 'id:a1b2c3d4e5'])
    expect(keys('arn:aws:logs:eu-west-1:111122223333:log-group:/aws/lambda/orders')).toContain('logs:/aws/lambda/orders')
  })

  it('a host: itself, its first label, and that label before -vpce-', () => {
    expect(keys('host:a1b2c3d4e5-vpce-0a1b.execute-api.eu-west-1.amazonaws.com')).toEqual(['host:a1b2c3d4e5-vpce-0a1b.execute-api.eu-west-1.amazonaws.com', 'id:a1b2c3d4e5-vpce-0a1b', 'id:a1b2c3d4e5'])
    expect(keys('host:orders.internal.example')).toEqual(['host:orders.internal.example', 'id:orders'])
  })

  it('a stack, a tag, a service and a log group: the form itself', () => {
    for (const written of ['stack:demo/agentruntime', 'tag:arch3d:shape=agent', 'service:support-agent', 'logs:/aws/lambda/orders']) expect(keys(written)).toEqual([written])
  })

  it('an open ARN, a tool and the caller: no key, they are matched in their own ways', () => {
    for (const written of ['arn:aws:lambda:eu-west-1:111122223333:function:*', 'tool:orders', 'client']) expect(keys(written)).toEqual([])
  })
})

describe('the shapes of a document', () => {
  it('names a shape inside a shape as the engine does: parent/id', () => {
    const doc = loadSample('ai-software-factory')!
    const { shapes } = placesOf(doc)
    const inner = shapes.find((placed) => placed.holder !== null)!
    expect(inner.station).toBe(`${shapes.find((placed) => placed.node.id === inner.holder)!.station}/${inner.node.id}`)
    expect(shapes.filter((placed) => placed.diagram === null).every((placed) => placed.station === placed.node.id)).toBe(true)
  })
})
