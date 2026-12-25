import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { cornerDrawn, CUT_CORNER, radiusDrawn } from '../model/radiusWord'
import { SHAPE_KINDS } from '../model/shapeFilter'
import { LATER_WORDS, NO_CORNER_WORDS } from '../model/testing/cornerWords'
import type { ShapeKind } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

type Raw = ReturnType<typeof full>

const BOLLARD = ['nodes', 'bollard', 'style'] as const

/** A name that no build knows: what a copy of the app from before the word did with `corner`, it does with this. */
const TWIN = 'bevel'

/** Every word that the reader takes. */
const TAKEN = [CUT_CORNER, ...LATER_WORDS]

/** A drawing of one shape, as a file holds it, with `words` written last on the style of the shape. */
function quay(words: Record<string, unknown> = {}, kind: ShapeKind = 'box'): Raw {
  const doc = createDocument('Quay')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.bollard = createNode({ id: 'bollard', layerId: 'base', x: 0, z: 0, label: 'Bollard', kind })
  const file = JSON.parse(serializeDocument(doc)) as Raw
  Object.assign(at(file, ...BOLLARD), words)
  return file
}

/** What the reader keeps of the word and says of it, and what a save writes. */
function through(file: Raw, path: readonly string[] = BOLLARD) {
  const { doc, warnings } = parseDocument(file)
  const style = at(doc, ...path)
  const saved = at(JSON.parse(serializeDocument(doc)), ...path)
  return { corner: 'corner' in style ? style.corner : 'no key', said: warnings.filter((warning) => warning.includes('corner"')), saved: 'corner' in saved ? saved.corner : 'no key' }
}
const NONE = { corner: 'no key', said: [], saved: 'no key' }

/** A character that a sentence must not carry: a control, or a mark that turns the reading order. */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/

/** The text that a save writes, which a second read and save must give back to the byte. */
function savedTwice(file: Raw): string {
  const text = serializeDocument(parseDocument(file).doc)
  expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  return text
}

