import { describe, expect, it } from 'vitest'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, clone, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * A look property that this build does not know, as a newer one may write it: `parseDocument` keeps a short plain
 * one on the style of a shape, on the style of a connector, on a connector, on a loop, on a layer, in the settings, on a
 * saved view and on a diagram inside a shape, and `serializeDocument` writes it back as it was.
 */

type Path = (string | number)[]

/** The eight objects that keep such a property, each with the words a warning names it by. */
const KEEPERS: { noun: string; path: Path }[] = [
  { noun: 'the style of a shape', path: ['nodes', 'n_a', 'style'] },
  { noun: 'the style of a connector', path: ['edges', 'e_ab', 'style'] },
  { noun: 'a connector', path: ['edges', 'e_ab'] },
  { noun: 'a loop', path: ['loops', 'h_ab'] },
  { noun: 'a layer', path: ['layers', 0] },
  { noun: 'the settings', path: ['settings'] },
  { noun: 'a saved view', path: ['views', 0] },
  { noun: 'a diagram inside a shape', path: ['diagrams', 'g_inside'] },
]

/** One of each kind of value that is kept. */
const KEPT_VALUES: [kind: string, value: string | number | boolean][] = [
  ['a short text', 'march'],
  ['a number', 0.4],
  ['true or false', false],
]

const ignored = (name: string, noun: string): string => `Ignored the unknown property "${name}" on ${noun}.`

/** The full fixture with `props` laid on the object at `path`. */
function withProps(path: Path, props: Raw): Raw {
  const input = full()
  Object.assign(at(input, ...path), props)
  return input
}

describe.each(KEEPERS)('a property nobody knows on $noun', ({ noun, path }) => {
  it.each(KEPT_VALUES)('is read and written back as it was: %s', (_kind, value) => {
    const { doc, warnings, repairs } = expectSound(withProps(path, { gloss: value }))
    expect(at(doc, ...path).gloss).toBe(value)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    expect(at(JSON.parse(serializeDocument(doc)), ...path).gloss).toBe(value)
  })

  it.each([
    ['an object', { deep: true }],
    ['a list', [1, 2]],
    ['an empty value', null],
    ['a text longer than the limit', 'x'.repeat(LIMITS.keptText + 1)],
    ['a text of two lines', 'one\ntwo'],
    ['a text with a control character', 'bell\u0007'],
    ['a text with a mark that turns the direction of text', 'abc\u202edef'],
    ['a text with a zero-width space', 'ab\u200bcd'],
    ['a number that is not finite', Number.POSITIVE_INFINITY],
  ])('leaves out and says %s', (_what, value) => {
    const { doc, warnings } = expectSound(withProps(path, { gloss: value }))
    expect(at(doc, ...path)).not.toHaveProperty('gloss')
    expect(warnings).toEqual([ignored('gloss', noun)])
  })

  it.each([
    ['that begins with a digit', '2tone'],
    ['with a mark that is no letter or digit', 'label_size'],
    ['with a letter of another alphabet', 'größe'],
    ['that every object already has', 'toString'],
    ['that every object already has', 'constructor'],
    ['that could reach a prototype', 'prototype'],
  ])('leaves out and says a name %s: %s', (_what, name) => {
    const { doc, warnings } = expectSound(withProps(path, { [name]: 14 }))
    expect(Object.keys(at(doc, ...path))).not.toContain(name)
    expect(warnings).toEqual([ignored(name, noun)])
  })

  it('leaves out a name longer than the limit and says its beginning', () => {
    const name = 'g'.repeat(LIMITS.keptName + 1)
    const { doc, warnings } = expectSound(withProps(path, { [name]: 14 }))
    expect(Object.keys(at(doc, ...path))).not.toContain(name)
    expect(warnings).toEqual([ignored(`${name.slice(0, 40)}…`, noun)])
  })

  it('keeps a name of the longest length and a text of the longest length', () => {
    const name = 'g'.repeat(LIMITS.keptName)
    const value = 'x'.repeat(LIMITS.keptText)
    const { doc, warnings } = expectSound(withProps(path, { [name]: value }))
    expect(at(doc, ...path)[name]).toBe(value)
    expect(warnings).toEqual([])
  })

  it('keeps the first of too many, in the order of the file, and says each of the rest', () => {
    const names = Array.from({ length: LIMITS.keptProperties + 2 }, (_, i) => `later${i}`)
    const { doc, warnings } = expectSound(withProps(path, Object.fromEntries(names.map((name, i) => [name, i]))))
    const kept = Object.keys(at(doc, ...path)).filter((key) => key.startsWith('later'))
    expect(kept).toEqual(names.slice(0, LIMITS.keptProperties))
    expect(warnings).toEqual(names.slice(LIMITS.keptProperties).map((name) => ignored(name, noun)))
  })

  it('reads negative zero as zero', () => {
    const { doc } = expectSound(withProps(path, { gloss: -0 }))
    expect(Object.is(at(doc, ...path).gloss, 0)).toBe(true)
  })
})

