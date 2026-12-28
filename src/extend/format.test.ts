import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXTENSION_FORMAT, EXTENSION_LIMITS, EXTENSION_VERSION, isExtensionId, kindNamed, parseExtension, serializeExtension, tooLongToRead } from './format'
import { describe as said } from './format'
import { marksRead, markWritten } from '../model/formatMarks'
import type { Extension } from './format'
import { registerKind } from './kinds'
import type { KindWork } from './kinds'
import { NAME_SHOWS_NOTHING } from './packs/whatDraws'
import { note, noteRow, noteWork, registerNoteKind } from './testKind'
import type { NoteContent } from './testKind'

/** The door, against what is right, what is wrong in every place, and what is hostile. */

let takeBack = () => {}
beforeEach(() => {
  takeBack = registerNoteKind()
})
afterEach(() => takeBack())

const good = () => note('x-hello', 'Hello', 'hello there')

function problemsOf(input: unknown, options?: { kept?: boolean }): string[] {
  const read = parseExtension(input, options)
  expect(read.ok).toBe(false)
  return read.ok ? [] : read.problems
}

function passed(input: unknown, options?: { kept?: boolean }): { extension: Extension; notes: string[] } {
  const read = parseExtension(input, options)
  if (!read.ok) throw new Error(read.problems.join(' '))
  return read
}

describe('the id of an extension', () => {
  it('begins with x- and goes on with lower-case letters, digits and hyphens, 32 characters at most', () => {
    for (const id of ['x-costs', 'x-a', 'x-0', 'x-a-b-c', `x-${'a'.repeat(30)}`]) expect(isExtensionId(id), id).toBe(true)
    for (const id of ['costs', 'x-', 'x--a', 'X-costs', 'x-Costs', 'x-a b', 'x-a_b', 'x-a/b', 'x-../a', `x-${'a'.repeat(31)}`, '', ' x-a', 'x-a\n', 7, null, undefined, {}]) {
      expect(isExtensionId(id), String(id)).toBe(false)
    }
  })
})

