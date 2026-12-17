import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { COVER_LIMITS, readCover } from './cover'
import type { CoverField } from './cover'
import { withSingleSpaces } from './line'
import { readToday, TODAY_LIMITS } from './today'

const units = (...codes: number[]): string => String.fromCharCode(...codes)
const inNumbers = (text: string): string => Array.from({ length: Math.min(text.length, 60) }, (_, at) => text.charCodeAt(at).toString(16)).join(' ')

/** Every text of up to `most` letters of an alphabet, one in a thousand also many times over: longer than a field keeps, and than the block that the walk writes into. */
function everyText(alphabet: readonly string[], most: number, hold: (text: string) => void): number {
  let texts = 0
  const grow = (text: string, letters: number): void => {
    texts += 1
    hold(text)
    if (texts % 1_000 === 0) hold(text.repeat(3_000))
    if (letters < most) for (const letter of alphabet) grow(text + letter, letters + 1)
  }
  grow('', 0)
  return texts
}

describe('white space written as one space in one walk, held against the replace', () => {
  // A space, a line feed, a carriage return, a tab, the space that does not break, a separator of lines, the byte order mark and a letter.
  const ALPHABET = [' ', '\n', '\r', '\t', units(0xa0), units(0x2028), units(0xfeff), 'x']

  it('answers every text of up to six letters of an alphabet of eight as the replace does: 299,593 texts', () => {
    const otherwise: string[] = []
    const texts = everyText(ALPHABET, 6, (text) => {
      if (withSingleSpaces(text) !== text.replace(/\s+/g, ' ') && otherwise.length < 3) otherwise.push(inNumbers(text))
    })
    expect({ texts, otherwise }).toEqual({ texts: 299_593, otherwise: [] })
  }, 120_000)
})

describe('the cover and the name of the numbers of today, tidied in one walk and held against the replaces', () => {
  // A space, a line feed, a carriage return, a tab, the space that does not break and a letter.
  const ALPHABET = [' ', '\n', '\r', '\t', units(0xa0), 'x']
  const coverAsItWas = (field: CoverField, words: string): string =>
    (field === 'intro' ? words.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ') : words.replace(/\s+/g, ' ')).trim().slice(0, COVER_LIMITS[field]).trim()
  const nameAsItWas = (words: string): string => words.replace(/\s+/g, ' ').trim().slice(0, TODAY_LIMITS.from).trim()

  it('keeps every text of up to six letters of an alphabet of six as the replaces kept it, with the same warning: 55,987 texts as a line of the cover, as its introduction and as the name', () => {
    const otherwise: string[] = []
    const texts = everyText(ALPHABET, 6, (text) => {
      const held = (['for', 'intro'] as const).every((field) => {
        const notes: string[] = []
        const was = coverAsItWas(field, text)
        const kept = readCover({ [field]: text }, (note) => notes.push(note))?.[field] ?? ''
        return kept === was && (notes.length > 0) === (was.length < text.trim().length && text.trim().length > COVER_LIMITS[field])
      })
      const name = readToday({ from: text }, [], () => undefined).today?.from ?? ''
      if (!(held && name === nameAsItWas(text)) && otherwise.length < 3) otherwise.push(inNumbers(text))
    })
    expect({ texts, otherwise }).toEqual({ texts: 55_987, otherwise: [] })
  }, 120_000)
})

describe('what the tidying of a long text of a file costs', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['tabs between letters', units(0x09, 0x78)],
    ['carriage returns', units(0x0d)],
  ])('reads a cover and a name of 200,000 units of %s with no replace of a text that long', (_name, piece) => {
    const text = piece.repeat(200_000 / piece.length)
    const replaced = vi.spyOn(String.prototype, 'replace')
    readCover({ for: text, by: text, intro: text }, () => undefined)
    readToday({ from: text }, [], () => undefined)
    expect(replaced.mock.contexts.filter((context) => typeof context === 'string' && context.length >= text.length / 2)).toHaveLength(0)
  })

  it('writes 32,000,000 units of white space of each make as one space, and as the lines of an introduction, in a process whose heap is 256 MB', () => {
    // A process of its own: the bound is on its memory, and a cleaning that costs memory by the match ends on it.
    const script = [
      `const { cleanerOf, withSingleSpaces } = await import(process.argv[1])`,
      `const cleaners = [withSingleSpaces, cleanerOf({ lineEnds: /\\r\\n?/, blanks: /[^\\S\\n]/ })]`,
      `const of = (...codes) => String.fromCharCode(...codes).repeat(32_000_000 / codes.length)`,
      `const left = [of(0x09, 0x78), of(0x09), of(0x0d, 0x0a), of(0x0d, 0x78)].flatMap((text) => cleaners.map((clean) => clean(text).length))`,
      `process.stdout.write(left.join(' '))`,
    ].join('\n')
    const line = fileURLToPath(new URL('./line.ts', import.meta.url))
    // The process has a bound of time of its own: the wait for it is one synchronous call, which the bound of the row cannot cut.
    const cleaned = spawnSync(process.execPath, ['--max-old-space-size=256', '--experimental-strip-types', '--input-type=module', '-e', script, line], { env: {}, encoding: 'utf8', timeout: 60_000 })
    expect({ status: cleaned.status, stdout: cleaned.stdout }).toEqual({ status: 0, stdout: '32000000 32000000 1 1 1 16000000 32000000 32000000' })
  }, 120_000)
})