describe('a property nobody knows', () => {
  it('is kept in a diagram inside a shape as in the main one', () => {
    const input = full()
    const inside = at(input, 'diagrams', 'g_inside')
    const shape = Object.keys(at(inside, 'nodes'))[0]
    const connector = Object.keys(at(inside, 'edges'))[0]
    at(inside, 'nodes', shape, 'style').gloss = 0.4
    at(inside, 'edges', connector, 'style').shimmer = 'slow'
    at(inside, 'edges', connector).labelSize = 14
    at(inside, 'layers', 0).frosted = true
    const { doc, warnings } = expectSound(input)
    const read = at(doc, 'diagrams', 'g_inside')
    expect(at(read, 'nodes', shape, 'style').gloss).toBe(0.4)
    expect(at(read, 'edges', connector, 'style').shimmer).toBe('slow')
    expect(at(read, 'edges', connector).labelSize).toBe(14)
    expect(at(read, 'layers', 0).frosted).toBe(true)
    expect(warnings).toEqual([])
  })

  it('is kept on a saved view of a diagram inside a shape, and written back as it was', () => {
    const view: Path = ['diagrams', 'g_inside', 'views', 0]
    const { doc, warnings, repairs, kept } = expectSound(withProps(view, { gloss: 0.4, shimmer: 'slow', frosted: true }))
    expect(at(doc, ...view)).toMatchObject({ gloss: 0.4, shimmer: 'slow', frosted: true })
    expect([warnings, repairs, kept]).toEqual([[], 0, ['frosted', 'gloss', 'shimmer']])
    expect(Object.entries(at(JSON.parse(serializeDocument(doc)), ...view)).slice(-3)).toEqual([['frosted', true], ['gloss', 0.4], ['shimmer', 'slow']])
  })

  it('is no repair: a file whose only strangeness is such properties reads with no warning, the first time and after', () => {
    const input = full()
    for (const { path } of KEEPERS) Object.assign(at(input, ...path), { gloss: 0.4, fill2: '#102030', labelSize: 14, animate: 'march' })
    const first = parseDocument(input)
    expect(first.warnings).toEqual([])
    expect(first.repairs).toBe(0)
    const again = parseDocument(serializeDocument(first.doc))
    expect(again.warnings).toEqual([])
    expect(again.repairs).toBe(0)
    expect(again.doc).toEqual(first.doc)
  })

  it('is left out and said on every other object', () => {
    const others: { noun: string; path: Path }[] = [
      { noun: 'a shape', path: ['nodes', 'n_a'] },
      { noun: 'the position of a shape', path: ['nodes', 'n_a', 'position'] },
      { noun: 'the size of a shape', path: ['nodes', 'n_a', 'size'] },
      { noun: 'an end of a connector', path: ['edges', 'e_ab', 'source'] },
      { noun: 'the data flow settings', path: ['settings', 'sim'] },
      { noun: 'the diagram', path: [] },
    ]
    const input = full()
    for (const { path } of others) at(input, ...path).gloss = 0.4
    const { doc, warnings } = expectSound(input)
    expect(JSON.stringify(doc)).not.toContain('gloss')
    expect([...warnings].sort()).toEqual(others.map(({ noun }) => ignored('gloss', noun)).sort())
  })

  it('is never a property the reader knows with a value it cannot use', () => {
    const input = full()
    at(input, 'nodes', 'n_a', 'style').bold = 'march'
    at(input, 'edges', 'e_ab', 'style').width = true
    at(input, 'edges', 'e_ab').routing = 14
    at(input, 'layers', 0).visible = 'march'
    at(input, 'settings').showGrid = 'march'
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_a.style.bold).toBeTypeOf('boolean')
    expect(doc.edges.e_ab.style.width).toBeTypeOf('number')
    expect(doc.edges.e_ab.routing).toBe('orthogonal')
    expect(doc.layers[0].visible).toBeTypeOf('boolean')
    expect(doc.settings.showGrid).toBeTypeOf('boolean')
    expect(warnings).toHaveLength(5)
  })

  it('goes by the same rule under a name that another object knows', () => {
    const { doc, warnings } = expectSound(withProps(['edges', 'e_ab', 'style'], { fill: '#102030' }))
    expect(at(doc, 'edges', 'e_ab', 'style').fill).toBe('#102030')
    expect(warnings).toEqual([])
  })

  it('under the name "__proto__" in the text of a file is left out and said, and reaches no prototype', () => {
    const text = JSON.stringify(full()).replace('"settings":{', '"settings":{"__proto__":14,')
    const { doc, warnings } = parseDocument(text)
    expect(Object.getPrototypeOf(doc.settings)).toBe(Object.prototype)
    expect(Object.keys(doc.settings)).not.toContain('__proto__')
    expect(warnings).toEqual([ignored('__proto__', 'the settings')])
  })
})