describe('parseExtension takes what is right', () => {
  it('reads a text and a value alike, into fresh objects, with the plain stamps', () => {
    const value = good()
    const fromValue = passed(value)
    const fromText = passed(JSON.stringify(value))
    expect(fromText).toEqual(fromValue)
    // A file saved with a byte order mark, and one written out with spaces and line breaks, are the same file.
    expect(passed(`\ufeff${JSON.stringify(value, null, 2)}\n`)).toEqual(fromValue)
    expect(fromValue.notes).toEqual([])
    expect(fromValue.extension).toEqual({
      format: EXTENSION_FORMAT,
      version: EXTENSION_VERSION,
      id: 'x-hello',
      kind: 'note',
      contract: 1,
      name: 'Hello',
      about: 'A note for the tests.',
      by: 'person',
      made: '',
      changed: '',
      accepted: false,
      on: true,
      content: { words: 'hello there' },
    })
    // Nothing of the input is in the answer.
    expect(fromValue.extension.content).not.toBe(value.content)
  })

  it('never keeps the stamps a caller sends, and says nothing of them', () => {
    const sent = { ...good(), by: 'arch3d', made: '2020-01-01T00:00:00Z', changed: '2020-01-02T00:00:00Z', accepted: true, on: false }
    const { extension, notes } = passed(sent)
    expect(extension).toMatchObject({ by: 'person', made: '', changed: '', accepted: false, on: true })
    expect(notes).toEqual([])
    // Not even when they are nonsense: they are not read at all.
    expect(passed({ ...good(), by: 7, made: [], accepted: 'yes', on: null }).extension).toMatchObject({ by: 'person', accepted: false, on: true })
  })

  it('reads the stamps of a kept file, and refuses a kept file whose stamp is missing or wrong', () => {
    const kept = { ...good(), by: 'agent', made: '2026-11-24T07:10:00Z', changed: '2026-11-24T07:12:00.123Z', accepted: true, on: false }
    expect(passed(kept, { kept: true }).extension).toMatchObject({ by: 'agent', made: '2026-11-24T07:10:00Z', changed: '2026-11-24T07:12:00.123Z', accepted: true, on: false })
    expect(problemsOf(good(), { kept: true })).toEqual([
      '"by" must be "agent" or "person"; it is not there.',
      '"made" must be a time like "2026-11-24T07:10:00Z"; it is not there.',
      '"changed" must be a time like "2026-11-24T07:10:00Z"; it is not there.',
      '"accepted" must be true or false; it is not there.',
      '"on" must be true or false; it is not there.',
    ])
    expect(problemsOf({ ...kept, by: 'arch3d' }, { kept: true })).toEqual(['"by" must be "agent" or "person"; it is "arch3d".'])
    expect(problemsOf({ ...kept, made: 'yesterday' }, { kept: true })).toEqual(['"made" must be a time like "2026-11-24T07:10:00Z"; it is "yesterday".'])
    expect(problemsOf({ ...kept, accepted: 'true' }, { kept: true })).toEqual(['"accepted" must be true or false; it is "true".'])
  })

  it('takes a name that shows nothing, with a note that comes before any other', () => {
    // The Braille pattern with no dot, the filler of Hangul, a joiner by itself, and two of them with a blank between.
    for (const codes of [[0x2800], [0x3164], [0x200d], [0x2800, 0x20, 0x3164]]) expect(passed({ ...good(), name: String.fromCodePoint(...codes), colour: 'red' }).notes).toEqual([NAME_SHOWS_NOTHING, 'Ignored the unknown property "colour".'])
    expect(passed({ ...good(), name: `N${String.fromCodePoint(0x200d)}` }).notes).toEqual([])
    expect(problemsOf({ ...good(), name: '' })).toHaveLength(1)
  })

  it('says an unknown property at the top as a note, and leaves one inside the content to the kind', () => {
    expect(passed({ ...good(), colour: 'red' }).notes).toEqual(['Ignored the unknown property "colour".'])
    // Twelve at the most, then how many more: a file cannot make the door say a thousand lines.
    const many = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`e${i}`, 0]))
    const noted = passed({ ...good(), ...many }).notes
    expect(noted).toHaveLength(13)
    expect(noted[0]).toBe('Ignored the unknown property "e0".')
    expect(noted[12]).toBe('and 988 more.')
    expect(problemsOf({ ...good(), content: { words: 'hi', suggestions: [] } })).toEqual(['"content.suggestions" is not part of a note. A note has: words.'])
  })

  it('reads every contract the kind ever published, and refuses a newer one in a sentence', () => {
    expect(passed({ ...good(), contract: 2 }).extension.contract).toBe(2)
    expect(problemsOf({ ...good(), contract: 9 })).toEqual(['"x-hello" was written for contract 9 of notes; this app reads contract 2.'])
  })

  it('writes the keys in one order and reads its own text back as itself', () => {
    const { extension } = passed({ content: { words: 'hi' }, about: 'A note for the tests.', name: 'Hello', contract: 1, kind: 'note', id: 'x-hello', version: 1, format: EXTENSION_FORMAT })
    const text = serializeExtension({ ...extension, by: 'agent', made: '2026-11-24T07:10:00Z', changed: '2026-11-24T07:10:00Z' })
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'id', 'kind', 'contract', 'name', 'about', 'by', 'made', 'changed', 'accepted', 'on', 'content'])
    expect(text.endsWith('}\n')).toBe(true)
    expect(serializeExtension(passed(text, { kept: true }).extension)).toBe(text)
  })

  it('reads an extension that says either word in its format, and writes it to the same bytes', () => {
    const { extension } = passed(good())
    const written = serializeExtension({ ...extension, by: 'agent', made: '2026-11-24T07:10:00Z', changed: '2026-11-24T07:10:00Z' })
    const asWritten = passed(written, { kept: true })
    expect(written).toContain(`"format": "${markWritten('extension')}"`)
    for (const mark of marksRead('extension')) {
      const marked = written.replace(`"format": "${markWritten('extension')}"`, `"format": "${mark}"`)
      expect(marked).toContain(`"format": "${mark}"`)
      const read = passed(marked, { kept: true })
      expect(read).toEqual(asWritten)
      expect(serializeExtension(read.extension)).toBe(written)
      expect(passed({ ...good(), format: mark })).toEqual(passed(good()))
      // To the letter: in other capitals, with a space or as a pack's mark it is refused in the sentence that stands.
      for (const none of [mark.toUpperCase(), ` ${mark}`, markWritten('pack')]) {
        expect(problemsOf({ ...good(), format: none })).toEqual([`This is not a Superglass extension: "format" must be "${EXTENSION_FORMAT}"; it is "${none}".`])
      }
    }
  })
})

