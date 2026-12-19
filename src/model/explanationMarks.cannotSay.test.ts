import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from './explanationMarks'
import { AS_NOTE } from './explanationRead'
import type { ExplanationBlock } from './types'

/**
 * Blocks that the marks have no way to say today, each with what is written for it and what is read of that.
 * The steps of a note as it looks refuse a step that would make one; a way to write a mark as a word would
 * let them be done.
 */
const read = (blocks: ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(marksOfBlocks(blocks), [], AS_NOTE).blocks

describe('what the marks cannot say', () => {
  it('emphasis inside a word: the stars are read as words', () => {
    const blocks: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'ab' }, { text: 'cd', em: true }, { text: 'ef' }] }]
    expect(marksOfBlocks(blocks)).toBe('ab*cd*ef')
    expect(read(blocks)).toEqual([{ block: 'text', runs: [{ text: 'ab*cd*ef' }] }])
  })

  it('emphasis that ends against strong words', () => {
    const blocks: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'one', em: true }, { text: 't', strong: true }, { text: 'wo' }] }]
    expect(marksOfBlocks(blocks)).toBe('*one***t**wo')
    expect(read(blocks)).toEqual([{ block: 'text', runs: [{ text: '*one' }, { text: '*t', strong: true }, { text: 'wo' }] }])
  })

  it('two stars that are words inside strong words', () => {
    const blocks: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'This is ' }, { text: 'import**ant', strong: true }, { text: ' today' }] }]
    expect(marksOfBlocks(blocks)).toBe('This is **import**ant** today')
    expect(read(blocks)).toEqual([{ block: 'text', runs: [{ text: 'This is ' }, { text: 'import', strong: true }, { text: 'ant** today' }] }])
  })

  it('strong words over two lines of a heading: the second line is a paragraph, and the stars are words', () => {
    const blocks: ExplanationBlock[] = [{ block: 'heading', runs: [{ text: 'two\nlines', strong: true }] }]
    expect(marksOfBlocks(blocks)).toBe('# **two\nlines**')
    expect(read(blocks)).toEqual([{ block: 'heading', runs: [{ text: '**two' }] }, { block: 'text', runs: [{ text: 'lines**' }] }])
  })
})
