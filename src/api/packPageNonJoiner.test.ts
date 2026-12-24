import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../extend/format'
import type { PackCard } from '../extend/packs/card'
import { nameOf, NO_MANIFEST, PACK_LIMITS, readManifest } from '../extend/packs/manifest'
import { copiedPackPage } from './copiedPackPage'

/**
 * The page of a pack that a person made keeps the non-joiner (U+200C) of the pack's name and of its sentence
 * between two letters, as the pack wrote it: a Persian name reads rightly in the heading of its own page. Without
 * that sign the page is the page of before, to the byte. Every sign of these rows that nobody sees is made from
 * its number.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const [NON_JOINER, JOINER, BRAILLE_BLANK, SELECTOR] = [0x200c, 0x200d, 0x2800, 0xfe0f].map((code) => sign(code))
/** A word in Arabic letters of two parts, as Persian writes it: the non-joiner stands between them. */
const [HOUSE, PLURAL] = [sign(0x062e, 0x0627, 0x0646, 0x0647), sign(0x0647, 0x0627)]

const card = (over: Partial<PackCard> = {}): PackCard => ({ id: 'lampshed', name: 'Lamp shed', about: 'Lamps and what hangs them.', release: '2.1.0', shapes: 0, icons: 0, samples: [], left: [], notes: [], faults: [], ...over })

/** The heading and the quotation of the page of a pack with this name and this sentence. */
function headOf(name: string, about: string): { heading: string; quotation: string } {
  const [heading, quotation] = copiedPackPage(card({ name, about }), [], {}).split('\n\n')
  return { heading, quotation }
}

const without = (page: string): string => page.replaceAll(NON_JOINER, '')
const count = (page: string, pattern: RegExp): number => page.match(pattern)?.length ?? 0
const EACH = /\u200c/g
const BETWEEN_LETTERS = /(?<=[\p{L}\p{M}])\u200c(?=\p{L})/gu

/** Numbers below a bound, the same at every run. */
function seeded(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % below
  }
}

/** Letters of several scripts and accents, each several times so that most neighbours are letters. */
const LETTERS = [...'abcdwwLMN', ...[0x00e9, 0x05d0, 0x0627, 0x0647, 0x06cc, 0x0915, 0x0937, 0x4e2d, 0x20000, 0x0301, 0x094d].map((code) => sign(code))]
/** What else a stranger may write: digits, blanks, line breaks, soft hyphens, marks of direction, the other signs that draw nothing, the marks of Markdown, dollar signs, runs of backticks, the letters w before a dot and addresses. */
const OTHERS = [
  ...'0 1 9 \n.-+*_[]<>|&#~\\$:@)',
  ...['`', '``', 'www.', 'www', 'https://a.example', '1. ', 'x@y.example'],
  ...[0x00ad, 0x202e, 0x200e, 0x2066, 0x1f600, 0x2801].map((code) => sign(code)),
  JOINER,
  BRAILLE_BLANK,
  SELECTOR,
]

/** A text of about `most` units: three signs in four are letters, and with `joined` a non-joiner stands at every fourth place or so. */
function soup(next: (below: number) => number, most: number, joined: boolean): string {
  const parts: string[] = []
  for (let length = 0; length < most; length = parts.join('').length) {
    if (joined && next(4) === 0) parts.push(NON_JOINER)
    parts.push(next(4) === 0 ? OTHERS[next(OTHERS.length)] : LETTERS[next(LETTERS.length)])
  }
  return parts.join('')
}

/** A text of letters, accents and blanks alone, the first a letter of the alphabet, with a non-joiner at every third place or so. */
function words(next: (below: number) => number, most: number): string {
  const signs = [...LETTERS, ' ', ' ']
  return `a${Array.from({ length: next(most) }, () => (next(3) === 0 ? NON_JOINER : signs[next(signs.length)])).join('')}`
}

