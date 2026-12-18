import { describe, expect, it } from 'vitest'
import type { ImportFormat } from '../format'
import { FORMATS } from '../formats'
import { formatRow } from '../testing/rows'
import { fencedBlocks } from './fences'
import { MARKDOWN_LIMITS } from './limits'
import { bytesOf, fenced, page, run } from './testing/text'

/** Formats of the test's own: one with two tags, one with one, one with none. */
const OWN: readonly ImportFormat[] = [formatRow('chart', { fences: ['chart', 'plot'] }), formatRow('graph', { fences: ['graph'] }), formatRow('plain')]
const TILDES = run(3, 126)
const LISTED: readonly ImportFormat[] = FORMATS

/** The blocks of a text as their row's word and their lines. */
const found = (text: string | Uint8Array, formats: readonly ImportFormat[] = OWN): Array<[string, string]> =>
  fencedBlocks(typeof text === 'string' ? bytesOf(text) : text, formats).map(({ row, bytes }) => [row.word, new TextDecoder().decode(bytes)])

/** The bytes of a text behind a counter of how often one of them is read. */
function counted(text: string): { bytes: Uint8Array; reads: () => number; of: number } {
  const real = bytesOf(text)
  let reads = 0
  const bytes = new Proxy(real, {
    get(target, key) {
      if (key === 'subarray') return target.subarray.bind(target)
      if (typeof key === 'string' && /^[0-9]+$/.test(key)) reads++
      return Reflect.get(target, key, target)
    },
  })
  return { bytes, reads: () => reads, of: real.length }
}

describe('the fenced blocks of a Markdown file', () => {
  it('are found by each tag of a row, in any letter case, with the lines between the fences as they stand', () => {
    expect(found(page(fenced('chart', 'a\n  b'), fenced('PLOT', 'c'), fenced('Graph', 'd')))).toEqual([['chart', 'a\n  b\n'], ['chart', 'c\n'], ['graph', 'd\n']])
    expect(found(fenced('chart', ''))).toEqual([['chart', '']])
  })

  it('are found by the tags of the list: each tag finds the row that names it', () => {
    const tags = LISTED.flatMap((row) => (row.fences ?? []).map((tag) => [tag, row.word]))
    expect(tags).toEqual([['mermaid', 'mermaid'], ['dot', 'dot'], ['graphviz', 'dot'], ['plantuml', 'plantuml'], ['puml', 'plantuml'], ['d2', 'd2']])
    for (const [tag, word] of tags) expect(found(fenced(tag, 'x'), LISTED)).toEqual([[word, 'x\n']])
  })

  it.each([
    ['three tildes', `${TILDES}chart\nx\n${TILDES}\n`],
    ['five backticks', fenced('chart', 'x', run(5))],
    ['one space in', ` ${run()}chart\nx\n${run()}\n`],
    ['three spaces in, and closed three spaces in', `   ${run()}chart\nx\n   ${run()}\n`],
    ['blanks before the tag', fenced(' \tchart', 'x')],
    ['words after the tag', fenced('chart the plan of May', 'x')],
    ['a tab after the tag', fenced('chart\ttitle', 'x')],
    ['tildes with a backtick after the tag', `${TILDES}chart ${run(1)}a${run(1)}\nx\n${TILDES}\n`],
  ])('open at a fence of %s', (_what, text) => {
    expect(found(`# Plan\n\n${text}`)).toEqual([['chart', 'x\n']])
  })

  it.each([
    ['four spaces in', `    ${run()}chart\nx\n    ${run()}\n`],
    ['a tab in', `\t${run()}chart\nx\n\t${run()}\n`],
    ['two backticks', fenced('chart', 'x', run(2))],
    ['a tag of no row', fenced('js', 'x')],
    ['no tag', fenced('', 'x')],
    ['a tag that only begins as the tag of a row', fenced('charts', 'x')],
    ['a tag in braces', fenced('{chart}', 'x')],
    ['a tag with more after a colon', fenced('chart:x', 'x')],
    ['a tag that is longer than any tag of a row', fenced('c'.repeat(100_000), 'x')],
    ['backticks with another backtick on the line', fenced(`chart ${run(1)}a${run(1)}`, 'x')],
    ['words before the fence', `see ${run()}chart\nx\n${run()}\n`],
    ['a quote mark before the fence', `> ${run()}chart\n> x\n> ${run()}\n`],
    ['a row that names no tag', fenced('plain', 'x')],
  ])('are not found at %s', (_what, text) => {
    expect(found(`# Plan\n\n${text}`)).toEqual([])
  })

  it('close at a fence of the same mark that is at least as long, with nothing but blanks after it', () => {
    expect(found(`${run(4)}chart\na\n${run()}\nb\n${run(4)}\n`)).toEqual([['chart', `a\n${run()}\nb\n`]])
    expect(found(`${run()}chart\na\n${run(5)} \t\nb\n`)).toEqual([['chart', 'a\n']])
    expect(found(`${run()}chart\na\n${TILDES}\nb\n${run()}\n`)).toEqual([['chart', `a\n${TILDES}\nb\n`]])
    expect(found(`${run()}chart\na\n${run()} chart\nb\n${run()}\n`)).toEqual([['chart', `a\n${run()} chart\nb\n`]])
    expect(found(`${run()}chart\na\n    ${run()}\nb\n${run()}\n`)).toEqual([['chart', `a\n    ${run()}\nb\n`]])
  })

  it('are no blocks inside a longer fence or a fence of the other mark, and the next block after it is one', () => {
    const inside = fenced('chart', 'x')
    expect(found(fenced('md', inside, run(4)))).toEqual([])
    expect(found(`${TILDES}\n${inside}${TILDES}\n`)).toEqual([])
    expect(found(`${fenced('md', inside, run(4))}${fenced('graph', 'y')}`)).toEqual([['graph', 'y\n']])
    expect(found(fenced('chart', fenced('graph', 'y'), run(4)))).toEqual([['chart', fenced('graph', 'y')]])
  })

  it('hold the rest of the file where the fence never closes, and a fence of no row that never closes holds every later block', () => {
    expect(found(`# Plan\n${run()}chart\na\nb`)).toEqual([['chart', 'a\nb']])
    expect(found(`${run()}chart`)).toEqual([['chart', '']])
    expect(found(`${run()}js\n${fenced('chart', 'x')}`)).toEqual([])
  })

  it('are found in a file whose lines end in a carriage return, with a line feed or alone, and after a byte order mark', () => {
    expect(found(`# Plan\r\n${run()}chart\r\na\r\n${run()}\r\nb\r\n`)).toEqual([['chart', 'a\r\n']])
    expect(found(`# Plan\r${run()}chart\ra\r${run()}\rb\r`)).toEqual([['chart', 'a\r']])
    expect(found(new Uint8Array([0xef, 0xbb, 0xbf, ...bytesOf(fenced('chart', 'x'))]))).toEqual([['chart', 'x\n']])
  })

  it('are none in an empty file, in a file of line ends alone and in bytes that are no text', () => {
    expect(found('')).toEqual([])
    expect(found('\n\r\n\r\r\n')).toEqual([])
    expect(found(new Uint8Array([0xff, 0xfe, 0x00, 0x60, 0x60, 0x60, 0x00, 0xff]))).toEqual([])
  })
})

