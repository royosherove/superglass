import { describe, expect, it } from 'vitest'
import { HOME_LOOP_COLORS, homeLoopLabel, homeLoopsOf } from '../model/homeLoop'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** What a file may say as the two texts of a loop (`outLabel`, `backLabel`), and what the reader does with the rest. */

const shape = (label: string): Raw => ({ layerId: 'l_1', kind: 'box', label, position: { x: 0, z: 0 } })
const LAYERS = [{ id: 'l_1', name: 'l_1', visible: true, locked: false, color: '#5b8cff' }]
/** A file whose loop `h1` runs from `a` to `b`, passes `p` on its way out, and says this beside them. */
const file = (says: Raw): Raw => handwritten({ layers: LAYERS, nodes: { a: shape('a'), b: shape('b'), p: shape('p') }, loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], out: ['p'], ...says } } })
/** The loop `h1` as a file says it, key by key in the order of the file. */
const written = (text: string): Raw => (JSON.parse(text) as { loops: { h1: Raw } }).loops.h1
/** The reader's sentences that are about a loop. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))
const BARE = [['id', 'h1'], ['home', 'a'], ['end', 'b'], ['color', HOME_LOOP_COLORS[0]], ['out', ['p']]]
const FIELDS = ['outLabel', 'backLabel'] as const
const tripOf = { outLabel: 'out', backLabel: 'back' } as const
/** A mark that is not seen: the control character U+0007. */
const UNSEEN = String.fromCharCode(7)

describe('the two texts of a loop, in a file', () => {
  it('both are kept with no sentence, written after the lists and before the hidden trip, and the file is written the same again', () => {
    const { doc, warnings } = expectSound(file({ hidden: 'back', backLabel: 'answers', outLabel: 'asks\nagain' }))
    expect(said(warnings)).toEqual([])
    const text = serializeDocument(doc)
    expect(Object.entries(written(text))).toEqual([...BARE, ['outLabel', 'asks\nagain'], ['backLabel', 'answers'], ['hidden', 'back']])
    const again = parseDocument(JSON.parse(text))
    expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, text])
  })

  it.each(FIELDS)('%s alone is kept alone', (field) => {
    const { doc, warnings } = expectSound(file({ [field]: 'asks' }))
    expect(said(warnings)).toEqual([])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual([...BARE, [field, 'asks']])
    expect(homeLoopLabel(homeLoopsOf(doc)[0], tripOf[field])).toBe('asks')
  })

  it.each(FIELDS)('%s: a text of 10,001 characters is shortened to 10,000 with one sentence', (field) => {
    const { doc, warnings } = expectSound(file({ [field]: 'x'.repeat(10_001) }))
    expect(said(warnings)).toEqual([`Loop "h1": "${field}" was too long, shortened to 10,000 characters.`])
    expect(homeLoopLabel(homeLoopsOf(doc)[0], tripOf[field])).toHaveLength(10_000)
  })

  it.each(FIELDS.flatMap((field) => [[field, 7, '7'], [field, true, 'true']] as const))('%s: %j is read as its text, with one sentence', (field, held, kept) => {
    const { doc, warnings } = expectSound(file({ [field]: held }))
    expect(said(warnings)).toEqual([`Loop "h1": "${field}" was ${kept}, read as text.`])
    expect(homeLoopLabel(homeLoopsOf(doc)[0], tripOf[field])).toBe(kept)
  })

  it.each(FIELDS.flatMap((field) => [[field, { text: 'asks' }, 'an object'], [field, ['asks'], 'a list']] as const))('%s: %j is no text: it is left out with one sentence and the loop is kept', (field, held, described) => {
    const { doc, warnings } = expectSound(file({ [field]: held }))
    expect(said(warnings)).toEqual([`Loop "h1": "${field}" was ${described}, not text; ignored.`])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it.each(FIELDS)('%s: null is read as a field that is left out, with no sentence, as in every other place of a file', (field) => {
    const { doc, warnings } = expectSound(file({ [field]: null }))
    expect(said(warnings)).toEqual([])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it.each(FIELDS)('%s: a text of several lines is kept line by line, and a mark that is not seen is taken out with one sentence', (field) => {
    expect(homeLoopLabel(homeLoopsOf(expectSound(file({ [field]: 'one\r\ntwo\nthree' })).doc)[0], tripOf[field])).toBe('one\ntwo\nthree')
    const { doc, warnings } = expectSound(file({ [field]: `as${UNSEEN}ks` }))
    expect(said(warnings)).toEqual([`Loop "h1": "${field}" contained control characters, which were removed.`])
    expect(homeLoopLabel(homeLoopsOf(doc)[0], tripOf[field])).toBe('asks')
  })

  it.each(FIELDS.flatMap((field) => [[field, ''], [field, '  \n ']] as const))('%s: a text that is %j is left out, with no key and no sentence', (field, empty) => {
    const { doc, warnings } = expectSound(file({ [field]: empty }))
    expect(said(warnings)).toEqual([])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it('a loop that says no text is written as it was, with no key for one, and the format stays at version 1 with both', () => {
    expect(Object.keys(written(serializeDocument(expectSound(file({})).doc)))).toEqual(['id', 'home', 'end', 'color', 'out'])
    expect(JSON.parse(serializeDocument(expectSound(file({ outLabel: 'asks', backLabel: 'answers' })).doc)).version).toBe(1)
  })
})