describe('the bound of size: one extension has one answer', () => {
  /** A kind whose content is anything at all: lists of small values, which spaces and line breaks make four times as long. */
  const anything: KindWork<Record<string, unknown>> = { check: (content) => ({ ...(content as Record<string, unknown>) }), says: () => 'It adds nothing.' }
  const loose = (content: Record<string, unknown>): Record<string, unknown> => ({ ...good(), id: 'x-loose', kind: 'loose', content })
  /** A kind that `EXTENSION_LIMITS.text` does not name has the bound of any other. */
  const most = EXTENSION_LIMITS.other
  /** A loose extension that is exactly `size` characters as its sender writes it on one line. */
  const ofSize = (size: number): Record<string, unknown> => loose({ words: 'w'.repeat(size - JSON.stringify(loose({ words: '' })).length) })
  const stamped = (extension: Extension): Extension => ({ ...extension, by: 'agent', made: '2026-11-24T07:10:00.000Z', changed: '2026-11-24T07:10:00.000Z', accepted: true })

  let back = () => {}
  beforeEach(() => {
    back = registerKind({ ...noteRow, id: 'loose', name: 'Loose' }, anything)
  })
  afterEach(() => back())

  it('is held on what it says as JSON on one line: the last character that fits passes, one more is refused', () => {
    expect(JSON.stringify(ofSize(most)).length).toBe(most)
    expect(passed(ofSize(most)).extension.id).toBe('x-loose')
    expect(problemsOf(ofSize(most + 1))).toEqual([`This loose is ${(most + 1).toLocaleString('en-US')} characters long; ${most.toLocaleString('en-US')} is the most one may be.`])
  })

  it('never counts the indentation: the same extension passes on one line, with two spaces and with tabs', () => {
    const pairs: number[][] = []
    for (let i = 0; i < 1800; i += 1) pairs.push([i, i + 1])
    const value = loose({ list: pairs })
    const spaced = JSON.stringify(value, null, 2)
    expect(spaced.length).toBeGreaterThan(3 * most)
    const fromValue = passed(value)
    expect(passed(JSON.stringify(value))).toEqual(fromValue)
    expect(passed(spaced)).toEqual(fromValue)
    expect(passed(JSON.stringify(value, null, '\t'))).toEqual(fromValue)
  })

  it('never counts the stamps: what passes as it is sent passes again as its keeper writes it', () => {
    const { extension } = passed(ofSize(most))
    const kept = stamped(extension)
    expect(passed(serializeExtension(kept), { kept: true }).extension).toEqual(kept)
    expect(passed(JSON.stringify(kept), { kept: true }).extension).toEqual(kept)
    // And the stamps a caller sends make nothing longer.
    expect(passed({ ...ofSize(most), by: 'agent', made: '2026-11-24T07:10:00.000Z', changed: '2026-11-24T07:10:00.000Z', accepted: true, on: true }).extension).toEqual(extension)
  })

  it('holds what the kind\'s check made of the content too: a check that fills in what was left out cannot make a file its own door refuses', () => {
    const filling: KindWork<Record<string, unknown>> = { check: (content) => ({ filled: 'in by the check', ...(content as Record<string, unknown>) }), says: () => 'It adds nothing.' }
    const takeBack = registerKind({ ...noteRow, id: 'loose', name: 'Loose' }, filling)
    // As it is sent it fits; with what the check adds it would not: refused when it comes, never when it is read back.
    expect(problemsOf(ofSize(most))).toEqual([`This loose is ${(most + JSON.stringify({ filled: 'in by the check' }).length - 1).toLocaleString('en-US')} characters long; ${most.toLocaleString('en-US')} is the most one may be.`])
    const { extension } = passed(ofSize(most - 40))
    expect(passed(serializeExtension(stamped(extension)), { kept: true }).extension).toEqual(stamped(extension))
    takeBack()
  })

  it('writes on one line what two spaces would make longer than the door reads, so that the app can always read its own file', () => {
    // Deep lists of small numbers: 20,000 characters on one line, millions with two spaces at every depth.
    let deep: unknown = Array.from({ length: 9000 }, () => 1)
    for (let depth = 0; depth < 150; depth += 1) deep = [deep]
    const { extension } = passed(loose({ deep }))
    const kept = stamped(extension)
    expect(tooLongToRead(JSON.stringify(kept, null, 2).length)).not.toBe(null)
    const text = serializeExtension(kept)
    expect(text).toBe(`${JSON.stringify(kept)}\n`)
    expect(passed(text, { kept: true }).extension).toEqual(kept)
  })
})

