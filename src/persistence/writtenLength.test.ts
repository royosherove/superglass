import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument, writtenCounts, writtenTooLong } from '../model/validate'
import { laidOutByLetters, laidOutCounts } from '../model/writtenLength'
import { loadSample, SAMPLES } from '../samples'

/** The two counts of how long a drawing is written, held against the text that the writer writes. */

/** A drawing with one shape of each name. */
function named(names: readonly string[]): ArchDocument {
  const doc = createDocument('Letters')
  names.forEach((label, at) => {
    const node = createNode({ id: `n${at}`, layerId: doc.layers[0].id, x: at * 200, z: 0, label })
    doc.nodes[node.id] = node
  })
  return doc
}

/** Each kind of letter that a file writes in its own way, made from its number, eight in a row. */
const LETTERS: Array<[kind: string, name: string]> = [
  ['a control character', String.fromCharCode(1).repeat(8)],
  ['the first half of a pair alone', String.fromCharCode(0xd83d).repeat(8)],
  ['the second half of a pair alone', String.fromCharCode(0xde00).repeat(8)],
  ['a quote', String.fromCharCode(34).repeat(8)],
  ['a backslash', String.fromCharCode(92).repeat(8)],
  ['a line feed', String.fromCharCode(10).repeat(8)],
  ['a tab', String.fromCharCode(9).repeat(8)],
  ['a letter beyond ASCII', String.fromCharCode(0xe9, 0x65e5, 0x2028).repeat(3)],
  ['a whole pair', String.fromCodePoint(0x1f600).repeat(4)],
  ['no letter', ''],
]

describe('the two counts of how long a drawing is written', () => {
  it.each(SAMPLES.map(({ id }) => id))('are not past the length of the file of the example %s, on either side, and the example fits', (id) => {
    const doc = loadSample(id) as ArchDocument
    const { least, most } = writtenCounts(doc)
    const { length } = serializeDocument(doc)
    expect(least).toBeLessThanOrEqual(length)
    expect(most).toBeGreaterThanOrEqual(length)
    expect(writtenTooLong(doc)).toBeUndefined()
  })

  it.each(LETTERS)('are not past the length of the file of a drawing whose names hold %s', (_kind, name) => {
    const doc = named([name, `${name}plain`, name + name])
    const { least, most } = writtenCounts(doc)
    const { length } = serializeDocument(doc)
    expect(least).toBeLessThanOrEqual(length)
    expect(most).toBeGreaterThanOrEqual(length)
  })

  it('reach the length of a file that holds every kind of letter at once', () => {
    const doc = named(LETTERS.map(([, name]) => name))
    const { least, most } = writtenCounts(doc)
    const { length } = serializeDocument(doc)
    expect(least).toBeLessThanOrEqual(length)
    expect(most).toBeGreaterThanOrEqual(length)
  })

  it('count a laid out value to the character where its texts are plain: the first is its length, the second five more a letter and twenty-two more for a number that is not whole', () => {
    const value = { a: [1, 2, 3, 4, 5, 6], b: { c: 'x', d: null, e: true, f: false, g: -12 }, h: [], i: {}, j: [[1000], { k: 0.5 }], left: undefined }
    const text = [
      '{',
      '  "a": [',
      '    1,',
      '    2,',
      '    3,',
      '    4,',
      '    5,',
      '    6',
      '  ],',
      '  "b": { "c": "x", "d": null, "e": true, "f": false, "g": -12 },',
      '  "h": [],',
      '  "i": {},',
      '  "j": [',
      '    [1000],',
      '    { "k": 0.5 }',
      '  ]',
      '}',
    ].join('\n')
    const letters = 'abcxdefghijk'.length
    expect(laidOutCounts(value, 5)).toEqual({ least: text.length, most: text.length + 5 * letters + 22 })
  })

  it('count a text of control characters to the character at the second count', () => {
    const name = String.fromCharCode(1).repeat(100)
    expect(laidOutCounts([name], 5)).toEqual({ least: 104, most: JSON.stringify([name]).length })
  })
})

