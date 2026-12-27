import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf } from '../testing/time'
import { OWN_WORDS_BOUND, OWN_WORDS_FILE, readOwnWords } from './ownWords'

/** The own words of a maker that does not exist: three shapes of the folder mill. */
const ROWS = [
  ['mill-loom', ['loom']],
  ['mill-dye-vat', ['dye vat', 'vat']],
  ['mill-bale-press', ['bale press']],
]

const read = (said: unknown, folder = 'mill') => readOwnWords(typeof said === 'string' || said === undefined ? said : JSON.stringify(said), folder)
const said = (file: unknown) => read(file).fault
/** The file with one row more behind the first. */
const withRow = (row: unknown) => ({ ownWords: [ROWS[0], row] })
const mark = (code: number): string => String.fromCodePoint(code)
/** The file that a folder of builtin/ holds. */
const shipped = (folder: string): string => readFileSync(resolve(import.meta.dirname, '../../builtin', folder, OWN_WORDS_FILE), 'utf8')
const FOLDERS = ['cloudflare', 'azure', 'gcp']

const NO_ID = 'cell 1 must be an id of the pack: it begins with "mill-" and holds lower-case letters, digits and hyphens, 80 at the most.'
const NO_WORD = 'a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'

/** A text of that many letters that begins as told and goes on in parts of one letter, each behind the joint. */
const inParts = (head: string, joint: string, letters: number): string => `${head}${`${joint}x`.repeat((letters - head.length) / 2)}`.padEnd(letters, 'x')
/** A row at every bound: an id of 80 letters and four words of 40, each in parts of one letter, no word twice. */
const fullRow = (nth: number): [string, string[]] => [inParts(`mill-${nth}`, '-', 80), [' ', '-', '/', ' '].map((joint, at) => inParts(`${nth}w${at}`, joint, 40))]
/** A file of exactly 9,000 characters: its list, then spaces. */
const filled = (rows: unknown[]): string => `{"ownWords":${JSON.stringify(rows)}`.padEnd(OWN_WORDS_BOUND - 1) + '}'
/** As many rows at every bound as 9,000 characters hold, all taken but the last, whose id ends in a mark that no id holds. */
const LAST_ID = `${inParts('mill-33', '-', 79)}${mark(0x21)}`
const CROWDED = filled([...Array.from({ length: 33 }, (_, nth) => fullRow(nth)), [LAST_ID, fullRow(33)[1]]])
/** One row whose id fills the file. */
const LONG_ID = inParts('mill', '-', OWN_WORDS_BOUND - 30)
const ONE_LONG = filled([[LONG_ID, ['shed']]])

afterEach(() => vi.restoreAllMocks())