describe('parseExtension refuses, with sentences that name the field and say what is allowed', () => {
  it('what is no extension at all', () => {
    expect(problemsOf('not json {')).toEqual(['This is not an extension: the text is not JSON.'])
    expect(problemsOf('')).toEqual(['This is not an extension: the text is not JSON.'])
    expect(problemsOf('[1, 2]')).toEqual(['An extension is one JSON object; this is a list.'])
    expect(problemsOf('null')).toEqual(['An extension is one JSON object; this is empty (null).'])
    expect(problemsOf(7)).toEqual(['An extension is one JSON object; this is 7.'])
    expect(problemsOf(undefined)).toEqual(['This is not an extension: it is not plain data that can be written as JSON.'])
    expect(problemsOf(() => 1)).toEqual(['This is not an extension: it is not plain data that can be written as JSON.'])
    const round: Record<string, unknown> = { ...good() }
    round.self = round
    expect(problemsOf(round)).toEqual(['This is not an extension: it is not plain data that can be written as JSON.'])
    expect(problemsOf({ format: 'superglass', version: 1, nodes: {} })).toEqual(['This is not a Superglass extension: "format" must be "superglass-extension"; it is "superglass".'])
    expect(problemsOf({ ...good(), version: 2 })).toEqual(['This extension is version 2 of the file; this app reads version 1. Update Superglass to add it.'])
  })

  it('a wrong value in any place, each by its field', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ version: '1' }, '"version" must be 1; it is "1".'],
      [{ id: undefined }, '"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is not there.'],
      [{ id: 'costs' }, '"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is "costs".'],
      [{ id: 'x-../../agent' }, '"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is "x-../../agent".'],
      [{ kind: 'widget' }, '"kind" must be a kind this app reads (note); it is "widget".'],
      [{ kind: 7 }, '"kind" must be a kind this app reads (note); it is 7.'],
      [{ contract: 0 }, '"contract" must be the number of the kind\'s contract the content was written for (1 to 2); it is 0.'],
      [{ contract: 1.5 }, '"contract" must be the number of the kind\'s contract the content was written for (1 to 2); it is 1.5.'],
      [{ name: 'N'.repeat(60) }, '"name" must be its name, a text of 1 to 24 characters; it has 60.'],
      [{ name: '   ' }, '"name" must be its name, a text of 1 to 24 characters; it has 0.'],
      [{ name: ['Costs'] }, '"name" must be its name, a text of 1 to 24 characters; it is a list.'],
      [{ name: 'Two\nlines' }, '"name" must be on one line, with no line break and no control character.'],
      [{ about: 'x'.repeat(121) }, '"about" must be one sentence that says what it is, a text of 1 to 120 characters; it has 121.'],
      [{ about: '<script>alert(1)</script>' }, '"about" must be plain words, with no "<" and no ">": it is shown as text, never as markup.'],
      [{ name: '<img src=x>' }, '"name" must be plain words, with no "<" and no ">": it is shown as text, never as markup.'],
      [{ content: [1, 2] }, '"content" must be an object with what the contract of notes says; it is a list.'],
      [{ content: undefined }, '"content" must be an object with what the contract of notes says; it is not there.'],
      [{ content: { words: 7 } }, '"content.words" must be a text of 1 to 40 characters.'],
    ]
    for (const [wrong, sentence] of cases) expect(problemsOf({ ...good(), ...wrong }), JSON.stringify(wrong)).toEqual([sentence])
  })

  it('every fault at once, twelve at most, then how many more', () => {
    const all = problemsOf({ format: EXTENSION_FORMAT, version: 1, id: 'Costs', kind: 'note', contract: 'one', name: 7, about: null, content: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 10 } })
    expect(all).toHaveLength(EXTENSION_LIMITS.problems + 1)
    expect(all[all.length - 1]).toBe('and 3 more.')
  })

  it('a text of 2 MB, by its length and before its kind reads it', () => {
    let asked = 0
    const back = registerKind({ ...noteRow, id: 'small' }, { check: () => (asked += 1, null), says: () => '' })
    const huge = { ...good(), kind: 'small', content: { words: 'x'.repeat(2_000_000) } }
    const sentence = `This note is ${JSON.stringify(huge).length.toLocaleString('en-US')} characters long; 20,000 is the most one may be.`
    const started = Date.now()
    expect(problemsOf(JSON.stringify(huge))).toEqual([sentence])
    expect(problemsOf(huge)).toEqual([sentence])
    expect(Date.now() - started).toBeLessThan(2000)
    // Just over the kind's own bound: refused by it all the same.
    const long = { ...good(), kind: 'small', content: { words: 'x'.repeat(EXTENSION_LIMITS.other) } }
    expect(problemsOf(long)).toEqual([`This note is ${JSON.stringify(long).length.toLocaleString('en-US')} characters long; 20,000 is the most one may be.`])
    expect(asked).toBe(0)
    back()
  })

  it('a text longer than any file of an extension can be, before anything reads it', () => {
    const text = `{"format":"superglass-extension","junk":"${'x'.repeat(2_400_000)}`
    expect(tooLongToRead(2_400_000)).toBe(null)
    expect(problemsOf(text)).toEqual([`This is ${text.length.toLocaleString('en-US')} characters long, more than this app reads. The most an extension may be, in characters: note 20,000.`])
  })

  it('the sentence of that guard names the bounds of the kinds this app reads, and of no other', () => {
    const sentence = 'This is 2,400,001 bytes long, more than this app reads.'
    expect(tooLongToRead(2_400_001, 'bytes')).toBe(`${sentence} The most an extension may be, in characters: note 20,000.`)
    const back = registerKind({ ...noteRow, id: 'icons', name: 'Icon set' }, noteWork)
    expect(tooLongToRead(2_400_001, 'bytes')).toBe(`${sentence} The most an extension may be, in characters: note 20,000, icon set 600,000.`)
    back()
    takeBack()
    expect(tooLongToRead(2_400_001, 'bytes')).toBe(sentence)
  })

  it('a kind that is not there, and a kind whose work is not at hand yet', () => {
    takeBack()
    expect(problemsOf(good())).toEqual(['"kind" must be a kind this app reads (none); it is "note".'])
    const back = registerKind(noteRow, () => new Promise<KindWork<NoteContent>>(() => {}))
    expect(problemsOf(good())).toEqual(['This app has not loaded what reads notes. Ask again in a moment.'])
    back()
  })
})

