import { describe, expect, it, vi } from 'vitest'
import { unitsLookedAt } from '../../art/testing/lookedAt'
import { marksRead, markWritten } from '../../model/formatMarks'
import { ORIGIN_LIMITS, originSaid, readOrigin, writeOrigin } from './origin'
import type { PackOrigin } from './origin'
import { readPackSource } from './source'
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
    for (const origin of [{ ...ORIGIN, from: source('Acme/My.Icons_2') }, { ...ORIGIN, from: source(`acme/icons@${COMMIT}`), commit: SHA }, { ...ORIGIN, files: [] }]) {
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

  it('reads 2,401 rows and 400,000 bytes, and no more', () => {
    expect(ORIGIN_LIMITS).toEqual({ rows: 2_401, bytes: 400_000 })
    const rows = (count: number): unknown[] => Array.from({ length: count }, (_, at) => ({ path: `icons/i${at}.svg`, bytes: 1, sha256: SHA }))
    expect(faultsOf(note({ files: rows(2_401) }))).toEqual([])
    expect(faultsOf(note({ files: rows(2_402) }))).toEqual(['"files" has 2,402 rows; a pack is 2,401 files at the most.'])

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
    expect(originSaid(ORIGIN)).toBe('github.com/acme/icons, commit 1a2b3c4 (asked: v1.0), read on 2026-12-06')
    expect(originSaid({ ...ORIGIN, from: source('acme/icons') })).toBe('github.com/acme/icons, commit 1a2b3c4, read on 2026-12-06')
    expect(originSaid({ ...ORIGIN, from: source(`acme/icons@${COMMIT}`) })).toBe('github.com/acme/icons, commit 1a2b3c4, read on 2026-12-06')
  })
})
