import { describe, expect, it, vi } from 'vitest'
import { systemPrompt } from '../server/agent/context'
import { catalogue } from '../src/api'
import { createFromOps } from '../src/api/ops'
import { INSTRUCTIONS } from './server'

// What an agent is told of AWS by a copy of the app that does not hold the pack of AWS. What it is told with the
// pack is held by ./aws.test.ts.
vi.mock('../src/packs/shipped', async (original) => (await import('../src/packs/testing/withoutAws')).withoutAws(await original()))

const TOLD = [
  ['the chat', () => systemPrompt()],
  ['an agent by MCP', () => INSTRUCTIONS],
] as const

/** The concepts that the text names to draw in place of a service of AWS. */
const INSTEAD = ['function', 'storage', 'queue', 'database', 'bedrock']

describe('what an agent is told of AWS by a copy without the pack of AWS', () => {
  it.each(TOLD)('%s is told that the pack is not here, and of no group of AWS to ask for', (_who, text) => {
    expect(text()).toContain("the pack of AWS's services is not in this copy of the app")
    expect(text()).not.toMatch(/group "AWS"|AWS's own icon/)
    for (const concept of INSTEAD) expect(text()).toContain(concept)
  })

  it('the concepts that are named in their place are in the catalogue, and the two ids that are named are refused', () => {
    const ids = catalogue().concepts.map((concept) => concept.id)
    expect(INSTEAD.filter((concept) => !ids.includes(concept))).toEqual([])
    for (const concept of ['aws-lambda', 'AWS::S3::Bucket']) expect(() => createFromOps('Shop', [{ op: 'addShape', concept, label: 'Loom' }])).toThrow(/is not in the catalogue/)
  })
})
