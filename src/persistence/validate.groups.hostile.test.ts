import { describe, expect, it } from 'vitest'
import { groupsOf } from '../model/group'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { expectSound, full, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files that say things under `groupId`, the word of a group on a shape. Each is JSON TEXT, and every mark that
 * is not seen is made from its number. Whatever a file says, the reader answers with a sound drawing: a word
 * that is no id is dropped and its shape stays; a word that makes no group (the shapes of one layer of one
 * diagram that wear it, two or more) is taken off, with one sentence for the whole file that holds a count and
 * never a word of the file.
 */

const mark = (code: number) => String.fromCodePoint(code)
const text = JSON.stringify
const LAYERS = [
  { id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' },
  { id: 'l_2', name: 'Layer 2', visible: true, locked: false, color: '#5b8cff' },
]

/** A shape written in full, so that the reader says nothing of it: on a layer, with this under `groupId` (undefined: no such key). */
function shape(layerId: string, word?: unknown): Raw {
  const written: Raw = { layerId }
  if (word !== undefined) written.groupId = word
  return {
    ...written,
    kind: 'box',
    label: '',
    position: { x: 0, z: 0 },
    lift: 0,
    size: { width: 160, depth: 80, height: 24 },
    rotation: 0,
    style: { fill: '#22304a', stroke: 'auto', strokeWidth: 1, textColor: 'auto', fontSize: 14, bold: false, italic: false, opacity: 1 },
  }
}

type Written = Record<string, [layer: string, word?: unknown]>
const shapes = (written: Written): Raw => Object.fromEntries(Object.entries(written).map(([id, [layer, word]]) => [id, shape(layer, word)]))
/** The text of a file with two layers and these shapes; `more` is laid over the document. */
const file = (written: Written, more: Raw = {}): string => text(handwritten({ layers: LAYERS, nodes: shapes(written), ...more }))
/** A diagram inside a shape, with the same two layers and these shapes. */
const inner = (id: string, written: Written): Raw => ({ id, name: id, layers: LAYERS, groundLayerId: 'l_1', nodes: shapes(written), edges: {}, views: [] })
/** The word that each shape of a diagram wears; null for none. */
const words = (content: { nodes: Record<string, { groupId?: string }> }) => Object.fromEntries(Object.entries(content.nodes).map(([id, node]) => [id, node.groupId ?? null]))
const ungrouped = (warnings: readonly string[]) => warnings.filter((warning) => warning.startsWith('Ungrouped'))
const ONE = 'Ungrouped 1 shape: it was the only shape of its group on its layer.'
const some = (count: string) => `Ungrouped ${count} shapes: each was the only shape of its group on its layer.`

describe('the word of a group in a file', () => {
  it('two shapes of one layer that wear one word keep it through a reading, a writing and a second reading, and nothing is said', () => {
    const read = expectSound(file({ a: ['l_1', 'u1'], b: ['l_1', 'u1'], c: ['l_1'] }))
    expect(read.warnings).toEqual([])
    expect(words(read.doc)).toEqual({ a: 'u1', b: 'u1', c: null })
    const written = serializeDocument(read.doc)
    expect(serializeDocument(parseDocument(written).doc)).toBe(written)
  })

  it('the writer lays the word after the layer of its shape', () => {
    const { doc } = parseDocument(file({ a: ['l_1', 'u1'], b: ['l_1', 'u1'] }))
    expect(Object.keys(JSON.parse(serializeDocument(doc)).nodes.a).slice(0, 4)).toEqual(['id', 'layerId', 'groupId', 'kind'])
  })

  it('the fixture that leaves nothing out holds a group of two in its main diagram and a group of three in a diagram inside', () => {
    const { doc, warnings } = expectSound(full())
    expect(warnings).toEqual([])
    expect(groupsOf(doc)).toEqual([['n_a', 'n_art']])
    expect(groupsOf(doc.diagrams!.g_inside)).toEqual([['n_a', 'n_c', 'n_art']])
    expect(groupsOf(doc.diagrams!.g_shared)).toEqual([])
  })
})

describe('a word that is no id', () => {
  const LONG = 'u'.repeat(300)
  const said = (was: string) => `Shape "a": "groupId" was ${was}, not an id; ignored.`
  const wrong: Array<[name: string, word: unknown, was: string]> = [
    ['a number', 7, '7'],
    ['an object', { id: 'u1' }, 'an object'],
    ['a list', ['u1'], 'a list'],
    ['the empty text', '', '""'],
    ['a text of 300 characters', LONG, `"${'u'.repeat(40)}…"`],
    ['the name "__proto__"', '__proto__', '"__proto__"'],
    ['the name "constructor"', 'constructor', '"constructor"'],
    ['the name "toString"', 'toString', '"toString"'],
    ['true', true, 'true'],
    ['a text with a space', 'u 1', '"u 1"'],
  ]
  for (const [name, word, was] of wrong) {
    it(`${name}: the word is dropped with one sentence, the shape stays, and its mate is ungrouped`, () => {
      const { doc, warnings } = expectSound(file({ a: ['l_1', word], b: ['l_1', 'u1'], c: ['l_1', 'u1'], d: ['l_1', 'u1'] }))
      expect(warnings).toEqual([said(was)])
      expect(words(doc)).toEqual({ a: null, b: 'u1', c: 'u1', d: 'u1' })
      expect(doc.nodes.a).not.toHaveProperty('groupId')
    })
  }

  it('a word written as null is no word, and nothing is said, as of any property that a file leaves empty', () => {
    const { doc, warnings } = expectSound(file({ a: ['l_1', null], b: ['l_1', 'u1'], c: ['l_1', 'u1'] }))
    expect(warnings).toEqual([])
    expect(words(doc)).toEqual({ a: null, b: 'u1', c: 'u1' })
  })

  it('a word with marks that are not seen is said on one line, with a space for each, and is dropped', () => {
    const hidden = `u${mark(0x202e)}1${mark(0x0a)}2${mark(0x200b)}`
    const { doc, warnings } = expectSound(file({ a: ['l_1', hidden], b: ['l_1', hidden] }))
    expect(warnings).toHaveLength(2)
    for (const warning of warnings) {
      expect(warning).toMatch(/^Shape "[ab]": "groupId" was "u.1.2.", not an id; ignored\.$/)
      expect(warning).not.toMatch(new RegExp(`[${mark(0x202e)}${mark(0x200b)}${mark(0x0a)}]`))
    }
    expect(words(doc)).toEqual({ a: null, b: null })
  })

  it('on every shape of a full drawing: no more sentences than a file may say, and every word is gone', { timeout: 60_000 }, () => {
    const written: Written = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, at) => [`s${at}`, ['l_1', at]]))
    const { doc, warnings, repairs } = expectSound(file(written))
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(repairs).toBe(LIMITS.nodes)
    expect(Object.values(doc.nodes).some((node) => 'groupId' in node)).toBe(false)
  })
})

