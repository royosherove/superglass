import { describe, expect, it } from 'vitest'
import { serializeDocument } from '../model/validate'
import type { ArchDocument } from '../model/types'
import { at, clone, expectSound, full, problems } from './testing/documents'

/** How high on its shape an end of a connector meets it (`EdgeEnd.rise`): read, held to its bounds and written again. */

type Where = 'main' | 'inside'
type Key = 'source' | 'target'
const PLACES: Array<[key: Key, where: Where]> = [
  ['source', 'main'],
  ['target', 'main'],
  ['source', 'inside'],
  ['target', 'inside'],
]
const SIDES = ['auto', 'n', 'e', 's', 'w', 'up', 'down']
/** The smallest number over 0 that a file can say. */
const SMALLEST = Number.MIN_VALUE
const NOT_WRITTEN = Symbol('not written')

/** The connector of the complete fixture, in the main diagram or in its diagram inside a shape. */
function connector(root: unknown, where: Where) {
  return where === 'main' ? at(root, 'edges', 'e_ab') : at(root, 'diagrams', 'g_inside', 'edges', 'e_ab')
}

/** The complete fixture with that rise on one end of its connector: what became of that end, and what was said. */
function withRise(rise: unknown, key: Key = 'source', where: Where = 'main') {
  const input = full()
  const written = connector(input, where)[key] as Record<string, unknown>
  if (rise === NOT_WRITTEN) delete written.rise
  else written.rise = rise
  const result = expectSound(input)
  return { end: connector(result.doc, where)[key] as Record<string, unknown>, warnings: result.warnings, doc: result.doc }
}

/** The complete fixture with one end of its connector replaced. */
function withEnd(end: unknown) {
  const input = full()
  at(input, 'edges', 'e_ab').source = end
  const result = expectSound(input)
  return { end: result.doc.edges.e_ab?.source, warnings: result.warnings }
}

describe('parseDocument reads how high on its shape a connector end meets it (rise)', () => {
  it.each(PLACES)('keeps a rise over 0 up to 1 as written, and writes it again as kept (%s, %s diagram)', (key, where) => {
    for (const rise of [0.5, 1, 0.3333, SMALLEST]) {
      const { end, warnings, doc } = withRise(rise, key, where)
      expect(end.rise, String(rise)).toBe(rise)
      expect(warnings).toEqual([])
      expect((connector(JSON.parse(serializeDocument(doc)), where)[key] as Record<string, unknown>).rise).toBe(rise)
    }
  })

  it.each(PLACES)('keeps no rise where none is written, and writes no key (%s, %s diagram)', (key, where) => {
    const { end, warnings, doc } = withRise(NOT_WRITTEN, key, where)
    expect(end).not.toHaveProperty('rise')
    expect(warnings).toEqual([])
    expect(connector(JSON.parse(serializeDocument(doc)), where)[key]).not.toHaveProperty('rise')
  })

  it.each(PLACES)('reads a rise of 0 as no rise, without a word (%s, %s diagram)', (key, where) => {
    for (const zero of [0, -0]) {
      const { end, warnings } = withRise(zero, key, where)
      expect(end).not.toHaveProperty('rise')
      expect(warnings).toEqual([])
    }
  })

  const held: Array<[rise: unknown, expected: number, note: string]> = [
    [3, 1, 'was 3, limited to 1'],
    [1.0001, 1, 'was 1.0001, limited to 1'],
    [1e300, 1, 'was 1e+300, limited to 1'],
    ['0.5', 0.5, 'was the text "0.5", read as a number'],
    ['7', 1, 'was the text "7", limited to 1'],
  ]
  it.each(held)('holds a rise of %j to its bounds: %j', (rise, expected, note) => {
    for (const [key, where] of PLACES) {
      const { end, warnings } = withRise(rise, key, where)
      expect(end.rise).toBe(expected)
      expect(warnings).toEqual([expect.stringContaining(`"${key}.rise" ${note}.`)])
    }
    expect(withRise(rise).warnings).toEqual([`Connector "e_ab": "source.rise" ${note}.`])
  })

  it.each([[-1, 'was -1, raised to 0'], ['-0.5', 'was the text "-0.5", raised to 0']])('raises a rise of %j to 0, which is no rise, and says so once', (rise, note) => {
    for (const [key, where] of PLACES) {
      const { end, warnings } = withRise(rise, key, where)
      expect(end).not.toHaveProperty('rise')
      expect(warnings).toEqual([expect.stringContaining(`"${key}.rise" ${note}.`)])
    }
  })

  const unusable: Array<[rise: unknown, note: string]> = [
    ['middle', 'was "middle", not a usable number'],
    ['', 'was "", not a number'],
    [Number.NaN, 'was NaN, not a usable number'],
    [Number.POSITIVE_INFINITY, 'was Infinity, not a usable number'],
    [true, 'was true, not a number'],
    [[0.5], 'was a list, not a number'],
    [{ share: 0.5 }, 'was an object, not a number'],
  ]
  it.each(unusable)('leaves a rise of %j out and says so', (rise, note) => {
    for (const [key, where] of PLACES) {
      const { end, warnings } = withRise(rise, key, where)
      expect(end).not.toHaveProperty('rise')
      expect(warnings).toEqual([expect.stringContaining(`"${key}.rise" ${note}; ignored.`)])
    }
  })

  it('reads a rise of null as none, without a word', () => {
    const { end, warnings } = withRise(null)
    expect(end).not.toHaveProperty('rise')
    expect(warnings).toEqual([])
  })

  it('keeps a rise beside each of the seven sides', () => {
    for (const side of SIDES) {
      expect(withEnd({ nodeId: 'n_a', side, rise: 0.5 })).toEqual({ end: { nodeId: 'n_a', side, rise: 0.5 }, warnings: [] })
    }
  })

  it('gives an end written as a bare shape id no rise', () => {
    expect(withEnd('n_a').end).toEqual({ nodeId: 'n_a', side: 'auto' })
  })

  it('takes no rise through a prototype', () => {
    const inherited = Object.assign(Object.create({ rise: 0.75 }), { nodeId: 'n_a', side: 'n' })
    expect(withEnd(inherited).end).toEqual({ nodeId: 'n_a', side: 'n' })
  })

  it('writes the rise right after the offset, whatever the order in memory', () => {
    const { doc } = withRise(0.5)
    const end = doc.edges.e_ab.source
    doc.edges.e_ab.source = { rise: end.rise, insideAt: end.insideAt, inside: end.inside, offset: end.offset, side: end.side, nodeId: end.nodeId }
    const written = JSON.parse(serializeDocument(doc)) as ArchDocument
    expect(Object.keys(written.edges.e_ab.source)).toEqual(['nodeId', 'side', 'offset', 'rise', 'inside', 'insideAt'])
    expect(Object.keys(at(written, 'diagrams', 'g_inside', 'edges', 'e_ab', 'target'))).toEqual(['nodeId', 'side', 'offset', 'rise', 'inside', 'insideAt'])
  })

  it('judges a kept rise sound only as a number over 0 up to 1', () => {
    const kept = withRise(0.5).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of [0, -0.5, 1.5, 'high', null]) {
      for (const [key, where] of PLACES) {
        const broken = clone(kept)
        ;(connector(broken, where)[key] as Record<string, unknown>).rise = wrong
        expect(problems(broken), `${String(wrong)} ${key} ${where}`).toEqual([expect.stringContaining('rise')])
      }
    }
  })
})