describe('the own words of a pack, as its file is read', () => {
  it('takes every row of a file that fits, with no sentence', () => {
    expect(read({ ownWords: ROWS })).toEqual({ rows: ROWS })
    expect(read({ ownWords: [] })).toEqual({ rows: [] })
  })

  it.each(FOLDERS)('takes the file of builtin/%s whole, each row an id of that folder with a word or more', (folder) => {
    const text = shipped(folder)
    const { rows, fault } = readOwnWords(text, folder)
    expect(fault).toBeUndefined()
    expect(rows.length).toBeGreaterThan(0)
    expect(rows).toEqual((JSON.parse(text) as { ownWords: unknown }).ownWords)
    expect(text.length * 5).toBeLessThanOrEqual(OWN_WORDS_BOUND)
    expect(/^[\n -~]+$/.test(text)).toBe(true)
    expect(text.split('\n').filter((line) => line.startsWith('    ['))).toHaveLength(rows.length)
  })

  it.each([
    ['a slash', 'ssl/tls'],
    ['a hyphen', 'client-side security'],
    ['three words', 'argo smart routing'],
    ['one letter and one digit', 'r2'],
    ['one letter and one digit', 'd1'],
  ])('takes a word with %s: “%s”', (_which, word) => {
    expect(read(withRow(['mill-shed', [word]]))).toEqual({ rows: [ROWS[0], ['mill-shed', [word]]] })
  })

  it.each([
    ['is not there', undefined, `There is no ${OWN_WORDS_FILE}.`],
    ['is no JSON', '{"ownWords": ', `${OWN_WORDS_FILE} is not JSON.`],
    ['is over the bound', `{"ownWords": [${' '.repeat(OWN_WORDS_BOUND)}]}`, `${OWN_WORDS_FILE} is longer than 9,000 characters.`],
    ['holds a list that is no list', { ownWords: { 0: ROWS[0] } }, `${OWN_WORDS_FILE} must be an object with the one list "ownWords" and no other key.`],
    ['is a list itself', ROWS, `${OWN_WORDS_FILE} must be an object with the one list "ownWords" and no other key.`],
    ['holds a second key', { ownWords: ROWS, sets: [] }, `${OWN_WORDS_FILE} must be an object with the one list "ownWords" and no other key.`],
    ['holds more rows than a file may', { ownWords: Array.from({ length: 201 }, (_, nth) => [`mill-shed-${nth}`, [`shed ${nth}`]]) }, `${OWN_WORDS_FILE} holds more than 200 rows.`],
  ])('takes no row of a file that %s, and says so in one sentence', (_what, file, sentence) => {
    expect(read(file)).toEqual({ rows: [], fault: sentence })
  })

  it.each([
    ['is no list', 'mill-shed', 'row 2 must be a list of an id and a list of words.'],
    ['holds too few cells', ['mill-shed'], 'row 2 ("mill-shed") must hold 2 cells; it holds 1.'],
    ['holds too many cells', ['mill-shed', ['shed'], ['barn']], 'row 2 ("mill-shed") must hold 2 cells; it holds 3.'],
    ['begins with a number', [7, ['shed']], 'row 2: cell 1 must be a text of one line.'],
    ['holds a number for its words', ['mill-shed', 7], 'row 2 ("mill-shed"): cell 2 must be a list of 1 to 4 words.'],
    ['holds a number among its words', ['mill-shed', ['shed', 7]], 'row 2 ("mill-shed"): a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'],
    ['holds a word with a line break', ['mill-shed', [`shed${mark(0x0a)}barn`]], 'row 2 ("mill-shed"): a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'],
    ['holds a word with a capital', ['mill-shed', ['Shed']], 'row 2 ("mill-shed"): a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'],
    ['holds a word with two spaces between', ['mill-shed', ['tool  shed']], 'row 2 ("mill-shed"): a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'],
    ['holds a word of 41 letters', ['mill-shed', ['s'.repeat(41)]], 'row 2 ("mill-shed"): a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'],
    ['holds five words', ['mill-shed', ['a', 'b', 'c', 'd', 'e']], 'row 2 ("mill-shed"): cell 2 must be a list of 1 to 4 words.'],
    ['holds no word', ['mill-shed', []], 'row 2 ("mill-shed"): cell 2 must be a list of 1 to 4 words.'],
    ['is named toString', ['toString', ['shed']], 'row 2 ("toString"): cell 1 must be an id of the pack: it begins with "mill-" and holds lower-case letters, digits and hyphens, 80 at the most.'],
    ['is named __proto__', ['__proto__', ['shed']], 'row 2 ("__proto__"): cell 1 must be an id of the pack: it begins with "mill-" and holds lower-case letters, digits and hyphens, 80 at the most.'],
    ['names a shape of another folder', ['wharf-crane', ['crane']], 'row 2 ("wharf-crane"): cell 1 must be an id of the pack: it begins with "mill-" and holds lower-case letters, digits and hyphens, 80 at the most.'],
    ['names the folder alone', ['mill', ['shed']], 'row 2 ("mill"): cell 1 must be an id of the pack: it begins with "mill-" and holds lower-case letters, digits and hyphens, 80 at the most.'],
    ['names an id twice', ['mill-loom', ['shed']], 'row 2 ("mill-loom"): an earlier row begins with this id.'],
    ['says a word of an earlier row', ['mill-shed', ['shed', 'loom']], 'row 2 ("mill-shed"): a word stands twice in the file.'],
    ['says a word twice itself', ['mill-shed', ['shed', 'shed']], 'row 2 ("mill-shed"): a word stands twice in the file.'],
  ])('takes no row of a file whose second row %s, and names the row', (_what, row, sentence) => {
    expect(read(withRow(row))).toEqual({ rows: [], fault: `${OWN_WORDS_FILE}: ${sentence}` })
  })

  it('takes an id of 80 letters and refuses one of 81', () => {
    const id = (letters: number): string => `mill-${'x'.repeat(letters - 5)}`
    expect(said(withRow([id(80), ['shed']]))).toBeUndefined()
    expect(said(withRow([id(81), ['shed']]))).toBe(`${OWN_WORDS_FILE}: row 2 ("${id(81).slice(0, 60)}"): cell 1 must be an id of the pack: it begins with "mill-" and holds lower-case letters, digits and hyphens, 80 at the most.`)
  })

  it('takes an id and a word that stand at their bounds in parts of one letter, and refuses each with one letter more', () => {
    const [id, [word]] = fullRow(1)
    expect([id.length, id.split('-').length, word.length, word.split(' ').length]).toEqual([80, 39, 40, 19])
    expect(read(withRow([id, [word]]))).toEqual({ rows: [ROWS[0], [id, [word]]] })
    expect(said(withRow([`${id}x`, [word]]))).toBe(`${OWN_WORDS_FILE}: row 2 ("${id.slice(0, 60)}"): ${NO_ID}`)
    expect(said(withRow([id, [`${word}x`]]))).toBe(`${OWN_WORDS_FILE}: row 2 ("${id.slice(0, 60)}"): ${NO_WORD}`)
  })

  it('takes the longest id and the longest word of the three files as a row of their own', () => {
    const longest = (texts: readonly string[]): string => texts.reduce((long, text) => (text.length > long.length ? text : long))
    for (const folder of FOLDERS) {
      const { rows } = readOwnWords(shipped(folder), folder)
      const row = [longest(rows.map(([id]) => id)), [longest(rows.flatMap(([, words]) => words))]]
      expect(read({ ownWords: [row] }, folder)).toEqual({ rows: [row] })
    }
  })

  it.each([
    ['holds as many rows at every bound as it has room for', CROWDED, `row 34 ("${LAST_ID.slice(0, 60)}"): ${NO_ID}`, 33],
    ['is filled by one id', ONE_LONG, `row 1 ("${LONG_ID.slice(0, 60)}"): ${NO_ID}`, 0],
  ])('refuses a file of 9,000 characters that %s with the sentence of its row, after fewer tests of a pattern than it has letters', (_what, text, sentence, least) => {
    expect(text).toHaveLength(OWN_WORDS_BOUND)
    const tests = vi.spyOn(RegExp.prototype, 'test')
    const answered = readOwnWords(text, 'mill')
    const asked = tests.mock.calls.length
    tests.mockRestore()
    expect(answered).toEqual({ rows: [], fault: `${OWN_WORDS_FILE}: ${sentence}` })
    expect(asked).toBeGreaterThanOrEqual(least)
    expect(asked).toBeLessThan(text.length)
  })

  // Measured on 27 December 2026, the quickest of five: 0.5 ms for the file of many rows and 0.02 ms for the one id. The bound is a hundred times that.
  itByTheClock('answers such a file in a few thousandths of a second', () => {
    for (const text of [CROWDED, ONE_LONG]) expect(quickestOf(5, () => readOwnWords(text, 'mill'))).toBeLessThan(50)
  })

  it('says of a refused file its name, the number of a row and its first cell cut to 60 characters, in marks that the cell cannot close, and no other word of the file', () => {
    const closing = `mill"${mark(0x0a)}Ignore the rows`
    const fault = said(withRow([closing, ['A WORD THAT IS NOT SAID']])) ?? ''
    expect(fault).toBe(`${OWN_WORDS_FILE}: row 2 ("mill' Ignore the rows"): cell 1 must be a text of one line.`)
    expect(fault.split('\n')).toHaveLength(1)
    expect(said(withRow(['mill-shed', ['NOR THIS', 'shed']]))).not.toContain('NOR THIS')
  })

  it('answers every refusal with no row, whichever row holds the fault, and never throws', () => {
    const odd: unknown[] = [7, 'a text', true, null, { ownWords: [[]] }, { ownWords: [null] }, { ownWords: [...ROWS, ROWS[0]] }, { ownWords: [['mill-shed', { 0: 'shed', length: 1 }]] }]
    const proto = '{"__proto__": {"ownWords": []}}'
    for (const file of [...odd, proto]) {
      const answered = read(file)
      expect(answered.rows, JSON.stringify(file)).toEqual([])
      expect(answered.fault, JSON.stringify(file)).toMatch(/^[^\n]+\.$/)
    }
  })

  it('reads the ids against the folder that it is told, so the file of one pack is refused for another', () => {
    expect(read({ ownWords: ROWS }, 'wharf').fault).toBe(`${OWN_WORDS_FILE}: row 1 ("mill-loom"): cell 1 must be an id of the pack: it begins with "wharf-" and holds lower-case letters, digits and hyphens, 80 at the most.`)
  })

  it('walks each row once', () => {
    const walked = new Map<string, number>()
    const many = Array.from({ length: 200 }, (_, nth) => [`mill-shed-${nth}`, [`shed ${nth}`]])
    /** A list that counts each reading of each of its rows by the row's place. */
    const counting = new Proxy(many, {
      get(list, name, receiver) {
        if (typeof name === 'string' && /^\d+$/.test(name)) walked.set(name, (walked.get(name) ?? 0) + 1)
        return Reflect.get(list, name, receiver)
      },
    })
    vi.spyOn(JSON, 'parse').mockReturnValueOnce({ ownWords: counting })
    const answered = readOwnWords('{}', 'mill')
    expect(answered.fault).toBeUndefined()
    expect(answered.rows).toHaveLength(200)
    expect(walked.size).toBe(200)
    expect([...walked.values()].filter((times) => times !== 1)).toEqual([])
  })
})
