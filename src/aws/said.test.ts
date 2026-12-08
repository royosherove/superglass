import { describe, expect, it } from 'vitest'
import { NAMED } from './binding'
import { saysOf, standsForKept, standsForLines, standsForShown } from './said'
import { drawing, GATEWAY_ARN, id, RUNTIME_ARN } from './testkit'
import { clashMeans, notAForm, tooLong } from './words'

const ACCOUNT = '111122223333'

describe('what the app says of a shape\'s fact "Stands for"', () => {
  it('says each form in words, with the capitals it was written with', () => {
    expect(saysOf(RUNTIME_ARN)).toBe('AgentCore Runtime support_agent-AbC123, account …3333, eu-west-1')
    expect(saysOf('arn:aws:lambda:eu-west-1:111122223333:function:orders-*')).toBe('Every Lambda whose name begins with orders-, account …3333, eu-west-1')
    expect(saysOf('arn:aws:s3:::my-bucket')).toBe('S3 my-bucket')
    expect(saysOf('arn:aws:kms:us-east-1:111122223333:key/abc')).toBe('kms abc, account …3333, us-east-1')
    expect(saysOf('stack:superglass-demo-agent/AgentRuntime')).toBe('AgentRuntime of the stack superglass-demo-agent')
    expect(saysOf('tag:arch3d:shape=agent')).toBe('Whatever is tagged arch3d:shape = agent')
    expect(saysOf('service:support-agent')).toBe('The program that calls itself support-agent')
    expect(saysOf('host:orders.internal.example')).toBe('Whatever answers at orders.internal.example')
    expect(saysOf('logs:/aws/lambda/orders')).toBe('The log group /aws/lambda/orders')
    expect(saysOf('tool:orders')).toBe("A gateway's tools whose names begin with orders")
    expect(saysOf(' Client ')).toBe('Whoever calls the shape this one is joined to')
    expect(saysOf('orders')).toBeNull()
  })

  it('never shows an account but for its last four digits', () => {
    const fact = `${RUNTIME_ARN}, tool:orders, ${GATEWAY_ARN}`
    expect(standsForShown(fact)).toBe('arn:aws:bedrock-agentcore:eu-west-1:…3333:runtime/support_agent-AbC123, tool:orders, arn:aws:bedrock-agentcore:eu-west-1:…3333:gateway/tools-gw-x1')
    expect(standsForShown(fact)).not.toContain(ACCOUNT)
    expect(saysOf(RUNTIME_ARN)).not.toContain(ACCOUNT)
    expect(standsForShown('')).toBe('')
  })

  it('keeps a pasted ARN as pasted, and the account of one that was left as it was shown', () => {
    expect(standsForKept(`  ${RUNTIME_ARN} `, '')).toEqual({ fact: RUNTIME_ARN })
    expect(standsForKept(standsForShown(RUNTIME_ARN), RUNTIME_ARN)).toEqual({ fact: RUNTIME_ARN })
    expect(standsForKept(`${standsForShown(RUNTIME_ARN)},  tool:orders`, RUNTIME_ARN)).toEqual({ fact: `${RUNTIME_ARN}, tool:orders` })
    expect(standsForKept('', RUNTIME_ARN)).toEqual({ fact: '' })
  })

  it('refuses what is none of the forms in one sentence, and an account it was never given', () => {
    const refused = { refused: 'This is not an ARN or one of: stack:, tag:, service:, host:, logs:, tool:, client' }
    expect(notAForm(NAMED)).toBe(refused.refused)
    expect(standsForKept('the orders API', '')).toEqual(refused)
    expect(standsForKept('tool:orders, something', '')).toEqual(refused)
    expect(standsForKept('stack:no-logical-id', '')).toEqual(refused)
    expect(standsForKept(standsForShown(RUNTIME_ARN), '')).toEqual(refused)
    expect(standsForKept(`host:${'a'.repeat(200)}`, '')).toEqual({ refused: tooLong(200) })
  })

  it('keeps a kept ARN that is corrected in place, with the account the fact holds', () => {
    const shown = standsForShown(RUNTIME_ARN)
    expect(standsForKept(`${shown}*`, RUNTIME_ARN)).toEqual({ fact: `${RUNTIME_ARN}*` })
    expect(standsForKept(shown.replace('runtime/', 'runtime/x'), `tool:orders, ${RUNTIME_ARN}`)).toEqual({ fact: RUNTIME_ARN.replace('runtime/', 'runtime/x') })
    expect('refused' in standsForKept(shown.replace('3333', '4444'), RUNTIME_ARN)).toBe(true)
    expect('refused' in standsForKept(shown.replace('eu-west-1', 'us-east-1'), RUNTIME_ARN)).toBe(true)
  })

  it('keeps a binding that is said twice once', () => {
    expect(standsForKept('tool:refunds, tool:refunds', '')).toEqual({ fact: 'tool:refunds' })
    expect(standsForKept('tool:refunds, client, TOOL:Refunds', '')).toEqual({ fact: 'tool:refunds, client' })
  })

  it('says on BOTH of two shapes with one binding that neither gets anything, and on a shape alone only what it stands for', () => {
    const doc = drawing({ a: RUNTIME_ARN, b: RUNTIME_ARN.toUpperCase().replace('ARN:AWS', 'arn:aws'), c: 'tool:orders, client', d: null })
    for (const shape of ['a', 'b']) expect(standsForLines(doc, id(shape)).map((line) => [line.text, line.warns])).toEqual([[saysOf(doc.nodes[id(shape)].factory!.facts!['Stands for']), false], [clashMeans(2), true]])
    expect(clashMeans(2)).toContain('2 shapes stand for it')
    expect(standsForLines(doc, id('c')).map((line) => line.text)).toEqual(["A gateway's tools whose names begin with orders", 'Whoever calls the shape this one is joined to'])
    expect(standsForLines(doc, id('d'))).toEqual([])
  })
})
