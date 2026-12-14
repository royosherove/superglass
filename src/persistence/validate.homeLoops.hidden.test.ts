import { describe, expect, it } from 'vitest'
import { HOME_LOOP_COLORS, hiddenHomeLoopTrip, homeLoopsOf } from '../model/homeLoop'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** What a file may say of the trip of a loop that is not drawn (`hidden`), and what the reader does with the rest. */

const shape = (label: string): Raw => ({ layerId: 'l_1', kind: 'box', label, position: { x: 0, z: 0 } })
const LAYERS = [{ id: 'l_1', name: 'l_1', visible: true, locked: false, color: '#5b8cff' }]
/** A file whose loop `h1` runs from `a` to `b`, passes `p` on its way out, and says this beside them. */
const file = (says: Raw): Raw => handwritten({ layers: LAYERS, nodes: { a: shape('a'), b: shape('b'), p: shape('p') }, loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], out: ['p'], ...says } } })
/** The loop `h1` as a file says it, key by key in the order of the file. */
const written = (text: string): Raw => (JSON.parse(text) as { loops: { h1: Raw } }).loops.h1
/** The reader's sentences that are about a loop. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))

describe('the hidden trip of a loop, in a file', () => {
  it.each(['out', 'back'] as const)('the word %s is kept with no sentence, written after the lists, and the file is written the same again', (trip) => {
    const { doc, warnings } = expectSound(file({ hidden: trip }))
    expect(said(warnings)).toEqual([])
    expect(hiddenHomeLoopTrip(homeLoopsOf(doc)[0])).toBe(trip)
    const text = serializeDocument(doc)
    expect(Object.entries(written(text))).toEqual([['id', 'h1'], ['home', 'a'], ['end', 'b'], ['color', HOME_LOOP_COLORS[0]], ['out', ['p']], ['hidden', trip]])
    const again = parseDocument(JSON.parse(text))
    expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, text])
  })

  it.each([
    ['both', '"both"'],
    ['Out', '"Out"'],
    [7, '7'],
    [['out'], 'a list'],
    [true, 'true'],
  ])('what is no such word (%j) is left out with one sentence, and the loop is kept and drawn whole', (held, described) => {
    const { doc, warnings } = expectSound(file({ hidden: held }))
    expect(said(warnings)).toEqual([`Loop "h1": "hidden" was ${described}, which is not allowed; ignored.`])
    expect(homeLoopsOf(doc)).toEqual([{ id: 'h1', home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], out: ['p'] }])
  })

  it('a loop that says no such word is written as it was, with no key for it', () => {
    const { doc, warnings } = expectSound(file({}))
    expect(said(warnings)).toEqual([])
    expect(Object.keys(written(serializeDocument(doc)))).toEqual(['id', 'home', 'end', 'color', 'out'])
  })

  it('the format stays at version 1 with a hidden trip in the file', () => {
    expect(JSON.parse(serializeDocument(expectSound(file({ hidden: 'out' })).doc)).version).toBe(1)
  })
})
