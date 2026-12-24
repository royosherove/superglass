import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAMPLES, loadSample } from '../samples'
import { blocksOfMarks } from './explanationMarks'
import { EXPLAIN_LIMITS, readExplanation } from './explanationRead'
import { cutTo, withoutTagMarks } from './line'
import { regionFlag } from './testing/tagBlock'
import type { ExplanationBlock } from './types'

/**
 * The words of a card as one replace after another cleaned them, each of which made the whole text anew: what
 * the reader's one walk is held against, to the letter.
 */
// oxlint-disable-next-line no-control-regex -- the marks that a run of words must not hold, as the replaces took them
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\u206a-\u206f\ufeff\ufffe\uffff]/g
const spaced = (value: string): string => withoutTagMarks(value.replace(UNSEEN, ' ')).replace(/ {2,}/g, ' ')
const BREAKS = / *\n[ \n]*/g
function wordsAsTheyWere(value: string, max: number, lines: boolean): string {
  const out = lines ? value.split('\n').map(spaced).join('\n').replace(BREAKS, '\n') : spaced(value)
  const cut = cutTo(out, max)
  // Every first half of a pair at the end of the words goes, where the replaces took one off at a reading.
  let end = cut.length
  while (end > 0 && cut.charCodeAt(end - 1) >= 0xd800 && cut.charCodeAt(end - 1) <= 0xdbff) end -= 1
  return cut.slice(0, end)
}
const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'
const TOO_LONG = `An explanation has ${EXPLAIN_LIMITS.text.toLocaleString('en-US')} characters at most: the rest was left out.`

/** What the replaces said of one run: its words, and whether each of the two sentences was said. */
function asItWas(text: string, lines: boolean): { words: string; unseen: boolean; tooLong: boolean } {
  const words = wordsAsTheyWere(text, EXPLAIN_LIMITS.text, lines)
  return { words, unseen: (lines ? text.replace(/\n/g, '') : text).search(UNSEEN) !== -1, tooLong: words.length < wordsAsTheyWere(text, text.length, lines).length }
}

/** What the reader says of one run in a paragraph (`lines`) or in a heading. */
function asItIs(text: string, lines: boolean): { words: string; unseen: boolean; tooLong: boolean } {
  const { blocks, notes } = readExplanation([{ block: lines ? 'text' : 'heading', runs: [text] }])
  const block: ExplanationBlock | undefined = blocks[0]
  const words = block !== undefined && (block.block === 'text' || block.block === 'heading') ? block.runs[0].text : ''
  return { words, unseen: notes.includes(UNSEEN_READ), tooLong: notes.includes(TOO_LONG) }
}

/** What a picture shows, as the reader keeps it. */
function altAsItIs(text: string): string {
  const block: ExplanationBlock | undefined = readExplanation([{ block: 'picture', alt: text }]).blocks[0]
  return block?.block === 'picture' ? block.alt : ''
}

const same = (a: { words: string; unseen: boolean; tooLong: boolean }, b: typeof a): boolean => a.words === b.words && a.unseen === b.unseen && a.tooLong === b.tooLong
const units = (...codes: number[]): string => String.fromCharCode(...codes)
const inNumbers = (text: string): string => Array.from({ length: Math.min(text.length, 60) }, (_, at) => text.charCodeAt(at).toString(16)).join(' ')

describe('the words of a card, cleaned in one walk and held against one replace after another', () => {
  // A space, a line feed, a tab (a mark that is read as a space), a letter, the two halves of a tag letter, a first half that is no tag's, a whole flag.
  const ALPHABET = [' ', '\n', '\t', 'x', units(0xdb40), units(0xdc61), units(0xd83c), regionFlag('gbeng')]

  it('answers every text of up to six letters of an alphabet of eight as the replaces did: 299,593 texts, in a paragraph, in a heading and as the words of a picture', () => {
    const otherwise: string[] = []
    let texts = 0
    const hold = (text: string): void => {
      texts += 1
      // One text in a thousand also many times over: longer than a card keeps, and than the block that the walk writes into.
      for (const tried of texts % 1_000 === 0 ? [text, text.repeat(3_000)] : [text]) {
        const held = same(asItIs(tried, true), asItWas(tried, true)) && same(asItIs(tried, false), asItWas(tried, false)) && altAsItIs(tried) === wordsAsTheyWere(tried, EXPLAIN_LIMITS.alt, false).trim()
        if (!held && otherwise.length < 3) otherwise.push(inNumbers(tried))
      }
    }
    const grow = (text: string, letters: number): void => {
      hold(text)
      if (letters < 6) for (const letter of ALPHABET) grow(text + letter, letters + 1)
    }
    grow('', 0)
    expect({ texts, otherwise }).toEqual({ texts: 299_593, otherwise: [] })
  }, 240_000)

  it('keeps every card of every example as the replaces kept it', () => {
    const runsOf = (block: ExplanationBlock): Array<{ text: string; lines: boolean }> =>
      block.block === 'picture' || block.block === 'code' || block.block === 'video' ? [] : block.block === 'list' ? block.items.flat().map(({ text }) => ({ text, lines: false })) : block.runs.map(({ text }) => ({ text, lines: block.block === 'text' }))
    let cards = 0
    const otherwise: string[] = []
    for (const { id } of SAMPLES) {
      for (const [name, card] of Object.entries(loadSample(id)?.explanations ?? {})) {
        cards += 1
        const kept = readExplanation(card.blocks).blocks
        const held = JSON.stringify(kept) === JSON.stringify(card.blocks) && card.blocks.flatMap(runsOf).every(({ text, lines }) => wordsAsTheyWere(text, EXPLAIN_LIMITS.text, lines) === text)
        if (!held) otherwise.push(`${id}: ${name}`)
      }
    }
    expect(cards).toBeGreaterThan(0)
    expect(otherwise).toEqual([])
  }, 120_000)
})

