import { describe, expect, it, vi } from 'vitest'
import type { ConnectorFilter, ShapeFilter } from '../model/shapeFilter'
import { findConcept } from './conceptNamed'
import { Fields } from './fields'
import { readConnectorFilter, readShapeFilter } from './filterRead'

/**
 * What a list of a filter may hold. "Any of these" is a handful of names: a list is bound in its count, and each
 * of its texts in its length, before anything is asked of them, so that no filter makes its reader work for long.
 */

// What the reader asks about a concept is counted: the API's own `findConcept`, wrapped and otherwise as it is.
vi.mock('./conceptNamed', async (original) => {
  const actual = await original<typeof import('./conceptNamed')>()
  return { ...actual, findConcept: vi.fn(actual.findConcept) }
})

const fail = (message: string): never => {
  throw new Error(message)
}
const shapes = (written: Record<string, unknown>): ShapeFilter => readShapeFilter(new Fields(written, fail, 'shapes.'), fail, 'shapes.')
const connectors = (written: Record<string, unknown>): ConnectorFilter => readConnectorFilter(new Fields(written, fail, 'connectors.'), fail, 'connectors.')

describe('a list of a filter', () => {
  it('holds 200 texts at the most', () => {
    const layers = Array.from({ length: 200 }, (_, i) => `Layer ${i}`)
    expect(shapes({ layer: layers }).layer).toEqual(layers)
    expect(() => shapes({ layer: [...layers, 'One more'] })).toThrow('"shapes.layer" holds 201 texts; a filter takes 200 at most.')
    expect(() => connectors({ dash: Array.from({ length: 201 }, () => 'solid') })).toThrow('"connectors.dash" holds 201 texts; a filter takes 200 at most.')
  })

  it('takes a text of 200 letters at the most where the catalogue or a diagram names it', () => {
    const name = 'n'.repeat(200)
    expect(shapes({ layer: name }).layer).toEqual([name])
    expect(() => shapes({ layer: `${name}n` })).toThrow('"shapes.layer" is too long (201 characters; the limit is 200).')
    expect(() => shapes({ kind: ['cylinder', `${name}n`] })).toThrow('"shapes.kind[1]" is too long (201 characters; the limit is 200).')
  })

  it('takes a shape by a label as long as a label may be', () => {
    const label = 'l'.repeat(10_000)
    expect(shapes({ among: [label] }).among).toEqual([label])
    expect(() => shapes({ among: ['a', `${label}l`] })).toThrow('"shapes.among[1]" is too long (10001 characters; the limit is 10000).')
  })

  it('refuses a concept too long to be one, and a list too long, before anything is asked of them', () => {
    vi.mocked(findConcept).mockClear()
    expect(() => shapes({ concept: 'aws s3 bucket '.repeat(7_500) })).toThrow('"shapes.concept" is too long (105000 characters; the limit is 200).')
    expect(() => shapes({ concept: Array.from({ length: 10_000 }, () => 'queue') })).toThrow('"shapes.concept" holds 10000 texts; a filter takes 200 at most.')
    expect(vi.mocked(findConcept)).not.toHaveBeenCalled()
    expect(shapes({ concept: ['queue', 'Queue'] }).concept).toEqual(['queue'])
    expect(vi.mocked(findConcept)).toHaveBeenCalledTimes(2)
  })
})