describe('a word that makes no group', () => {
  it('one shape alone with its word: the word is taken off and one sentence says so', () => {
    const { doc, warnings } = expectSound(file({ a: ['l_1', 'u1'], b: ['l_1'] }))
    expect(warnings).toEqual([ONE])
    expect(words(doc)).toEqual({ a: null, b: null })
  })

  it('two shapes on one layer and a third on another: the two stay a group and the third is ungrouped', () => {
    const { doc, warnings } = expectSound(file({ a: ['l_1', 'u1'], b: ['l_1', 'u1'], c: ['l_2', 'u1'] }))
    expect(warnings).toEqual([ONE])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1', c: null })
  })

  it('the same word on two layers is a group on each layer that has two shapes', () => {
    const { doc, warnings } = expectSound(file({ a: ['l_1', 'u1'], b: ['l_2', 'u1'], c: ['l_1', 'u1'], d: ['l_2', 'u1'] }))
    expect(warnings).toEqual([])
    expect(groupsOf(doc)).toEqual([
      ['a', 'c'],
      ['b', 'd'],
    ])
  })

  it('the same word in two diagrams is a group in each, and a shape alone with it in a third diagram is ungrouped', () => {
    const diagrams = { g1: inner('g1', { p: ['l_1', 'u1'], q: ['l_1', 'u1'] }), g2: inner('g2', { p: ['l_1', 'u1'], q: ['l_2', 'u1'], r: ['l_1', 'u2'] }) }
    const main: Written = { a: ['l_1', 'u1'], b: ['l_1', 'u1'] }
    const written = handwritten({ layers: LAYERS, nodes: { ...shapes(main), a: { ...shape('l_1', 'u1'), explodesTo: 'g1' }, b: { ...shape('l_1', 'u1'), explodesTo: 'g2' } }, diagrams })
    const { doc, warnings } = expectSound(text(written))
    expect(ungrouped(warnings)).toEqual([some('3')])
    expect(warnings).toHaveLength(1)
    expect(groupsOf(doc)).toEqual([['a', 'b']])
    expect(groupsOf(doc.diagrams!.g1)).toEqual([['p', 'q']])
    expect(words(doc.diagrams!.g2)).toEqual({ p: null, q: null, r: null })
  })

  it('a word that is the id of a shape, of a layer or of the diagram is a word like any other', () => {
    const { doc, warnings } = expectSound(file({ a: ['l_1', 'a'], b: ['l_1', 'a'], c: ['l_1', 'l_1'], d: ['l_1', 'l_1'], e: ['l_2', 'd_1'], f: ['l_2', 'd_1'], g: ['l_2', 'g'] }))
    expect(warnings).toEqual([ONE])
    expect(groupsOf(doc)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ])
    expect(words(doc).g).toBeNull()
  })

  it('a shape whose layer is not in the file is read on the ground layer, and its word makes a group there', () => {
    const { doc, warnings } = expectSound(file({ a: ['l_1', 'u1'], b: ['l_gone', 'u1'] }))
    expect(ungrouped(warnings)).toEqual([])
    expect(groupsOf(doc)).toEqual([['a', 'b']])
  })
})

describe('many words in one file', () => {
  it('20,000 shapes that each wear a word of their own: every word is gone, with one sentence that holds no word of the file', { timeout: 60_000 }, () => {
    const written: Written = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, at) => [`s${at}`, ['l_1', `word${at}`]]))
    const { doc, warnings, repairs } = expectSound(file(written))
    expect(warnings).toEqual([some('20,000')])
    expect(repairs).toBe(1)
    expect(warnings.join(' ')).not.toMatch(/word\d/)
    expect(Object.values(doc.nodes).some((node) => 'groupId' in node)).toBe(false)
  })

  it('20,000 shapes of one layer that wear one word are one group, and nothing is said', { timeout: 60_000 }, () => {
    const written: Written = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, at) => [`s${at}`, ['l_1', 'u1']]))
    const { doc, warnings } = expectSound(file(written))
    expect(warnings).toEqual([])
    const groups = groupsOf(doc)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(LIMITS.nodes)
  })

  it('20,000 shapes in 10,000 groups of two keep every word', { timeout: 60_000 }, () => {
    const written: Written = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, at) => [`s${at}`, ['l_1', `u${at >> 1}`]]))
    const { doc, warnings } = expectSound(file(written))
    expect(warnings).toEqual([])
    expect(groupsOf(doc)).toHaveLength(LIMITS.nodes / 2)
  })
})
