import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

type Path = readonly string[]

/** The styles that keep a glow, each by its path in a file, with the key that a file writes before the glow. */
const PLACES: [what: string, path: Path, before: string][] = [
  ['a shape', ['nodes', 'n_a', 'style'], 'iconMode'],
  ['a connector', ['edges', 'e_ab', 'style'], 'textBackground'],
  ['a shape of a diagram inside a shape', ['diagrams', 'g_inside', 'nodes', 'n_a', 'style'], 'iconMode'],
]

/** The fixture with the glow of one style written last as `value`; left out for undefined. */
function withGlow(path: Path, value: unknown): ReturnType<typeof full> {
  const doc = full()
  delete at(doc, ...path).glow
  if (value !== undefined) at(doc, ...path).glow = value
  return doc
}
const read = (path: Path, value: unknown) => {
  const { doc, warnings } = parseDocument(withGlow(path, value))
  const style = at(doc, ...path)
  return { glow: 'glow' in style ? style.glow : 'no key', said: warnings.filter((warning) => warning.includes('glow"')) }
}
const written = (path: Path, value: unknown) => at(JSON.parse(serializeDocument(parseDocument(withGlow(path, value)).doc)), ...path)
const NONE = { glow: 'no key', said: [] }

describe.each(PLACES)('the glow of %s, in a file', (_what, path, before) => {
  it.each([0.4, 1, Number.MIN_VALUE])('%s is kept as it is written, and written again as it is kept', (glow) => {
    expect(read(path, glow)).toEqual({ glow, said: [] })
    expect(written(path, glow).glow).toBe(glow)
  })

  it('nothing written stays nothing: no glow is kept, nothing is said, and the file gets no key', () => {
    expect(read(path, undefined)).toEqual(NONE)
    expect('glow' in written(path, undefined)).toBe(false)
  })

  it.each([0, -0])('%s is no glow: no key is kept or written, and nothing is said', (zero) => {
    expect(read(path, zero)).toEqual(NONE)
    expect('glow' in written(path, zero)).toBe(false)
  })

  it('an empty value is read as nothing written', () => {
    expect(read(path, null)).toEqual(NONE)
    expect('glow' in written(path, null)).toBe(false)
  })

  it('a number over 1 is limited to 1, and said', () => {
    const { glow, said } = read(path, 3)
    expect(glow).toBe(1)
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.glow" was 3, limited to 1.')
    expect(written(path, 3).glow).toBe(1)
  })

  it('a number under 0 is raised to 0 and said, and is then no glow', () => {
    const { glow, said } = read(path, -1)
    expect(glow).toBe('no key')
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.glow" was -1, raised to 0.')
    expect('glow' in written(path, -1)).toBe(false)
  })

  it('a text of digits is read as its number, and said', () => {
    const { glow, said } = read(path, '0.5')
    expect(glow).toBe(0.5)
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.glow" was the text "0.5", read as a number.')
    expect(written(path, '0.5').glow).toBe(0.5)
  })

  it.each([
    ['true', true, 'was true, not a number'],
    ['a list', [0.4], 'was a list, not a number'],
    ['an object', { strength: 0.4 }, 'was an object, not a number'],
    ['a text of letters', 'strong', 'was "strong", not a usable number'],
    ['a number without end', Number.POSITIVE_INFINITY, 'was Infinity, not a usable number'],
  ])('%s is left out and said, and is not kept as a property that the reader does not know', (_value, value, why) => {
    const { glow, said } = read(path, value)
    expect(glow).toBe('no key')
    expect(said).toHaveLength(1)
    expect(said[0]).toContain(`"style.glow" ${why}; ignored.`)
    expect('glow' in written(path, value)).toBe(false)
  })

  it('is written at its place among the keys of the style, wherever the file had it', () => {
    const keys = Object.keys(written(path, 0.4))
    const place = keys.indexOf('glow')
    expect(keys[place - 1]).toBe(before)
    // After it stand only what a drawing look kept, the word of a shape for its own name, the prompt that its label keeps and the inks of that label, the radius of its corners and the word for them, the two words of a zone, the font of the text of a connector, the word for its moving line and the word for the plate under its text.
    expect(keys.slice(place + 1).every((key) => key.endsWith('Drawn') || key === 'labelMode' || key === 'prompt' || key === 'inks' || key === 'radius' || key === 'corner' || key === 'frame' || key === 'titleAs' || key === 'font' || key === 'animate' || key === 'textPlate')).toBe(true)
  })

  it('the judge of a kept document refuses a glow that is 0, under 0, over 1, a text or nothing', () => {
    const kept = parseDocument(withGlow(path, 0.4)).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of [0, -0.5, 1.5, 'strong', null]) {
      const other = structuredClone(kept)
      at(other, ...path).glow = wrong
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})
