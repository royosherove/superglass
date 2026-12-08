import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { applyOps } from './ops'

/**
 * What an explanation costs the operations' door, where its work could grow with what it is handed: the server
 * has one thread, and a batch may write 2,000 explanations of 4,000 characters. No time is judged here: what is
 * counted is how often the door asks the model for an address, and how often it compares two explanations.
 */

// The model's own rule of an address and its comparison of two explanations, wrapped: each answers what the
// model answers, and a case sees how often the door asked.
const asked = vi.hoisted(() => ({ addresses: 0, comparisons: 0 }))
vi.mock('../model/explanationRead', async (original) => {
  const real = await original<typeof import('../model/explanationRead')>()
  return {
    ...real,
    linkOf: (value: unknown) => {
      asked.addresses += 1
      return real.linkOf(value)
    },
  }
})
vi.mock('../model/explanation', async (original) => {
  const real = await original<typeof import('../model/explanation')>()
  return {
    ...real,
    sameWords: (...args: Parameters<typeof real.sameWords>) => {
      asked.comparisons += 1
      return real.sameWords(...args)
    },
  }
})

const SHAPES = 40
const drawing = () => applyOps(createDocument('Cost'), Array.from({ length: SHAPES }, (_, i) => ({ op: 'addShape', concept: 'step', label: `Step ${i}` }))).doc

beforeEach(() => {
  asked.addresses = 0
  asked.comparisons = 0
})

describe('what an explanation costs the door', () => {
  it.each([
    ['plain words', `[1] (${'word '.repeat(798)}`],
    ['words with a colon in the first of them', `[1] (see: ${'word '.repeat(796)}`],
    ['the name of a scheme that no link may have', `[1] (ftp://${'a'.repeat(3980)}`],
  ])('asks no address of a round bracket behind a "]" that begins with no typed scheme, however long it is: %s', (_name, written) => {
    applyOps(drawing(), [{ op: 'updateShape', shape: 'Step 0', explanation: written }])
    expect(asked.addresses).toBe(0)
  })

  it('asks where a typed scheme begins it, from the first letter behind the scheme on', () => {
    expect(() => applyOps(drawing(), [{ op: 'updateShape', shape: 'Step 0', explanation: '[1] (https://example.com/list)' }])).toThrow('would read as a link')
    expect(asked.addresses).toBe(1)
  })

  it('compares the words once for each explanation that is shown, however many shapes show it', () => {
    const shared = applyOps(drawing(), [{ op: 'updateShape', shapes: 'all', explanation: 'Part of the line.' }, { op: 'updateShape', shape: 'Step 7', explanation: 'The gate.' }]).doc
    asked.comparisons = 0
    const { warnings } = applyOps(shared, [{ op: 'updateShape', shapes: 'all', explanation: 'Part of the line.' }])
    expect(asked.comparisons).toBe(2)
    expect(warnings).toEqual(['ops[0] (updateShape): "explanation": replaced the explanation of 1 shape: it no longer shows the words it showed before.'])
  })
})
