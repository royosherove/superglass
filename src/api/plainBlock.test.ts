import { describe, expect, it } from 'vitest'
import { asPlainBlock } from './plainBlock'

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const ticks = (count: number): string => sign(96).repeat(count)
const LESS = sign(60)
const MORE = sign(62)

/** The lines of a file, cut at each of the three kinds of line break. */
const linesOf = (file: string): string[] => file.split(/\r\n|\n|\r/)

/**
 * Whether a line closes a block that a fence of this many backticks opened, by the rule of CommonMark: at most
 * three blanks, a run of backticks at least as long as the opening one, then blanks and tabs alone.
 */
function closes(line: string, fence: number): boolean {
  const read = /^ {0,3}(`+)[ \t]*$/.exec(line)
  return read !== null && read[1].length >= fence
}

/** What a reader of Markdown takes as the block: how long its fence is and at which line it ends. */
function blockOf(file: string): { fence: number; word: string; closedAt: number; lines: string[] } {
  const lines = linesOf(file)
  const opening = /^(`{3,})(.*)$/.exec(lines[0])!
  const fence = opening[1].length
  return { fence, word: opening[2], closedAt: lines.findIndex((line, at) => at > 0 && closes(line, fence)), lines }
}

/** A small generator of numbers that is the same every time (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

describe('asPlainBlock', () => {
  it('lays a text with no backtick between two lines of three backticks, the first with the word text', () => {
    const text = 'Lathe "Cutting"\n  works 2 at once\n\nTo fix\n  1. Nothing takes the parts away.\n'
    expect(asPlainBlock(text)).toBe(`${ticks(3)}text\n${text}${ticks(3)}\n`)
  })

  it('is the text to the letter once its first and its last line are taken off', () => {
    const text = `  indented ${LESS}b${MORE}bold${LESS}/b${MORE}\n\n# no heading\n* no list\n\ttabbed ${ticks(2)}two${ticks(2)}\n`
    const file = asPlainBlock(text)
    expect(file.slice(file.indexOf('\n') + 1, file.lastIndexOf('\n', file.length - 2) + 1)).toBe(text)
  })

  it.each([3, 4, 50])('is fenced by one more backtick than a run of %i, wherever the run stands in a line', (run) => {
    for (const line of [ticks(run), ` ${ticks(run)}`, `  ${ticks(run)}`, `   ${ticks(run)}`, `a ${ticks(run)} b`, `${ticks(run)}text`, `${ticks(run)} \t`]) {
      const text = `first\n${line}\nlast\n`
      const file = asPlainBlock(text)
      expect(file, line).toBe(`${ticks(run + 1)}text\n${text}${ticks(run + 1)}\n`)
      expect(blockOf(file).closedAt, line).toBe(4)
    }
  })

  it('counts the longest of several runs', () => {
    expect(asPlainBlock(`${ticks(4)} a ${ticks(7)} b ${ticks(5)}\n${ticks(6)}\n`).startsWith(`${ticks(8)}text\n`)).toBe(true)
  })

  it('leaves a fence of three beside tildes', () => {
    const text = `${'~'.repeat(3)}\n${'~'.repeat(40)}text\n`
    expect(asPlainBlock(text)).toBe(`${ticks(3)}text\n${text}${ticks(3)}\n`)
  })

  it('adds the line break that a text does not end in', () => {
    expect(asPlainBlock('one line')).toBe(`${ticks(3)}text\none line\n${ticks(3)}\n`)
    expect(asPlainBlock(`ends in ${ticks(3)}`)).toBe(`${ticks(4)}text\nends in ${ticks(3)}\n${ticks(4)}\n`)
    expect(asPlainBlock('ends in a return\r')).toBe(`${ticks(3)}text\nends in a return\r\n${ticks(3)}\n`)
    expect(asPlainBlock('ends in both\r\n')).toBe(`${ticks(3)}text\nends in both\r\n${ticks(3)}\n`)
  })

  it('is the two lines of the fence for an empty text', () => {
    expect(asPlainBlock('')).toBe(`${ticks(3)}text\n${ticks(3)}\n`)
  })

  it('walks a megabyte of backticks once', () => {
    const size = 1 << 20
    const file = asPlainBlock(ticks(size))
    expect(file.length).toBe(3 * size + 9)
    expect(file.startsWith(`${ticks(size + 1)}text\n`)).toBe(true)
    expect(file.endsWith(`\n${ticks(size + 1)}\n`)).toBe(true)
  })

  it('is closed by its last line alone in 2,000 texts made of backticks, tildes, blanks, line breaks and markup', () => {
    const random = seeded(20261221)
    const below = (bound: number): number => Math.floor(random() * bound)
    const pieces: Array<() => string> = [
      () => ticks(1 + below(40)),
      () => ticks(1 + below(4)),
      () => '~'.repeat(1 + below(40)),
      () => ' '.repeat(1 + below(4)),
      () => '\t',
      () => '\n',
      () => '\r\n',
      () => '\r',
      () => `${LESS}script${MORE}run()${LESS}/script${MORE}`,
      () => '[a link](https://example.com/page)',
      () => '![a picture](https://example.com/picture.png)',
      () => 'word',
    ]
    let closedByItsLastLine = 0
    let whole = 0
    let withARun = 0
    for (let made = 0; made < 2000; made++) {
      const text = Array.from({ length: below(30) }, () => pieces[below(pieces.length)]()).join('')
      const file = asPlainBlock(text)
      const { fence, word, closedAt, lines } = blockOf(file)
      // The last line of the file is the empty one after its last line break: the closing line stands before it.
      if (word === 'text' && closedAt === lines.length - 2 && lines[lines.length - 1] === '') closedByItsLastLine++
      if (file === `${ticks(fence)}text\n${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${ticks(fence)}\n`) whole++
      if (fence > 3) withARun++
    }
    expect({ closedByItsLastLine, whole }).toEqual({ closedByItsLastLine: 2000, whole: 2000 })
    // The texts try the rule: many hold a run of three backticks or more.
    expect(withARun).toBeGreaterThan(500)
  })
})