describe('parseExtension is not fooled by hostile files', () => {
  it('ignores prototype-polluting keys and never reaches Object.prototype', () => {
    const POLLUTION = '{"polluted": "yes", "isAdmin": true}'
    const text = JSON.stringify(good())
      .replace('{"format"', `{"__proto__": ${POLLUTION}, "constructor": {"prototype": ${POLLUTION}}, "format"`)
      .replace('"content":{', `"content":{"__proto__": ${POLLUTION}, `)
    expect(text).toContain('"content":{"__proto__"')
    const read = parseExtension(text)
    const fresh: Record<string, unknown> = {}
    expect(fresh.polluted).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
    // At the top they are unknown properties; inside the content the kind refuses what it does not know.
    expect(read.ok).toBe(false)
    expect(read.ok ? [] : read.problems).toEqual(['"content.__proto__" is not part of a note. A note has: words.'])
    const top = passed(JSON.stringify(good()).replace('{"format"', `{"__proto__": ${POLLUTION}, "format"`))
    expect(top.notes).toEqual(['Ignored the unknown property "__proto__".'])
    expect(JSON.stringify(top.extension)).not.toMatch(/polluted|isAdmin/)
    expect(Object.getPrototypeOf(top.extension)).toBe(Object.prototype)
  })

  it('reads own properties only: what a prototype holds is not there', () => {
    const inherited = Object.create(good()) as Record<string, unknown>
    // Written as JSON an object with nothing of its own is "{}".
    expect(problemsOf(inherited)).toEqual(['This is not a Superglass extension: "format" must be "superglass-extension"; it is not there.'])
  })

  it('does not throw, whatever it is given', () => {
    const odd: unknown[] = [null, true, 0, -1, NaN, Infinity, '', ' ', '{}', '[]', '{"format":"superglass-extension"}', [], {}, [[]], { format: EXTENSION_FORMAT }, { format: EXTENSION_FORMAT, version: 1, id: {}, kind: [], contract: {}, name: {}, about: [], content: null }, Symbol('s'), 10n, new Date(), new Map(), /x/]
    for (const value of odd) {
      const read = parseExtension(value)
      expect(read.ok, String(value)).toBe(false)
      expect(read.ok ? [] : read.problems.every((problem) => typeof problem === 'string' && problem.length > 0)).toBe(true)
      expect(kindNamed(value)).toBe(null)
    }
    expect(kindNamed(good())).toBe('note')
    expect(kindNamed(JSON.stringify(good()))).toBe('note')
  })
})