describe('the reader names what it kept', () => {
  /** The full fixture with kept properties on all eight objects of the main diagram and on four objects inside a shape. */
  function keeping(): Raw {
    const input = full()
    for (const { path } of KEEPERS) Object.assign(at(input, ...path), { gloss: 0.4, animate: 'march' })
    at(input, 'settings').Zoom = 2
    const inside = at(input, 'diagrams', 'g_inside')
    const shape = Object.keys(at(inside, 'nodes'))[0]
    const connector = Object.keys(at(inside, 'edges'))[0]
    at(inside, 'nodes', shape, 'style').frosted = true
    at(inside, 'edges', connector, 'style').gloss = 1
    at(inside, 'edges', connector).labelSize = 14
    at(inside, 'layers', 0).haze = 'low'
    return input
  }

  it('each name once, in the order of the names, from all eight objects and from inside a shape', () => {
    const read = parseDocument(keeping())
    expect(read.kept).toEqual(['Zoom', 'animate', 'frosted', 'gloss', 'haze', 'labelSize'])
    // Naming them is no repair and no warning.
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(parseDocument(serializeDocument(read.doc)).kept).toEqual(read.kept)
  })

  it('and names nothing for a drawing that keeps nothing', () => {
    expect(parseDocument(full()).kept).toEqual([])
    // What is left out is said as a warning, and is not among the names of what was kept.
    const left = parseDocument(withProps(['settings'], { label_size: 14, gloss: { deep: true } }))
    expect(left.kept).toEqual([])
    expect(left.warnings).toHaveLength(2)
  })

  it('and never a value', () => {
    const read = parseDocument(withProps(['nodes', 'n_a', 'style'], { animate: 'SEENVALUE', gloss: 123456789, frosted: true }))
    expect(read.kept).toEqual(['animate', 'frosted', 'gloss'])
    expect(JSON.stringify(read.kept)).not.toMatch(/SEENVALUE|123456789|true/)
  })

  it('and of too many on one object only those that stay', () => {
    const names = Array.from({ length: LIMITS.keptProperties + 2 }, (_, i) => `later${String(i).padStart(2, '0')}`)
    const read = parseDocument(withProps(['layers', 0], Object.fromEntries(names.map((name, i) => [name, i]))))
    expect(read.kept).toEqual(names.slice(0, LIMITS.keptProperties))
  })
})