describe('the walk that counts how long a value is written', () => {
  const HELD = { a: 1, b: 'two', c: undefined, d: [3, 4], e: { f: 0.5 } }
  const HELD_WRITTEN = ['{', '  "a": 1,', '  "b": "two",', '  "d": [3, 4],', '  "e": { "f": 0.5 }', '}'].join('\n')
  const HELD_COUNTS = { least: HELD_WRITTEN.length, most: HELD_WRITTEN.length + 5 * 'abtwodef'.length + 22 }

  it('reads each entry of an object once', () => {
    const reads: Record<string, number> = {}
    const counting = {}
    for (const [key, entry] of Object.entries(HELD)) {
      reads[key] = 0
      const read = (): unknown => {
        reads[key] += 1
        return entry
      }
      Object.defineProperty(counting, key, { enumerable: true, get: read })
    }
    expect(laidOutCounts(counting, 5)).toEqual(HELD_COUNTS)
    expect(reads).toEqual({ a: 1, b: 1, c: 1, d: 1, e: 1 })
  })

  it('makes no list of the keys, the entries or the values of an object', () => {
    const lists = [vi.spyOn(Object, 'keys'), vi.spyOn(Object, 'entries'), vi.spyOn(Object, 'values')]
    const counts = laidOutCounts(HELD, 5)
    const asked = lists.map((list) => list.mock.calls.length)
    vi.restoreAllMocks()
    expect(counts).toEqual(HELD_COUNTS)
    expect(asked).toEqual([0, 0, 0])
  })

  it('counts an object without a prototype, own keys that every object inherits, an inherited key and an empty place of a list as they are written', () => {
    const bare = Object.assign(Object.create(null), { a: 1 })
    const named = Object.defineProperty({ constructor: 1, toString: 2 }, '__proto__', { value: 3, enumerable: true })
    const heir = Object.assign(Object.create({ inherited: 1 }), { own: 2 })
    const list = [1, 2, 3]
    delete list[1]
    const written = ['{', '  "bare": { "a": 1 },', '  "named": { "constructor": 1, "toString": 2, "__proto__": 3 },', '  "heir": { "own": 2 },', '  "list": [1, null, 3]', '}'].join('\n')
    const letters = ['bare', 'a', 'named', 'constructor', 'toString', '__proto__', 'heir', 'own', 'list'].join('')
    expect(laidOutCounts({ bare, named, heir, list }, 5)).toEqual({ least: written.length, most: written.length + 5 * letters.length })
  })
})

describe('the count by letters of how long a value is written', () => {
  /** A text between its two quotes, as the engine writes it. */
  const written = (text: string): number => JSON.stringify(text).length
  const FIRST_HALF = String.fromCharCode(0xd83d)
  const SECOND_HALF = String.fromCharCode(0xde00)

  it('is the length that each of the 65,536 units of a text is written with, alone', () => {
    const wrong: number[] = []
    for (let unit = 0; unit < 0x10000; unit++) {
      const text = String.fromCharCode(unit)
      if (laidOutByLetters(text, 5) !== written(text)) wrong.push(unit)
    }
    expect({ units: wrong.length, first: wrong.slice(0, 3) }).toEqual({ units: 0, first: [] })
  })

  it.each([
    ['a pair', FIRST_HALF + SECOND_HALF, 2],
    ['a pair the wrong way round', SECOND_HALF + FIRST_HALF, 12],
    ['two first halves', FIRST_HALF + FIRST_HALF, 12],
    ['two second halves', SECOND_HALF + SECOND_HALF, 12],
    ['a first half between plain letters', `a${FIRST_HALF}b`, 8],
    ['a second half between plain letters', `a${SECOND_HALF}b`, 8],
    ['two first halves before a second half', FIRST_HALF + FIRST_HALF + SECOND_HALF, 8],
    ['a first half before two second halves', FIRST_HALF + SECOND_HALF + SECOND_HALF, 8],
  ])('is the length that %s is written with', (_what, text, characters) => {
    expect(written(text)).toBe(characters + 2)
    expect(laidOutByLetters(text, 5)).toBe(characters + 2)
  })

  it('counts a key as a text, and a number that is not whole with the most characters that one is written with', () => {
    // By their numbers: k, a quote and a control character; v, a line feed and a backslash.
    const key = String.fromCharCode(107, 34, 1)
    const text = String.fromCharCode(118, 10, 92)
    const laidOut = `{ ${JSON.stringify(key)}: ${JSON.stringify(text)}, "n": 0.5 }`
    expect(laidOutByLetters({ [key]: text, n: 0.5 }, 5)).toBe(laidOut.length + 22)
  })

  it('is within no bound for a value that the writer refuses to write, and the two counts take it as nothing', () => {
    const value = [BigInt(1)]
    expect(() => JSON.stringify(value)).toThrow(TypeError)
    expect(laidOutByLetters(value, 5)).toBe(Infinity)
    expect(laidOutCounts(value, 5)).toEqual({ least: '[null]'.length, most: '[null]'.length })
  })

  /** The count by letters of the file of a drawing: of what its file reads back as, and of the line feed at its end. */
  function ofFile(doc: ArchDocument): { count: number; length: number; most: number } {
    const file = serializeDocument(doc)
    return { count: laidOutByLetters(JSON.parse(file), 5) + 1, length: file.length, most: writtenCounts(doc).most }
  }

  it.each(SAMPLES.map(({ id }) => id))('is not under the length of the file of the example %s and not over the second count', (id) => {
    const { count, length, most } = ofFile(loadSample(id) as ArchDocument)
    expect(count).toBeGreaterThanOrEqual(length)
    expect(count).toBeLessThanOrEqual(most)
  })

  it.each(LETTERS)('is not under the length of the file of a drawing whose names hold %s and not over the second count', (_kind, name) => {
    const { count, length, most } = ofFile(named([name, `${name}plain`, name + name]))
    expect(count).toBeGreaterThanOrEqual(length)
    expect(count).toBeLessThanOrEqual(most)
  })
})