describe('the search of a hostile Markdown file', () => {
  it('counts a thousand blocks and no more, and ends at the last of them', () => {
    expect(MARKDOWN_LIMITS.blocksCounted).toBe(1_000)
    const one = fenced('chart', 'x')
    const { bytes, reads } = counted(one.repeat(1_500))
    expect(fencedBlocks(bytes, OWN)).toHaveLength(1_000)
    expect(reads()).toBeLessThanOrEqual(4 * one.length * 1_000)
    expect(fencedBlocks(bytesOf(one.repeat(999)), OWN)).toHaveLength(999)
  })

  it.each([
    ['a hundred thousand fences that open and close', `${run()}\n`.repeat(100_000), 0],
    ['a hundred thousand fences with a tag, of which the first holds the rest', `${run()}chart\n`.repeat(100_000), 1],
    ['a hundred thousand fences of both marks in turn', `${run()}js\n${TILDES}\n`.repeat(50_000), 0],
    ['a fence that never closes over half a megabyte of short lines', `${run()}chart\n${'a\n'.repeat(250_000)}`, 1],
    ['one line of half a megabyte of backticks', run(500_000), 0],
    ['one line of a fence and half a megabyte of blanks', `${run()}${' '.repeat(500_000)}chart`, 1],
    ['half a megabyte of lines of three spaces', '   \n'.repeat(125_000), 0],
    ['lines of a short run of marks', `${run(2)}\n`.repeat(150_000), 0],
  ])('reads no byte more than four times: %s', (_what, text, blocks) => {
    const { bytes, reads, of } = counted(text)
    expect(fencedBlocks(bytes, OWN)).toHaveLength(blocks)
    expect(reads()).toBeLessThanOrEqual(4 * of)
    expect(reads()).toBeGreaterThanOrEqual(of)
  })
})