describe('a mark that no eye sees', () => {
  /** A text made from the numbers of its code points: no such mark is typed in this file. */
  const text = (...codes: number[]): string => String.fromCodePoint(...codes)

  /** Marks that no eye sees, each with its number. */
  const UNSEEN: [what: string, code: number][] = [
    ['a zero-width non-joiner', 0x200c],
    ['a zero-width joiner', 0x200d],
    ['a soft hyphen', 0x00ad],
    ['a Mongolian vowel separator', 0x180e],
    ['a word joiner', 0x2060],
    ['an invisible times', 0x2062],
    ['a mark that inhibits symmetric swapping', 0x206a],
    ['a tag character that spells the letter A', 0xe0041],
    ['a variation selector', 0xfe0f],
    ['a variation selector of the supplement', 0xe0100],
    ['a Hangul filler', 0x3164],
    ['an anchor of an annotation between the lines', 0xfff9],
    ['a combining grapheme joiner', 0x034f],
    ['a Hangul choseong filler', 0x115f],
    ['a Khmer inherent vowel', 0x17b4],
    ['a Mongolian free variation selector', 0x180b],
    ['an Arabic number sign', 0x0600],
    ['an Arabic end of ayah', 0x06dd],
    ['a Syriac abbreviation mark', 0x070f],
    ['a mark of private use', 0xe000],
    ['a mark of private use beyond the first plane', 0xf0000],
  ]

  /** Ordinary words, each written without such a mark. */
  const ORDINARY: [what: string, written: string][] = [
    ['Hebrew', text(0x5e9, 0x5dc, 0x5d5, 0x5dd)],
    ['Arabic', text(0x633, 0x644, 0x627, 0x645)],
    ['Hindi', text(0x928, 0x92e, 0x938, 0x94d, 0x924, 0x947)],
    ['Thai', text(0xe2a, 0xe27, 0xe31, 0xe2a, 0xe14, 0xe35)],
    ['an emoji with a skin tone', text(0x1f44d, 0x1f3fd)],
    ['a flag', text(0x1f1ee, 0x1f1f1)],
  ]

  /** Ordinary texts that are written with such a mark. */
  const WITH_A_MARK: [what: string, written: string, said: string][] = [
    ['an emoji of three joined by joiners', text(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467), `${text(0x1f468)} ${text(0x1f469)} ${text(0x1f467)}`],
    ['an emoji with a selector behind it', text(0x2764, 0xfe0f), `${text(0x2764)} `],
    ['a Persian word with a non-joiner', text(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645), `${text(0x645, 0x6cc)} ${text(0x62e, 0x648, 0x627, 0x647, 0x645)}`],
  ]

  const style: Path = ['nodes', 'n_a', 'style']

  it.each(UNSEEN)('in a text is not kept: %s', (_what, code) => {
    const { doc, warnings, kept } = expectSound(withProps(style, { gloss: `a${text(code)}b` }))
    expect(at(doc, ...style)).not.toHaveProperty('gloss')
    expect(warnings).toEqual([ignored('gloss', 'the style of a shape')])
    expect(kept).toEqual([])
  })

  it.each(UNSEEN)('is a space in a sentence that quotes it: %s', (_what, code) => {
    const { warnings } = expectSound(withProps(['nodes', 'n_a'], { [`gl${text(code)}ow`]: 14 }))
    expect(warnings).toEqual([ignored('gl ow', 'a shape')])
  })

  it.each(ORDINARY)('is in no ordinary text, which is kept and quoted as it is written: %s', (_what, written) => {
    const read = expectSound(withProps(style, { gloss: written }))
    expect(at(read.doc, ...style).gloss).toBe(written)
    expect(read.warnings).toEqual([])
    expect(at(JSON.parse(serializeDocument(read.doc)), ...style).gloss).toBe(written)
    expect(expectSound(withProps(['nodes', 'n_a'], { [written]: 14 })).warnings).toEqual([ignored(written, 'a shape')])
  })

  it.each(WITH_A_MARK)('is in some ordinary texts, which are then not kept, and quoted with a space for it: %s', (_what, written, said) => {
    const { doc, warnings } = expectSound(withProps(style, { gloss: written }))
    expect(at(doc, ...style)).not.toHaveProperty('gloss')
    expect(warnings).toEqual([ignored('gloss', 'the style of a shape')])
    expect(expectSound(withProps(['nodes', 'n_a'], { [written]: 14 })).warnings).toEqual([ignored(said, 'a shape')])
  })

  it('stays in a label as it was written', () => {
    const label = `${text(0x1f468, 0x200d, 0x1f469)} a${text(0xfe0f)}b${text(0xe0100)}c${text(0x200c)}d${text(0xe000)}e`
    const input = full()
    at(input, 'nodes', 'n_a').label = label
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_a.label).toBe(label)
    expect(warnings).toEqual([])
  })
})

