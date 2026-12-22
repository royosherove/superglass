import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH, techForms } from '../name.mjs'
import { isMark, markKey, marksPattern, marksRead, markWritten, type MarkKind } from './formatMarks'

/** The word of a mark inside a file, today's first: they are the declaration's. */
const [TODAYS, EARLIER] = TECH.fileMark.read

const KINDS: readonly MarkKind[] = ['drawing', 'run', 'parts']

/** The other kinds, each with what it adds behind the word. */
const TAILS: ReadonlyArray<[kind: MarkKind, tail: string]> = [
  ['recording', '-recording'],
  ['extension', '-extension'],
  ['pack', '-pack'],
  ['origin', '-pack-origin'],
  ['reference', ''],
  ['fragment', ''],
  ['resolved', ''],
  ['chat', 'Chat'],
  ['starter', ' scaffold'],
]

const EVERY_KIND: readonly MarkKind[] = [...KINDS, ...TAILS.map(([kind]) => kind)]

/** The reader as it is with other technical words in the declaration's place. */
async function readerOf(tech: unknown): Promise<typeof import('./formatMarks')> {
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ TECH: tech }))
  return import('./formatMarks')
}

/** The reader under made-up words: `notYet` says whether the form of a file's mark still waits. */
const madeUp = (notYet: string[]) => readerOf(techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }))

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('the marks inside a file', () => {
  it('gives a drawing and parts the word as their mark, and a run the word with -run behind it', () => {
    expect(marksRead('drawing')).toEqual([TODAYS, EARLIER])
    expect(marksRead('parts')).toEqual([TODAYS, EARLIER])
    expect(marksRead('run')).toEqual([`${TODAYS}-run`, `${EARLIER}-run`])
    // Today's declaration: each kind is written with one of the marks that are read.
    for (const kind of KINDS) expect(marksRead(kind)).toContain(markWritten(kind))
  })

  it('takes the mark of today’s word and of each earlier one, to the letter: not in other capitals, not with a space, not the mark of another kind, not what is no string', () => {
    for (const kind of EVERY_KIND) {
      for (const mark of marksRead(kind)) {
        expect(isMark(kind, mark)).toBe(true)
        const none = [mark.toUpperCase(), ` ${mark}`, `${mark} `, `${mark}s`, '', [mark], { format: mark }, null, undefined, 1, true]
        expect(none.map((value) => isMark(kind, value))).toEqual(none.map(() => false))
      }
    }
    // A run's mark is no drawing's, and a drawing's is no run's.
    expect(marksRead('run').map((mark) => isMark('drawing', mark))).toEqual([false, false])
    expect(marksRead('drawing').map((mark) => isMark('run', mark))).toEqual([false, false])
  })

  it('reads every word’s mark while the form waits and once it has turned, and writes the earlier one only while it waits', async () => {
    const waiting = await madeUp(['fileMark'])
    const turned = await madeUp([])
    expect(KINDS.map((kind) => waiting.markWritten(kind))).toEqual(['quib', 'quib-run', 'quib'])
    expect(KINDS.map((kind) => turned.markWritten(kind))).toEqual(['kit', 'kit-run', 'kit'])
    for (const reader of [waiting, turned]) {
      expect(reader.marksRead('drawing')).toEqual(['kit', 'quib', 'zed'])
      expect(reader.marksRead('run')).toEqual(['kit-run', 'quib-run', 'zed-run'])
      expect(['kit', 'quib', 'zed', 'kit-run', TODAYS].map((value) => reader.isMark('drawing', value))).toEqual([true, true, true, false, false])
      expect(['kit-run', 'quib-run', 'zed-run', 'zed'].map((value) => reader.isMark('run', value))).toEqual([true, true, true, false])
    }
  })

  it('gives the marks as one group of a pattern, which captures nothing', () => {
    for (const kind of EVERY_KIND) {
      const whole = new RegExp(`^"${marksPattern(kind)}"$`)
      // Each mark is found whole, with no group beside the match; a longer word is not found.
      expect(marksRead(kind).map((mark) => whole.exec(`"${mark}"`)?.length)).toEqual(marksRead(kind).map(() => 1))
      expect(whole.test(`"${marksRead(kind)[0]}s"`)).toBe(false)
    }
    // Between its quotation marks a drawing's mark is not found inside a run's.
    expect(new RegExp(`"${marksPattern('drawing')}"`).test(`"${markWritten('run')}"`)).toBe(false)
  })

  it('spells a character that a pattern reads as more than a letter so that it finds itself alone', async () => {
    const dotted = await readerOf({ fileMark: { written: 'k.t', read: ['k.t', 'q+b'] } })
    const whole = new RegExp(`^${dotted.marksPattern('drawing')}$`)
    expect(['k.t', 'q+b', 'kit', 'qqb'].map((mark) => whole.test(mark))).toEqual([true, true, false, false])
  })

  it('gives a recording, an extension, a pack’s small file and a note of origin the word with their tail, a kept chat’s head and a starter theirs, and a reference, a fragment and the key beside the spans the word alone', () => {
    for (const [kind, tail] of TAILS) {
      expect(marksRead(kind)).toEqual([`${TODAYS}${tail}`, `${EARLIER}${tail}`])
      expect(marksRead(kind)).toContain(markWritten(kind))
    }
    // A pack's mark is no note's of origin and no extension's, and a note's is no pack's.
    expect([markWritten('origin'), markWritten('extension')].map((mark) => isMark('pack', mark))).toEqual([false, false])
    expect(isMark('origin', markWritten('pack'))).toBe(false)
    // A recording's mark is no drawing's and no run's, and theirs are no recording's.
    expect(['drawing', 'run'].map((kind) => isMark(kind as MarkKind, markWritten('recording')))).toEqual([false, false])
    expect([markWritten('drawing'), markWritten('run')].map((mark) => isMark('recording', mark))).toEqual([false, false])
    expect(new RegExp(`"${marksPattern('drawing')}"`).test(`"${markWritten('recording')}"`)).toBe(false)
  })

  it('writes the other nine with the earlier word while the form waits and with today’s once it has turned, and reads every word’s', async () => {
    const waiting = await madeUp(['fileMark'])
    const turned = await madeUp([])
    for (const [kind, tail] of TAILS) {
      expect([waiting.markWritten(kind), turned.markWritten(kind)]).toEqual([`quib${tail}`, `kit${tail}`])
      for (const reader of [waiting, turned]) {
        expect(reader.marksRead(kind)).toEqual([`kit${tail}`, `quib${tail}`, `zed${tail}`])
        expect([`zed${tail}`, `${TODAYS}${tail}`, `zed${tail}s`].map((value) => reader.isMark(kind, value))).toEqual([true, false, false])
      }
    }
  })

  it('answers the key under which an object carries a mark, and none where it holds two, holds none or is no object', async () => {
    const [todays, earlier] = marksRead('chat')
    expect(markKey('chat', { [todays]: 1, turns: 2 })).toBe(todays)
    expect(markKey('chat', { turns: 2, [earlier]: 1 })).toBe(earlier)
    // Whatever stands under the key: the reader of the kind judges it.
    expect(markKey('chat', { [earlier]: undefined })).toBe(earlier)
    expect(markKey('chat', { [todays]: 1, [earlier]: 1 })).toBeUndefined()
    // The key of another kind, a key in other capitals and an inherited one are none; what is no object holds none.
    const none = [{}, { [marksRead('fragment')[0]]: 1 }, { [todays.toUpperCase()]: 1 }, Object.create({ [todays]: 1 }), [todays], todays, null, undefined, 7]
    expect(none.map((holder) => markKey('chat', holder))).toEqual(none.map(() => undefined))
    // Under made-up words every word's key is one, whether the form waits or has turned, and two of them are none.
    for (const reader of [await madeUp(['fileMark']), await madeUp([])]) {
      expect(['kit', 'quib', 'zed'].map((word) => reader.markKey('fragment', { [word]: 'fragment' }))).toEqual(['kit', 'quib', 'zed'])
      expect(reader.markKey('fragment', { quib: 'fragment', zed: 'fragment' })).toBeUndefined()
      expect(reader.markKey('fragment', { [TODAYS]: 'fragment' })).toBeUndefined()
    }
  })
})
