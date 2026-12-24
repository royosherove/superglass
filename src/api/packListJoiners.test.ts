import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { cardLines } from '../extend/packs/card'
import { NO_MANIFEST, PACK_LIMITS, PACK_ROWS_MOST } from '../extend/packs/manifest'
import type { PackRow } from '../extend/packs/manifest'
import { EXTENSION_LIMITS } from '../extend/format'
import { cardOfRow, copiedPackForTools, yourPacksSaid } from './copiedPackPage'

/**
 * The line of a pack in the list of a workspace's packs, for a terminal and for an agent: a joiner, the blank of
 * braille and the selector of an emoji stand in the sentence of the pack by their numbers, as they do in its name
 * on the same line and on its card. Every such sign of these rows is made from its number.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const [NON_JOINER, JOINER, BRAILLE_BLANK, SELECTOR] = [0x200c, 0x200d, 0x2800, 0xfe0f].map((code) => sign(code))
const THE_FOUR = [NON_JOINER, JOINER, BRAILLE_BLANK, SELECTOR]
const BY_NUMBER = ['\\u200c', '\\u200d', '\\u2800', '\\ufe0f']

const row = (id: string, over: Partial<PackRow> = {}): PackRow => ({ id, name: id, about: `What ${id} holds.`, release: '', from: null, mark: 'm', icons: [], shapes: [], left: [], faults: [], ...over })
const READ_ONE = 'Ask again for one.'
const none = (): undefined => undefined

/** The lines of the packs in a list: what stands between its two sentences of the head and its last line. */
const linesOf = (rows: readonly PackRow[], ofTheApp: (id: string) => string | undefined = none): string[] => yourPacksSaid(rows, READ_ONE, ofTheApp).split('\n').slice(2, -1)

const holdsNoneOfTheFour = (text: string): boolean => THE_FOUR.every((mark) => !text.includes(mark))

/** Numbers below a bound, the same at every run. */
function seeded(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % below
  }
}

/** What a stranger may write into a row, and none of the four signs: letters of several scripts, marks of quotation and of direction, line breaks, tag letters, fillers. */
const WRITTEN = [
  ...'abcdefghij KLMNOP 0123 .,:;!?-_()[]<>|&#~*`$@/\\\'"',
  ...[0x00e9, 0x0301, 0x05d0, 0x0627, 0x0915, 0x4e2d, 0x1f600, 0x201c, 0x201d, 0x00ab, 0x00bb, 0x202e, 0x2066, 0x2069, 0x200e, 0x000a, 0x000d, 0x2028, 0x0009, 0x001b, 0xe0041, 0xe007f, 0x3164, 0x115f, 0x00ad, 0x200b, 0xfe00].map((code) => sign(code)),
]

function written(next: (below: number) => number, most: number): string {
  return Array.from({ length: next(most + 1) }, () => WRITTEN[next(WRITTEN.length)]).join('')
}

/** A row as a server may hand it: read, a folder with no small file, or not read with up to three sentences of why. */
function seededRow(next: (below: number) => number, at: number): PackRow {
  const kind = next(6)
  return row(`p${at}${written(next, 12)}`, {
    name: written(next, 60),
    about: kind === 0 ? NO_MANIFEST : written(next, 160),
    release: next(2) === 0 ? '' : written(next, 12),
    icons: Array.from({ length: next(4) }, (_, picture) => `i${picture}`),
    shapes: Array.from({ length: next(4) }, (_, shape) => `s${shape}`),
    ...(next(3) === 0 && { iconSet: 'A set.' }),
    faults: kind === 1 ? Array.from({ length: 1 + next(3) }, () => written(next, 1200)) : [],
  })
}

describe('the line of a pack in the list of your packs', () => {
  it('writes each joiner, the blank of braille and the selector of an emoji in the sentence of the pack by its number, letter for letter as the card of the pack writes that sentence', () => {
    const about = `Works off${NON_JOINER}line, re${JOINER}used, ${sign(0x2801)}${BRAILLE_BLANK}${sign(0x2803)} and ${sign(0x2764)}${SELECTOR}.`
    const pack = row('lantern', { about })
    const [line] = linesOf([pack])
    for (const number of BY_NUMBER) expect(line.split(number)).toHaveLength(2)
    expect(holdsNoneOfTheFour(line)).toBe(true)
    const onTheCard = cardLines(cardOfRow(pack)).find((said) => said.startsWith('  About: '))?.slice('  About: '.length)
    expect(onTheCard).toContain('\\u200c')
    expect(line).toBe(`- "lantern": "lantern", 0 shapes and 0 pictures. ${onTheCard}`)
  })

  it('writes a joiner in the first sentence of why a pack is not read by its number, in a line no longer than before, and a number that the sentence holds already as it came', () => {
    const turns = `a${NON_JOINER}`.repeat(2500)
    const rows = [row('ajar', { faults: [`File Kiln${NON_JOINER}yard.svg is no picture.`, 'second'] }), row('long', { faults: [turns] }), row('said', { faults: ['File Kiln\\u200cyard.svg is no picture.'] })]
    const [ajar, long, said] = linesOf(rows)
    expect(ajar).toBe('- "ajar": "ajar". Not read: File Kiln\\u200cyard.svg is no picture. And 1 more.')
    expect(holdsNoneOfTheFour(long)).toBe(true)
    expect(long.length).toBeLessThan(PACK_LIMITS.sentence + 40)
    expect(said).toBe('- "said": "said". Not read: File Kiln\\u200cyard.svg is no picture.')
    expect(copiedPackForTools({ card: cardOfRow(rows[0]), shapes: [] }).split('\n').at(-1)).toBe(ajar)
  })

  it('answers 3,000 seeded rows that hold none of the four signs as before, to the byte', () => {
    const next = seeded(20261224)
    const hash = createHash('sha256')
    let rows = 0
    for (let list = 0; list < 100; list += 1) {
      const packs = Array.from({ length: 30 }, (_, at) => seededRow(next, list * 30 + at))
      expect(packs.every((pack) => holdsNoneOfTheFour(JSON.stringify(pack)))).toBe(true)
      rows += packs.length
      hash.update(yourPacksSaid(packs, READ_ONE, (id) => (id.length % 7 === 0 ? 'c4' : undefined)))
      hash.update(copiedPackForTools({ card: cardOfRow(packs[0]), shapes: [] }))
    }
    expect(rows).toBe(3000)
    expect(hash.digest('hex')).toBe('c974aa1cbaac78d42577c6d0899bbd32f25e6f8032cdf426229719b966250920')
  })

  it('holds the list of forty packs whose names and sentences are letters and joiners by turns at their bounds under 48,000 letters', () => {
    const byTurns = (most: number): string => Array.from({ length: most }, (_, at) => (at % 2 === 0 ? 'w' : at % 4 === 1 ? NON_JOINER : JOINER)).join('')
    const packs = Array.from({ length: PACK_ROWS_MOST }, (_, at) =>
      row(`${'w'.repeat(PACK_LIMITS.fileName - 3)}${String(at).padStart(3, '0')}`, { name: byTurns(PACK_LIMITS.name - 1), about: byTurns(EXTENSION_LIMITS.about - 1), release: '9'.repeat(PACK_LIMITS.release), iconSet: 'A set.' }),
    )
    const listed = yourPacksSaid(packs, READ_ONE, (id) => id)
    expect(listed.split('\n')).toHaveLength(PACK_ROWS_MOST + 3)
    expect(holdsNoneOfTheFour(listed)).toBe(true)
    expect(listed.length).toBeLessThan(48_000)
  })
})
