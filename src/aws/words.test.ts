import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadSample } from '../samples'
import { ATTRIBUTES } from './fields'
import { NAMED } from './binding'
import { saysOf } from './said'
import { RUNTIME_ARN } from './testkit'
import { CLIENTS_CALL, CLIENT_NOT_TRACED, clash, clashMeans, factsFull, MADE_UP, NOT_TRACED, notAForm, partOf, ROW, WHY_LENGTH } from './words'

const written = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const page = (path: string): string => written(path).replace(/\s+/g, ' ')

describe('the sentences of the binding and the rule', () => {
  it('ride on a span in 120 characters at the most', () => {
    for (const sentence of [clash(24), CLIENT_NOT_TRACED, partOf('n'.repeat(400))]) expect(sentence.length).toBeLessThanOrEqual(WHY_LENGTH)
  })

  it('stand in docs/live-aws.md to the letter: one place for each sentence', () => {
    const doc = page('docs/live-aws.md')
    for (const sentence of [...Object.values(NOT_TRACED), CLIENTS_CALL, clash(2), factsFull(24), MADE_UP, partOf('Tools gateway')]) expect(doc, sentence).toContain(sentence)
  })

  it('say the row and the sign in docs/live-aws.md as the app says them', () => {
    const doc = page('docs/live-aws.md')
    for (const sentence of [notAForm(NAMED), ROW.keys, ROW.several, clashMeans(2), saysOf(RUNTIME_ARN), saysOf('stack:superglass-demo-agent/AgentRuntime')]) expect(doc, String(sentence)).toContain(sentence)
  })

  it('name every attribute that is read in docs/live-aws.md, and those that are not confirmed under "What is not confirmed"', () => {
    const doc = page('docs/live-aws.md')
    for (const [name] of Object.values(ATTRIBUTES)) expect(doc, name).toContain(`\`${name}\``)
    const notConfirmed = doc.slice(doc.indexOf('### What is not confirmed'))
    for (const [name, marked] of Object.values(ATTRIBUTES)) if (marked === 'NOT CONFIRMED') expect(notConfirmed, name).toContain(`\`${name}\``)
  })

  it('say in the recorded request\'s own note that it is made up', () => {
    expect(page('docs/live-aws/recorded-request.md')).toContain(MADE_UP)
  })

  it('name the example as the examples\' list names it', () => {
    expect(page('docs/live-aws.md')).toContain(`**${loadSample('agentcore-on-aws')!.name}**`)
  })
})

describe('the recorded request\'s own note', () => {
  it('marks each statement that the file takes from AWS as DOCUMENTED, with where, or as NOT CONFIRMED', () => {
    const rows = written('docs/live-aws/recorded-request.md').split('\n').filter((line) => line.startsWith('| ')).slice(1, -1)
    expect(rows).toHaveLength(19)
    for (const row of rows) expect(row.slice(row.lastIndexOf(' | '))).toMatch(/DOCUMENTED `[^`]+:\d[^`]*`|NOT CONFIRMED/)
  })
})