describe('what the cleaning of a long run of a card costs', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['carriage returns', units(0x0d)],
    ['tabs', units(0x09)],
    ['tag letters', units(0xdb40, 0xdc61)],
    ['line feeds between letters', units(0x0a, 0x78)],
  ])('reads a run of 200,000 %s with no replace, split or join of a text that long', (_name, piece) => {
    const text = piece.repeat(200_000 / piece.length)
    const whole = (context: unknown): boolean => typeof context === 'string' && context.length >= text.length / 2
    const replaced = vi.spyOn(String.prototype, 'replace')
    const split = vi.spyOn(String.prototype, 'split')
    const joined = vi.spyOn(Array.prototype, 'join')
    readExplanation([{ block: 'text', runs: [text] }, { block: 'heading', runs: [text] }, { block: 'picture', alt: text }])
    const lists = joined.mock.contexts.filter((list) => Array.isArray(list) && list.length >= text.length / 4).length
    expect({ replaced: replaced.mock.contexts.filter(whole).length, split: split.mock.contexts.filter(whole).length, joined: lists }).toEqual({ replaced: 0, split: 0, joined: 0 })
  })

  it('cleans 32,000,000 units of each make by the rule of a card in a process whose heap is 256 MB', () => {
    // A process of its own: the bound is on its memory, and a cleaning that costs memory by the match or by the line ends on it.
    // It can load the walk alone (a leaf that imports nothing), so the rule of a card is handed to it as it is written above.
    const script = [
      `const { cleanerOf } = await import(process.argv[1])`,
      `const blanks = new RegExp(process.argv[2] + '| ')`,
      `const cleaners = [cleanerOf({ blanks, tagBlock: true }), cleanerOf({ blanks, tagBlock: true, lineFeedsStay: true })]`,
      `const of = (...codes) => String.fromCharCode(...codes).repeat(32_000_000 / codes.length)`,
      `const left = [of(0x0d), of(0x09), of(0xdb40, 0xdc61), of(0x0a, 0x78), of(0x20, 0x78)].flatMap((text) => cleaners.map((clean) => clean(text).length))`,
      `process.stdout.write(left.join(' '))`,
    ].join('\n')
    const line = fileURLToPath(new URL('./line.ts', import.meta.url))
    // The process has a bound of time of its own: the wait for it is one synchronous call, which the bound of the row cannot cut.
    const cleaned = spawnSync(process.execPath, ['--max-old-space-size=256', '--experimental-strip-types', '--input-type=module', '-e', script, line, UNSEEN.source], { env: {}, encoding: 'utf8', timeout: 60_000 })
    expect({ status: cleaned.status, stdout: cleaned.stdout }).toEqual({ status: 0, stdout: '1 1 1 1 0 0 32000000 32000000 32000000 32000000' })
  }, 120_000)
})

describe('the lines of what is typed into a card', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads every text of up to seven letters of an alphabet of five with its carriage returns as with the line feeds that they are: 97,656 texts', () => {
    // A carriage return, a line feed, a letter, the start of a list item and the start of a heading.
    const ALPHABET = ['\r', '\n', 'a', '- ', '# ']
    let texts = 0
    const otherwise: string[] = []
    const grow = (text: string, letters: number): void => {
      texts += 1
      if (JSON.stringify(blocksOfMarks(text)) !== JSON.stringify(blocksOfMarks(text.replace(/\r\n?/g, '\n'))) && otherwise.length < 3) otherwise.push(inNumbers(text))
      if (letters < 7) for (const letter of ALPHABET) grow(text + letter, letters + 1)
    }
    grow('', 0)
    expect({ texts, otherwise }).toEqual({ texts: 97_656, otherwise: [] })
  }, 120_000)

  it('lays 200,000 typed carriage returns as lines with no replace of a text that long', () => {
    const text = units(0x0d).repeat(200_000)
    const replaced = vi.spyOn(String.prototype, 'replace')
    expect(blocksOfMarks(text).blocks).toEqual([])
    expect(replaced.mock.contexts.filter((context) => typeof context === 'string' && context.length >= text.length / 2)).toHaveLength(0)
  })
})
