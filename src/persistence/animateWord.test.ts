import { describe, expect, it } from 'vitest'
import { createEdge } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { knownEdgeStyle, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { at, clone, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * The word `animate` on the style of a connector: a short plain word that a file says. This build knows it,
 * keeps it as written and writes it back last among the words of that style that it knows. Nothing is drawn by it.
 */

type Path = (string | number)[]

/** The style of a connector of the main diagram, and of one of the diagram inside a shape. */
const MAIN: Path = ['edges', 'e_ab', 'style']
const INSIDE_CONNECTORS: Path = ['diagrams', 'g_inside', 'edges']
const INSIDE: Path = [...INSIDE_CONNECTORS, Object.keys(at(full(), ...INSIDE_CONNECTORS))[0], 'style']

/** A character by its number: none that an eye does not see is typed in this file. */
const mark = (code: number): string => String.fromCodePoint(code)
const TAB = mark(9)
const LINE_BREAK = mark(10)
const ZERO_WIDTH_SPACE = mark(0x200b)
const TURNS_THE_TEXT = mark(0x202e)

/** The full fixture with the word on no connector, and without the one word that a style writes after it: the word for the plate under its text. */
function still(): Raw {
  const input = full()
  for (const path of [MAIN, INSIDE]) {
    delete at(input, ...path).animate
    delete at(input, ...path).textPlate
  }
  return input
}

/** That fixture with the word, and whatever else, laid last on the object at `path`. */
function saying(value: unknown, path: Path = MAIN, more: Raw = {}): Raw {
  const input = still()
  Object.assign(at(input, ...path), { animate: value }, more)
  return input
}

/** The names of the object at `path` as the text of a drawing holds them, in their order. */
const written = (text: string, path: Path): string[] => Object.keys(at(JSON.parse(text), ...path))

/** The sentence of a value that is no short plain word, with the value and the connector as the sentence names them. */
const refused = (said: string, connector = 'Connector "e_ab"'): string =>
  `${connector}: "style.animate" was ${said}, not a word for a moving line like "march"; ignored.`

describe.each<[string, Path]>([
  ['the main diagram', MAIN],
  ['a diagram inside a shape', INSIDE],
])('the word for a moving line on the style of a connector, in %s', (_where, path) => {
  it.each(['march', 'Sway-2b', 'm'.repeat(40)])('is a word that this build knows, kept to the letter and written last: %s', (word) => {
    const { doc, warnings, repairs, kept } = expectSound(saying(word, path))
    expect(at(doc, ...path).animate).toBe(word)
    expect([warnings, repairs, kept]).toEqual([[], 0, []])
    const text = serializeDocument(doc)
    expect(written(text, path).at(-1)).toBe('animate')
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })
})

describe('a drawing that does not say the word for a moving line', () => {
  it('has no such word on a new connector', () => {
    expect('animate' in createEdge({ id: 'rope', source: 'crate', target: 'shelf' }).style).toBe(false)
  })

  it('is written back to the same text, which does not name the word', () => {
    const text = serializeDocument(parseDocument(still()).doc)
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
    expect(text).not.toContain('"animate"')
  })

  it('is every example but the one whose lines by radio travel', () => {
    const saysIt = SAMPLES.filter(({ id }) => serializeDocument(loadSample(id) as ArchDocument).includes('"animate"'))
    expect(saysIt.map(({ id }) => id)).toEqual(['stations-on-the-network'])
  })
})

describe('a file that said the word before this build knew it', () => {
  it('is written back as it was: the word stands after every other word of its style', () => {
    const before = JSON.parse(serializeDocument(parseDocument(still()).doc))
    at(before, ...MAIN).animate = 'march'
    const now = JSON.parse(serializeDocument(parseDocument(saying('march')).doc))
    expect(JSON.stringify(now)).toBe(JSON.stringify(before))
  })

  it.each(['Aglow', 'alpha'])('writes a word that nobody knows after it, where that word stood before it: %s', (stranger) => {
    const { doc, warnings, kept } = expectSound(saying('march', MAIN, { [stranger]: 1 }))
    expect([warnings, kept]).toEqual([[], [stranger]])
    const text = serializeDocument(doc)
    expect(written(text, MAIN).slice(-2)).toEqual(['animate', stranger])
    expect(at(JSON.parse(text), ...MAIN)).toMatchObject({ animate: 'march', [stranger]: 1 })
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('keeps 24 words that nobody knows beside it: the word takes none of their places', () => {
    const strangers = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`gloss${i}`, i]))
    const { doc, warnings, kept } = expectSound(saying('march', MAIN, strangers))
    expect(at(doc, ...MAIN)).toMatchObject({ animate: 'march', ...strangers })
    expect([warnings, kept.length]).toEqual([[], 24])
  })
})

describe('a value that is no short plain word', () => {
  /** What a reading says of the value, and that the drawing opens with the connector and every other word of its style. */
  function leftOut(value: unknown): string[] {
    const { doc, warnings, kept } = expectSound(saying(value))
    expect(at(doc, ...MAIN)).toEqual(at(parseDocument(still()).doc, ...MAIN))
    expect(kept).toEqual([])
    return warnings
  }

  it.each<[string, unknown, string]>([
    ['true', true, 'true'],
    ['false', false, 'false'],
    ['a number', 3, '3'],
    ['a text with a space', 'March fast', '"March fast"'],
    ['a text of 41 letters', 'm'.repeat(41), `"${'m'.repeat(40)}…"`],
    ['an empty text', '', '""'],
    ['a name that every object has: __proto__', '__proto__', '"__proto__"'],
    ['a name that every object has: constructor', 'constructor', '"constructor"'],
    ['a name that every object has: toString', 'toString', '"toString"'],
    ['a name that every object has: hasOwnProperty', 'hasOwnProperty', '"hasOwnProperty"'],
    ['a text that begins with a dot', '.march', '".march"'],
    ['a text that begins with a dash', '-march', '"-march"'],
    ['a text with a tab', `mar${TAB}ch`, '"mar ch"'],
    ['a text with a line break', `mar${LINE_BREAK}ch`, '"mar ch"'],
    ['a text with a zero-width space', `mar${ZERO_WIDTH_SPACE}ch`, '"mar ch"'],
    ['a text with a mark that turns the direction of text', `mar${TURNS_THE_TEXT}ch`, '"mar ch"'],
    ['a list', ['march'], 'a list'],
    ['an object', { word: 'march' }, 'an object'],
    ['a number near the largest', 1e308, '1e+308'],
    ['minus nought', -0, '0'],
  ])('is left out with one warning, and the file opens with the connector as it was: %s', (_kind, value, said) => {
    expect(leftOut(value)).toEqual([refused(said)])
  })

  it('is named by its property, with 40 letters of it at the most and a space for every mark that no eye sees', () => {
    const value = `ab${ZERO_WIDTH_SPACE}cd${TURNS_THE_TEXT}${'e'.repeat(60)}`
    expect(leftOut(value)).toEqual([refused(`"ab cd ${'e'.repeat(34)}…"`)])
  })

  it('is passed over without a word where it is null, as every word that may be left out is', () => {
    expect(leftOut(null)).toEqual([])
  })

  it('leaves room in its warning: the longest id of a connector, inside a shape, with a text of 200 letters', () => {
    const input = still()
    const connectors = at(input, ...INSIDE_CONNECTORS)
    const id = 'e'.repeat(80)
    const first = clone(at(input, ...INSIDE.slice(0, -1)))
    connectors[id] = { ...first, id, style: { ...(first.style as Raw), animate: 'x'.repeat(200) } }
    const said = parseDocument(input).warnings.filter((warning) => warning.includes('.animate'))
    expect(said).toEqual([refused(`"${'x'.repeat(40)}…"`, `Connector "${'e'.repeat(40)}…" in diagram "g_inside"`)])
    expect(said[0].length).toBe(193)
  })

  it('on 2,000 connectors is counted as 2,000 refused sizes of text are', () => {
    const counts = (style: Raw): number[] => {
      const input = still()
      const connectors = at(input, 'edges')
      const first = clone(connectors.e_ab as Raw)
      for (let i = 0; i < 2000; i++) connectors[`e_many${i}`] = { ...first, id: `e_many${i}`, style: { ...(first.style as Raw), ...style } }
      const { warnings, repairs } = parseDocument(input)
      return [warnings.length, repairs]
    }
    const [plainWarnings, plainRepairs] = counts({})
    const refusedWords = counts({ animate: true })
    expect(refusedWords).toEqual(counts({ fontSize: 'large' }))
    expect(refusedWords[1] - plainRepairs).toBe(2000)
    expect(refusedWords[0]).toBeGreaterThanOrEqual(plainWarnings)
  })
})

describe.each<[string, Path]>([
  ['the style of a shape', ['nodes', 'n_a', 'style']],
  ['a connector', ['edges', 'e_ab']],
  ['a loop', ['loops', 'h_ab']],
  ['a layer', ['layers', 0]],
  ['the settings', ['settings']],
])('the same name on %s', (_noun, path) => {
  it.each(['march', true, 7, 'March fast'])('stays a word that nobody knows, kept as written: %s', (value) => {
    const { doc, warnings, kept } = expectSound(saying(value, path))
    expect(at(doc, ...path).animate).toBe(value)
    expect([warnings, kept]).toEqual([[], ['animate']])
  })
})

describe('a look that is copied from a connector', () => {
  it('carries the word for a moving line', () => {
    const from = { ...createEdge({ id: 'rope', source: 'crate', target: 'shelf' }).style, animate: 'march' }
    expect(knownEdgeStyle(from).animate).toBe('march')
  })
})
