import { describe, expect, it } from 'vitest'
import { boundMap, route } from './route'
import { seenOfSpan } from './seen'
import type { Seen } from './seen'
import { drawing, GATEWAY_ARN, id, record, RUNTIME_ARN } from './testkit'

const API_HOST = 'a1b2c3d4e5.execute-api.eu-west-1.amazonaws.com'
const own = (parent = 'p1'): Seen => seenOfSpan(record({ parent }, { resource: RUNTIME_ARN }))
const call = (to: string): Seen => seenOfSpan(record({ kind: 'CLIENT' }, { resource: RUNTIME_ARN, remote: to, remoteType: 'AWS::ApiGateway::Stage' }))
const toolCall = (tool: string): Seen => seenOfSpan(record({}, { resource: GATEWAY_ARN, path: 'tools/call', genTool: tool }))

describe('the one rule, case by case', () => {
  it('1: a key a shape is bound to: the shape', () => {
    expect(route(own(), boundMap(drawing({ agent: RUNTIME_ARN, other: 'service:other' })))).toEqual({ to: 'shape', shape: id('agent'), how: 'bound' })
  })

  it('2: two shapes match: the binding with more written out wins', () => {
    const map = boundMap(drawing({ any: 'arn:aws:bedrock-agentcore:eu-west-1:111122223333:runtime/*', agent: RUNTIME_ARN }))
    expect(route(own(), map)).toEqual({ to: 'shape', shape: id('agent'), how: 'bound' })
  })

  it('2: two equal bindings are off, with "2 shapes stand for it": never a guess between two', () => {
    const map = boundMap(drawing({ agent: RUNTIME_ARN, copy: RUNTIME_ARN }))
    expect(route(own(), map)).toEqual({ to: 'off', key: RUNTIME_ARN.toLowerCase(), concept: null, why: '2 shapes stand for it' })
    expect(route(call(API_HOST), boundMap(drawing({ api: `host:${API_HOST}`, copy: `host:${API_HOST}` })))).toMatchObject({ to: 'off', why: '2 shapes stand for it' })
  })

  it('3: a call between two bound shapes: a hop, the pair, the caller first', () => {
    expect(route(call(API_HOST), boundMap(drawing({ api: `host:${API_HOST}`, agent: RUNTIME_ARN })))).toEqual({ to: 'hop', from: id('agent'), target: id('api'), how: 'call' })
  })

  it('4 and 5: the hop is the same whichever way a connector is drawn, or none: the rule answers shapes', () => {
    const shapes = { api: `host:${API_HOST}`, agent: RUNTIME_ARN }
    const hop = { to: 'hop', from: id('agent'), target: id('api'), how: 'call' }
    expect(route(call(API_HOST), boundMap(drawing(shapes, [['api', 'agent']])))).toEqual(hop)
    expect(route(call(API_HOST), boundMap(drawing(shapes, [['agent', 'api']])))).toEqual(hop)
  })

  it('6: the caller bound, the called on no shape: off under the called thing, with its concept, and the caller lit', () => {
    expect(route(call(API_HOST), boundMap(drawing({ agent: RUNTIME_ARN })))).toEqual({ to: 'off', key: `host:${API_HOST}`, concept: 'aws-api-gateway', lit: id('agent') })
  })

  it('6: the called bound, the caller on no shape: the called shape alone', () => {
    expect(route(call(API_HOST), boundMap(drawing({ api: `host:${API_HOST}` })))).toEqual({ to: 'shape', shape: id('api'), how: 'bound' })
  })

  it('7: a first span at a bound shape, and exactly one shape bound "client" joined to it: a hop from the client', () => {
    const map = boundMap(drawing({ user: 'client', agent: RUNTIME_ARN }, [['user', 'agent']]))
    expect(route(own(''), map)).toEqual({ to: 'hop', from: id('user'), target: id('agent'), how: 'client' })
    expect(route(own('p1'), map)).toEqual({ to: 'shape', shape: id('agent'), how: 'bound' })
  })

  it('7: no client joined to it, or two: the shape alone', () => {
    const shape = { to: 'shape', shape: id('agent'), how: 'bound' }
    expect(route(own(''), boundMap(drawing({ user: 'client', agent: RUNTIME_ARN })))).toEqual(shape)
    expect(route(own(''), boundMap(drawing({ user: 'client', app: 'client', agent: RUNTIME_ARN }, [['user', 'agent'], ['app', 'agent']])))).toEqual(shape)
  })

  it('8: a gateway\'s call of a tool whose name begins with a bound tool: a hop, gateway to tool', () => {
    const map = boundMap(drawing({ gateway: GATEWAY_ARN, orders: 'tool:orders' }))
    expect(route(toolCall('orders___get_order'), map)).toEqual({ to: 'hop', from: id('gateway'), target: id('orders'), how: 'call' })
  })

  it('8: a tool with no shape of its own: the gateway, as a part of it', () => {
    const map = boundMap(drawing({ gateway: GATEWAY_ARN, orders: 'tool:orders' }))
    expect(route(toolCall('refunds___list_refunds'), map)).toEqual({ to: 'shape', shape: id('gateway'), how: 'part' })
  })

  it('8: two shapes bound to the same tool: off, never a guess', () => {
    const map = boundMap(drawing({ gateway: GATEWAY_ARN, orders: 'tool:orders', copy: 'tool:orders' }))
    expect(route(toolCall('orders___get_order'), map)).toMatchObject({ to: 'off', key: 'tool:orders___get_order', why: '2 shapes stand for it' })
  })

  it('9: no key matches: off, and a name is never guessed', () => {
    const map = boundMap(drawing({ 'support_agent-abc123': null, api: `host:${API_HOST}` }))
    expect(route(own(), map)).toEqual({ to: 'off', key: RUNTIME_ARN.toLowerCase(), concept: null })
  })

  it('10: a log line or a metric: a shape only, never a hop', () => {
    const map = boundMap(drawing({ user: 'client', agent: RUNTIME_ARN, api: `host:${API_HOST}` }, [['user', 'agent']]))
    const log: Seen = { ...call(API_HOST), source: 'log', at: ['logs:/aws/bedrock-agentcore/runtimes/support_agent-abc123-default'], parent: '' }
    expect(route(log, map)).toEqual({ to: 'shape', shape: id('agent'), how: 'bound' })
    expect(route({ ...log, source: 'metric' }, map)).toEqual({ to: 'shape', shape: id('agent'), how: 'bound' })
  })

  it('keeps every bound shape\'s id as the engine has it, and its text', () => {
    const map = boundMap(drawing({ agent: { stands: RUNTIME_ARN, label: 'Agent runtime' }, plain: null }))
    expect([...map.stations]).toEqual([[id('agent'), id('agent')]])
    expect(map.labels.get(id('agent'))).toBe('Agent runtime')
  })
})
