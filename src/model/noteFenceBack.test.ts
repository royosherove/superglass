import { describe, expect, it } from 'vitest'
import { random } from '../persistence/testing/documents'
import { orderedExplanation, wordsOf } from './explanation'
import { blocksOfMarks, marksOfBlocks } from './explanationMarks'
import { AS_NOTE } from './explanationRead'
import { explanationHtml, explanationLines, explanationMarkdown } from './explanationWords'
import { noteDocBlocks, picturesNamed, picturesNotNamed } from './noteDocBlocks'
import { holdsAMark } from './noteDocMarks'
import { labelWords } from './noteDocPlain'
import { PNG } from './testing/pictures'
import type { ExplanationBlock } from './types'

/** A block of code written back as Markdown and as plain words. Every line of code here is a made-up tally of crates. */

const TICKS = '```'
const code = (text: string): ExplanationBlock => ({ block: 'code', text })
const back = (blocks: readonly ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(marksOfBlocks(blocks), [], AS_NOTE).blocks

describe('a block of code, written as Markdown', () => {
  it('stands between two fences of three backticks, its lines as they are', () => {
    expect(marksOfBlocks([code('- plums  4\n\n\t# figs')])).toBe(`${TICKS}\n- plums  4\n\n\t# figs\n${TICKS}`)
  })

  it('stands between fences one sign longer than the longest run of backticks that begins a line of it', () => {
    const text = [TICKS, '  ````', '`````', 'limes ``````````', ''].join('\n')
    expect(marksOfBlocks([code(text)])).toBe(`${'`'.repeat(6)}\n${text}\n${'`'.repeat(6)}`)
  })

  it('is read again as the same block: lines of three, four and five backticks, an empty line inside, blanks at the ends of lines', () => {
    const blocks = [code([TICKS, 'plums 4   ', '', '````', '  `````', '~~~', '   figs 3\t'].join('\n'))]
    expect(back(blocks)).toEqual(blocks)
  })

  it('is read again as itself between a heading, a list and a paragraph', () => {
    const blocks: ExplanationBlock[] = [
      { block: 'heading', runs: [{ text: 'Crates' }], level: 2 },
      code('plums 4'),
      { block: 'list', ordered: true, items: [[{ text: 'count' }]] },
      code('\n figs 3\n'),
      { block: 'text', runs: [{ text: 'done' }] },
      code('dates'),
    ]
    expect(back(blocks)).toEqual(blocks)
  })

  it('is read again as itself, a thousand blocks of made letters', () => {
    const PIECES = ['`', '``', TICKS, '````', '~', '~~~', ' ', '  ', '\n', '\n\n', '\t', 'a', 'crate', '#', '- ', '1. ', '*', '**b**', '![c](picture 1)', '[d](https://crates.example/)']
    const r = random(2535)
    const differ: string[] = []
    for (let n = 0; n < 1_000; n++) {
      const text = Array.from({ length: 1 + r.int(30) }, () => r.pick(PIECES)).join('')
      if (text.trim() === '') continue
      const blocks = [code(text)]
      if (JSON.stringify(back(blocks)) !== JSON.stringify(blocks)) differ.push(JSON.stringify(text))
    }
    expect(differ).toEqual([])
  })
})

describe('a block of code, as plain words', () => {
  const blocks = [code('plums  4\n\n\tfigs 3')]

  it('is said line by line as its letters, with no fence and no sign', () => {
    expect(explanationLines(blocks)).toEqual(['plums  4', '\tfigs 3'])
    expect(wordsOf(blocks)).toBe('plums  4  \tfigs 3')
  })

  it('names a note by its lines: the words that Find, the exports and a card read', () => {
    const note = { kind: 'note', labelAs: 'markdown', label: `# Stock\n\n${TICKS}tally\n- plums **4**\n${TICKS}` } as const
    expect(labelWords(note)).toBe('Stock\n- plums **4**')
  })

  it('is written into another format through the text of that format, with no markup of its own', () => {
    const shout = (words: string): string => words.toUpperCase()
    expect(explanationMarkdown(blocks, { level: 2, text: shout })).toEqual(['PLUMS  4\n\n\tFIGS 3'])
    expect(explanationHtml(blocks, { level: 2, text: shout })).toEqual(['<p>PLUMS  4\n\n\tFIGS 3</p>'])
  })

  it('is kept in the order of a file', () => {
    const scrambled = { text: 'plums 4', block: 'code' } as ExplanationBlock
    expect(Object.keys(orderedExplanation({ id: 'e', blocks: [scrambled] }).blocks[0])).toEqual(['block', 'text'])
  })
})

describe('a note whose text holds a block of code', () => {
  it('holds a mark, where the block is its only one', () => {
    expect(holdsAMark(`${TICKS}\nplums 4\n${TICKS}`)).toBe(true)
    expect(holdsAMark(`${TICKS}\n${TICKS}`)).toBe(false)
  })

  it('is read once for all who ask, and its blocks cannot be changed', () => {
    const text = `${TICKS}\nplums 4\n${TICKS}`
    expect(noteDocBlocks(text)).toBe(noteDocBlocks(text))
    expect(Object.isFrozen(noteDocBlocks(text)[0])).toBe(true)
  })

  it('names no picture by a line between two fences: that picture is one that no line names', () => {
    const label = `![a chart](picture 1)\n\n${TICKS}\n![a map](picture 2)\n${TICKS}`
    expect([...picturesNamed(label, 2)]).toEqual([1])
    expect(picturesNotNamed(label, [PNG, PNG])).toEqual([2])
  })
})
