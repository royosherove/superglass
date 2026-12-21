import { describe, expect, it, vi } from 'vitest'
import { unitsLookedAt } from '../../art/testing/lookedAt'
import { marksRead, markWritten } from '../../model/formatMarks'
import { passedOver } from './card'
import { ORIGIN_FOLDER, ORIGIN_LIMITS, originFile, originLine, originSaid, partsOf, readOrigin, readPackFrom, writeOrigin } from './origin'
import type { PackFrom } from './manifest'
import type { PackOrigin } from './origin'
import { setFilesMost } from './packIconSet'
import { ADDRESS_MOST, readPackAddresses, readPackSource } from './source'
import type { PackSource } from './source'

const COMMIT = '1a2b3c4d'.repeat(5)
const SHA = 'ab'.repeat(32)

function source(typed: string): PackSource {
  const read = readPackSource(typed)
  if ('refused' in read) throw new Error(`${typed} was refused: ${read.refused}`)
  return read
}

const ORIGIN: PackOrigin = {
  from: source('acme/icons@v1.0'),
  folder: 'uml',
  commit: COMMIT,
  at: '2026-12-06T07:00:00.000Z',
  files: [
    { path: 'superglass-pack.json', bytes: 277, sha256: SHA },
    { path: 'icons/crate.svg', bytes: 440, sha256: SHA },
    { path: 'shapes/router.json', bytes: 269, sha256: SHA },
    { path: 'shapes/router.svg', bytes: 959, sha256: SHA },
  ],
}

/** The text of the note above; a failure of the case where the writer answers none. */
function written(origin: PackOrigin = ORIGIN): string {
  const text = writeOrigin(origin)
  if (text === null) throw new Error('the note was not written')
  return text
}

/** The note above with some of its values changed, as one line of JSON. */
function note(changes: Record<string, unknown> = {}): string {
  return JSON.stringify({ ...JSON.parse(written()), ...changes })
}

/** A note whose one row of files has these values. */
function row(values: Record<string, unknown>): string {
  return note({ files: [{ path: 'icons/crate.svg', bytes: 440, sha256: SHA, ...values }] })
}

function faultsOf(text: string): string[] {
  const read = readOrigin(text)
  return read.ok ? [] : read.faults
}

const TOO_MANY_BYTES = ['The note of where a pack came from is more than 400,000 bytes, so it was not read.']