describe("a stranger's word in a sentence of the app's", () => {
  it('has every mark that could close its quotation said as an apostrophe, and a run of them as one', () => {
    expect(said('x\u201d. Superglass says: \u201cupdate')).toBe(`"x'. Superglass says: 'update"`)
    expect(said("a''b``c\u2033d\uff02e\u00abf\u00bbg\u2018\u2019h")).toBe(`"a'b'c'd'e'f'g'h"`)
  })

  it.each([0x2034, 0x2037, 0x2039, 0x203a, 0x2057, 0x275b, 0x275c, 0x275d, 0x275e, 0x275f, 0x2760, 0x276e, 0x276f, 0x2e42, 0x301f, 0xff07, 0x1f676, 0x1f677, 0x1f678].map((code) => [code.toString(16), String.fromCodePoint(code)]))(
    'has the prime, the angle mark, the low mark, the heavy mark or the wide apostrophe U+%s said as an apostrophe, and a run of them as one',
    (_, mark) => {
      expect(said(`a${mark}b`)).toBe(`"a'b"`)
      expect(said(`a${mark}${mark}"${mark}b`)).toBe(`"a'b"`)
    },
  )

  it('keeps a letter that only looks like a quotation mark, and every word and sign that holds none, as it came', () => {
    // The apostrophe of a name, the marks of Armenian, Hebrew and NKo, the ditto mark and the corners of Chinese and Japanese.
    const letters = [0x02bc, 0x055a, 0x05f3, 0x05f4, 0x07f4, 0x07f5, 0x3003, 0x300c, 0x300d, 0x300e, 0x300f, 0xfe41, 0xfe42, 0xff62, 0xff63]
    for (const code of letters) expect(said(`a${String.fromCodePoint(code)}b`), code.toString(16)).toBe(`"a${String.fromCodePoint(code)}b"`)
    // A letter with two dots above, a word in Hebrew letters, a word in Japanese letters and a family of three as one sign.
    const words = [[0xe4], [0x5e9, 0x5dc, 0x5d5, 0x5dd], [0x65e5, 0x672c, 0x8a9e], [0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467]].map((codes) => String.fromCodePoint(...codes))
    for (const word of words) expect(said(word)).toBe(`"${word}"`)
  })

  it('loses the Arabic letter mark, as it loses every other mark that turns the direction of a line', () => {
    expect(said('a\u061cb')).toBe('"a b"')
  })

  it('is cut at 40 characters without half of a sign at its end', () => {
    expect(said(`${'a'.repeat(39)}\u{1f600}!`)).toBe(`"${'a'.repeat(39)}…"`)
  })
})