describe('serializeDocument writes a property nobody knows', () => {
  /** A document in memory with kept properties set on the object at `path`, in the order given. */
  function holding(path: Path, props: Raw): ReturnType<typeof parseDocument>['doc'] {
    const doc = clone(parseDocument(full()).doc)
    Object.assign(at(doc, ...path), props)
    return doc
  }

  it.each(KEEPERS)('after the keys it knows and by name, whatever order they were set in: $noun', ({ path }) => {
    const text = serializeDocument(holding(path, { zebra: 1, drift: 'slow', Glow: true }))
    expect(serializeDocument(holding(path, { Glow: true, zebra: 1, drift: 'slow' }))).toBe(text)
    const written = Object.keys(at(JSON.parse(text), ...path))
    expect(written.slice(-3)).toEqual(['Glow', 'drift', 'zebra'])
    expect(written.slice(0, -3)).toEqual(Object.keys(at(JSON.parse(serializeDocument(holding(path, {}))), ...path)))
  })

  it.each(KEEPERS)('and never what the rule does not keep: $noun', ({ path }) => {
    const strays = { cache: { big: true }, list: [1], long: 'x'.repeat(LIMITS.keptText + 1), label_size: 14, lines: 'one\ntwo' }
    const written = at(JSON.parse(serializeDocument(holding(path, strays))), ...path)
    for (const name of Object.keys(strays)) expect(written).not.toHaveProperty(name)
  })

  it.each(KEEPERS)('and no more of them than a file keeps: $noun', ({ path }) => {
    const names = Array.from({ length: LIMITS.keptProperties + 3 }, (_, i) => `later${String(i).padStart(2, '0')}`)
    const doc = holding(path, Object.fromEntries(names.map((name, i) => [name, i])))
    const written = Object.keys(at(JSON.parse(serializeDocument(doc)), ...path)).filter((key) => key.startsWith('later'))
    expect(written).toEqual(names.slice(0, LIMITS.keptProperties))
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
  })

  it('and gives back the document that is in memory', () => {
    const doc = parseDocument(full()).doc
    for (const { path } of KEEPERS) Object.assign(at(doc, ...path), { gloss: 0.4, fill2: '#102030', frosted: true })
    const back = parseDocument(serializeDocument(doc))
    expect(back.doc).toEqual(doc)
    expect(back.warnings).toEqual([])
    expect(back.repairs).toBe(0)
  })
})