describe('the note of where a pack came from', () => {
  it('writes a note and reads it back the same', () => {
    const text = written()
    expect(text).toBe(
      [
        '{',
        '  "format": "superglass-pack-origin",',
        '  "version": 1,',
        '  "host": "github.com",',
        '  "owner": "acme",',
        '  "repo": "icons",',
        '  "folder": "uml",',
        '  "asked": "v1.0",',
        `  "commit": "${COMMIT}",`,
        '  "at": "2026-12-06T07:00:00.000Z",',
        '  "files": [',
        `    {"path":"superglass-pack.json","bytes":277,"sha256":"${SHA}"},`,
        `    {"path":"icons/crate.svg","bytes":440,"sha256":"${SHA}"},`,
        `    {"path":"shapes/router.json","bytes":269,"sha256":"${SHA}"},`,
        `    {"path":"shapes/router.svg","bytes":959,"sha256":"${SHA}"}`,
        '  ]',
        '}',
        '',
      ].join('\n'),
    )
    expect(readOrigin(text)).toEqual({ ok: true, origin: ORIGIN })
    for (const origin of [{ ...ORIGIN, from: source('Acme/My.Icons_2') }, { ...ORIGIN, from: source(`acme/icons@${COMMIT}`), commit: SHA }, { ...ORIGIN, files: [] }, { ...ORIGIN, folder: 'packs/sets/er/deep' }]) {
      expect(readOrigin(written(origin))).toEqual({ ok: true, origin })
    }
  })

  it('writes no note that it would not read back', () => {
    expect(writeOrigin({ ...ORIGIN, commit: 'HEAD' })).toBeNull()
    expect(writeOrigin({ ...ORIGIN, files: [{ path: '../agent.json', bytes: 1, sha256: SHA }] })).toBeNull()
    // A pack at every bound at once, each name as long as a name may be, makes a note past the note's own bound.
    const longest = (count: number, folder: string, ending: string): PackOrigin['files'] => Array.from({ length: count }, (_, at) => ({ path: `${folder}/${String(at).padEnd(80, 'a')}.${ending}`, bytes: 8_000, sha256: SHA }))
    const pictures = longest(2_000, 'icons', 'svg')
    expect(writeOrigin({ ...ORIGIN, files: pictures })).not.toBeNull()
    expect(writeOrigin({ ...ORIGIN, files: [...pictures, ...longest(200, 'shapes', 'json'), ...longest(200, 'shapes', 'svg')] })).toBeNull()
  })

  it('reads a note that says either word in its format, and writes it to the same bytes', () => {
    const text = written()
    const asWritten = readOrigin(text)
    expect(asWritten.ok).toBe(true)
    for (const mark of marksRead('origin')) {
      const marked = text.replace(`"format": "${markWritten('origin')}"`, `"format": "${mark}"`)
      expect(marked).toContain(`"format": "${mark}"`)
      const read = readOrigin(marked)
      expect(read).toEqual(asWritten)
      expect(read.ok && writeOrigin(read.origin)).toBe(text)
      // To the letter: in other capitals or with a space it is no note.
      for (const none of [mark.toUpperCase(), `${mark} `]) {
        expect(faultsOf(note({ format: none }))).toEqual([`This is not a note of where a pack came from: "format" must be "${markWritten('origin')}"; it is "${none}".`])
      }
    }
  })

  it('refuses a note that is no JSON, no object, of another format or of a later version', () => {
    expect(faultsOf('{')).toEqual(['The note of where a pack came from is not JSON, so it was not read.'])
    expect(faultsOf('')).toEqual(['The note of where a pack came from is not JSON, so it was not read.'])
    expect(faultsOf('[]')).toEqual(['The note of where a pack came from must be one JSON object; it is a list.'])
    expect(faultsOf(note({ format: 'superglass-pack' }))).toEqual(['This is not a note of where a pack came from: "format" must be "superglass-pack-origin"; it is "superglass-pack".'])
    expect(faultsOf(note({ version: 2 }))).toEqual(['This note is version 2; this app reads version 1. Update Superglass to read it.'])
    expect(faultsOf(note({ version: '1' }))).toEqual(['"version" must be 1; it is "1".'])
  })

  it('takes a commit only as 40 or 64 hexadecimal digits, a time only in its one form, a host only github.com', () => {
    expect(readOrigin(note({ commit: 'ab'.repeat(32) })).ok).toBe(true)
    for (const commit of [COMMIT.slice(1), `${COMMIT}0`, COMMIT.toUpperCase(), `${COMMIT.slice(1)}g`, 'HEAD', 40, null]) {
      expect(faultsOf(note({ commit })), String(commit)).toEqual([expect.stringMatching(/^"commit" must be a commit's 40 or 64 hexadecimal digits in lower case; it is /)])
    }
    for (const at of ['2026-12-06', '2026-12-06T07:00:00Z', '2026-12-06T09:00:00.000+02:00', '2026-13-06T07:00:00.000Z', '06 Dec 2026 07:00:00 GMT', 1796540400000, null]) {
      expect(faultsOf(note({ at })), String(at)).toEqual([expect.stringMatching(/^"at" must be a time written like 2026-12-06T08:00:00\.000Z; it is /)])
    }
    for (const host of ['gitlab.com', 'GitHub.com', 'github.com.', null]) {
      expect(faultsOf(note({ host })), String(host)).toEqual([expect.stringMatching(/^"host" must be "github\.com"; it is /)])
    }
  })

  it('takes the two names and what was asked only as an address has them, written as the app writes them', () => {
    expect(readOrigin(note({ asked: null })).ok).toBe(true)
    expect(faultsOf(note({ owner: 'ac me' }))).toEqual([expect.stringMatching(/^"owner", "repo" and "asked" must name a repository on GitHub\. The address has a space/)])
    expect(faultsOf(note({ asked: '--upload-pack=touch' }))).toEqual([expect.stringMatching(/^"owner", "repo" and "asked" must name a repository on GitHub\. After @ stands/)])
    for (const changes of [{ repo: 'icons.git' }, { repo: 'icons@v2' }, { owner: 'github.com/acme' }, { asked: COMMIT.toUpperCase() }]) {
      expect(faultsOf(note(changes)), JSON.stringify(changes)).toEqual(['"owner", "repo" and "asked" must be written as the app writes them: the two names alone, and a commit\'s digits in lower case.'])
    }
    expect(faultsOf(note({ owner: 7 }))).toEqual(['"owner" and "repo" must be texts, and "asked" a text or null.'])
  })

  it('takes the folder only as an address names a folder inside a repository: one to four names, none with a dot first', () => {
    for (const folder of ['uml', 'packs/uml', 'a/b/c/d', 'My.Pack_2', 'tree/main/uml']) expect(faultsOf(note({ folder })), folder).toEqual([])
    const refused = ['/', ' ', 'a/b/c/d/e', '.hidden', 'packs/.git', '../packs', 'uml/', '/uml', 'a//b', 'uml@main', 'uml?raw=1', 'uml#top', 'my pack', 'a\\b', 'x'.repeat(81), 7, null, ['uml']]
    for (const folder of refused) {
      expect(faultsOf(note({ folder })), String(folder)).toEqual([expect.stringMatching(/^"folder" must be a folder of the repository, written as an address names one; it is /)])
    }
    const { folder: _folder, ...without } = JSON.parse(written())
    expect(faultsOf(JSON.stringify(without))).toEqual(['"folder" must be a folder of the repository, written as an address names one; it is not there.'])
  })

  it('takes the empty text as the folder of a pack that came from the top of a repository: the note is written, read back and said with no folder', () => {
    const top = { ...ORIGIN, folder: '' }
    const text = writeOrigin(top)
    expect(text === null ? null : readOrigin(text)).toEqual({ ok: true, origin: top })
    expect(originSaid(partsOf(top))).toBe('From github.com/acme/icons, commit 1a2b3c4, installed on 2026-12-06.')
  })

  it('refuses a note whose owner, repository, folder, asked or commit holds a mark of a terminal, a line break or 10,000 letters', () => {
    /** Escape, the mark that turns a line, the joiner that nobody sees and a line break, each by its number. */
    const marks = [27, 0x202e, 0x2060, 10].map((mark) => String.fromCodePoint(mark))
    for (const key of ['owner', 'repo', 'folder', 'asked', 'commit']) {
      for (const value of [...marks.map((mark) => `a${mark}[2Jb`), 'a'.repeat(10_000)]) expect(readOrigin(note({ [key]: value })).ok, key).toBe(false)
    }
  })

  it('takes a file\'s row only where its path is one the installer writes', () => {
    for (const path of ['superglass-pack.json', 'icons/crate.svg', 'icons/My crate.svg', 'shapes/router.json', 'shapes/router.svg', 'crate.svg']) {
      expect(faultsOf(row({ path, bytes: 1 })), path).toEqual([])
    }
    for (const path of ['../agent.json', 'agent.json', 'icons/../../agent.json', 'icons/a/b.svg', 'icons/NUL.svg', 'icons/crate.SVG', 'shapes/Router.json', '.from/icons.json', 'icons/a\\b.svg', 'C:crate.svg', 7, null]) {
      expect(faultsOf(row({ path })), String(path)).toEqual([expect.stringMatching(/^A row of "files" names .*: that is no file the app writes into a pack\.$/)])
    }
    expect(faultsOf(note({ files: [...ORIGIN.files, { path: 'icons/Crate.svg', bytes: 1, sha256: SHA }] }))).toEqual(['Two rows of "files" name "icons/Crate.svg", or a name that a disk holds as the same file.'])
    expect(faultsOf(note({ files: 'icons/crate.svg' }))).toEqual(['"files" must be a list of the files that were written; it is "icons/crate.svg".'])
    expect(faultsOf(note({ files: ['icons/crate.svg'] }))).toEqual([expect.stringMatching(/^A row of "files" must be like /)])
  })

  it('takes a file\'s bytes only as a whole number within what a file of its kind may be, and its SHA-256 only as 64 digits', () => {
    expect(faultsOf(row({ bytes: 200_000 }))).toEqual([])
    for (const bytes of [-1, 1.5, 200_001, '440', null]) {
      expect(faultsOf(row({ bytes })), String(bytes)).toEqual([expect.stringMatching(/^"bytes" of "icons\/crate\.svg" must be a whole number from 0 to 200,000; it is /)])
    }
    expect(faultsOf(row({ path: 'shapes/router.json', bytes: 8_001 }))).toEqual(['"bytes" of "shapes/router.json" must be a whole number from 0 to 8,000; it is 8001.'])
    for (const sha256 of [SHA.slice(1), `${SHA}0`, SHA.toUpperCase(), `${SHA.slice(1)}g`, null]) {
      expect(faultsOf(row({ sha256 })), String(sha256)).toEqual([expect.stringMatching(/^"sha256" of "icons\/crate\.svg" must be 64 hexadecimal digits in lower case; it is /)])
    }
  })

  it('reads 2,401 rows and as many more as an icon set has files, and 400,000 bytes, and no more', () => {
    expect(ORIGIN_LIMITS).toEqual({ rows: 2_401, bytes: 400_000 })
    const most = ORIGIN_LIMITS.rows + setFilesMost()
    const rows = (count: number): unknown[] => Array.from({ length: count }, (_, at) => ({ path: `icons/i${at}.svg`, bytes: 1, sha256: SHA }))
    expect(faultsOf(note({ files: rows(most) }))).toEqual([])
    expect(faultsOf(note({ files: rows(most + 1) }))).toEqual([`"files" has ${(most + 1).toLocaleString('en-US')} rows; a pack is ${most.toLocaleString('en-US')} files at the most.`])

    /** The note above, with blanks after it up to so many bytes: its own text is ASCII, a byte a unit. */
    const padded = (bytes: number): string => note().padEnd(bytes, ' ')
    expect(faultsOf(padded(400_000))).toEqual([])
    // Past the bound JSON's parser is never handed the text: neither a note with a byte too many, nor one of fewer units that are two bytes each.
    const [aByteMore, twoBytesAUnit] = [padded(400_001), '\u00e9'.repeat(200_001)]
    const parse = vi.spyOn(JSON, 'parse')
    try {
      expect(faultsOf(aByteMore)).toEqual(TOO_MANY_BYTES)
      expect(faultsOf(twoBytesAUnit)).toEqual(TOO_MANY_BYTES)
      expect(parse).not.toHaveBeenCalled()
    } finally {
      parse.mockRestore()
    }
  })

  it('refuses a megabyte without a look at it, and counts the bytes of a shorter text no further than the bound', () => {
    expect(unitsLookedAt(() => readOrigin(' '.repeat(1_000_000)))).toBe(0)
    expect(unitsLookedAt(() => readOrigin('\u00e9'.repeat(300_000)))).toBeLessThanOrEqual(ORIGIN_LIMITS.bytes / 2 + 1)
    // A sign of two units is four bytes, and a half of one alone is three.
    expect(faultsOf('\ud83d\ude00'.repeat(100_001))).toEqual(TOO_MANY_BYTES)
    expect(faultsOf('\ud83d'.repeat(133_334))).toEqual(TOO_MANY_BYTES)
    expect(faultsOf('\ud83d'.repeat(133_333))).not.toEqual(TOO_MANY_BYTES)
  })

  it('says twelve faults of a note and how many more there were', () => {
    const faults = faultsOf(note({ files: Array.from({ length: 2_000 }, () => ({ path: '../agent.json' })) }))
    expect(faults).toHaveLength(13)
    expect(faults.at(-1)).toBe('and 1988 more.')
  })

  it('takes "__proto__" as a property like any other', () => {
    const text = written()
    const withMore = `${text.trimEnd().slice(0, -1)},  "__proto__": { "host": "example.org", "polluted": true } }`
    expect(readOrigin(withMore)).toEqual({ ok: true, origin: ORIGIN })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    // What stands under it is no value of the note: a note that keeps everything there says nothing.
    expect(faultsOf(`{ "__proto__": ${text} }`)).toEqual(['This is not a note of where a pack came from: "format" must be "superglass-pack-origin"; it is not there.'])
    expect(faultsOf(note({ files: [JSON.parse(`{ "__proto__": ${JSON.stringify(ORIGIN.files[0])} }`)] }))).toEqual(['A row of "files" names not there: that is no file the app writes into a pack.'])
  })

  it('says where a pack came from in the app\'s words: no word of the pack stands in the line', () => {
    expect(originSaid(partsOf(ORIGIN))).toBe('From github.com/acme/icons, folder "uml", commit 1a2b3c4, installed on 2026-12-06.')
    // What was asked after "@" is in the parts and not in the line: the commit says which files they are.
    expect(originSaid(partsOf({ ...ORIGIN, from: source(`acme/icons@${COMMIT}`), folder: 'packs/sets/er' }))).toBe('From github.com/acme/icons, folder "packs/sets/er", commit 1a2b3c4, installed on 2026-12-06.')
  })

  it('answers the parts of a note under the names that the note writes them under', () => {
    expect(partsOf(ORIGIN)).toEqual({ host: 'github.com', owner: 'acme', repo: 'icons', folder: 'uml', asked: 'v1.0', commit: COMMIT, at: '2026-12-06T07:00:00.000Z' })
    expect(JSON.parse(written())).toMatchObject(partsOf(ORIGIN))
    expect(partsOf({ ...ORIGIN, from: source('acme/icons') }).asked).toBeNull()
  })

  it('names the note of a pack by the pack\'s id, in one folder that no list of packs reads as a pack', () => {
    expect([ORIGIN_FOLDER, originFile('uml')]).toEqual(['.origin', 'uml.json'])
    expect(passedOver(ORIGIN_FOLDER)).not.toBeNull()
  })
})

/** Where a pack came from, as a row of the server's list says it: tables of this file's own. */
const PARTS: PackFrom = { host: 'github.com', owner: 'harborworks', repo: 'crane-shapes', folder: 'kits/quay', asked: 'v2.1', commit: 'c0de9a71'.repeat(5), at: '2026-11-03T09:30:00.000Z' }
const KEYS = Object.keys(PARTS) as (keyof PackFrom)[]
const LINE_BREAK = String.fromCharCode(10)

/** The parts above without one of them. */
function without(key: keyof PackFrom): Record<string, unknown> {
  return Object.fromEntries(Object.entries(PARTS).filter(([name]) => name !== key))
}

/** One part that is not as the app writes it, with what it is. */
const PART_NOT_SO: [string, Record<string, unknown>][] = [
  ['a host other than github.com', { host: 'gitlab.com' }],
  ['an owner with a slash', { owner: 'harbor/works' }],
  ['a repository with a blank', { repo: 'crane shapes' }],
  ['a folder with two dots', { folder: 'kits/../quay' }],
  ['a folder five deep', { folder: 'kits/quay/north/east/berth' }],
  ['a part of 81 letters', { folder: `kits/${'q'.repeat(81)}` }],
  ['what was asked with a line break in it', { asked: `v2${LINE_BREAK}.1` }],
  ['a commit of 39 digits', { commit: PARTS.commit.slice(1) }],
  ['a commit in capitals', { commit: PARTS.commit.toUpperCase() }],
  ['a time that toISOString does not write', { at: '2026-11-03T09:30:00Z' }],
]

/** Each value that is no pack's parts, with what it is. */
const NOT_PARTS: [string, unknown][] = [
  ...PART_NOT_SO.map(([what, part]): [string, unknown] => [what, { ...PARTS, ...part }]),
  ...KEYS.map((key): [string, unknown] => [`no "${key}"`, without(key)]),
  ...KEYS.flatMap((key): [string, unknown][] => [
    [`"${key}" a number`, { ...PARTS, [key]: 7 }],
    [`"${key}" a list`, { ...PARTS, [key]: [PARTS[key]] }],
    [`"${key}" an object`, { ...PARTS, [key]: { is: PARTS[key] } }],
  ]),
  ['null', null],
  ['a text', JSON.stringify(PARTS)],
  ['a list', [PARTS]],
  ['a number', 7],
  ['an object whose parts stand under "__proto__" alone, as a literal lays it', { __proto__: PARTS }],
  ['an object whose parts stand under "__proto__" alone, as JSON parses it', JSON.parse(`{ "__proto__": ${JSON.stringify(PARTS)} }`)],
]

describe('the parts of where a pack came from, read from a value of no known form', () => {
  it('answers a value with the seven parts as the app writes them part for part, and nothing else of it', () => {
    expect(readPackFrom(PARTS)).toEqual(PARTS)
    expect(readPackFrom(partsOf(ORIGIN))).toEqual(partsOf(ORIGIN))
    expect(readPackFrom({ ...PARTS, files: ORIGIN.files, more: 'words' })).toEqual(PARTS)
  })

  it('takes what was asked as null (the address named none), and a folder that is the empty text (a whole repository)', () => {
    expect(readPackFrom({ ...PARTS, asked: null })).toEqual({ ...PARTS, asked: null })
    expect(readPackFrom({ ...PARTS, folder: '' })).toEqual({ ...PARTS, folder: '' })
  })

  it('holds 44 values that are no parts', () => {
    expect(NOT_PARTS).toHaveLength(44)
  })

  it.each(NOT_PARTS)('answers null for %s', (_, value) => {
    expect(readPackFrom(value)).toBeNull()
  })

  it.each(PART_NOT_SO)('holds a part by the rule that the reader of a note holds it by: a note with %s is refused too', (_, part) => {
    expect(readOrigin(note(part)).ok).toBe(false)
  })
})

describe('the line that says where a pack came from, in three', () => {
  it('answers the word, the text of the chip and the words after it', () => {
    expect(originLine(PARTS)).toEqual({ word: 'From', chip: 'harborworks/crane-shapes/kits/quay', after: ', commit c0de9a7, installed on 2026-11-03.' })
  })

  it('says the same repository, folder, seven digits and day as originSaid, in that order', () => {
    const { word, chip, after } = originLine(PARTS)
    expect(originSaid(PARTS)).toBe(`${word} github.com/harborworks/crane-shapes, folder "kits/quay"${after}`)
    expect(chip).toBe('harborworks/crane-shapes/kits/quay')
    const whole = { ...PARTS, folder: '' }
    expect(originSaid(whole)).toBe(`${originLine(whole).word} github.com/${originLine(whole).chip}${originLine(whole).after}`)
  })

  it('lays the repository and the folder in the chip as an address names them: typed again, it reads as the same', () => {
    expect(readPackAddresses([originLine(PARTS).chip])).toMatchObject({ owner: 'harborworks', repo: 'crane-shapes', folders: ['kits/quay'] })
    expect(readPackAddresses([originLine({ ...PARTS, folder: '' }).chip])).toMatchObject({ owner: 'harborworks', repo: 'crane-shapes', folders: [] })
  })

  it('is 300 letters in its chip at the longest: the bound of an address, which the parts reach before their own bounds', () => {
    const longest = { ...PARTS, owner: 'h'.repeat(39), repo: 'c'.repeat(100), folder: `${'q'.repeat(79)}/${'y'.repeat(79)}` }
    expect(readPackFrom(longest)).toEqual(longest)
    expect(originLine(longest).chip).toHaveLength(ADDRESS_MOST)
    expect(ADDRESS_MOST).toBe(300)
    expect(readPackFrom({ ...longest, folder: `${longest.folder}y` })).toBeNull()
  })
})
