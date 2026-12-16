import { describe, expect, it } from 'vitest'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, expectSound, full, handwritten, problems } from './testing/documents'

const SHAPE = 'n_a'
const made = (...codes: number[]): string => String.fromCodePoint(...codes)

/** The fixture with the state of one shape written as `value`; left out for undefined. */
function withState(value: unknown): ReturnType<typeof full> {
  const doc = full()
  if (value === undefined) delete at(doc, 'nodes', SHAPE).state
  else at(doc, 'nodes', SHAPE).state = value
  return doc
}
const read = (value: unknown) => {
  const { doc, warnings } = expectSound(withState(value))
  return { state: doc.nodes[SHAPE].state, said: warnings.filter((warning) => warning.includes('state"')) }
}
const written = (value: unknown) => at(JSON.parse(serializeDocument(parseDocument(withState(value)).doc)), 'nodes', SHAPE)

describe('the state of a shape, in a file', () => {
  it('a short word is kept as it is written, and written again after "locked"', () => {
    expect(read('planned')).toEqual({ state: 'planned', said: [] })
    expect(read('In review')).toEqual({ state: 'In review', said: [] })
    const keys = Object.keys(written('planned'))
    expect(written('planned').state).toBe('planned')
    expect(keys.indexOf('state')).toBe(keys.indexOf('locked') + 1)
  })

  it('a word that is not one of the ready ones is kept like any other', () => {
    for (const word of ['blocked', 'v2', '__proto__', 'constructor', 'x'.repeat(STATE_MAX_LENGTH)]) expect(read(word)).toEqual({ state: word, said: [] })
  })

  it('nothing written stays nothing: the shape keeps no state, nothing is said, and the file gets no key', () => {
    for (const none of [undefined, null]) {
      expect(read(none)).toEqual({ state: undefined, said: [] })
      expect('state' in parseDocument(withState(none)).doc.nodes[SHAPE]).toBe(false)
      expect('state' in written(none)).toBe(false)
    }
  })

  it('a longer text is shortened to 24 characters, and said', () => {
    const { state, said } = read('x'.repeat(40))
    expect(state).toBe('x'.repeat(24))
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('was too long, shortened to 24 characters')
    expect(read('y'.repeat(1_000_000)).state).toBe('y'.repeat(24))
  })

  it.each([
    [3, '3', 'was 3, read as text'],
    [true, 'true', 'was true, read as text'],
  ])('%s is read as its text, and said', (value, kept, note) => {
    const { state, said } = read(value)
    expect(state).toBe(kept)
    expect(said).toHaveLength(1)
    expect(said[0]).toContain(note)
  })

  it.each([
    ['a list', ['planned'], 'not text'],
    ['an object', { word: 'planned' }, 'not text'],
    ['an empty text', '', 'was empty'],
    ['a text of blanks', '   ', 'was empty'],
  ])('%s is left out, and said', (_what, value, note) => {
    const { state, said } = read(value)
    expect(state).toBeUndefined()
    expect(said).toHaveLength(1)
    expect(said[0]).toContain(note)
    expect('state' in written(value)).toBe(false)
  })

  it('a line break or a tab becomes one space, a control character goes, and each is said', () => {
    const removed = 'contained control characters, which were removed'
    expect(read(`in${made(0x0d, 0x0a)}review`)).toEqual({ state: 'in review', said: [expect.stringContaining(removed)] })
    expect(read(`in${made(0x09)}review`)).toEqual({ state: 'in review', said: [expect.stringContaining(removed)] })
    expect(read(`${made(0x1b)}[31mbuilt${made(0x07)}`)).toEqual({ state: '[31mbuilt', said: [expect.stringContaining(removed)] })
  })

  it('spaces around the word are not kept', () => {
    expect(read('  planned ').state).toBe('planned')
    expect(written('  planned ').state).toBe('planned')
  })

  it('every shape of the fixture has a state, and a file that holds states is written to the same text again', () => {
    const states = [...Object.values(full().nodes as object), ...Object.values(full().diagrams as object).flatMap((diagram) => Object.values(diagram.nodes as object))].map((node) => node.state)
    expect(states).toHaveLength(7)
    expect(states.every((state) => typeof state === 'string')).toBe(true)
    expect(new Set(states).size).toBeGreaterThan(1)
    const first = serializeDocument(expectSound(full()).doc)
    expect(serializeDocument(parseDocument(JSON.parse(first)).doc)).toBe(first)
  })

  it('a drawing with no state is written with no such key', () => {
    expect(serializeDocument(expectSound(handwritten()).doc)).not.toContain('"state"')
  })

  it('the check of a kept document refuses a state that a drawing does not keep', () => {
    const kept = parseDocument(withState('planned')).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of ['', ' planned', 'x'.repeat(STATE_MAX_LENGTH + 1), `in${made(0x0a)}review`, 3, null]) {
      const shape = { ...kept.nodes[SHAPE], state: wrong } as unknown as (typeof kept.nodes)[string]
      expect(problems({ ...kept, nodes: { ...kept.nodes, [SHAPE]: shape } }).join(' ')).toContain('state')
    }
  })
})
