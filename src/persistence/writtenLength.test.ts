import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument, writtenCounts, writtenTooLong } from '../model/validate'
import { laidOutCounts } from '../model/writtenLength'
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
