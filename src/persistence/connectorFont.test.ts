import { describe, expect, it } from 'vitest'
import { knownEdgeStyle, parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

const LINE = 'e_ab'

/** The fixture with the font of one connector's text written as `value`; left out for undefined. */
function withFont(value: unknown): ReturnType<typeof full> {
  const doc = full()
  if (value === undefined) delete at(doc, 'edges', LINE, 'style').font
  else at(doc, 'edges', LINE, 'style').font = value
  return doc
}
const read = (value: unknown) => {
  const { doc, warnings } = parseDocument(withFont(value))
  return { font: doc.edges[LINE].style.font, said: warnings.filter((warning) => warning.includes('font"')) }
}
const written = (value: unknown) => at(JSON.parse(serializeDocument(parseDocument(withFont(value)).doc)), 'edges', LINE, 'style')

/** As long as a text of a file may be, and no letter of it a word of the fonts. */
const LONG = 'm'.repeat(100_000)

/** Each value that is no font, with how the sentence of the reading names it. */
const NO_FONT: [what: string, value: unknown, named: string][] = [
  ['another case', 'Mono', '"Mono"'],
  ['another font', 'serif', '"serif"'],
  ['an empty text', '', '""'],
  ['a number', 7, '7'],
  ['true', true, 'true'],
  ['a list', ['mono'], 'a list'],
  ['an object', { mono: true }, 'an object'],
  ['the name __proto__', '__proto__', '"__proto__"'],
  ['the name constructor', 'constructor', '"constructor"'],
  ['a text of 100,000 letters', LONG, `"${'m'.repeat(40)}…"`],
]

describe('the font of a connector\'s text, in a file', () => {
  it('the monospace font is kept as it is written, and written again as it is kept', () => {
    expect(read('mono')).toEqual({ font: 'mono', said: [] })
    expect(written('mono').font).toBe('mono')
  })

  it('a file with the word comes back byte for byte, the word last in the style but for the words of a moving line and of the plate under the text', () => {
    const first = serializeDocument(parseDocument(withFont('mono')).doc)
    expect(serializeDocument(parseDocument(JSON.parse(first)).doc)).toBe(first)
    expect(Object.keys(at(JSON.parse(first), 'edges', LINE, 'style')).slice(-3)).toEqual(['font', 'animate', 'textPlate'])
  })

  it('the reading knows the word: it is not among the names kept without being known', () => {
    expect(parseDocument(withFont('mono')).kept).not.toContain('font')
  })

  it('nothing written stays nothing: the connector keeps no font, nothing is said, and the file gets no key', () => {
    expect(read(undefined)).toEqual({ font: undefined, said: [] })
    expect('font' in parseDocument(withFont(undefined)).doc.edges[LINE].style).toBe(false)
    expect('font' in written(undefined)).toBe(false)
    expect('font' in written(null)).toBe(false)
  })

  it.each(NO_FONT)('a value that is no font is left out and said in one short sentence: %s', (_what, value, named) => {
    const { font, said } = read(value)
    expect(font).toBeUndefined()
    expect(said).toEqual([expect.stringContaining(`style.font" was ${named}, which is not allowed; ignored.`)])
    expect(said[0].length).toBeLessThan(120)
    expect('font' in written(value)).toBe(false)
  })

  it('the judge of a kept document refuses a font that is not the monospace one', () => {
    const kept = parseDocument(withFont('mono')).doc
    expect(problems(kept)).toEqual([])
    const line = kept.edges[LINE]
    for (const wrong of ['serif', '', null]) {
      const other = { ...kept, edges: { ...kept.edges, [LINE]: { ...line, style: { ...line.style, font: wrong as 'mono' } } } }
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })

  it('a copied look carries the font, and a look without one takes it off', () => {
    const plain = parseDocument(withFont(undefined)).doc.edges[LINE].style
    const mono = parseDocument(withFont('mono')).doc.edges[LINE].style
    expect(knownEdgeStyle(mono, plain).font).toBe('mono')
    expect('font' in knownEdgeStyle(plain, mono)).toBe(false)
  })
})
