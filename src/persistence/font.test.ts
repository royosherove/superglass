import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

const SHAPE = 'n_a'

/** The fixture with the font of one shape's words written as `value`; left out for undefined. */
function withFont(value: unknown): ReturnType<typeof full> {
  const doc = full()
  if (value === undefined) delete at(doc, 'nodes', SHAPE, 'style').font
  else at(doc, 'nodes', SHAPE, 'style').font = value
  return doc
}
const read = (value: unknown) => {
  const { doc, warnings } = parseDocument(withFont(value))
  return { font: doc.nodes[SHAPE].style.font, said: warnings.filter((warning) => warning.includes('font"')) }
}
const written = (value: unknown) => at(JSON.parse(serializeDocument(parseDocument(withFont(value)).doc)), 'nodes', SHAPE, 'style')

describe('the font of a shape\'s words, in a file', () => {
  it('the monospace font is kept as it is written, and written again as it is kept', () => {
    expect(read('mono')).toEqual({ font: 'mono', said: [] })
    expect(written('mono').font).toBe('mono')
  })

  it('nothing written stays nothing: the shape keeps no font, nothing is said, and the file gets no key', () => {
    expect(read(undefined)).toEqual({ font: undefined, said: [] })
    expect('font' in parseDocument(withFont(undefined)).doc.nodes[SHAPE].style).toBe(false)
    expect('font' in written(undefined)).toBe(false)
  })

  it('a font that is not the monospace one is dropped, and said', () => {
    const { font, said } = read('pixel')
    expect(font).toBeUndefined()
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.font" was "pixel", which is not allowed; ignored.')
    expect(read(7).font).toBeUndefined()
    expect('font' in written('pixel')).toBe(false)
  })

  it('the judge of a kept document refuses a font that is not the monospace one', () => {
    const kept = parseDocument(withFont('mono')).doc
    expect(problems(kept)).toEqual([])
    const shape = kept.nodes[SHAPE]
    for (const wrong of ['pixel', '', null]) {
      const other = { ...kept, nodes: { ...kept.nodes, [SHAPE]: { ...shape, style: { ...shape.style, font: wrong as 'mono' } } } }
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})