describe('the page of a pack and the non-joiner of its name and its sentence', () => {
  it('keeps the sign where it stood between two letters, Latin and Arabic, in the heading and in the quotation, as plain words and as code', () => {
    expect(headOf(`Lamp${NON_JOINER}light`, `Reads half${NON_JOINER}way.`)).toEqual({ heading: `# Lamp${NON_JOINER}light`, quotation: `> Reads half${NON_JOINER}way.` })
    expect(headOf(`${HOUSE}${NON_JOINER}${PLURAL}`, `${HOUSE}${NON_JOINER}${PLURAL} ${HOUSE}.`)).toEqual({ heading: `# ${HOUSE}${NON_JOINER}${PLURAL}`, quotation: `> ${HOUSE}${NON_JOINER}${PLURAL} ${HOUSE}.` })
    expect(headOf(`Lamp${NON_JOINER}light $5`, `Costs $5 a lamp${NON_JOINER}light.`)).toEqual({ heading: `# \`Lamp${NON_JOINER}light $5\``, quotation: `> \`Costs $5 a lamp${NON_JOINER}light.\`` })
  })

  it('lays every mark of escape as on the line without the sign: the dot behind three letters w that the sign parts keeps its backslash', () => {
    expect(headOf(`w${NON_JOINER}ww.lamps.example`, `See ww${NON_JOINER}w.lamps.example *now*.`)).toEqual({ heading: `# w${NON_JOINER}ww\\.lamps.example`, quotation: `> See ww${NON_JOINER}w\\.lamps.example \\*now\\*.` })
  })

  it('says the heading of a folder with no small file as before, and keeps no sign that stands twice, at an end, beside a blank, before a digit or behind a joiner', () => {
    expect(copiedPackPage(card({ name: nameOf({ name: '' }, 'lampshed'), about: NO_MANIFEST }), [], {}).split('\n\n')[0]).toBe('# `lampshed`')
    const goes = [`Lamp${NON_JOINER}${NON_JOINER}light`, `${NON_JOINER}Lamplight`, `Lamplight${NON_JOINER}`, `Lamp ${NON_JOINER}light`, `Lamp${NON_JOINER} light`, `Lamp${NON_JOINER}4`, `Lamp${JOINER}${NON_JOINER}light`]
    for (const text of goes) expect(copiedPackPage(card({ name: text, about: text }), [], {})).not.toContain(NON_JOINER)
  })

  it('writes a name and a sentence of 100,000 units of letters and non-joiners by turns as the same letters without the sign', () => {
    const turns = `a${NON_JOINER}`.repeat(50_000)
    expect(copiedPackPage(card({ name: turns, about: turns }), [], {})).toBe(copiedPackPage(card({ name: without(turns), about: without(turns) }), [], {}))
  })

  it('is, with every non-joiner taken out, the page of before to the byte for 3,000 seeded names and sentences, and keeps the sign between a letter or an accent and a letter alone', () => {
    const next = seeded(20261225)
    const hash = createHash('sha256')
    let [pages, kept, elsewhere, plainTexts] = [0, 0, 0, 0]
    for (let at = 0; at < 3000; at += 1) {
      const joined = at % 3 !== 0
      const long = at % 10 === 9
      const [name, about] = [soup(next, long ? 90 : next(PACK_LIMITS.name), joined), soup(next, long ? 300 : next(EXTENSION_LIMITS.about), joined)]
      const page = copiedPackPage(card({ name, about }), [], {})
      if (!joined) expect(page).not.toContain(NON_JOINER)
      pages += 1
      plainTexts += joined ? 0 : 1
      kept += count(page, EACH)
      elsewhere += count(page, EACH) - count(page, BETWEEN_LETTERS)
      hash.update(without(page))
    }
    expect([pages, plainTexts]).toEqual([3000, 1000])
    expect(hash.digest('hex')).toBe('1af4e9a607262cb224f16c1019f455b894b38aecfa048ea5601f413447ffa125')
    expect(elsewhere).toBe(0)
    expect(kept).toBeGreaterThan(1000)
  })

  it('says the name and the sentence that the reader of a small file kept, to the letter, for 1,000 seeded small files of letters, accents, blanks and non-joiners', () => {
    const next = seeded(20261226)
    let kept = 0
    for (let at = 0; at < 1000; at += 1) {
      const read = readManifest(JSON.stringify({ format: 'superglass-pack', version: 1, name: words(next, 60), about: words(next, 180), brings: { icons: { contract: 1 } } }))
      if (!read.ok) throw new Error(read.faults.join(' '))
      const { name, about } = read.said
      expect(headOf(name, about)).toEqual({ heading: `# ${name}`, quotation: `> ${about}` })
      kept += count(name, EACH) + count(about, EACH)
    }
    expect(kept).toBeGreaterThan(1000)
  })
})