describe('the word for the corners of a shape, in a file', () => {
  it.each<ShapeKind>(['box', 'roundedBox', 'zone'])('cut comes back byte for byte on a %s, with a radius and with none', (kind) => {
    for (const words of [{ corner: CUT_CORNER }, { radius: 12, corner: CUT_CORNER }]) {
      const file = quay(words, kind)
      expect(at(JSON.parse(savedTwice(file)), ...BOLLARD).corner).toBe(CUT_CORNER)
      expect(through(file)).toEqual({ corner: CUT_CORNER, said: [], saved: CUT_CORNER })
      expect(parseDocument(file).warnings).toEqual([])
    }
  })

  it('cut is read and saved on a shape of an inner diagram', () => {
    const file = full()
    const inner = Object.keys(at(file, 'diagrams'))[0]
    const path = ['diagrams', inner, 'nodes', Object.keys(at(file, 'diagrams', inner, 'nodes'))[0], 'style']
    at(file, ...path).corner = CUT_CORNER
    expect(through(file, path)).toEqual({ corner: CUT_CORNER, said: [], saved: CUT_CORNER })
    expect(at(JSON.parse(savedTwice(file)), ...path).corner).toBe(CUT_CORNER)
  })

  it('every kind of shape keeps the word, and nothing is said', () => {
    let kinds = 0
    // An icon is read with its artwork: the complete drawing has one.
    for (const kind of SHAPE_KINDS.filter((kind) => kind !== 'art')) {
      const file = quay({ corner: CUT_CORNER }, kind)
      expect(through(file), kind).toEqual({ corner: CUT_CORNER, said: [], saved: CUT_CORNER })
      expect(parseDocument(file).warnings, kind).toEqual([])
      kinds++
    }
    const drawing = full()
    const icon = ['nodes', 'n_art', 'style']
    expect(at(drawing, 'nodes', 'n_art').kind).toBe('art')
    at(drawing, ...icon).corner = CUT_CORNER
    expect(through(drawing, icon)).toEqual({ corner: CUT_CORNER, said: [], saved: CUT_CORNER })
    expect(parseDocument(drawing).doc.nodes.n_art.kind).toBe('art')
    expect(kinds + 1).toBe(SHAPE_KINDS.length)
  })

  it('is written right behind the radius and before every word that nobody knows, wherever the file had it', () => {
    const { doc, warnings, kept } = parseDocument(quay({ maker: 'oak', corner: CUT_CORNER, gleam: 3, radius: 12, labelMode: 'flat' }))
    expect(warnings).toEqual([])
    expect(kept).toEqual(['gleam', 'maker'])
    expect(Object.keys(at(JSON.parse(serializeDocument(doc)), ...BOLLARD)).slice(-5)).toEqual(['labelMode', 'radius', 'corner', 'gleam', 'maker'])
  })

  it('nothing written stays nothing: no word is kept, nothing is said, and the file gets no key', () => {
    expect(through(quay())).toEqual(NONE)
    expect(parseDocument(quay()).warnings).toEqual([])
  })

  it('an empty value is no word: no key is kept or written, and nothing is said', () => {
    expect(through(quay({ corner: null }))).toEqual(NONE)
    expect(parseDocument(quay({ corner: null })).warnings).toEqual([])
  })

  it.each(LATER_WORDS)('the word %s is kept as written with no sentence, is round, and is written again', (word) => {
    const file = quay({ radius: 12, corner: word })
    expect(through(file)).toEqual({ corner: word, said: [], saved: word })
    expect(parseDocument(file).warnings).toEqual([])
    const shape = parseDocument(file).doc.nodes.bollard
    expect(cornerDrawn(shape.kind, shape.size, shape.style)).toEqual({ size: 12, cut: false })
    expect(at(JSON.parse(savedTwice(file)), ...BOLLARD).corner).toBe(word)
  })

  it.each(NO_CORNER_WORDS)('%s is left out and said, the rest of the style stays, and it is not kept as a word that nobody knows', (_what, value) => {
    const file = quay({ fill: '#335577', radius: 12, corner: value })
    const { corner, said, saved } = through(file)
    expect([corner, saved]).toEqual(['no key', 'no key'])
    expect(said).toHaveLength(1)
    const sentence = said[0].slice(said[0].indexOf('"style.corner"'))
    // A text of the file stands in the sentence in quotes alone, a value that is no text by its kind, and no hidden character stands in it at all.
    expect(sentence).toMatch(typeof value === 'string' ? /^"style\.corner" was "[^"]*", not a word for the corners of a shape like "cut"; ignored\.$/ : /^"style\.corner" was (7|true|a list|an object), not a word for the corners of a shape like "cut"; ignored\.$/)
    expect(sentence).not.toMatch(HIDDEN)
    const { doc, kept } = parseDocument(file)
    expect(at(doc, ...BOLLARD)).toMatchObject({ fill: '#335577', radius: 12 })
    expect(kept).toEqual([])
  })

  it('2,000 shapes that each say a wrong word all open, in no more sentences than a file may say', () => {
    const file = quay()
    const bollard = at(file, 'nodes', 'bollard')
    for (let n = 0; n < 2000; n++) at(file, 'nodes')[`bollard${n}`] = { ...bollard, id: `bollard${n}`, style: { ...at(bollard, 'style'), corner: `cut ${n}` } }
    const { doc, warnings, repairs } = parseDocument(file)
    expect(Object.keys(doc.nodes)).toHaveLength(2001)
    expect(repairs).toBe(2000)
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(Object.values(doc.nodes).some((shape) => 'corner' in shape.style)).toBe(false)
  })

  it('the judge of a kept document refuses a word that is an empty text, a number, 41 letters or a name of every object', () => {
    const kept = parseDocument(quay({ corner: CUT_CORNER })).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of ['', 7, 'k'.repeat(41), 'constructor', 'toString']) {
      const other = structuredClone(kept)
      at(other, ...BOLLARD).corner = wrong
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})

describe('a file with the word for the corners of a shape, in a copy of the app from before the word', () => {
  it('every word that the reader takes is kept, named and written back under a name that no build knows', () => {
    let words = 0
    for (const word of TAKEN) {
      const file = quay({ radius: 12, [TWIN]: word })
      const { doc, warnings, kept } = parseDocument(file)
      expect(warnings, word).toEqual([])
      expect(kept, word).toEqual([TWIN])
      expect(at(doc, ...BOLLARD)[TWIN], word).toBe(word)
      expect(at(JSON.parse(savedTwice(file)), ...BOLLARD)[TWIN], word).toBe(word)
      words++
    }
    expect(words).toBe(5)
  })

  it('a file that says a radius and the word and no unknown word is written with the word as its last key, to the bytes that the other name gives', () => {
    const [said, twin] = [quay({ radius: 12 }), quay({ radius: 12 })]
    twin.id = said.id
    at(said, ...BOLLARD).corner = CUT_CORNER
    at(twin, ...BOLLARD)[TWIN] = CUT_CORNER
    const text = savedTwice(said)
    expect(Object.keys(at(JSON.parse(text), ...BOLLARD)).slice(-2)).toEqual(['radius', 'corner'])
    expect(savedTwice(twin).replace(`"${TWIN}"`, '"corner"')).toBe(text)
  })

  /** What a copy from before the word kept as written and the reader of the word now leaves out, each with whether the rule of kept names keeps it. */
  const HONEST: [what: string, value: unknown, keptBefore: boolean][] = [
    ['a number', 7, true],
    ['yes', true, true],
    ['no', false, true],
    ['a text of 41 letters', 'k'.repeat(41), true],
    ['a text of 200 letters', 'k'.repeat(200), true],
    ['a text of 201 letters', 'k'.repeat(201), false],
    ['two words with a blank between them', 'cut wide', true],
  ]

  it.each(HONEST)('%s was kept before under the rule of kept names as that rule says, and the reader of the word leaves it out with one sentence', (_what, value, keptBefore) => {
    const before = parseDocument(quay({ radius: 12, [TWIN]: value }))
    expect(TWIN in at(before.doc, ...BOLLARD)).toBe(keptBefore)
    expect(before.kept).toEqual(keptBefore ? [TWIN] : [])
    expect(through(quay({ radius: 12, corner: value }))).toMatchObject({ corner: 'no key', saved: 'no key', said: [expect.any(String)] })
  })

  it('a file of three shapes that say such values still opens, each with the rest of its style, and draws what it drew', () => {
    const file = quay()
    const bollard = at(file, 'nodes', 'bollard')
    const values = [7, true, 'cut wide']
    values.forEach((value, n) => {
      at(file, 'nodes')[`post${n}`] = { ...bollard, id: `post${n}`, style: { ...at(bollard, 'style'), fill: '#335577', radius: 12 + n, corner: value } }
    })
    const { doc, warnings, repairs } = parseDocument(file)
    expect(Object.keys(doc.nodes)).toHaveLength(4)
    expect([warnings.length, repairs]).toEqual([3, 3])
    values.forEach((_value, n) => {
      const written = at(file, 'nodes', `post${n}`) as { kind: ShapeKind; size: { width: number; depth: number }; style: { radius?: number } }
      const shape = doc.nodes[`post${n}`]
      expect(shape.style).toEqual({ ...at(bollard, 'style'), fill: '#335577', radius: 12 + n })
      expect(radiusDrawn(shape.kind, shape.size, shape.style)).toBe(radiusDrawn(written.kind, written.size, written.style))
      expect(radiusDrawn(shape.kind, shape.size, shape.style)).toBe(12 + n)
    })
  })
})
