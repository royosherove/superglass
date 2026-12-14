import { describe, expect, it } from 'vitest'
import { HOME_LOOP_COLORS, homeLoopWide, homeLoopsOf } from '../model/homeLoop'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** What a file may say as the width of a loop (`wide`), and what the reader does with the rest. */

const shape = (label: string, x = 0): Raw => ({ layerId: 'l_1', kind: 'box', label, position: { x, z: 0 } })
const LAYERS = [{ id: 'l_1', name: 'l_1', visible: true, locked: false, color: '#5b8cff' }]
/** A file whose loop `h1` runs from `a` to `b`, passes `p` on its way out, and says this beside them. */
const file = (says: Raw): Raw => handwritten({ layers: LAYERS, nodes: { a: shape('a'), b: shape('b'), p: shape('p') }, loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], out: ['p'], ...says } } })
/** The loop `h1` as a file says it, key by key in the order of the file. */
const written = (text: string): Raw => (JSON.parse(text) as { loops: { h1: Raw } }).loops.h1
/** The reader's sentences that are about a loop. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))
const BARE = [['id', 'h1'], ['home', 'a'], ['end', 'b'], ['color', HOME_LOOP_COLORS[0]], ['out', ['p']]]

describe('how wide a loop is, in a file', () => {
  it('is kept with no sentence, written after the lists and before the texts, and the file is written the same again', () => {
    const { doc, warnings } = expectSound(file({ hidden: 'back', backLabel: 'answers', wide: 0.05, outLabel: 'asks' }))
    expect(said(warnings)).toEqual([])
    const text = serializeDocument(doc)
    expect(Object.entries(written(text))).toEqual([...BARE, ['wide', 0.05], ['outLabel', 'asks'], ['backLabel', 'answers'], ['hidden', 'back']])
    const again = parseDocument(JSON.parse(text))
    expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, text])
  })

  it.each([1, 0.5, 0.000001])('%s is kept as it is written', (wide) => {
    const { doc, warnings } = expectSound(file({ wide }))
    expect(said(warnings)).toEqual([])
    expect(homeLoopWide(homeLoopsOf(doc)[0])).toBe(wide)
    expect(Object.entries(written(serializeDocument(doc)))).toEqual([...BARE, ['wide', wide]])
  })

  it.each([2, 1.0000001, 1e9])('%s is above a full circle: limited to 1 with one sentence', (wide) => {
    const { doc, warnings } = expectSound(file({ wide }))
    expect(said(warnings)).toEqual([`Loop "h1": "wide" was ${wide}, limited to 1.`])
    expect(homeLoopWide(homeLoopsOf(doc)[0])).toBe(1)
  })

  it.each([[0, '0'], [-0, '0'], [-1, '-1'], ['0', '0']] as const)('%j is not above 0: the key is left out with one sentence and the loop is kept, never as a thin loop', (wide, was) => {
    const { doc, warnings } = expectSound(file({ wide }))
    expect(said(warnings)).toEqual([`Loop "h1": "wide" was ${was}, not above 0; ignored.`])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it.each([
    [[0.5], 'a list, not a number'],
    [{ wide: 0.5 }, 'an object, not a number'],
    [true, 'true, not a number'],
    ['', '"", not a number'],
    ['1e999', '"1e999", not a usable number'],
    ['wide', '"wide", not a usable number'],
  ] as const)('%j is no number: the key is left out with one sentence and the loop is kept', (wide, why) => {
    const { doc, warnings } = expectSound(file({ wide }))
    expect(said(warnings)).toEqual([`Loop "h1": "wide" was ${why}; ignored.`])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it('null is read as a field that is left out, with no sentence, as in every other place of a file', () => {
    const { doc, warnings } = expectSound(file({ wide: null }))
    expect(said(warnings)).toEqual([])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it('a number written as a text is read as the number, with one sentence', () => {
    const { doc, warnings } = expectSound(file({ wide: '0.5' }))
    expect(said(warnings)).toEqual(['Loop "h1": "wide" was the text "0.5", read as a number.'])
    expect(homeLoopWide(homeLoopsOf(doc)[0])).toBe(0.5)
  })

  it('a loop that says no width is written as it was, with no key for one, and the format stays at version 1 with one', () => {
    expect(Object.keys(written(serializeDocument(expectSound(file({})).doc)))).toEqual(['id', 'home', 'end', 'color', 'out'])
    expect(JSON.parse(serializeDocument(expectSound(file({ wide: 1 })).doc)).version).toBe(1)
  })

  it(`${LIMITS.loops.toLocaleString('en-US')} loops that each say a width are read with nothing to say of a loop and written the same again`, () => {
    // Forty-six shapes have 2,070 pairs in order: more than a drawing keeps.
    const ids = Array.from({ length: 46 }, (_, at) => `s${at}`)
    const pairs = ids.flatMap((home) => ids.filter((end) => end !== home).map((end) => ({ home, end }))).slice(0, LIMITS.loops)
    const many = handwritten({ layers: LAYERS, nodes: Object.fromEntries(ids.map((id, at) => [id, shape(id, at * 200)])), loops: Object.fromEntries(pairs.map((pair, at) => [`h${at}`, { ...pair, color: HOME_LOOP_COLORS[0], wide: (at + 1) / LIMITS.loops }])) })
    const { doc, warnings } = expectSound(many)
    expect(said(warnings)).toEqual([])
    expect(homeLoopsOf(doc).map(homeLoopWide)).toEqual(pairs.map((_, at) => (at + 1) / LIMITS.loops))
    const text = serializeDocument(doc)
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })
})

describe('a property of a loop that this build does not know, in a file', () => {
  it('true or false, a number and a short text of one line are kept with no sentence and written after the keys of a loop, by name', () => {
    const { doc, warnings, kept } = expectSound(file({ glow: 0.4, wide: 1, animate: 'march', Frosted: true }))
    expect(said(warnings)).toEqual([])
    expect(kept).toEqual(['Frosted', 'animate', 'glow'])
    const text = serializeDocument(doc)
    expect(Object.entries(written(text))).toEqual([...BARE, ['wide', 1], ['Frosted', true], ['animate', 'march'], ['glow', 0.4]])
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('a list or an object under such a name is left out and said, and the loop is kept', () => {
    const { doc, warnings } = expectSound(file({ glow: [0.4], style: { color: 'red' } }))
    expect(said(warnings)).toEqual(['Ignored the unknown property "glow" on a loop.', 'Ignored the unknown property "style" on a loop.'])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it('a name that a loop knows is never kept as one that nobody knows: what it holds is read by its own rule', () => {
    const { doc, warnings } = expectSound(file({ hidden: 'sideways', wide: 'wide', outLabel: ['asks'] }))
    expect(said(warnings)).toHaveLength(3)
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it(`of more than ${LIMITS.keptProperties} such properties the first are kept, and each of the rest is said`, () => {
    const names = Array.from({ length: LIMITS.keptProperties + 2 }, (_, at) => `later${String(at).padStart(2, '0')}`)
    const { doc, warnings } = expectSound(file(Object.fromEntries(names.map((name, at) => [name, at]))))
    expect(said(warnings)).toEqual(names.slice(LIMITS.keptProperties).map((name) => `Ignored the unknown property "${name}" on a loop.`))
    expect(Object.keys(written(serializeDocument(doc)))).toEqual([...BARE.map(([key]) => key), ...names.slice(0, LIMITS.keptProperties)])
  })
})
