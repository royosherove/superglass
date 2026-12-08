import { describe, expect, it } from 'vitest'
import { sureMatches } from './sure'
import type { Thing } from './sure'
import { drawing, GATEWAY_ARN, id, RUNTIME_ARN } from './testkit'

const runtime: Thing = { keys: [RUNTIME_ARN.toLowerCase(), 'id:support_agent-abc123'], type: 'AWS::BedrockAgentCore::Runtime', name: 'support_agent' }
const gateway: Thing = { keys: [GATEWAY_ARN.toLowerCase()], type: '', name: 'tools-gw' }
const shapeOf = (thing: Thing, doc: ReturnType<typeof drawing>) => sureMatches([thing], doc)[0]

describe('what may be bound with no guess', () => {
  it('first: a shape already bound to it', () => {
    const doc = drawing({ agent: RUNTIME_ARN, spare: { concept: 'aws-bedrock-agentcore-runtime' } })
    expect(shapeOf(runtime, doc)).toMatchObject({ shape: id('agent'), how: 'bound' })
  })

  it('then: the ONE unbound shape of the concept its kind names, by its type or by its ARN', () => {
    const doc = drawing({ agent: { concept: 'aws-bedrock-agentcore-runtime' }, tools: { concept: 'aws-bedrock-agentcore-gateway' }, bound: { concept: 'aws-bedrock-agentcore-runtime', stands: 'service:other' } })
    expect(shapeOf(runtime, doc)).toMatchObject({ shape: id('agent'), how: 'concept' })
    expect(shapeOf(gateway, doc)).toMatchObject({ shape: id('tools'), how: 'concept' })
  })

  it('then: the one unbound shape whose text is its name', () => {
    expect(shapeOf(runtime, drawing({ a: { label: 'Support_Agent' }, b: null }))).toMatchObject({ shape: id('a'), how: 'name' })
  })

  it('two candidates: none, with why', () => {
    const twoOfKind = drawing({ a: { concept: 'aws-bedrock-agentcore-runtime' }, b: { concept: 'aws-bedrock-agentcore-runtime' } })
    expect(shapeOf(runtime, twoOfKind)).toEqual({ thing: runtime, shape: null, how: 'none', why: '2 shapes are of its kind' })
    expect(shapeOf(runtime, drawing({ a: { label: 'support_agent' }, b: { label: 'support_agent' } }))).toMatchObject({ shape: null, why: '2 shapes have its name' })
    expect(shapeOf(runtime, drawing({ a: RUNTIME_ARN, b: RUNTIME_ARN }))).toMatchObject({ shape: null, why: '2 shapes stand for it' })
    expect(shapeOf(runtime, drawing({ a: null }))).toEqual({ thing: runtime, shape: null, how: 'none' })
  })

  it('one shape that two things fit goes to neither', () => {
    const second: Thing = { ...runtime, keys: ['id:another_agent-zz'], name: 'another_agent' }
    const matches = sureMatches([runtime, second], drawing({ agent: { concept: 'aws-bedrock-agentcore-runtime' } }))
    expect(matches.map(({ shape, why }) => [shape, why])).toEqual([[null, '2 things fit this shape'], [null, '2 things fit this shape']])
  })
})
